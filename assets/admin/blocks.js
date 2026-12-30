// 블록 편집기의 문서 구조. 여기 없는 마크다운은 "원본 그대로" 블록(rawBlock, rawInline)에 담아 잃어버리지 않게 한다
import { Extension, Node, StarterKit, Blockquote, Code, TaskList, TaskItem, Table, TableRow, TableHeader, TableCell, Details, DetailsSummary, DetailsContent, InputRule } from "./vendor.js";

const usable = (src) => !!src && !/^(data|blob|file):/i.test(src);

export const ImageBlock = Node.create({
  name: "imageBlock", group: "block", atom: true, draggable: true, selectable: true,
  addOptions: () => ({ resolve: (s) => s }),
  addAttributes: () => ({ src: { default: "" }, alt: { default: "" }, title: { default: null }, caption: { default: "" } }),
  parseHTML: () => [
    { tag: "figure", getAttrs: (e) => { const i = e.querySelector("img"); return i && usable(i.getAttribute("src")) ? { src: i.getAttribute("src"), alt: i.alt, caption: e.querySelector("figcaption")?.textContent.trim() ?? "" } : false; } },
    { tag: "img[src]", getAttrs: (e) => (usable(e.getAttribute("src")) ? { src: e.getAttribute("src"), alt: e.getAttribute("alt") ?? "" } : false) },
  ],
  renderHTML: ({ node }) => ["img", { src: node.attrs.src, alt: node.attrs.alt }],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("figure"), img = document.createElement("img"), cap = document.createElement("input");
      dom.className = "b-img"; cap.placeholder = "설명 달기"; cap.setAttribute("aria-label", "그림 설명"); cap.spellcheck = false;
      const draw = (n) => { const s = this.options.resolve(n.attrs.src); if (img.getAttribute("src") !== s) img.src = s; img.alt = n.attrs.alt; if (cap.value !== n.attrs.caption) cap.value = n.attrs.caption; dom.classList.toggle("has-cap", !!n.attrs.caption); };
      img.onerror = () => dom.classList.add("broken"); img.onload = () => dom.classList.remove("broken");
      cap.addEventListener("input", () => editor.view.dispatch(editor.state.tr.setNodeAttribute(getPos(), "caption", cap.value)));
      cap.addEventListener("keydown", (e) => { if ((e.key === "Enter" && !e.isComposing) || e.key === "Escape") { e.preventDefault(); const at = getPos() + 1; editor.chain().insertContentAt(at, { type: "paragraph" }).focus(at + 1).run(); } });
      dom.append(img, cap); draw(node);
      return { dom, update: (n) => n.type.name === "imageBlock" && (draw(n), true), stopEvent: (e) => e.target === cap, ignoreMutation: () => true };
    };
  },
});

export const InlineImage = Node.create({
  name: "inlineImage", group: "inline", inline: true, atom: true,
  addOptions: () => ({ resolve: (s) => s }),
  addAttributes: () => ({ src: { default: "" }, alt: { default: "" }, title: { default: null } }),
  renderHTML({ node }) { return ["img", { src: this.options.resolve(node.attrs.src), alt: node.attrs.alt, "data-inline": "" }]; },
  parseHTML: () => [{ tag: "img[data-inline]", priority: 60 }],
});

export const RawBlock = Node.create({
  name: "rawBlock", group: "block", content: "text*", marks: "", code: true, defining: true,
  parseHTML: () => [{ tag: "pre[data-raw]", preserveWhitespace: "full", priority: 60 }],
  renderHTML: () => ["pre", { "data-raw": "", class: "b-raw" }, 0],
});
export const RawInline = Node.create({
  name: "rawInline", group: "inline", inline: true, atom: true,
  addAttributes: () => ({ text: { default: "" } }),
  parseHTML: () => [{ tag: "code[data-raw]", priority: 60, getAttrs: (e) => ({ text: e.textContent }) }],
  renderHTML: ({ node }) => ["code", { "data-raw": "", class: "b-rawin" }, node.attrs.text],
});

