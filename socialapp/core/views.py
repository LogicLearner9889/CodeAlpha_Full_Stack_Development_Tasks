import logging
import re

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.paginator import EmptyPage, Paginator
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.views.decorators.csrf import ensure_csrf_cookie

from .models import Comment, Follow, Like, Post, Profile
from .utils import ApiError, api, clean_text, int_param, parse_json

logger = logging.getLogger(__name__)

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,30}$")
PAGE_SIZE = 10
LOGIN_LIMIT = 10        # attempts
LOGIN_WINDOW = 60       # seconds


# --- helpers ----------------------------------------------------------------
def user_by_name(username):
    try:
        return User.objects.select_related("profile").get(username__iexact=username)
    except User.DoesNotExist:
        raise Http404("That user does not exist.")


def user_dict(user):
    profile = Profile.objects.get_or_create(user=user)[0]
    return {"id": user.id, "username": user.username, "bio": profile.bio}


def post_dict(post):
    return {
        "id": post.id,
        "author": post.author.username,
        "content": post.content,
        "created_at": post.created_at.isoformat(),
        "likes": post.like_count,
        "comments": post.comment_count,
        "liked": post.liked_by_me,
    }


def comment_dict(c):
    return {
        "id": c.id,
        "author": c.author.username,
        "content": c.content,
        "created_at": c.created_at.isoformat(),
    }


def annotated_posts(user):
    qs = Post.objects.select_related("author").annotate(
        like_count=Count("likes", distinct=True),
        comment_count=Count("comments", distinct=True),
    )
    if user.is_authenticated:
        qs = qs.annotate(
            liked_by_me=Exists(Like.objects.filter(post=OuterRef("pk"), user=user))
        )
    else:
        from django.db.models import Value, BooleanField
        qs = qs.annotate(liked_by_me=Value(False, output_field=BooleanField()))
    return qs


def throttle_login(request):
    ip = request.META.get("REMOTE_ADDR", "unknown")
    key = f"login-attempts:{ip}"
    attempts = cache.get(key, 0)
    if attempts >= LOGIN_LIMIT:
        raise ApiError("Too many attempts. Please wait a minute and try again.", 429)
    cache.set(key, attempts + 1, LOGIN_WINDOW)


# --- pages / csrf -----------------------------------------------------------
@ensure_csrf_cookie
def index(request):
    return render(request, "core/index.html")


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/"):
        return JsonResponse(
            {"error": "Security token missing or expired. Refresh the page and try again."},
            status=403,
        )
    return JsonResponse({"error": "CSRF check failed."}, status=403)


# --- auth -------------------------------------------------------------------
@api(["POST"])
def register(request):
    data = parse_json(request)
    username = clean_text(data, "username", 30, label="Username")
    password = data.get("password")
    if not isinstance(password, str) or not password:
        raise ApiError("Password is required.", 400, "password")
    if not USERNAME_RE.match(username):
        raise ApiError("Username must be 3-30 letters, numbers or underscores.", 400, "username")
    if User.objects.filter(username__iexact=username).exists():
        raise ApiError("That username is already taken.", 409, "username")
    try:
        validate_password(password, user=User(username=username))
    except ValidationError as e:
        raise ApiError(" ".join(e.messages), 400, "password")
    try:
        with transaction.atomic():
            user = User.objects.create_user(username=username, password=password)
            Profile.objects.create(user=user)
    except IntegrityError:
        raise ApiError("That username is already taken.", 409, "username")
    login(request, user)
    return {"user": user_dict(user)}, 201


@api(["POST"])
def login_view(request):
    throttle_login(request)
    data = parse_json(request)
    username = clean_text(data, "username", 150, label="Username")
    password = data.get("password")
    if not isinstance(password, str) or not password:
        raise ApiError("Password is required.", 400, "password")
    user = authenticate(request, username=username, password=password)
    if user is None:
        raise ApiError("Incorrect username or password.", 401)
    login(request, user)
    return {"user": user_dict(user)}


@api(["POST"])
def logout_view(request):
    logout(request)
    return {"ok": True}


@api(["GET"])
def me(request):
    if not request.user.is_authenticated:
        return {"user": None}
    return {"user": user_dict(request.user)}


# --- profiles ---------------------------------------------------------------
@api(["GET"])
def profile_detail(request, username):
    target = user_by_name(username)
    is_following = (
        request.user.is_authenticated
        and Follow.objects.filter(follower=request.user, following=target).exists()
    )
    data = user_dict(target)
    data.update({
        "followers": target.followers_set.count(),
        "following": target.following_set.count(),
        "posts": target.posts.count(),
        "is_following": is_following,
        "is_me": request.user.is_authenticated and request.user.pk == target.pk,
    })
    return {"profile": data}


