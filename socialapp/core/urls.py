from django.urls import path

from . import views

urlpatterns = [
    path("", views.index, name="index"),
    path("api/register", views.register),
    path("api/login", views.login_view),
    path("api/logout", views.logout_view),
    path("api/me", views.me),
    path("api/profile", views.update_profile),
    path("api/users/search", views.search_users),
    path("api/users/<str:username>", views.profile_detail),
    path("api/users/<str:username>/follow", views.toggle_follow),
    path("api/feed", views.feed),
    path("api/posts", views.create_post),
    path("api/posts/<int:post_id>/delete", views.delete_post),
    path("api/posts/<int:post_id>/like", views.toggle_like),
    path("api/posts/<int:post_id>/comments", views.comments),
    path("api/comments/<int:comment_id>/delete", views.delete_comment),
]

