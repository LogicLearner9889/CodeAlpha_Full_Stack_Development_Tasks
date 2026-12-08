from django.contrib import admin
from .models import Comment, Follow, Like, Post, Profile

for model in (Profile, Post, Comment, Like, Follow):
    admin.site.register(model)
