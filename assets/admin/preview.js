// 미리보기. 블로그의 article.css 를 그대로 쓰므로 실제 글과 같은 모양이다
import { Marked, markedFootnote, DOMPurify } from "./vendor.js";
import { unguard } from "./markdown.js";

const marked = new Marked({ gfm: true }).use(markedFootnote());
export function renderPreview(el, body, resolve) {
  const box = document.createElement("div");
  box.append(DOMPurify.sanitize(marked.parse(unguard(body)), { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ["style", "form"] }));
  const count = [];
  const heads = [...box.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => !h.closest(".footnotes"));
  const stack = [];
  for (const h of heads) {
    const l = +h.tagName[1];
    while (stack.length && stack.at(-1) >= l) stack.pop();
    stack.push(l);
    count.length = Math.min(count.length, stack.length);
    count[stack.length - 1] = (count[stack.length - 1] ?? 0) + 1;
    const n = document.createElement("span"); n.className = "num"; n.textContent = count.join(".") + ". ";
    h.prepend(n);
  }
  box.querySelectorAll("img").forEach((i) => { i.src = resolve(i.getAttribute("src") ?? ""); });
  box.querySelectorAll("table").forEach((t) => { const w = document.createElement("div"); w.className = "table-wrap"; t.replaceWith(w); w.append(t); });
  box.querySelectorAll("a[href]").forEach((a) => {
    if (a.getAttribute("href").startsWith("#")) return a.addEventListener("click", (e) => e.preventDefault());
    if (/^https?:/.test(a.getAttribute("href"))) a.classList.add("ext");
    a.target = "_blank"; a.rel = "noopener";
  });
  el.replaceChildren(...box.childNodes);
}