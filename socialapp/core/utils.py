"""Error-handling plumbing shared by every API view."""
import functools
import json
import logging

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import DatabaseError
from django.http import Http404, JsonResponse

logger = logging.getLogger(__name__)


class ApiError(Exception):
    """Raise anywhere in a view to return a clean JSON error."""

    def __init__(self, message, status=400, field=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.field = field


def parse_json(request):
    if not request.body:
        return {}
    try:
        data = json.loads(request.body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise ApiError("Request body is not valid JSON.", 400)
    if not isinstance(data, dict):
        raise ApiError("JSON body must be an object.", 400)
    return data


def clean_text(data, field, max_len, required=True, label=None):
    """Fetch and validate a string field from a JSON dict."""
    label = label or field
    value = data.get(field, "")
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ApiError(f"{label} must be text.", 400, field)
    value = value.strip()
    if required and not value:
        raise ApiError(f"{label} cannot be empty.", 400, field)
    if len(value) > max_len:
        raise ApiError(f"{label} must be at most {max_len} characters.", 400, field)
    return value


def int_param(request, name, default, minimum=1, maximum=10_000):
    raw = request.GET.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ApiError(f"'{name}' must be a whole number.", 400, name)
    return max(minimum, min(maximum, value))


def api(methods, auth=False):
    """Decorator: method check, auth check, and one place for all error handling.

    A view returns a dict (200) or (dict, status). Anything raised becomes JSON.
    """
    allowed = set(methods)

    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(request, *args, **kwargs):
            try:
                if request.method not in allowed:
                    resp = JsonResponse({"error": "Method not allowed."}, status=405)
                    resp["Allow"] = ", ".join(sorted(allowed))
                    return resp
                if auth and not request.user.is_authenticated:
                    raise ApiError("Please log in to continue.", 401)
                result = fn(request, *args, **kwargs)
                status = 200
                if isinstance(result, tuple):
                    result, status = result
                return JsonResponse(result, status=status)
            except ApiError as e:
                return JsonResponse({"error": e.message, "field": e.field}, status=e.status)
            except Http404 as e:
                return JsonResponse({"error": str(e) or "Not found."}, status=404)
            except PermissionDenied:
                return JsonResponse({"error": "You are not allowed to do that."}, status=403)
            except ValidationError as e:
                return JsonResponse({"error": " ".join(e.messages)}, status=400)
            except DatabaseError:
                logger.exception("Database error on %s %s", request.method, request.path)
                return JsonResponse(
                    {"error": "A database problem occurred. Please try again."}, status=503
                )
            except Exception:
                logger.exception("Unhandled error on %s %s", request.method, request.path)
                return JsonResponse(
                    {"error": "Something went wrong on our side. Please try again."}, status=500
                )

        return wrapper

    return decorator
