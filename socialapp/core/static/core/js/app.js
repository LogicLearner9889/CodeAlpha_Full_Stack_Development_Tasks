"use strict";

/* ---------- tiny helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c))); // text only: no XSS
  }
  return node;
}

function toast(message, type = "error", ms = 4000) {
  const t = el("div", { class: `toast ${type}` }, message);
  $("#toasts").append(t);
  setTimeout(() => t.remove(), ms);
}

function timeAgo(iso) {
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(secs)) return "";
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
  return `${Math.floor(secs / 86400)}d`;
}

function getCookie(name) {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : "";
}

/* ---------- API layer: every failure becomes an ApiError with a message ---------- */
class ApiError extends Error {
  constructor(message, status = 0, field = null) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": getCookie("csrftoken"),
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body (e.g. proxy error page) */
  }
  if (!res.ok) {
    const msg = (data && data.error) || `Request failed (${res.status}).`;
    if (res.status === 401 && state.me) {      // session expired
      state.me = null;
      renderNav();
      toast("Your session expired. Please log in again.");
    }
    throw new ApiError(msg, res.status, data && data.field);
  }
  if (data === null) throw new ApiError("The server sent an unexpected response.", res.status);
  return data;
}

/* Run an action; show failures as a toast instead of crashing. */
async function guard(fn, button) {
  if (button) button.disabled = true;
  try {
    return await fn();
  } catch (e) {
    toast(e instanceof ApiError ? e.message : "Unexpected error. Please retry.");
    console.error(e);
  } finally {
    if (button) button.disabled = false;
  }
}

/* ---------- state ---------- */
const state = { me: null, scope: "all" };
const app = $("#app");

/* ---------- nav & routing ---------- */
function renderNav() {
  const nav = $("#nav");
  nav.replaceChildren();
  if (state.me) {
    nav.append(
      el("a", { href: `#/u/${state.me.username}` }, `@${state.me.username}`),
      el("button", { onclick: logout }, "Log out")
    );
  }
}

async function logout(e) {
  await guard(async () => {
    await api("/api/logout", { method: "POST" });
    state.me = null;
    renderNav();
    toast("Logged out.", "ok", 2000);
    route();
  }, e.currentTarget);
}

function route() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/u\/([A-Za-z0-9_]+)$/);
  if (m) return showProfile(m[1]);
  return showHome();
}
window.addEventListener("hashchange", route);

/* ---------- auth forms ---------- */
function authForm(title, endpoint, submitLabel) {
  const err = {};
  const inputs = {};
  const field = (name, label, type) => {
    inputs[name] = el("input", { id: `${endpoint}-${name}`, name, type, required: true,
      autocomplete: name === "password" ? (endpoint === "register" ? "new-password" : "current-password") : "username" });
    err[name] = el("div", { class: "field-error" });
    return el("div", { class: "field" },
      el("label", { for: `${endpoint}-${name}` }, label), inputs[name], err[name]);
  };
  const general = el("div", { class: "field-error" });
  const form = el("form", { class: "card", novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      Object.values(err).forEach((n) => (n.textContent = ""));
      Object.values(inputs).forEach((n) => n.classList.remove("invalid"));
      general.textContent = "";
      const username = inputs.username.value.trim();
      const password = inputs.password.value;
      if (!username) { err.username.textContent = "Enter a username."; inputs.username.classList.add("invalid"); return; }
      if (!password) { err.password.textContent = "Enter a password."; inputs.password.classList.add("invalid"); return; }
      const btn = $("button", form);
      btn.disabled = true;
      try {
        const data = await api(`/api/${endpoint}`, { method: "POST", body: { username, password } });
        state.me = data.user;
        renderNav();
        location.hash = "#/";
        route();
      } catch (ex) {
        const msg = ex instanceof ApiError ? ex.message : "Unexpected error.";
        if (ex.field && err[ex.field]) { err[ex.field].textContent = msg; inputs[ex.field].classList.add("invalid"); }
        else general.textContent = msg;
      } finally {
        btn.disabled = false;
      }
    } },
    el("h2", {}, title),
    field("username", "Username", "text"),
    field("password", "Password", "password"),
    general,
    el("button", { class: "primary", type: "submit" }, submitLabel));
  return form;
}

/* ---------- feed ---------- */
function statusBox(message, retry) {
  return el("div", { class: "status" }, message,
    retry ? el("div", {}, el("button", { onclick: retry }, "Try again")) : null);
}

function composeBox(onPosted) {
  const ta = el("textarea", { maxlength: 280, placeholder: "What's happening?", "aria-label": "New post" });
  const counter = el("span", { class: "counter muted" }, "0/280");
  const btn = el("button", { class: "primary", type: "button" }, "Post");
  const update = () => {
    const n = ta.value.length;
    counter.textContent = `${n}/280`;
    counter.classList.toggle("over", n > 280);
  };
  ta.addEventListener("input", update);
  btn.addEventListener("click", async () => {
    const content = ta.value.trim();
    if (!content) return toast("Write something first.");
    await guard(async () => {
      const data = await api("/api/posts", { method: "POST", body: { content } });
      ta.value = ""; update();
      onPosted(data.post);
    }, btn);
  });
  return el("div", { class: "card compose" }, ta, el("div", { class: "row" }, counter, btn));
}

