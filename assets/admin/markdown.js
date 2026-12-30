// 마크다운 <-> 블록 문서
import { Fragment, MarkdownIt, MarkdownParser, MarkdownSerializer } from "./vendor.js";

// Hugo 는 코드 속의 {{< … >}} 도 명령으로 읽고, 모르는 명령이면 사이트 전체 빌드가 멈춘다.
// 글자로 쓴 것은 Hugo 가 정한 {{</* … */>}} 꼴로 저장하고, 읽을 때 되돌린다. 짝이 없으면 폭 없는 공백으로 끊는다
const ZW = "\u200b";
const guard = (t) => t.replace(/\{\{<([\s\S]*?)>\}\}|\{\{%([\s\S]*?)%\}\}/g, (m, a, b) => (/\{\{[<%]/.test(a ?? b) ? m : a != null ? `{{</*${a}*/>}}` : `{{%/*${b}*/%}}`)).replace(/\{\{(?=[<%](?!\/\*))/g, "{{" + ZW);
export const unguard = (t) => t.replace(/\{\{<\/\*([\s\S]*?)\*\/>\}\}/g, "{{<$1>}}").replace(/\{\{%\/\*([\s\S]*?)\*\/%\}\}/g, "{{%$1%}}").replaceAll("{{" + ZW, "{{");

// ── 읽기 ──
const it = new MarkdownIt("default", { html: true, linkify: false, typographer: false });
const lineOf = (s, n) => s.src.slice(s.bMarks[n] + s.tShift[n], s.eMarks[n]);
const unescapeHtml = (s) => s.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#123;/g, "{").replace(/&amp;/g, "&");

// 토글: <details><summary>제목</summary> … </details>
it.block.ruler.before("html_block", "details", (s, start, end, silent) => {
  if (s.sCount[start] - s.blkIndent >= 4) return false;
  const m = /^<details(\s+open(?:="[^"]*")?)?\s*>\s*(.*)$/i.exec(lineOf(s, start));
  if (!m) return false;
  let rest = m[2].trim(), n = start + 1;
  if (!rest && n < end) rest = lineOf(s, n++).trim();
  const sum = /^<summary>(.*)<\/summary>$/i.exec(rest);
  if (!sum) return false;
  let depth = 1, close = n;
  for (; close < end; close++) {
    const t = lineOf(s, close).trim();
    if (t && s.sCount[close] < s.blkIndent) return false;
    if (/^<details\b/i.test(t)) depth++;
    else if (/^<\/details>$/i.test(t) && !--depth) break;
  }
  if (depth) return false;
  if (silent) return true;
  const max = s.lineMax, parent = s.parentType;
  s.push("details_open", "details", 1).meta = { open: !!m[1] };
  s.push("summary_open", "summary", 1);
  const text = s.push("inline", "", 0);
  text.content = unescapeHtml(sum[1]).trim().replace(/[!-/:-@[-`{-~]/g, "\\$&"); text.children = []; text.map = [start, n];
  s.push("summary_close", "summary", -1);
  s.push("dcontent_open", "div", 1);
  s.lineMax = close; s.parentType = "root";
  s.md.block.tokenize(s, n, close);
  s.lineMax = max; s.parentType = parent;
  s.push("dcontent_close", "div", -1); s.push("details_close", "details", -1);
  s.line = close + 1;
  return true;
}, { alt: ["paragraph", "blockquote", "list"] });

// Hugo 숏코드 한 줄은 그대로 둔다
it.block.ruler.before("paragraph", "shortcode", (s, start, _end, silent) => {
  const t = lineOf(s, start).trim();
  if (!/^\{\{[<%].*[%>]\}\}$/.test(t)) return false;
  if (!silent) { s.push("raw_block", "", 0).content = t; s.line = start + 1; }
  return true;
}, { alt: ["paragraph"] });

// 각주 내용: [^1]: …
it.block.ruler.before("reference", "footnote_def", (s, start, end, silent) => {
  if (s.sCount[start] - s.blkIndent >= 4) return false;
  const m = /^\[\^([^\]\s]+)\]:/.exec(lineOf(s, start));
  if (!m) return false;
  if (silent) return true;
  const keep = [s.bMarks[start], s.tShift[start], s.sCount[start], s.parentType];
  let pos = s.bMarks[start] + s.tShift[start] + m[0].length;
  const from = pos;
  while (pos < s.eMarks[start] && /[ \t]/.test(s.src[pos])) pos++;
  s.push("footnote_def_open", "div", 1).meta = { label: m[1] };
  s.bMarks[start] = from; s.tShift[start] = pos - from; s.blkIndent += 4; s.sCount[start] = s.blkIndent; s.parentType = "footnote";
  s.md.block.tokenize(s, start, end);
  s.blkIndent -= 4;
  [s.bMarks[start], s.tShift[start], s.sCount[start], s.parentType] = keep;
  s.push("footnote_def_close", "div", -1);
  return true;
}, { alt: ["paragraph"] });
it.inline.ruler.before("link", "footnote_ref", (s, silent) => {
  const m = /^\[\^([^\]\s]+)\]/.exec(s.src.slice(s.pos, s.pos + 80));
  if (!m) return false;
  if (!silent) s.push("footnote_ref", "", 0).meta = { label: m[1] };
  s.pos += m[0].length;
  return true;
});
it.inline.ruler.before("text", "shortcode", (s, silent) => {
  const m = s.src[s.pos] === "{" && /^\{\{[<%][\s\S]*?[%>]\}\}/.exec(s.src.slice(s.pos));
  if (!m) return false;
  if (!silent) s.push("raw_inline", "", 0).content = m[0];
  s.pos += m[0].length;
  return true;
});

const HTML_MARK = { u: "u", strong: "strong", b: "strong", em: "em", i: "em", s: "s", del: "s", strike: "s" };
function fixInline(kids) {
  const open = [];
  kids.forEach((t, i) => {
    if (t.type === "code_inline") t.content = unguard(t.content);
    if (t.type !== "html_inline") return;
    if (/^<br\s*\/?>$/i.test(t.content)) { t.type = "hardbreak"; return; }
    t.type = "raw_inline";
    const m = /^<(\/?)([a-z]+)\s*>$/i.exec(t.content), name = m && HTML_MARK[m[2].toLowerCase()];
    if (!name) return;
    if (!m[1]) open.push([m[2].toLowerCase(), i]);
    else if (open.at(-1)?.[0] === m[2].toLowerCase()) { // 짝이 맞는 것만 서식으로 본다
      const [, at] = open.pop();
      kids[at].type = name + "_open"; t.type = name + "_close";
    }
  });
}
const attr = (tag, name) => { const m = new RegExp(`\\s${name}=("([^"]*)"|'([^']*)')`, "i").exec(tag); return m ? unescapeHtml(m[2] ?? m[3]) : ""; };
it.core.ruler.after("inline", "blocks", (s) => {
  const T = s.tokens, out = [];
  // 할 일 목록
  T.forEach((t, i) => {
    if (t.type !== "bullet_list_open") return;
    const items = [];
    let end = i + 1;
    for (; !(T[end].type === "bullet_list_close" && T[end].level === t.level); end++) if (T[end].level === t.level + 1 && /^list_item_/.test(T[end].type)) items.push(end);
    const todo = (at) => T[at + 1]?.type === "paragraph_open" && T[at + 2].children[0]?.type === "text" && /^\[([ xX])\](?:\s+|$)/.exec(T[at + 2].children[0].content);
    if (!items.some((at) => T[at].type === "list_item_open" && todo(at))) return;
    t.type = "task_list_open"; T[end].type = "task_list_close";
    for (const at of items) {
      if (T[at].type === "list_item_close") { T[at].type = "task_item_close"; continue; }
      const m = todo(at);
      T[at].type = "task_item_open"; T[at].meta = { checked: !!m && m[1] !== " " };
      if (m) T[at + 2].children[0].content = T[at + 2].children[0].content.slice(m[0].length);
    }
  });
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.type === "inline") fixInline(t.children);
    if (t.type === "fence" || t.type === "code_block") t.content = unguard(t.content);
    if (t.type === "th_open" || t.type === "td_open") { t.meta = { align: /text-align:(\w+)/.exec(t.attrGet("style") ?? "")?.[1] ?? null }; out.push(t, new s.Token("paragraph_open", "p", 1)); continue; }
    if (t.type === "th_close" || t.type === "td_close") { out.push(new s.Token("paragraph_close", "p", -1), t); continue; }
    if (t.type === "paragraph_open" && T[i + 1].children.length === 1 && T[i + 1].children[0].type === "image") { // 그림만 있는 문단
      const b = new s.Token("image_block", "", 0), im = T[i + 1].children[0];
      b.meta = { src: im.attrGet("src"), alt: im.content, title: im.attrGet("title") || null, caption: "" };
      out.push(b); i += 2; continue;
    }
    if (t.type === "html_block") {
      const h = t.content.trim();
      if (/^<br\s*\/?>$/i.test(h)) { out.push(new s.Token("paragraph_open", "p", 1), new s.Token("paragraph_close", "p", -1)); continue; } // 빈 줄
      const f = /^<figure>\s*(<img\s[^>]*>)\s*(?:<figcaption>([\s\S]*?)<\/figcaption>)?\s*<\/figure>$/i.exec(h);
      if (f && !/<(?!br)/i.test(f[2] ?? "")) { t.type = "image_block"; t.meta = { src: attr(f[1], "src"), alt: attr(f[1], "alt"), title: attr(f[1], "title") || null, caption: unescapeHtml(f[2] ?? "").trim() }; }
      else { t.type = "raw_block"; t.content = t.content.replace(/\n+$/, ""); }
    }
    out.push(t);
  }
  s.tokens = out;
});

const meta = (t) => t.meta;
export const makeParser = (schema) => {
  const p = new MarkdownParser(schema, it, {
    paragraph: { block: "paragraph" }, blockquote: { block: "blockquote" }, heading: { block: "heading", getAttrs: (t) => ({ level: +t.tag[1] }) },
    bullet_list: { block: "bulletList" }, ordered_list: { block: "orderedList", getAttrs: (t) => ({ start: +(t.attrGet("start") ?? 1) }) }, list_item: { block: "listItem" },
    task_list: { block: "taskList" }, task_item: { block: "taskItem", getAttrs: meta },
    code_block: { block: "codeBlock", noCloseToken: true }, fence: { block: "codeBlock", noCloseToken: true, getAttrs: (t) => ({ language: t.info.trim() || null }) },
    hr: { node: "horizontalRule" }, hardbreak: { node: "hardBreak" }, image: { node: "inlineImage", getAttrs: (t) => ({ src: t.attrGet("src"), alt: t.content, title: t.attrGet("title") || null }) },
    image_block: { node: "imageBlock", getAttrs: meta }, raw_block: { block: "rawBlock", noCloseToken: true }, raw_inline: { node: "rawInline", getAttrs: (t) => ({ text: t.content }) },
    footnote_ref: { node: "footnoteRef", getAttrs: meta }, footnote_def: { block: "footnoteDef", getAttrs: meta },
    details: { block: "details", getAttrs: (t) => ({ keepOpen: t.meta.open }) }, summary: { block: "detailsSummary" }, dcontent: { block: "detailsContent" },
    table: { block: "table" }, thead: { ignore: true }, tbody: { ignore: true }, tr: { block: "tableRow" }, th: { block: "tableHeader", getAttrs: meta }, td: { block: "tableCell", getAttrs: meta },
    em: { mark: "italic" }, strong: { mark: "bold" }, s: { mark: "strike" }, u: { mark: "underline" }, code_inline: { mark: "code", noCloseToken: true },
    link: { mark: "link", getAttrs: (t) => ({ href: t.attrGet("href"), title: t.attrGet("title") || null }) },
  });
  return (text) => p.parse(text);
};

// ── 쓰기 ──
const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\{(?=\{(%|$))/g, "&#123;");
const PUNCT = /[\p{P}\p{S}]/u, WORD = /[^\s\p{P}\p{S}]/u;
// **"인용"**은 처럼 기호 옆에 글자가 바로 붙으면 마크다운 별표가 안 먹는다.
// 먼저 별표로 써 보고, 다시 읽었을 때 달라지면 그런 자리만, 그래도 다르면 문단 전체를 <strong> 같은 태그로 쓴다
function starsFail(mark, parent, a) {
  let b = a;
  while (b < parent.childCount && mark.isInSet(parent.child(b).marks)) b++;
  const text = (n) => (n.isText ? n.text : "!"), wrapped = (n) => !n.isText || n.marks.some((m) => !["bold", "italic"].includes(m.type.name));
  const first = parent.child(a), last = parent.child(b - 1);
  const before = a > 0 ? text(parent.child(a - 1)).at(-1) : " ", after = b < parent.childCount ? text(parent.child(b))[0] : " ";
  return ((wrapped(first) || PUNCT.test(text(first)[0])) && WORD.test(before)) || ((wrapped(last) || PUNCT.test(text(last).at(-1))) && WORD.test(after));
}
let level = 0, probing = false;
const levels = new WeakMap(), parsers = new WeakMap();
const flat = (node) => {
  const out = [];
  node.descendants((n) => { if (!n.isInline) return; const m = n.marks.map((x) => x.type.name).sort().join(); if (n.isText) for (const c of n.text) { if (/\S/.test(c)) out.push(c + m); else if (out.length && out.at(-1) !== " ") out.push(" "); } else out.push(n.type.name + m); });
  if (out.at(-1) === " ") out.pop();
  return out.join("\n");
};
const isCode = (n) => n.isText && n.marks.some((m) => m.type.name === "code");
function inline(s, source, fromStart = true) {
  let node = source, kids = [];
  node.forEach((n) => kids.push(isCode(n) && n.text.includes("{{") ? n.type.schema.text(guard(n.text), n.marks) : n));
  if (kids.some((n, i) => n !== source.child(i))) node = source.copy(Fragment.from(kids));
  // 태그로 쓸 때는 라이브러리가 별표용으로 띄어쓰기를 옮기거나 끼워 넣지 않게 한다
  s.marker = function (text, opening, star) { Object.getPrototypeOf(this).marker.call(this, text, opening, star && text[0] !== "<"); };
  if (probing || !["bold", "italic", "strike"].some((m) => node.rangeHasMark(0, node.content.size, node.type.schema.marks[m]))) return s.renderInline(node, fromStart);
  if (!levels.has(node)) {
    const { schema } = node.type, want = flat(source);
    if (!parsers.has(schema)) parsers.set(schema, makeParser(schema));
    probing = true;
    try { for (level = 0; level < 2; level++) if (flat(parsers.get(schema)(serializer.serialize(schema.node("doc", null, [schema.node("paragraph", null, source.content)]), { tightLists: true }))) === want) break; }
    finally { probing = false; levels.set(node, level); }
  }
  level = levels.get(node);
  s.renderInline(node, fromStart);
  level = 0;
}
// 취소선 안이나 바로 옆에 ~ 가 있으면 Hugo 가 다르게 읽는다
const hasTilde = (mark, parent, a) => {
  let b = a;
  while (b < parent.childCount && mark.isInSet(parent.child(b).marks)) b++;
  for (let i = Math.max(0, a - 1); i <= b && i < parent.childCount; i++) if (parent.child(i).text?.includes("~")) return true;
  return false;
};
const emph = (stars, tag) => ({
  open(s, m, p, i) { const t = level === 2 || (level === 1 && starsFail(m, p, i)) || (stars === "~~" && hasTilde(m, p, i)); (s.asTag ??= {})[tag] = t; return t ? `<${tag}>` : stars; },
  close: (s) => (s.asTag[tag] ? `</${tag}>` : stars), mixable: true, expelEnclosingWhitespace: true,
});
const ticks = (node, side) => {
  const len = Math.max(0, ...(node.text.match(/`+/g) ?? []).map((x) => x.length));
  return len ? (side < 0 ? "`".repeat(len + 1) + " " : " " + "`".repeat(len + 1)) : "`";
};
const plainUrl = (link, parent, i) => {
  const c = parent.child(i);
  return !link.attrs.title && /^https?:\/\/[^\s<>]+$/.test(link.attrs.href) && c.isText && c.text === link.attrs.href && c.marks.length === 1 && !(i + 1 < parent.childCount && link.isInSet(parent.child(i + 1).marks));
};
const target = (s) => (/[\s()<>]/.test(s) ? `<${s.replace(/[<>]/g, encodeURIComponent)}>` : s);
const quoted = (t) => (t ? ` "${t.replace(/"/g, '\\"')}"` : "");
let inCell = false;
// 글 바로 아래가 아니면 한 줄 띄운다. 토글 태그에 목록이 붙으면 목록으로 읽히지 않는다.
// 다른 목록이 바로 이어지면 기호를 바꿔 쓴다. 같은 기호면 마크다운이 한 목록으로 합쳐 버린다
const nth = (s, parent, i, re) => { let n = 0; if (parent.type?.name === "detailsContent" || (i > 0 && parent.child(i - 1).type.name !== "paragraph")) s.flushClose(); while (i > 0 && re.test(parent.child(i - 1).type.name)) { n++; i--; } return n % 2; };

const serializer = new MarkdownSerializer({
  paragraph(s, node, parent, i) {
    if (node.childCount) { inline(s, node); s.closeBlock(node); }
    else if (i > 0 && i < parent.childCount - 1 && /^(doc|blockquote|detailsContent)$/.test(parent.type?.name ?? "")) { s.write("<br>"); s.closeBlock(node); } // 일부러 띄운 빈 줄
  },
  heading(s, node) { s.write("#".repeat(node.attrs.level) + " "); inline(s, node, false); if (!s.inlineContext && / #+$/.test(s.out)) s.out = s.out.replace(/(#+)$/, "\\$1"); s.closeBlock(node); },
  blockquote(s, node) { s.wrapBlock("> ", null, node, () => s.renderContent(node)); },
  bulletList(s, node, parent, k) { const m = nth(s, parent, k, /^(bullet|task)List$/) ? "* " : "- "; s.renderList(node, "  ", () => m); },
  orderedList(s, node, parent, k) { const dot = nth(s, parent, k, /^orderedList$/) ? ")" : ".", from = node.attrs.start ?? 1, w = String(from + node.childCount - 1).length; s.renderList(node, " ".repeat(w + 2), (i) => `${from + i}${dot} `.padEnd(w + 2)); },
  taskList(s, node, parent, k) { const m = nth(s, parent, k, /^(bullet|task)List$/) ? "*" : "-"; s.renderList(node, "  ", (i) => `${m} [${node.child(i).attrs.checked ? "x" : " "}] `); },
  listItem(s, node) { s.renderContent(node); }, taskItem(s, node) { s.renderContent(node); },
  codeBlock(s, node) {
    const fence = "`".repeat(Math.max(3, ...(node.textContent.match(/`{3,}/g) ?? []).map((x) => x.length + 1)));
    s.write(`${fence}${node.attrs.language ?? ""}\n`); s.text(guard(node.textContent), false); s.write("\n"); s.write(fence); s.closeBlock(node);
  },
  horizontalRule(s, node) { s.write("---"); s.closeBlock(node); },
  hardBreak(s, node, parent, i) { for (let k = i + 1; k < parent.childCount; k++) if (parent.child(k).type !== node.type) { s.write(inCell ? "<br>" : "\\\n"); return; } },
  text(s, node) {
    if (s.inAutolink) return s.text(node.text, false);
    const t = s.inlineContext?.text ?? "", head = (s.inlineContext?.start && !t) || t.endsWith("\n");
    let out = s.esc(node.text, head);
    if (head) out = out.trimStart().replace(/^(\d+)([.)])(?=\s|$)/, "$1\\$2").replace(inCell ? /^(?=[=+]|#{1,6}(\s|$))/ : /^(?=[=|+]|#{1,6}(\s|$))/, "\\"); // 표 안의 | 는 table() 이 막는다
    s.text(out.replace(/\{\{(?=%|$)/g, "{\\{"), false);
  },
  imageBlock(s, node) {
    const a = node.attrs;
    if (a.caption) s.write(`<figure><img src="${escapeHtml(a.src)}" alt="${escapeHtml(a.alt ?? "")}"${a.title ? ` title="${escapeHtml(a.title)}"` : ""}><figcaption>${escapeHtml(a.caption)}</figcaption></figure>`);
    else s.write(`![${s.esc(a.alt ?? "")}](${target(a.src)}${quoted(a.title)})`);
    s.closeBlock(node);
  },
  inlineImage(s, { attrs: a }) { s.write(`![${s.esc(a.alt ?? "")}](${target(a.src)}${quoted(a.title)})`); },
  rawBlock(s, node) { s.text(node.textContent, false); s.closeBlock(node); },
  rawInline(s, node) { s.write(node.attrs.text); },
  footnoteRef(s, node) { s.write(`[^${node.attrs.label}]`); },
  footnoteDef(s, node) { s.wrapBlock("    ", `[^${node.attrs.label}]: `, node, () => s.renderContent(node)); },
  details(s, node) {
    s.write(`<details${node.attrs.keepOpen ? " open" : ""}><summary>${escapeHtml(node.child(0).textContent)}</summary>`); s.closeBlock(node);
    s.renderContent(node.child(1)); s.closeBlock(node);
    s.write("</details>"); s.closeBlock(node);
  },
  table(s, node) {
    const cols = Math.max(...Array.from({ length: node.childCount }, (_, i) => node.child(i).childCount));
    node.forEach((row, _o, r) => {
      const cells = [];
      inCell = true;
      try { row.forEach((c) => cells.push(serializer.serialize(c, { tightLists: true }).trim().replace(/\n+/g, "<br>").replace(/\|/g, "\\|"))); } finally { inCell = false; }
      while (cells.length < cols) cells.push("");
      s.write(`| ${cells.join(" | ")} |`); s.ensureNewLine();
      if (!r) { const line = []; row.forEach((c) => line.push({ left: ":---", center: ":---:", right: "---:" }[c.attrs.align] ?? "---")); while (line.length < cols) line.push("---"); s.write(`| ${line.join(" | ")} |`); s.ensureNewLine(); }
    });
    s.closeBlock(node);
  },
}, {
  bold: emph("**", "strong"), italic: emph("*", "em"), strike: emph("~~", "del"), underline: { open: "<u>", close: "</u>", mixable: true },
  link: {
    open(s, m, p, i) { s.inAutolink = plainUrl(m, p, i); return s.inAutolink ? "<" : "["; },
    close(s, m) { const auto = s.inAutolink; s.inAutolink = undefined; return auto ? ">" : `](${target(m.attrs.href)}${quoted(m.attrs.title)})`; }, mixable: true,
  },
  code: { open: (_s, _m, p, i) => ticks(p.child(i), -1), close: (_s, _m, p, i) => ticks(p.child(i - 1), 1), escape: false },
}, { hardBreakNodeName: "hardBreak", escapeExtraCharacters: /<|&(?=#?\w+;)/g });

export const toMarkdown = (content) => serializer.serialize(content, { tightLists: true }).trim();