const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// 글쓰기 화면에 로그인한 브라우저에서만 편집·글쓰기 단추를 보인다
try { if (localStorage.getItem("blog.token")) $$(".owner").forEach((e) => (e.hidden = false)); } catch {}

// 오늘 바뀐 글은 날짜 대신 시각으로
const today = new Date().toDateString();
$$("time[data-short]").forEach((t) => {
  const d = new Date(t.dateTime);
  if (d.toDateString() === today) t.textContent = d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
});

// ── 검색 ──
let index;
const loadIndex = () => (index ??= fetch("/index.json").then((r) => r.json()).catch(() => { index = null; return []; }));
const norm = (s) => s.toLowerCase().normalize("NFC");
function find(list, q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list.map((p) => {
    const title = norm(p.title), tags = norm(p.tags.join(" ")), text = norm(p.text);
    let score = 0;
    for (const w of words) {
      const s = (title === w ? 50 : title.startsWith(w) ? 20 : title.includes(w) ? 12 : 0) + (tags.includes(w) ? 6 : 0) + (text.includes(w) ? 1 : 0);
      if (!s) return null;
      score += s;
    }
    return { p, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.p);
}

const form = $(".bar .search");
if (form) {
  const input = $("input", form), box = $(".suggest", form);
  let at = -1;
  const close = () => { box.hidden = true; at = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const mark = () => {
    [...box.children].forEach((li, i) => li.setAttribute("aria-selected", i === at));
    if (at >= 0) input.setAttribute("aria-activedescendant", "s" + at); else input.removeAttribute("aria-activedescendant");
  };
  const show = async () => {
    const q = input.value.trim();
    const hits = q ? find(await loadIndex(), q).slice(0, 8) : [];
    if (q !== input.value.trim()) return;
    box.replaceChildren(...hits.map((p, i) => {
      const li = document.createElement("li"), a = document.createElement("a");
      li.role = "option"; li.id = "s" + i; a.href = p.url; a.textContent = p.title; a.tabIndex = -1;
      li.append(a); return li;
    }));
    at = -1; mark();
    box.hidden = !hits.length; input.setAttribute("aria-expanded", String(!!hits.length));
  };
  // 좁은 화면에서는 돋보기를 눌러야 검색칸이 나온다
  const bar = $(".bar"), opener = $(".search-open");
  const expand = (on) => { bar.classList.toggle("searching", on); if (on) input.focus(); else close(); };
  opener.addEventListener("click", (e) => { const page = $(".search-page input"); e.preventDefault(); if (page) { page.focus(); page.select(); } else expand(true); });
  $(".search-close").addEventListener("click", () => { input.value = ""; expand(false); opener.focus(); });
  box.addEventListener("mousedown", (e) => e.preventDefault()); // 누르는 동안 초점이 빠져 제안이 닫히지 않게
  input.addEventListener("focus", loadIndex, { once: true });
  input.addEventListener("input", show);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const n = box.children.length;
    if (e.key === "Escape") { if (box.hidden && bar.classList.contains("searching")) { expand(false); opener.focus(); } else close(); }
    else if (n && !box.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + n) % n; mark();
    } else if (e.key === "Enter" && at >= 0) { e.preventDefault(); location.href = $("a", box.children[at]).href; }
  });
  form.addEventListener("focusout", (e) => { if (!form.contains(e.relatedTarget)) close(); });
  // 제목과 똑같이 치면 그 글로 바로 간다
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return input.focus();
    const hit = (await loadIndex()).find((p) => norm(p.title) === norm(q));
    location.href = hit ? hit.url : "/search/?q=" + encodeURIComponent(q);
  });
  $("[data-random]", form)?.addEventListener("click", async () => {
    const all = (await loadIndex()).filter((p) => p.url !== decodeURI(location.pathname) && p.url !== location.pathname);
    if (all.length) location.href = all[Math.floor(Math.random() * all.length)].url;
  });
  addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); if (opener.offsetParent) opener.click(); else input.focus(); }
  });
}

