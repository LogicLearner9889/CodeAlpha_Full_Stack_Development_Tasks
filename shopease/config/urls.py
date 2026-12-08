from django.contrib import admin
from django.urls import include, path

handler404 = "store.views.error_404"
handler500 = "store.views.error_500"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", include("store.urls")),
]
