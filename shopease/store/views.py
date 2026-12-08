import logging

from django.conf import settings
from django.contrib import messages
from django.core.paginator import Paginator
from django.db import DatabaseError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from .cart import Cart, CartError
from .forms import CheckoutForm, QuantityForm
from .models import Order, OrderItem, Product

logger = logging.getLogger("store")


class OutOfStock(Exception):
    pass


def product_list(request):
    query = request.GET.get("q", "").strip()
    products = Product.objects.filter(is_active=True)
    if query:
        products = products.filter(Q(name__icontains=query) | Q(description__icontains=query))
    page = Paginator(products, settings.PRODUCTS_PER_PAGE).get_page(request.GET.get("page"))
    return render(request, "store/product_list.html", {"page": page, "query": query})


def product_detail(request, slug):
    product = get_object_or_404(Product, slug=slug, is_active=True)
    return render(request, "store/product_detail.html", {"product": product})


def cart_detail(request):
    cart = Cart(request)
    lines = cart.lines()
    return render(request, "store/cart.html", {"lines": lines, "total": cart.total(lines)})


def _first_error(form):
    for errors in form.errors.values():
        return errors[0]
    return "Invalid input."


@require_POST
def cart_add(request, product_id):
    product = get_object_or_404(Product, pk=product_id, is_active=True)
    form = QuantityForm(request.POST)
    if not form.is_valid():
        messages.error(request, _first_error(form))
        return redirect(product.get_absolute_url())
    try:
        Cart(request).add(product, form.cleaned_data["quantity"])
        messages.success(request, f"Added '{product.name}' to your cart.")
    except CartError as exc:
        messages.error(request, str(exc))
        return redirect(product.get_absolute_url())
    return redirect("store:cart")


@require_POST
def cart_update(request, product_id):
    product = get_object_or_404(Product, pk=product_id)
    form = QuantityForm(request.POST)
    if not form.is_valid():
        messages.error(request, _first_error(form))
    else:
        try:
            Cart(request).set_quantity(product, form.cleaned_data["quantity"])
            messages.success(request, "Cart updated.")
        except CartError as exc:
            messages.error(request, str(exc))
    return redirect("store:cart")


@require_POST
def cart_remove(request, product_id):
    Cart(request).remove(product_id)
    messages.info(request, "Item removed from your cart.")
    return redirect("store:cart")


def checkout(request):
    cart = Cart(request)
    lines = cart.lines()
    if not lines:
        messages.warning(request, "Your cart is empty.")
        return redirect("store:product_list")

    total = cart.total(lines)
    if request.method == "POST":
        form = CheckoutForm(request.POST)
        if form.is_valid():
            try:
                order = _place_order(form.cleaned_data, lines)
            except OutOfStock as exc:
                messages.error(request, str(exc))
                return redirect("store:cart")
            except DatabaseError:
                logger.exception("Database error while placing order")
                messages.error(request, "We couldn't place your order due to a server problem. Please try again.")
                return render(request, "store/checkout.html", {"form": form, "lines": lines, "total": total})
            cart.clear()
            request.session["last_order_id"] = order.pk
            logger.info("Order %s placed (total %s)", order.pk, order.total)
            return redirect("store:order_success", order_id=order.pk)
        messages.error(request, "Please correct the errors below.")
    else:
        form = CheckoutForm()
    return render(request, "store/checkout.html", {"form": form, "lines": lines, "total": total})


def _place_order(data, lines):
    """Create the order atomically, re-checking stock under a row lock."""
    with transaction.atomic():
        ids = [line["product"].pk for line in lines]
        locked = {p.pk: p for p in Product.objects.select_for_update().filter(pk__in=ids, is_active=True)}
        total = 0
        for line in lines:
            product = locked.get(line["product"].pk)
            if product is None:
                raise OutOfStock(f"'{line['product'].name}' is no longer available.")
            if line["quantity"] > product.stock:
                raise OutOfStock(f"Sorry, only {product.stock} of '{product.name}' left in stock.")
            total += product.price * line["quantity"]
        order = Order.objects.create(total=total, **data)
        for line in lines:
            product = locked[line["product"].pk]
            OrderItem.objects.create(order=order, product=product, product_name=product.name,
                                     price=product.price, quantity=line["quantity"])
            product.stock -= line["quantity"]
            product.save(update_fields=["stock"])
    return order


def order_success(request, order_id):
    # Only the browser session that placed the order may view the confirmation.
    if request.session.get("last_order_id") != order_id:
        messages.error(request, "Order not found.")
        return redirect("store:product_list")
    order = get_object_or_404(Order, pk=order_id)
    return render(request, "store/order_success.html", {"order": order, "items": order.items.all()})


def error_404(request, exception=None):
    return render(request, "404.html", status=404)


def error_500(request):
    return render(request, "500.html", status=500)
