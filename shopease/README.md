# 🛒 ShopEase - Simple E-commerce Store (Django)

A basic e-commerce website with product listings, product detail pages, a session-based shopping cart, and order processing, with validation and error handling throughout.

**Stack:** HTML, CSS, JavaScript (frontend) · Django 4.2+ / Python 3.9+ (backend) · SQLite (database)

---

## ✨ Features

| Feature | Description |
|---|---|
| Product listing | Paginated grid, search by name/description, out-of-stock labels |
| Product details | Description, price, live stock, quantity selector |
| Shopping cart | Add / update / remove items, stored in the user's session |
| Checkout & orders | Validated form, atomic order creation, stock deduction, confirmation page |
| Admin panel | Manage products, view orders (`/admin/`) |
| Error handling | Form validation, stock checks, custom 404/500 pages, logging, transaction safety |

---

## 📁 Project Structure

```
shopease/
├── manage.py
├── requirements.txt
├── README.md
├── config/                  # Project settings & root URLs
├── templates/               # 404.html, 500.html
└── store/                   # Main app
    ├── models.py            # Product, Order, OrderItem
    ├── cart.py              # Session cart logic
    ├── views.py             # List, detail, cart, checkout, success
    ├── forms.py             # Quantity & checkout validation
    ├── urls.py
    ├── admin.py
    ├── tests.py
    ├── static/store/        # css/style.css, js/app.js
    ├── migrations/
    ├── templates/store/     # HTML templates
    └── management/commands/seed_products.py
```

---

## 🚀 Setup & Run

```bash
# 1. Enter the project folder
cd shopease

# 2. Create & activate a virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Create the database tables
python manage.py migrate

# 5. Load sample products
python manage.py seed_products

# 6. (Optional) Create an admin user
python manage.py createsuperuser

# 7. Run the server
python manage.py runserver
```

Open **http://127.0.0.1:8000/** · Admin: **http://127.0.0.1:8000/admin/**

### Run the tests
```bash
python manage.py test
```

---

## 🔗 URL Routes

| URL | Purpose |
|---|---|
| `/` | Product list (`?q=` search, `?page=` pagination) |
| `/product/<slug>/` | Product details |
| `/cart/` | View cart |
| `/cart/add/<id>/` (POST) | Add to cart |
| `/cart/update/<id>/` (POST) | Change quantity |
| `/cart/remove/<id>/` (POST) | Remove item |
| `/checkout/` | Checkout form & order placement |
| `/order/<id>/success/` | Order confirmation |

---

## 🛡️ Error Handling

| Scenario | How it's handled |
|---|---|
| Non-numeric / zero / negative / huge quantity | `QuantityForm` rejects it with a clear message |
| Quantity above available stock | `CartError` raised in `cart.py`; user sees "Only N in stock" |
| Product deleted/deactivated while in cart | Cart silently drops stale lines |
| Tampered/corrupt session cart data | `Cart` ignores non-dict data and invalid entries |
| Invalid checkout input (name, email, address) | Field-level errors shown inline; order not created |
| Stock changed between cart and checkout | Stock re-verified under a row lock (`select_for_update`) inside `transaction.atomic()`; order is rolled back and user redirected to cart |
| Database failure during order | `DatabaseError` caught and logged; user sees a friendly message, no partial order saved |
| Double-clicking "Place order" | JS disables the button; transaction prevents oversell |
| Viewing someone else's order confirmation | Order id must match the session's `last_order_id` |
| Wrong HTTP method on cart actions | `@require_POST` returns 405 |
| CSRF attacks | Django CSRF middleware + `{% csrf_token %}` in all forms |
| Unknown URL / unexpected crash | Custom `404.html` and `500.html` pages; errors logged to console |
| Price changes after purchase | `OrderItem` stores a snapshot of name and price |

---

## ⚙️ Configuration (environment variables)

| Variable | Default | Notes |
|---|---|---|
| `DJANGO_DEBUG` | `1` | Set to `0` in production |
| `DJANGO_SECRET_KEY` | dev key | **Required** when `DJANGO_DEBUG=0` |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated |

Currency symbol and page size are in `config/settings.py` (`CURRENCY_SYMBOL`, `PRODUCTS_PER_PAGE`).

---

## 🧰 Troubleshooting

- **`ModuleNotFoundError: django`** → activate the virtualenv and run `pip install -r requirements.txt`.
- **`no such table: store_product`** → run `python manage.py migrate`.
- **Empty product page** → run `python manage.py seed_products`.
- **Static files missing with `DEBUG=0`** → run `python manage.py collectstatic` and serve `staticfiles/` (e.g. with WhiteNoise or Nginx).
- **Port in use** → `python manage.py runserver 8080`.

---

## 🔮 Ideas for Improvement

User accounts and order history, payment gateway (Razorpay/Stripe), product images and categories, email confirmations, REST API.
