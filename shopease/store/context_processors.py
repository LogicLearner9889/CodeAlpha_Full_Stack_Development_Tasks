from django.conf import settings


def store_globals(request):
    cart = request.session.get("cart", {})
    count = sum(q for q in cart.values() if isinstance(q, int)) if isinstance(cart, dict) else 0
    return {"cart_count": count, "currency": settings.CURRENCY_SYMBOL}
