import json

from django.test import TestCase

from .models import Post

GOOD_PW = "Str0ng-pass-123"


class ApiTests(TestCase):
    def post(self, url, data=None, client=None):
        c = client or self.client
        return c.post(url, json.dumps(data if data is not None else {}), content_type="application/json")

    def register(self, name="alice", client=None):
        return self.post("/api/register", {"username": name, "password": GOOD_PW}, client)

    def test_register_validation(self):
        self.assertEqual(self.post("/api/register", {"username": "a!", "password": GOOD_PW}).status_code, 400)
        self.assertEqual(self.post("/api/register", {"username": "bob", "password": "123"}).status_code, 400)
        self.assertEqual(self.register().status_code, 201)
        self.assertEqual(self.register("ALICE", client=self.client_class()).status_code, 409)

    def test_bad_json_and_method(self):
        r = self.client.post("/api/register", "{nope", content_type="application/json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.get("/api/register").status_code, 405)

    def test_auth_required(self):
        self.assertEqual(self.post("/api/posts", {"content": "hi"}).status_code, 401)

    def test_post_like_comment_flow(self):
        self.register()
        r = self.post("/api/posts", {"content": "hello world"})
        self.assertEqual(r.status_code, 201)
        pid = r.json()["post"]["id"]
        self.assertEqual(self.post("/api/posts", {"content": "   "}).status_code, 400)
        self.assertEqual(self.post("/api/posts", {"content": "x" * 281}).status_code, 400)
        self.assertTrue(self.post(f"/api/posts/{pid}/like").json()["liked"])
        self.assertFalse(self.post(f"/api/posts/{pid}/like").json()["liked"])
        self.assertEqual(self.post(f"/api/posts/{pid}/comments", {"content": "nice"}).status_code, 201)
        self.assertEqual(len(self.client.get(f"/api/posts/{pid}/comments").json()["comments"]), 1)
        self.assertEqual(self.post("/api/posts/9999/like").status_code, 404)

    def test_follow_rules_and_delete_permissions(self):
        self.register("alice")
        other = self.client_class()
        self.register("bob", client=other)
        pid = self.post("/api/posts", {"content": "mine"}).json()["post"]["id"]
        self.assertEqual(self.post("/api/users/alice/follow").status_code, 400)  # self-follow
        self.assertTrue(self.post("/api/users/bob/follow").json()["following"])
        self.assertEqual(self.post("/api/users/ghost/follow").status_code, 404)
        self.assertEqual(self.post(f"/api/posts/{pid}/delete", client=other).status_code, 403)
        self.assertEqual(self.post(f"/api/posts/{pid}/delete").status_code, 200)
        self.assertFalse(Post.objects.exists())

    def test_following_feed(self):
        self.register("alice")
        other = self.client_class()
        self.register("bob", client=other)
        self.post("/api/posts", {"content": "from bob"}, client=other)
        self.assertEqual(len(self.client.get("/api/feed?scope=following").json()["posts"]), 0)
        self.post("/api/users/bob/follow")
        self.assertEqual(len(self.client.get("/api/feed?scope=following").json()["posts"]), 1)
        self.assertEqual(self.client.get("/api/feed?page=abc").status_code, 400)
        self.assertEqual(self.client.get("/api/feed?scope=zzz").status_code, 400)
