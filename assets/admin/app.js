// 글쓰기 화면: 로그인 → 글 목록 → 편집 → 발행
import { setRepo, getToken, setToken, checkToken, listPosts, readPost, commit } from "./github.js";
import { emptyPost, parse, serialize, slugify, slugOf, kst, parseDate } from "./post.js";
import { getDraft, allDrafts, putDraft, dropDraft } from "./drafts.js";
import { prepareImage, publicPath } from "./images.js";
import { renderPreview } from "./preview.js";
import { createEditor } from "./editor.js";
import { createRich } from "./rich.js";

const app = document.getElementById("app");
const REPO = app.dataset.repo;
const BRAND = app.dataset.brand;
const SITE = "kimseongmo.com"; // 글 주소를 보여 줄 때 쓴다
setRepo(REPO);

// ── 작은 도구 ──
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const ICONS = {
  back: '<path d="m14 5-7 7 7 7"/>', quote: '<path d="M5 5v14M10 8h9M10 12h9M10 16h6"/>', ul: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  ol: '<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 14.5c2.5-1.500 3 .5 0 4h3"/>', code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>', link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.700"/><path d="m4 18 5-4 3 2 4-4 5 5"/>', table: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M10 5v14"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', open: '<path d="M14 4h6v6M20 4 11 13M18 14v6H4V6h6"/>',
  task: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', md: '<path d="M3 6h18v12H3z"/><path d="M6.500 15V9l2.500 3 2.500-3v6M16.500 9v5.500m-2.200-2 2.200 2.300 2.200-2.300"/>',
  undo: '<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 5 5 5-5 5"/><path d="M20 10H10a6 6 0 0 0 0 12h3"/>',
  indent: '<path d="M4 5h16M11 12h9M4 19h16M4 9l3 3-3 3"/>', outdent: '<path d="M4 5h16M11 12h9M4 19h16M7 9l-3 3 3 3"/>', more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (n) => { const s = h("span", { class: "i" }); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`; return s; };
const touch = matchMedia("(hover: none)"); // 손가락으로 쓰는 화면
const clock = (d = new Date()) => d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const day = (s) => (s ? kst(parseDate(s)).slice(0, 10) : "");

let toastTimer;
function toast(msg, { link, bad, stay } = {}) {
  document.querySelector(".toast")?.remove();
  clearTimeout(toastTimer);
  const t = h("div", { class: "toast" + (bad ? " bad" : ""), role: bad ? "alert" : "status" }, h("span", {}, msg), link && h("a", { href: link[1], target: "_blank", rel: "noopener" }, link[0]),
    h("button", { type: "button", "aria-label": "알림 닫기", onclick: () => t.remove() }, "×"));
  (document.querySelector("dialog[open]") ?? document.body).append(t);
  if (!stay) toastTimer = setTimeout(() => t.remove(), bad ? 9000 : 4000);
}
function ask(title, text, yes) {
  return new Promise((ok) => {
    const d = h("dialog", { class: "ask", "aria-label": title, onclose: () => { ok(d.returnValue === "yes"); d.remove(); } }, h("h2", {}, title), h("p", {}, text),
      h("div", { class: "row-end" }, h("button", { type: "button", class: "btn", onclick: () => d.close() }, "취소"), h("button", { type: "button", class: "btn danger", onclick: () => d.close("yes") }, yes)));
    document.body.append(d); d.showModal();
  });
}
const failed = (e) => { if (e.status === 401) { setToken(null); leave?.(); leave = null; login(e.message); } else { console.error(e); toast(e.message || "알 수 없는 오류가 났습니다.", { bad: true }); } };

// ── 로그인 ──
function login(message) {
  document.title = `로그인 - ${BRAND}`;
  const err = h("p", { class: "err", role: "alert" }, message ?? "");
  const input = h("input", { type: "password", name: "token", autocomplete: "current-password", placeholder: "github_pat_…", required: true, "aria-label": "GitHub 토큰", spellcheck: "false" });
  const go = h("button", { class: "btn main" }, "로그인");
  app.replaceChildren(h("main", { class: "login" },
    h("a", { class: "brand", href: "/" }, BRAND), h("h1", {}, "글쓰기"),
    h("form", { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ""; go.disabled = true; go.textContent = "확인하는 중…";
      try { const t = input.value.trim(); await checkToken(t); setToken(t); route(); }
      catch (x) { err.textContent = x.message; go.disabled = false; go.textContent = "로그인"; input.select(); }
    } }, h("label", {}, "GitHub 토큰", input), err, go),
    h("details", { open: !message }, h("summary", {}, "토큰이 없다면"), h("ol", {},
      h("li", {}, h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener" }, "GitHub 토큰 만들기"), "를 엽니다."),
      h("li", {}, "Repository access에서 Only select repositories를 누르고 ", h("b", {}, REPO.split("/")[1]), "을 고릅니다."),
      h("li", {}, "Permissions에서 Contents를 ", h("b", {}, "Read and write"), "로 바꿉니다."),
      h("li", {}, "만들어진 토큰을 위 칸에 붙여넣습니다. 이 브라우저에만 저장되고, 다음부터는 묻지 않습니다."))),
  ));
  input.focus();
}

// ── 글 목록 ──
async function list() {
  document.title = `내 글 - ${BRAND}`;
  const body = h("div", { class: "posts", "aria-busy": "true" }, h("p", { class: "note" }, "불러오는 중…"));
  const q = h("input", { type: "search", placeholder: "제목이나 분류로 찾기", "aria-label": "내 글에서 찾기", oninput: () => draw() });
  app.replaceChildren(
    h("header", { class: "top" }, h("a", { class: "brand", href: "/" }, BRAND), h("div", { class: "top-end" },
      h("button", { type: "button", class: "ghost", onclick: async () => { if (await ask("로그아웃할까요?", "이 브라우저에서 토큰을 지웁니다. 쓰던 글은 지워지지 않습니다.", "로그아웃")) { setToken(null); route(); } } }, "로그아웃"))),
    h("main", { class: "list" }, h("div", { class: "list-head" }, h("h1", {}, "내 글"), h("a", { class: "btn main", href: "#/new" }, icon("plus"), "새 글")), q, body));
  let posts = [], drafts = [], problem = "";
  const draw = () => {
    const key = q.value.trim().toLowerCase(), hit = (p) => !key || (p.title + " " + p.tags.join(" ")).toLowerCase().includes(key);
    const mine = drafts.filter((d) => !d.path && hit(d.post)).sort((a, b) => b.at - a.at);
    const rows = posts.filter(hit);
    body.replaceChildren(
      ...(problem ? [h("p", { class: "err", role: "alert" }, problem)] : []),
      ...(mine.length ? [h("h2", {}, "쓰는 중"), h("ul", {}, mine.map((d) => row(d.post, `#/draft/${d.key.slice(4)}`, `이 브라우저에만 있음 · ${day(kst(new Date(d.at)))} ${clock(new Date(d.at))}`, null, async () => {
        if (await ask("쓰던 글을 버릴까요?", `"${d.post.title || "제목 없는 글"}"은 아직 올리지 않은 글이라 버리면 되살릴 수 없습니다.`, "버리기")) { await dropDraft(d.key); load(); }
      })))] : []),
      ...(rows.length ? [mine.length ? h("h2", {}, "올린 글") : "", h("ul", {}, rows.map((p) => row(p, `#/edit/${encodeURIComponent(p.path.split("/").pop())}`, day(p.date), p, () => removePost(p).then((done) => done && load()))))] : []),
      ...(!mine.length && !rows.length && !problem ? [h("p", { class: "note" }, key ? "맞는 글이 없습니다." : "아직 글이 없습니다. 새 글을 눌러 첫 글을 써 보세요.")] : []));
  };
  const row = (p, href, when, live, del) => h("li", {},
    h("a", { class: "row", href }, h("span", { class: "row-title" }, p.title || "제목 없는 글"),
      h("span", { class: "row-sub" }, live?.draft && h("span", { class: "tag-draft" }, "초안"), live && drafts.some((d) => d.key === live.path) && h("span", { class: "tag-edit" }, "고치는 중"), when, p.tags.length ? " · " + p.tags.join(", ") : "")),
    live && !live.draft && h("a", { class: "ghost", href: `/posts/${encodeURIComponent(slugOf(live.path))}/`, target: "_blank", "aria-label": `${p.title} 사이트에서 보기`, title: "사이트에서 보기" }, icon("open")),
    h("button", { type: "button", class: "ghost", "aria-label": `${p.title || "제목 없는 글"} 삭제`, title: "삭제", onclick: del }, icon("trash")));
  const load = async () => {
    drafts = await allDrafts().catch(() => []);
    if (posts.length || drafts.length) draw();
    try { posts = (await listPosts()).map((f) => ({ ...parse(f.text), path: f.path, sha: f.sha })).sort((a, b) => (parseDate(b.date) - parseDate(a.date)) || 0); problem = ""; }
    catch (e) { if (e.status === 401) return failed(e); problem = e.message; }
    body.removeAttribute("aria-busy");
    if (body.isConnected) draw();
  };
  load();
}
async function removePost(p) {
  if (!(await ask("글을 삭제할까요?", `"${p.title}"을 사이트에서 내립니다. 지운 글은 GitHub 기록에 남아 있어서 나중에 되살릴 수 있습니다.`, "삭제"))) return false;
  try { await commit({ message: `글 삭제: ${p.title}`, remove: [p.path], expect: { path: p.path, sha: p.sha } }); await dropDraft(p.path).catch(() => {}); toast("삭제했습니다. 1분쯤 뒤 사이트에서 사라집니다."); return true; }
  catch (e) { failed(e); return false; }
}

