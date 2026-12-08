# Chirp - Mini Social Media App

Django + vanilla HTML/CSS/JS. SQLite database.

## Features
- **Profiles**: sign up / log in, bio editing, follower / following / post counts, user search
- **Posts & comments**: 280-char posts, 200-char comments, delete your own (post owners can also delete comments on their posts)
- **Likes & follows**: one-click toggles, "Following" feed tab, no self-follow, no duplicates (DB unique constraints)

## Run
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py test          # optional: run the API tests
python manage.py runserver
```
Open http://127.0.0.1:8000

## Project layout
```
config/            settings, root urls
core/models.py     Profile, Post, Comment, Like, Follow
core/views.py      JSON API (one function per endpoint)
core/utils.py      @api decorator, ApiError, input validators
core/templates/    index.html (single page)
core/static/core/  css/style.css, js/app.js
core/tests.py      API tests (validation, permissions, follow/like flow)
```

## API
| Method | Path | Purpose |
|---|---|---|
| POST | /api/register, /api/login, /api/logout | auth |
| GET | /api/me | current user (or null) |
| POST | /api/profile | update bio |
| GET | /api/users/search?q= | find users |
| GET | /api/users/<name> | profile + counts |
| POST | /api/users/<name>/follow | toggle follow |
| GET | /api/feed?scope=all\|following&user=&page= | paginated posts |
| POST | /api/posts | create post |
| POST | /api/posts/<id>/delete | delete own post |
| POST | /api/posts/<id>/like | toggle like |
| GET/POST | /api/posts/<id>/comments | list / add comments |
| POST | /api/comments/<id>/delete | delete comment |

## Error handling
**Backend** (`core/utils.py`): every endpoint is wrapped by `@api(methods, auth=...)`, which returns JSON `{"error": "...", "field": "..."}` for:
- wrong HTTP method (405), not logged in (401), forbidden (403), missing object (404)
- malformed / non-object JSON, wrong types, empty or over-length text (400)
- duplicate username / race conditions (409 via DB constraints + `IntegrityError` handling)
- weak passwords (Django validators), login brute force (429 after 10 tries/min/IP)
- database failures (503) and any unexpected exception (500, logged, no stack trace leaked)
- CSRF failures return JSON instead of an HTML page

**Frontend** (`app.js`): one `api()` wrapper converts network failures, non-JSON replies and HTTP errors into readable messages. Forms show per-field errors; actions show toasts; lists show loading / empty / error + **Try again** states; likes roll back if the request fails; expired sessions are detected; all user text is inserted as text (no XSS).

## Production notes
Set `DJANGO_DEBUG=0`, `DJANGO_SECRET_KEY`, and `DJANGO_ALLOWED_HOSTS`; run behind HTTPS with gunicorn and `collectstatic`. For multi-process deployments, configure a shared cache (Redis) so the login throttle is shared.