@api(["POST"], auth=True)
def update_profile(request):
    data = parse_json(request)
    bio = clean_text(data, "bio", 160, required=False, label="Bio")
    profile, _ = Profile.objects.get_or_create(user=request.user)
    profile.bio = bio
    profile.save(update_fields=["bio"])
    return {"user": user_dict(request.user)}


@api(["GET"])
def search_users(request):
    q = request.GET.get("q", "").strip()
    if len(q) < 2:
        return {"users": []}
    if len(q) > 30:
        raise ApiError("Search term is too long.", 400, "q")
    users = User.objects.filter(username__icontains=q).order_by("username")[:10]
    return {"users": [{"username": u.username} for u in users]}


@api(["POST"], auth=True)
def toggle_follow(request, username):
    target = user_by_name(username)
    if target.pk == request.user.pk:
        raise ApiError("You cannot follow yourself.", 400)
    existing = Follow.objects.filter(follower=request.user, following=target)
    if existing.exists():
        existing.delete()
        following = False
    else:
        try:
            Follow.objects.create(follower=request.user, following=target)
        except IntegrityError:
            pass  # double click / race: already following
        following = True
    return {"following": following, "followers": target.followers_set.count()}


# --- posts ------------------------------------------------------------------
@api(["GET"])
def feed(request):
    scope = request.GET.get("scope", "all")
    author = request.GET.get("user")
    qs = annotated_posts(request.user)
    if author:
        qs = qs.filter(author=user_by_name(author))
    elif scope == "following":
        if not request.user.is_authenticated:
            raise ApiError("Log in to see posts from people you follow.", 401)
        ids = Follow.objects.filter(follower=request.user).values_list("following_id", flat=True)
        qs = qs.filter(author_id__in=list(ids) + [request.user.pk])
    elif scope != "all":
        raise ApiError("scope must be 'all' or 'following'.", 400, "scope")
    page_no = int_param(request, "page", 1)
    paginator = Paginator(qs, PAGE_SIZE)
    try:
        page = paginator.page(page_no)
    except EmptyPage:
        return {"posts": [], "has_next": False, "page": page_no}
    return {
        "posts": [post_dict(p) for p in page.object_list],
        "has_next": page.has_next(),
        "page": page_no,
    }


@api(["POST"], auth=True)
def create_post(request):
    data = parse_json(request)
    content = clean_text(data, "content", 280, label="Post")
    post = Post.objects.create(author=request.user, content=content)
    post = annotated_posts(request.user).get(pk=post.pk)
    return {"post": post_dict(post)}, 201


@api(["DELETE", "POST"], auth=True)
def delete_post(request, post_id):
    post = get_object_or_404(Post, pk=post_id)
    if post.author_id != request.user.pk:
        raise ApiError("You can only delete your own posts.", 403)
    post.delete()
    return {"ok": True}


@api(["POST"], auth=True)
def toggle_like(request, post_id):
    post = get_object_or_404(Post, pk=post_id)
    existing = Like.objects.filter(user=request.user, post=post)
    if existing.exists():
        existing.delete()
        liked = False
    else:
        try:
            Like.objects.create(user=request.user, post=post)
        except IntegrityError:
            pass
        liked = True
    return {"liked": liked, "likes": post.likes.count()}


# --- comments ---------------------------------------------------------------
@api(["GET", "POST"])
def comments(request, post_id):
    post = get_object_or_404(Post, pk=post_id)
    if request.method == "GET":
        qs = post.comments.select_related("author")[:200]
        return {"comments": [comment_dict(c) for c in qs]}
    if not request.user.is_authenticated:
        raise ApiError("Please log in to comment.", 401)
    data = parse_json(request)
    content = clean_text(data, "content", 200, label="Comment")
    c = Comment.objects.create(post=post, author=request.user, content=content)
    return {"comment": comment_dict(c), "count": post.comments.count()}, 201


@api(["DELETE", "POST"], auth=True)
def delete_comment(request, comment_id):
    c = get_object_or_404(Comment, pk=comment_id)
    if c.author_id != request.user.pk and c.post.author_id != request.user.pk:
        raise ApiError("You can only delete your own comments.", 403)
    post = c.post
    c.delete()
    return {"ok": True, "count": post.comments.count()}


def not_found(request, exception=None):
    if request.path.startswith("/api/"):
        return JsonResponse({"error": "Not found."}, status=404)
    return render(request, "core/index.html", status=404)