export const FootnoteRef = Node.create({
  name: "footnoteRef", group: "inline", inline: true, atom: true,
  addAttributes: () => ({ label: { default: "1" } }),
  parseHTML: () => [{ tag: "sup[data-fn]", getAttrs: (e) => ({ label: e.dataset.fn }) }],
  renderHTML: ({ node }) => ["sup", { "data-fn": node.attrs.label, class: "b-fnref" }, `[${node.attrs.label}]`],
  addInputRules() {
    return [new InputRule({ find: /\[\^([^\]\s^]+)\]$/, handler: ({ state, range, match }) => { state.tr.replaceWith(range.from, range.to, this.type.create({ label: match[1] })); } })];
  },
});
export const FootnoteDef = Node.create({
  name: "footnoteDef", group: "block", content: "block+", defining: true,
  addAttributes: () => ({ label: { default: "1" } }),
  parseHTML: () => [{ tag: "div[data-fndef]", getAttrs: (e) => ({ label: e.dataset.fndef }) }],
  renderHTML: ({ node }) => ["div", { "data-fndef": node.attrs.label, class: "b-fndef" }, 0],
});

// 노션처럼 글자 사이에서도 바로 바뀐다. (이것은**굵게**)
const mark = (find, name) => new InputRule({ find, handler: ({ state, range, match }) => {
  const type = state.schema.marks[name], end = range.from + match[1].length;
  if (state.doc.resolve(range.from).parent.type.spec.code || !state.doc.resolve(range.from).parent.type.allowsMarkType(type)) return null;
  const open = (match[0].length - match[1].length) / 2, tr = state.tr;
  tr.delete(range.from + open + match[1].length, range.to).delete(range.from, range.from + open).addMark(range.from, end, type.create()).removeStoredMark(type);
} });
const NotionMarks = Extension.create({
  name: "notionMarks",
  addInputRules: () => [
    mark(/(?<=^|[^*])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, "bold"), mark(/(?<=^|[^*])\*([^*\s](?:[^*]*[^*\s])?)\*$/, "italic"),
    mark(/(?<=^|[^~])~~([^~\s](?:[^~]*[^~\s])?)~~$/, "strike"), mark(/(?<=^|[^~])~([^~\s](?:[^~]*[^~\s])?)~$/, "strike"),
    mark(/(?<=^|[^`])`([^`]+)`$/, "code"),
  ],
});

const cell = { content: "paragraph+", addAttributes() { return { ...this.parent?.(), align: { default: null, parseHTML: (e) => e.style.textAlign || null, renderHTML: (a) => (a.align ? { style: `text-align:${a.align}` } : {}) } }; } };

export const blocks = ({ resolve = (s) => s } = {}) => [
  StarterKit.configure({
    blockquote: false, code: false, heading: { levels: [1, 2, 3, 4, 5, 6] }, codeBlock: { enableTabIndentation: true, tabSize: 2 },
    dropcursor: { color: "#00a495", width: 3 },
    link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: "https", HTMLAttributes: { target: null, rel: null } },
  }),
  Blockquote.extend({ addInputRules: () => [] }),
  Code.extend({ excludes: "", priority: 10, addInputRules: () => [] }),
  TaskList, TaskItem.configure({ nested: true }),
  Table.configure({ resizable: false }), TableRow, TableHeader.extend(cell), TableCell.extend(cell),
  Details.extend({ addAttributes() { return { ...this.parent?.(), keepOpen: { default: false, rendered: false } }; } }).configure({ persist: true, renderToggleButton: ({ element, isOpen }) => { element.setAttribute("aria-label", isOpen ? "토글 접기" : "토글 펼치기"); element.setAttribute("aria-expanded", String(isOpen)); } }),
  DetailsSummary.extend({ marks: "" }), DetailsContent,
  ImageBlock.configure({ resolve }), InlineImage.configure({ resolve }), RawBlock, RawInline, FootnoteRef, FootnoteDef, NotionMarks,
];