function postCard(post, { onDeleted } = {}) {
  let liked = post.liked, likes = post.likes, commentCount = post.comments;
  const likeBtn = el("button", { class: "link" + (liked ? " on" : ""), "aria-pressed": String(liked) });
  const commentBtn = el("button", { class: "link" });
  const commentsBox = el("div", { class: "comments hidden" });
  const paint = () => {
    likeBtn.textContent = `${liked ? "♥" : "♡"} ${likes}`;
    likeBtn.classList.toggle("on", liked);
    likeBtn.setAttribute("aria-pressed", String(liked));
    commentBtn.textContent = `💬 ${commentCount}`;
  };
  paint();

  likeBtn.addEventListener("click", async () => {
    if (!state.me) return toast("Log in to like posts.");
    const prev = { liked, likes };
    liked = !liked; likes += liked ? 1 : -1; paint();            // optimistic
    try {
      const data = await api(`/api/posts/${post.id}/like`, { method: "POST" });
      liked = data.liked; likes = data.likes; paint();
    } catch (e) {
      ({ liked, likes } = prev); paint();                         // roll back
      toast(e.message);
    }
  });

  let loaded = false;
  commentBtn.addEventListener("click", async () => {
    commentsBox.classList.toggle("hidden");
    if (loaded || commentsBox.classList.contains("hidden")) return;
    commentsBox.replaceChildren(statusBox("Loading comments…"));
    try {
      const data = await api(`/api/posts/${post.id}/comments`);
      loaded = true;
      buildComments(data.comments);
    } catch (e) {
      commentsBox.replaceChildren(statusBox(e.message, () => { commentsBox.classList.add("hidden"); commentBtn.click(); }));
    }
  });

  function commentRow(c) {
    const row = el("div", { class: "comment" },
      el("span", {}, el("a", { href: `#/u/${c.author}` }, `@${c.author}`), " ", c.content));
    if (state.me && (state.me.username === c.author || state.me.username === post.author)) {
      row.append(el("button", { class: "link", title: "Delete comment", onclick: async (e) => {
        await guard(async () => {
          const d = await api(`/api/comments/${c.id}/delete`, { method: "POST" });
          row.remove(); commentCount = d.count; paint();
        }, e.currentTarget);
      } }, "✕"));
    }
    return row;
  }

  function buildComments(list) {
    const listEl = el("div", {}, list.map(commentRow));
    if (!list.length) listEl.append(el("div", { class: "muted empty" }, "No comments yet."));
    commentsBox.replaceChildren(listEl);
    if (!state.me) return commentsBox.append(el("div", { class: "muted" }, "Log in to comment."));
    const input = el("input", { maxlength: 200, placeholder: "Add a comment", "aria-label": "Comment" });
    const send = el("button", { class: "primary", type: "submit" }, "Send");
    commentsBox.append(el("form", { class: "comment-form", onsubmit: async (e) => {
      e.preventDefault();
      const content = input.value.trim();
      if (!content) return;
      await guard(async () => {
        const d = await api(`/api/posts/${post.id}/comments`, { method: "POST", body: { content } });
        $(".empty", listEl)?.remove();
        listEl.append(commentRow(d.comment));
        commentCount = d.count; paint(); input.value = "";
      }, send);
    } }, input, send));
  }

  const card = el("article", { class: "card" },
    el("div", { class: "post-head" },
      el("a", { href: `#/u/${post.author}` }, `@${post.author}`),
      el("span", { class: "muted" }, timeAgo(post.created_at))),
    el("div", { class: "post-body" }, post.content),
    el("div", { class: "post-actions" }, likeBtn, commentBtn,
      state.me && state.me.username === post.author
        ? el("button", { class: "link", onclick: async (e) => {
            if (!confirm("Delete this post?")) return;
            await guard(async () => {
              await api(`/api/posts/${post.id}/delete`, { method: "POST" });
              card.remove(); onDeleted && onDeleted();
            }, e.currentTarget);
          } }, "Delete")
        : null),
    commentsBox);
  return card;
}

/* Paginated list with loading / empty / error / retry states. */
function feedList(query) {
  const list = el("div");
  const footer = el("div");
  let page = 1;
  async function load() {
    footer.replaceChildren(statusBox("Loading…"));
    try {
      const data = await api(`/api/feed?${query}&page=${page}`);
      data.posts.forEach((p) => list.append(postCard(p)));
      footer.replaceChildren();
      if (!list.children.length) footer.append(statusBox("Nothing here yet."));
      if (data.has_next) {
        footer.append(el("div", { class: "status" }, el("button", { onclick: () => { page += 1; load(); } }, "Load more")));
      }
    } catch (e) {
      footer.replaceChildren(statusBox(e.message, load));
    }
  }
  load();
  return { root: el("div", {}, list, footer), list, footer };
}