// ── 편집 ──
let leave; // 화면을 떠날 때 정리할 일
async function edit({ key, path }) {
  app.replaceChildren(h("p", { class: "boot" }, "불러오는 중…"));
  const saved = await getDraft(key).catch(() => null);
  let doc = { key, path: path ?? null, sha: null, post: emptyPost(), images: [] };
  let wasDraft = true, restored = false;
  if (path) {
    let remote;
    try { remote = await readPost(path); }
    catch (e) {
      if (e.status === 401) return failed(e);
      if (!saved) { app.replaceChildren(h("main", { class: "login" }, h("h1", {}, "글을 열 수 없습니다"), h("p", {}, e.status === 404 ? "지워졌거나 주소가 바뀐 글입니다." : e.message), h("a", { class: "btn", href: "#/" }, "내 글로 가기"))); return; }
    }
    if (remote) { doc.sha = remote.sha; doc.post = parse(remote.text); wasDraft = doc.post.draft; }
  }
  if (saved) { restored = !!path; doc = { ...doc, ...saved, path: doc.path }; } // sha도 저장해 둔 것을 쓴다. 그 사이 원본이 바뀌었으면 발행할 때 걸린다
  const { post } = doc;
  document.title = `${post.title || "새 글"} - 글쓰기`;

  const urls = new Map();
  const resolve = (src) => {
    const img = doc.images.find((i) => publicPath(i.path) === src);
    if (img) { if (!urls.has(src)) urls.set(src, URL.createObjectURL(img.blob)); return urls.get(src); }
    // 방금 올린 그림은 배포 전이라 사이트에 없다. GitHub에서 바로 읽는다
    return src.startsWith("/images/") && !src.endsWith(".svg") ? `https://raw.githubusercontent.com/${REPO}/main/static${src}` : src;
  };

  // 자동 저장
  const status = h("span", { class: "status", role: "status" }, restored ? "올리지 않은 수정본을 이어서 씁니다" : "");
  let timer, dirty = false, closed = false;
  const flush = async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    try {
      if (!doc.path && !post.title.trim() && !post.body.trim() && !post.summary.trim() && !post.tags.length) await dropDraft(doc.key);
      else await putDraft({ ...doc, at: Date.now() });
      if (!dirty) status.textContent = `이 브라우저에 저장됨 ${clock()}`;
    } catch { dirty = true; status.textContent = "저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요."; }
  };
  const changed = () => { dirty = true; status.textContent = "저장하는 중…"; clearTimeout(timer); timer = setTimeout(flush, 500); };

  const title = h("textarea", { class: "title", rows: 1, placeholder: "제목", "aria-label": "제목", spellcheck: "false", oninput: () => { post.title = title.value.replace(/\n/g, " "); fit(); changed(); preview(); },
    onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (e.ctrlKey || e.metaKey) publish(); else ed.focus("start"); } } });
  title.value = post.title;
  // 글 목록에서 제목 아래에 나오는 한 줄
  const summary = h("textarea", { class: "summary-in", name: "summary", rows: 1, maxLength: 160, placeholder: "요약 (비워 두면 글 목록에 본문 앞부분이 나옵니다)", "aria-label": "요약", oninput: () => { post.summary = summary.value.replace(/\n/g, " "); fit(); changed(); },
    onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (e.ctrlKey || e.metaKey) publish(); else ed.focus("start"); } } });
  summary.value = post.summary;
  const fit = () => { for (const t of [title, summary]) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; } };

  const chips = h("span", { class: "chips" });
  const drawTags = () => chips.replaceChildren(...post.tags.map((t, i) => h("button", { type: "button", class: "chip", "aria-label": `분류 ${t} 빼기`, title: "빼기", onclick: () => { post.tags.splice(i, 1); drawTags(); changed(); tagIn.focus(); } }, t, h("span", { "aria-hidden": "true" }, "×"))));
  const addTag = () => { for (const t of tagIn.value.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean)) if (!post.tags.includes(t)) { post.tags.push(t); changed(); } tagIn.value = ""; drawTags(); };
  const known = h("datalist", { id: "known-tags" });
  listPosts().then((ps) => known.append(...[...new Set(ps.flatMap((p) => parse(p.text).tags))].sort().map((t) => h("option", { value: t })))).catch(() => {});
  const tagIn = h("input", { class: "tag-in", list: "known-tags", placeholder: "분류를 쓰고 Enter", "aria-label": "분류 추가", autocomplete: "off", onblur: addTag, onkeydown: (e) => {
    if (e.isComposing) return;
    if ((e.key === "Enter" || e.key === ",") && tagIn.value.trim()) { e.preventDefault(); addTag(); }
    else if (e.key === "Enter") { e.preventDefault(); ed.focus(); }
    else if (e.key === "Backspace" && !tagIn.value && post.tags.length) { post.tags.pop(); drawTags(); changed(); }
  } });

  // 그림
  const picker = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: () => { addFiles([...picker.files]); picker.value = ""; } });
  const addFiles = async (files) => {
    for (const f of files) {
      try { const img = await prepareImage(f); if (closed) return; doc.images.push(img); ed.insertImage(publicPath(img.path)); changed(); } catch (e) { toast(e.message, { bad: true }); }
    }
    ed.focus();
  };

  // 미리보기
  const pane = h("div", { class: "article" }), paneTitle = h("h1", {});
  const side = h("section", { class: "preview", "aria-label": "미리보기", tabIndex: 0 }, h("div", { class: "sheet" }, paneTitle, pane));
  let raf;
  const preview = () => { if (side.hidden) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { paneTitle.textContent = post.title || "제목"; renderPreview(pane, post.body, resolve); }); };
  const eye = h("button", { type: "button", class: "ghost wide", onclick: () => setPreview(side.hidden) }, icon("eye"), h("span", {}, "미리보기"));
  const wide = matchMedia("(min-width: 1000px)");
  const setPreview = (on, keep = true) => {
    side.hidden = !on; eye.setAttribute("aria-pressed", String(on)); work.classList.toggle("split", on);
    if (keep && wide.matches) localStorage.setItem("blog.preview", on ? "1" : "0");
    preview(); fit();
  };

  const mdBtn = h("button", { type: "button", class: "ghost wide", title: "저장되는 마크다운 원문 보기", onclick: () => { const s = !work.classList.contains("source"); localStorage.setItem("blog.mode", s ? "source" : "rich"); startEditor(s); ed.focus(); } }, icon("md"), h("span", {}, "마크다운"));
  const count = h("span", { class: "count" });
  const recount = () => { count.textContent = `${post.body.replace(/\s/g, "").length.toLocaleString()}자`; };
  const tool = (name, label, face, key) => h("button", { type: "button", "aria-label": label, title: key ? `${label} (${key})` : label, onmousedown: (e) => e.preventDefault(), onclick: () => { if (name === "image") picker.click(); else if (ed.run(name) === false) toast("링크를 걸 글자를 먼저 고르세요."); } }, face);
  // 단축키와 Tab, 블록 손잡이를 쓸 수 없는 터치 화면에만 보인다
  const extra = (cls, ...kids) => h("span", { class: "touch " + cls }, kids);
  const sep = () => h("span", { class: "sep" });
  const tools = h("div", { class: "tools", role: "toolbar", "aria-label": "서식" },
    extra("", tool("undo", "되돌리기", icon("undo")), tool("redo", "다시 하기", icon("redo"))),
    extra("block-only", tool("menu", "블록 메뉴", icon("more")), tool("outdent", "내어쓰기", icon("outdent")), tool("indent", "들여쓰기", icon("indent")), sep()),
    tool("h1", "제목1", "H1"), tool("h2", "제목2", "H2"), tool("h3", "제목3", "H3"), sep(),
    tool("bold", "굵게", h("b", {}, "B"), "Ctrl+B"), tool("italic", "기울임", h("i", {}, "I"), "Ctrl+I"), tool("strike", "취소선", h("s", {}, "S")), extra("block-only", tool("underline", "밑줄", h("u", {}, "U"))), extra("", tool("code", "코드", h("span", { class: "fn" }, "</>"))), sep(),
    tool("quote", "인용", icon("quote")), tool("ul", "목록", icon("ul")), tool("ol", "번호 목록", icon("ol")), tool("task", "할 일", icon("task")), sep(),
    tool("link", "링크", icon("link"), "Ctrl+K"), tool("image", "그림", icon("image")), tool("codeblock", "코드 블록", icon("code")), tool("table", "표", icon("table")), tool("footnote", "각주", h("span", { class: "fn" }, "[1]")));

  const mount = h("div", { class: "body" });
  const write = h("div", { class: "write" }, h("div", { class: "page" }, title, summary, h("div", { class: "tags" }, chips, tagIn, known), tools, mount, picker));
  const work = h("main", { class: "work" }, write, side);
  app.replaceChildren(h("header", { class: "top" },
    h("a", { class: "ghost wide", href: "#/", "aria-label": "내 글로 돌아가기" }, icon("back"), h("span", {}, "내 글")), status,
    h("div", { class: "top-end" }, count, mdBtn, eye, h("button", { type: "button", class: "btn main", onclick: () => publish() }, "발행"))), work);
  // 기본은 노션처럼 치는 블록 편집기. "마크다운"을 누르면 저장되는 원문을 그대로 고친다
  let ed;
  const startEditor = (source) => {
    ed?.destroy(); mount.replaceChildren();
    const opts = { parent: mount, doc: post.body, resolve, onImage: () => picker.click(), onFiles: addFiles, onPublish: () => publish(),
      onSave: () => { dirty = true; flush().then(() => toast("이 브라우저에 저장했습니다. 사이트에 올리려면 발행을 누르세요.")); },
      onChange: (text) => { post.body = text; changed(); preview(); recount(); } };
    if (!source) {
      try { ed = createRich(opts); }
      catch (e) { console.error(e); mount.replaceChildren(); source = true; toast("이 글은 블록으로 열 수 없어서 마크다운으로 엽니다.", { bad: true }); }
    }
    if (source) ed = createEditor(opts);
    work.classList.toggle("source", source); mdBtn.setAttribute("aria-pressed", String(source));
  };
  startEditor(localStorage.getItem("blog.mode") === "source");
  write.addEventListener("scroll", () => { if (!side.hidden) side.scrollTop = (write.scrollTop / Math.max(1, write.scrollHeight - write.clientHeight)) * (side.scrollHeight - side.clientHeight); }, { passive: true });
  write.addEventListener("mousedown", (e) => { if (e.target === write || e.target.classList.contains("page")) { e.preventDefault(); ed.focus(); } });
  drawTags(); recount(); setPreview(wide.matches && localStorage.getItem("blog.preview") === "1", false);
  if (restored) toast("올리지 않은 수정본을 이어서 엽니다. 버리려면 발행 창에서 되돌릴 수 있습니다.");
  (post.title ? ed : title).focus();

  const onHide = () => document.visibilityState === "hidden" && flush();
  document.addEventListener("visibilitychange", onHide); addEventListener("resize", fit); addEventListener("pagehide", flush);
  // 화면 키보드가 뜨면 남은 높이에 맞춘다. iOS는 키보드가 떠도 페이지 높이를 줄이지 않는다
  const view = window.visualViewport;
  const fitKeyboard = () => { if (!touch.matches || view.scale > 1.01) return; app.style.height = `${view.height}px`; scrollTo(0, 0); };
  view?.addEventListener("resize", fitKeyboard);
  leave = () => { closed = true; view?.removeEventListener("resize", fitKeyboard); app.style.height = ""; flush(); ed.destroy(); urls.forEach((x) => URL.revokeObjectURL(x)); document.removeEventListener("visibilitychange", onHide); removeEventListener("resize", fit); removeEventListener("pagehide", flush); document.querySelectorAll("dialog").forEach((d) => d.remove()); };

  // ── 발행 창 ──
  function publish() {
    if (document.querySelector("dialog[open]")) return;
    addTag();
    if (!post.title.trim()) { toast("제목을 먼저 써 주세요.", { bad: true }); return title.focus(); }
    if (!post.body.trim()) { toast("본문이 비어 있습니다.", { bad: true }); return ed.focus(); }
    const isNew = !doc.path;
    const slug = h("input", { name: "slug", value: isNew ? doc.slug ?? slugify(post.title) : slugOf(doc.path), readOnly: !isNew, autocomplete: "off", spellcheck: "false", oninput: () => { doc.slug = slug.value; showUrl(); changed(); } });
    const url = h("span", { class: "hint" });
    const showUrl = () => { url.textContent = isNew ? `${SITE}/posts/${slugify(slug.value) || "…"}/ · 영어로 짧게 쓰면 깔끔합니다. 발행한 뒤에는 못 바꿉니다.` : "이미 정해진 주소라 바꿀 수 없습니다."; };
    const now = () => kst().slice(0, 16);
    const when = h("input", { type: "datetime-local", name: "date", max: now(), value: wasDraft || !post.date ? now() : kst(parseDate(post.date)).slice(0, 16) });
    const start = when.value;
    const radio = (v, label, sub) => h("label", { class: "pick" }, h("input", { type: "radio", name: "open", value: v, checked: (v === "draft") === (post.draft === true), onchange: () => relabel() }), h("span", {}, h("b", {}, label), h("small", {}, sub)));
    const send = h("button", { class: "btn main" }), err = h("p", { class: "err", role: "alert" });
    const isDraft = () => form.elements.open.value === "draft";
    const relabel = () => { send.textContent = isDraft() ? "초안으로 저장" : isNew || wasDraft ? "발행하기" : "수정한 글 올리기"; };
    const form = h("form", { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = "";
      const name = isNew ? slugify(slug.value) : slugOf(doc.path);
      if (!name) { err.textContent = "주소를 써 주세요."; return slug.focus(); }
      if (when.value > now()) { err.textContent = "날짜가 미래이면 사이트에 나오지 않습니다. 오늘이나 지난 날짜로 바꿔 주세요."; return when.focus(); }
      send.disabled = true; send.textContent = "올리는 중…";
      post.draft = isDraft();
      if (!post.date || when.value !== start || wasDraft) post.date = when.value === start && (wasDraft || !post.date) ? kst() : `${when.value}:00+09:00`;
      const target = doc.path ?? `content/posts/${name}.md`, text = serialize(post);
      const files = doc.images.filter((i) => text.includes(publicPath(i.path)));
      try {
        const done = await commit({ message: `${isNew ? "새 글" : "글 수정"}: ${post.title.trim()}${post.draft ? " (초안)" : ""}`, files: [{ path: target, text }, ...files], expect: { path: target, sha: doc.sha } });
        const old = doc.key, wentDown = !wasDraft && post.draft;
        clearTimeout(timer); dirty = false;
        doc.images = doc.images.filter((i) => !files.includes(i));
        Object.assign(doc, { key: target, path: target, sha: done.sha }); wasDraft = post.draft;
        await dropDraft(old).catch(() => {});
        if (serialize(post) !== text) changed(); else status.textContent = `GitHub에 저장됨 ${clock()}`; // 올리는 사이에 더 썼으면 다시 저장
        if (!closed) history.replaceState(null, "", `#/edit/${encodeURIComponent(target.split("/").pop())}`);
        dialog.close();
        if (post.draft) toast(wentDown ? "초안으로 바꿨습니다. 1분쯤 뒤 사이트에서 내려갑니다." : "초안으로 저장했습니다. 다른 기기에서도 이어서 쓸 수 있습니다.");
        else waitLive(slugOf(target), done.commit);
      } catch (x) {
        if (x.status === 401) return failed(x);
        if (x.conflict && !x.exists) err.replaceChildren(x.message + " 그대로 올리면 그 내용이 사라집니다. ", h("button", { type: "button", class: "linkish", onclick: async () => {
          try { doc.sha = (await readPost(doc.path)).sha; err.textContent = "이제 다시 누르면 지금 화면의 내용으로 덮어씁니다."; changed(); } catch (y) { err.textContent = y.message; }
        } }, "덮어쓸 준비하기"));
        else err.textContent = x.message;
        send.disabled = false; relabel();
      }
    } },
      h("h2", {}, isNew ? "발행 준비" : "글 올리기"),
      h("fieldset", {}, h("legend", {}, "공개 여부"), radio("public", "공개", "누구나 사이트에서 볼 수 있습니다"), radio("draft", "초안", "사이트에는 안 나오지만, 공개 레포라 GitHub에서는 보입니다")),
      h("label", {}, "주소", slug, url), h("label", {}, "날짜", when), err,
      h("div", { class: "row-end" },
        doc.path && h("button", { type: "button", class: "btn left", onclick: async () => {
          if (!(await ask("수정한 내용을 버릴까요?", "마지막으로 올린 내용으로 되돌립니다. 버린 내용은 되살릴 수 없습니다.", "버리기"))) return;
          const k = doc.key; clearTimeout(timer); dirty = false; leave(); leave = null; await dropDraft(k); route();
        } }, "수정 버리기"),
        h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "더 쓰기"), send));
    const dialog = h("dialog", { class: "publish", "aria-label": "발행 설정", onclose: () => dialog.remove() }, form);
    showUrl(); document.body.append(dialog); relabel(); dialog.showModal(); (isNew && !touch.matches ? slug : send).focus({ preventScroll: true }); // 터치 화면에서는 키보드가 창을 가리지 않게
  }
}