const results = $("#results");
if (results) {
  const q = new URLSearchParams(location.search).get("q")?.trim() ?? "";
  $(".search-page input").value = q;
  if (!q) $(".search-page input").focus();
  else loadIndex().then((all) => {
    const hits = find(all, q), words = norm(q).split(/\s+/).filter(Boolean);
    const highlight = (text) => {
      const re = new RegExp("(" + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
      return text.split(re).map((t, i) => { if (i % 2 === 0) return t; const m = document.createElement("mark"); m.textContent = t; return m; });
    };
    const count = document.createElement("p");
    count.textContent = hits.length ? `"${q}" 검색 결과 ${hits.length}개` : `"${q}"에 맞는 글이 없습니다.`;
    const ul = document.createElement("ul"); ul.className = "entries";
    ul.append(...hits.map((p) => {
      const li = document.createElement("li"), a = document.createElement("a"), t = document.createElement("time"), d = document.createElement("p");
      a.className = "entry-title"; a.href = p.url; a.append(...highlight(p.title)); t.textContent = p.date;
      const pos = Math.max(0, Math.min(...words.map((w) => { const i = norm(p.text).indexOf(w); return i < 0 ? Infinity : i; }).concat(p.text.length)) - 40);
      const from = pos >= p.text.length - 40 ? 0 : pos;
      d.append(...highlight((from ? "…" : "") + p.text.slice(from, from + 150).replace(/\s+/g, " ")));
      li.append(a, t, d); return li;
    }));
    results.replaceChildren(count, ul);
  });
}

// ── 문단 접기 ──
const art = $("[data-fold]");
if (art) {
  const level = (e) => (/^H[1-6]$/.test(e.tagName) ? +e.tagName[1] : 0);
  const heads = [...art.children].filter(level);
  const redraw = () => {
    let hideAbove = 0; // 접힌 제목의 단계. 그보다 깊은 것은 숨긴다
    for (const e of art.children) {
      const l = level(e);
      if (e.classList.contains("footnotes")) { e.hidden = false; continue; }
      if (hideAbove && l && l <= hideAbove) hideAbove = 0;
      e.hidden = !!hideAbove;
      if (!hideAbove && l && e.classList.contains("folded")) hideAbove = l;
    }
  };
  const set = (h, open) => { h.classList.toggle("folded", !open); $(".fold", h).setAttribute("aria-expanded", String(open)); redraw(); };
  for (const h of heads) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "fold"; b.setAttribute("aria-expanded", "true"); b.setAttribute("aria-label", "이 문단 접기/펼치기");
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg>';
    h.prepend(b);
    h.addEventListener("click", (e) => { if (!e.target.closest("a") && !getSelection().toString()) set(h, h.classList.contains("folded")); });
  }
  // 목차나 각주로 접힌 곳에 가면 펼친다
  const reveal = () => {
    const t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!t || !art.contains(t)) return;
    let el = t; while (el.parentElement !== art) el = el.parentElement;
    if (!el.hidden && !el.classList.contains("folded")) return;
    let need = level(el) || 7;
    if (level(el)) set(el, true);
    for (let p = el.previousElementSibling; p; p = p.previousElementSibling) if (level(p) && level(p) < need) { need = level(p); set(p, true); }
    t.scrollIntoView();
  };
  addEventListener("hashchange", reveal); reveal();
}

// ── 각주 미리 보기 ──
let pop;
const closePop = () => { pop?.remove(); pop = null; };
$$(".article .footnote-ref").forEach((a) => {
  const open = () => {
    closePop();
    const li = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!li) return;
    pop = document.createElement("div"); pop.className = "note-pop article"; pop.innerHTML = li.innerHTML;
    $$(".footnote-backref", pop).forEach((e) => e.remove());
    document.body.append(pop);
    const r = a.getBoundingClientRect();
    pop.style.left = Math.max(12, Math.min(r.left + scrollX, innerWidth - pop.offsetWidth - 12)) + "px";
    const below = r.bottom + pop.offsetHeight + 8 < innerHeight;
    pop.style.top = scrollY + (below ? r.bottom + 6 : r.top - pop.offsetHeight - 6) + "px";
  };
  a.addEventListener("mouseenter", open); a.addEventListener("focus", open);
  a.addEventListener("mouseleave", () => setTimeout(() => { if (!pop?.matches(":hover")) closePop(); }, 180));
  a.addEventListener("blur", (e) => { if (!pop?.contains(e.relatedTarget)) closePop(); });
  // 터치 화면에서는 글 끝으로 뛰지 않고 그 자리에서 보여 준다
  a.addEventListener("click", (e) => { if (matchMedia("(hover: none)").matches) { e.preventDefault(); open(); } });
});
addEventListener("keydown", (e) => e.key === "Escape" && closePop());
document.addEventListener("click", (e) => { if (pop && !pop.contains(e.target) && !e.target.closest(".footnote-ref")) closePop(); });

// ── 대문의 곡 ──
// 누르기 전에는 YouTube에서 아무것도 불러오지 않는다
$(".track")?.addEventListener("click", (e) => {
  const b = e.currentTarget, f = document.createElement("iframe");
  f.className = "track-player"; f.title = b.getAttribute("aria-label");
  f.allow = "autoplay; encrypted-media"; f.referrerPolicy = "strict-origin-when-cross-origin";
  f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1&rel=0&playsinline=1`;
  b.replaceWith(f);
});

// ── 코드 복사 ──
$$(".article pre").forEach((pre) => {
  const box = document.createElement("div"); // 코드를 옆으로 밀어도 단추는 제자리에 있게 감싼다
  box.className = "code"; pre.before(box); box.append(pre);
  const b = document.createElement("button");
  b.type = "button"; b.className = "copy"; b.textContent = "복사";
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("code", pre)?.textContent ?? pre.textContent); b.textContent = "복사됨"; } catch { b.textContent = "복사 실패"; }
    setTimeout(() => (b.textContent = "복사"), 1500);
  });
  box.append(b);
});