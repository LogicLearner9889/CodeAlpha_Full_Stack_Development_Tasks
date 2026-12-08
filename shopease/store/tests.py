from decimal import Decimal

from django.test import TestCase
from django.urls import reverse

from .models import Order, Product


class StoreFlowTests(TestCase):
    def setUp(self):
        self.p1 = Product.objects.create(name="Alpha", slug="alpha", price=Decimal("100.00"), stock=5)
        self.p2 = Product.objects.create(name="Beta", slug="beta", price=Decimal("50.00"), stock=1)

    def test_list_and_detail(self):
        self.assertContains(self.client.get(reverse("store:product_list")), "Alpha")
        self.assertContains(self.client.get(self.p1.get_absolute_url()), "Alpha")

    def test_detail_404(self):
        self.assertEqual(self.client.get("/product/nope/").status_code, 404)

    def test_add_to_cart_and_totals(self):
        self.client.post(reverse("store:cart_add", args=[self.p1.pk]), {"quantity": 2})
        resp = self.client.get(reverse("store:cart"))
        self.assertContains(resp, "200.00")

    def test_cannot_exceed_stock(self):
        self.client.post(reverse("store:cart_add", args=[self.p2.pk]), {"quantity": 3}, follow=True)
        self.assertEqual(self.client.session.get("cart", {}), {})

    def test_invalid_quantity_rejected(self):
        self.client.post(reverse("store:cart_add", args=[self.p1.pk]), {"quantity": "abc"})
        self.assertEqual(self.client.session.get("cart", {}), {})

    def test_empty_checkout_redirects(self):
        self.assertRedirects(self.client.get(reverse("store:checkout")), reverse("store:product_list"))

    def test_successful_order_reduces_stock(self):
        self.client.post(reverse("store:cart_add", args=[self.p1.pk]), {"quantity": 2})
        resp = self.client.post(reverse("store:checkout"), {
            "full_name": "Test User", "email": "t@example.com", "address": "123 Test Street, Durgapur"})
        order = Order.objects.get()
        self.assertRedirects(resp, reverse("store:order_success", args=[order.pk]))
        self.p1.refresh_from_db()
        self.assertEqual(self.p1.stock, 3)
        self.assertEqual(order.total, Decimal("200.00"))

    def test_checkout_validation_errors(self):
        self.client.post(reverse("store:cart_add", args=[self.p1.pk]), {"quantity": 1})
        resp = self.client.post(reverse("store:checkout"), {"full_name": "", "email": "bad", "address": "x"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(Order.objects.count(), 0)

    def test_stock_changed_before_checkout(self):
        self.client.post(reverse("store:cart_add", args=[self.p1.pk]), {"quantity": 5})
        Product.objects.filter(pk=self.p1.pk).update(stock=1)
        self.client.post(reverse("store:checkout"), {
            "full_name": "Test User", "email": "t@example.com", "address": "123 Test Street, Durgapur"})
        self.assertEqual(Order.objects.count(), 0)

    def test_order_success_requires_session(self):
        order = Order.objects.create(full_name="A B", email="a@b.com", address="somewhere long", total=1)
        resp = self.client.get(reverse("store:order_success", args=[order.pk]))
        self.assertRedirects(resp, reverse("store:product_list"))