// 배포가 끝나 새 내용이 사이트에 나올 때까지 지켜본다. 글 페이지에 마지막 커밋이 적혀 있다
async function waitLive(slug, sha) {
  const url = `/posts/${encodeURIComponent(slug)}/`;
  toast("올렸습니다. 사이트에 나오기를 기다리는 중… (보통 1분)", { stay: true });
  for (let i = 0; i < 48; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const ok = await fetch(`${url}?v=${Date.now()}`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((t) => t.includes(sha)).catch(() => false);
    if (ok) return toast("사이트에 나왔습니다.", { link: ["글 보기", url], stay: true });
  }
  toast("올리기는 끝났는데 사이트 반영이 늦어지고 있습니다.", { link: ["배포 상태 보기", `https://github.com/${REPO}/actions`], bad: true });
}

// ── 화면 전환 ──
function route() {
  leave?.(); leave = null;
  document.querySelectorAll("dialog").forEach((d) => d.remove());
  if (!getToken()) return login();
  const [, page, id] = location.hash.split("/");
  if (page === "new") { const k = crypto.randomUUID(); history.replaceState(null, "", `#/draft/${k}`); return edit({ key: `new:${k}` }); }
  if (page === "draft" && id) return edit({ key: `new:${id}` });
  if (page === "edit" && id) { const path = `content/posts/${decodeURIComponent(id)}`; return edit({ key: path, path }); }
  return list();
}
addEventListener("hashchange", route);

// 예전 글쓰기 화면(Sveltia CMS)에 로그인해 둔 토큰이 있으면 옮겨 쓴다
try {
  const old = JSON.parse(localStorage.getItem("sveltia-cms.user") ?? "null");
  if (old?.token && !getToken()) setToken(old.token);
  localStorage.removeItem("sveltia-cms.user");
} catch {}
route();