/* ---------- pages ---------- */
function showHome() {
  app.replaceChildren();
  if (!state.me) {
    app.append(el("div", { class: "auth-grid" },
      authForm("Log in", "login", "Log in"),
      authForm("Create account", "register", "Sign up")));
  } else {
    const holder = el("div");
    const mount = () => {
      const f = feedList(`scope=${state.scope}`);
      holder.replaceChildren(f.root);
      return f;
    };
    let current;
    const tabs = el("div", { class: "tabs" });
    for (const [scope, label] of [["all", "Everyone"], ["following", "Following"]]) {
      tabs.append(el("button", { class: state.scope === scope ? "active" : "", onclick: () => {
        state.scope = scope;
        [...tabs.children].forEach((b) => b.classList.toggle("active", b.textContent === label));
        current = mount();
      } }, label));
    }
    app.append(composeBox((post) => {
      if (!current.list.isConnected) current = mount();
      current.footer.querySelector(".status")?.remove();
      current.list.prepend(postCard(post));
    }), tabs, holder);
    current = mount();
    return;
  }
  app.append(el("h3", { style: "margin-top:20px" }, "Latest posts"), feedList("scope=all").root);
}

async function showProfile(username) {
  app.replaceChildren(statusBox("Loading profile…"));
  let p;
  try {
    p = (await api(`/api/users/${encodeURIComponent(username)}`)).profile;
  } catch (e) {
    app.replaceChildren(statusBox(e.status === 404 ? "That user does not exist." : e.message,
      e.status === 404 ? null : () => showProfile(username)));
    return;
  }
  const followersEl = el("b", {}, p.followers);
  const head = el("div", { class: "card" });
  const bioEl = el("p", {}, p.bio || (p.is_me ? "Add a short bio." : "No bio yet."));
  const action = el("div");

  if (p.is_me) {
    action.append(el("button", { onclick: () => {
      const input = el("textarea", { maxlength: 160, "aria-label": "Bio" }); input.value = p.bio;
      const save = el("button", { class: "primary" }, "Save");
      save.addEventListener("click", async () => {
        await guard(async () => {
          const d = await api("/api/profile", { method: "POST", body: { bio: input.value } });
          p.bio = d.user.bio; state.me = d.user;
          bioEl.textContent = p.bio || "Add a short bio.";
          editor.replaceWith(bioEl);
        }, save);
      });
      const editor = el("div", {}, input, save);
      bioEl.replaceWith(editor);
    } }, "Edit bio"));
  } else if (state.me) {
    const btn = el("button", { class: p.is_following ? "" : "primary" }, p.is_following ? "Unfollow" : "Follow");
    btn.addEventListener("click", () => guard(async () => {
      const d = await api(`/api/users/${encodeURIComponent(p.username)}/follow`, { method: "POST" });
      p.is_following = d.following;
      btn.textContent = d.following ? "Unfollow" : "Follow";
      btn.classList.toggle("primary", !d.following);
      followersEl.textContent = d.followers;
    }, btn));
    action.append(btn);
  }

  head.append(
    el("div", { class: "profile-head" }, el("h2", {}, `@${p.username}`), action),
    bioEl,
    el("div", { class: "stats" },
      el("div", {}, el("b", {}, p.posts), "Posts"),
      el("div", {}, followersEl, "Followers"),
      el("div", {}, el("b", {}, p.following), "Following")));
  app.replaceChildren(head, feedList(`user=${encodeURIComponent(p.username)}`).root);
}

/* ---------- user search (debounced, ignores stale responses) ---------- */
(function setupSearch() {
  const input = $("#search-input"), box = $("#search-results");
  let timer, seq = 0;
  const hide = () => box.classList.add("hidden");
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return hide();
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const { users } = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        box.replaceChildren(...(users.length
          ? users.map((u) => el("li", {}, el("a", { href: `#/u/${u.username}`, onclick: () => { hide(); input.value = ""; } }, `@${u.username}`)))
          : [el("li", { class: "empty" }, "No users found")]));
        box.classList.remove("hidden");
      } catch (e) { hide(); toast(e.message); }
    }, 250);
  });
  $("#search-form").addEventListener("submit", (e) => e.preventDefault());
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) hide(); });
})();

/* ---------- global safety nets ---------- */
window.addEventListener("unhandledrejection", (e) => {
  console.error(e.reason);
  toast("Something went wrong. Please try again.");
  e.preventDefault();
});

/* ---------- boot ---------- */
(async function init() {
  try {
    state.me = (await api("/api/me")).user;
  } catch (e) {
    toast(e.message);
  }
  renderNav();
  route();
})();
