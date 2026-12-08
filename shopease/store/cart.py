"""Session-based shopping cart. Stores {product_id(str): quantity(int)} in the session."""
from decimal import Decimal

from .models import Product

CART_SESSION_KEY = "cart"
MAX_PER_LINE = 99


class CartError(Exception):
    """Raised for user-facing cart problems (stock limits, bad quantities)."""


class Cart:
    def __init__(self, request):
        self.session = request.session
        raw = self.session.get(CART_SESSION_KEY)
        self.data = raw if isinstance(raw, dict) else {}
        self.session[CART_SESSION_KEY] = self.data

    def _save(self):
        self.session[CART_SESSION_KEY] = self.data
        self.session.modified = True

    def add(self, product, quantity):
        self._validate(product, self.data.get(str(product.pk), 0) + quantity)
        self.data[str(product.pk)] = self.data.get(str(product.pk), 0) + quantity
        self._save()

    def set_quantity(self, product, quantity):
        self._validate(product, quantity)
        self.data[str(product.pk)] = quantity
        self._save()

    def remove(self, product_id):
        self.data.pop(str(product_id), None)
        self._save()

    def clear(self):
        self.data = {}
        self._save()

    @staticmethod
    def _validate(product, new_quantity):
        if not product.is_active:
            raise CartError(f"'{product.name}' is no longer available.")
        if new_quantity < 1 or new_quantity > MAX_PER_LINE:
            raise CartError(f"Quantity must be between 1 and {MAX_PER_LINE}.")
        if new_quantity > product.stock:
            raise CartError(f"Only {product.stock} of '{product.name}' in stock.")

    def lines(self):
        """Return cart lines, silently dropping products that vanished or were deactivated."""
        ids = [int(k) for k in self.data if str(k).isdigit()]
        products = {p.pk: p for p in Product.objects.filter(pk__in=ids, is_active=True)}
        lines, stale = [], []
        for key, qty in list(self.data.items()):
            product = products.get(int(key)) if str(key).isdigit() else None
            if product is None or not isinstance(qty, int) or qty < 1:
                stale.append(key)
                continue
            lines.append({"product": product, "quantity": qty, "subtotal": product.price * qty})
        if stale:
            for key in stale:
                self.data.pop(key, None)
            self._save()
        return lines

    def total(self, lines=None):
        lines = self.lines() if lines is None else lines
        return sum((line["subtotal"] for line in lines), Decimal("0"))

    def count(self):
        return sum(q for q in self.data.values() if isinstance(q, int))
