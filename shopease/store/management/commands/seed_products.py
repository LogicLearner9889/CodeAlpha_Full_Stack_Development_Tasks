from decimal import Decimal

from django.core.management.base import BaseCommand

from store.models import Product

PRODUCTS = [
    ("Wireless Headphones", "🎧", "Over-ear Bluetooth headphones with 30-hour battery life.", "2499.00", 25),
    ("Smart Watch", "⌚", "Track steps, heart rate and notifications on your wrist.", "3999.00", 15),
    ("Mechanical Keyboard", "⌨️", "Tactile switches, RGB backlight, compact layout.", "2999.00", 20),
    ("Gaming Mouse", "🖱️", "Ergonomic 12,000 DPI mouse with programmable buttons.", "1299.00", 30),
    ("Laptop Backpack", "🎒", "Water-resistant backpack that fits up to 15.6 inch laptops.", "1499.00", 40),
    ("Portable Speaker", "🔊", "Pocket-sized speaker with deep bass and 12-hour playtime.", "1999.00", 18),
    ("Desk Lamp", "💡", "Dimmable LED lamp with USB charging port.", "899.00", 50),
    ("Coffee Mug", "☕", "Insulated stainless steel mug keeps drinks hot for 6 hours.", "399.00", 100),
    ("Notebook Set", "📓", "Pack of 3 hardcover ruled notebooks.", "299.00", 80),
    ("Phone Stand", "📱", "Adjustable aluminium stand for phones and tablets.", "349.00", 0),
]


class Command(BaseCommand):
    help = "Load sample products (safe to run multiple times)."

    def handle(self, *args, **options):
        from django.utils.text import slugify

        created = 0
        for name, icon, desc, price, stock in PRODUCTS:
            _, was_created = Product.objects.get_or_create(
                slug=slugify(name),
                defaults={"name": name, "icon": icon, "description": desc,
                          "price": Decimal(price), "stock": stock},
            )
            created += was_created
        self.stdout.write(self.style.SUCCESS(f"Seeded {created} new product(s)."))
