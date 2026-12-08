// Small UX helpers: confirmations, double-submit protection, auto-dismiss alerts.
document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll("[data-confirm]").forEach(function (el) {
    el.addEventListener("click", function (e) {
      if (!window.confirm(el.dataset.confirm)) e.preventDefault();
    });
  });

  document.querySelectorAll("form[method='post']").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      if (e.defaultPrevented) return;
      if (form.dataset.submitting === "1") { e.preventDefault(); return; }
      form.dataset.submitting = "1";
      setTimeout(function () { form.dataset.submitting = "0"; }, 4000);
      var btn = form.querySelector("button[type=submit]");
      if (btn && form.action.indexOf("/checkout/") !== -1) {
        btn.disabled = true;
        btn.textContent = "Placing order...";
      }
    });
  });

  setTimeout(function () {
    document.querySelectorAll(".msg-success,.msg-info").forEach(function (m) { m.style.display = "none"; });
  }, 5000);
});
