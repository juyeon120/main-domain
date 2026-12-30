// 노션처럼 치는 블록 편집기 (Tiptap). 저장되는 것은 마크다운이다
import { Editor, Extension, InputRule, BubbleMenu, Suggestion, Plugin, PluginKey, BlockDecoration, DecorationSet, NodeSelection, TextSelection, Slice } from "./vendor.js";
import { blocks } from "./blocks.js";
import { makeParser, toMarkdown } from "./markdown.js";

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const isItem = (n) => n.type.name === "listItem" || n.type.name === "taskItem";
const isList = (n) => /^(bulletList|orderedList|taskList)$/.test(n.type.name);

/** 커서가 있는 블록: 목록이면 그 항목, 토글이면 토글 전체 */
function blockAt($pos) {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d), up = $pos.node(d - 1).type.name;
    if (isItem(node) || node.type.name === "details" || (/^(doc|blockquote|detailsContent|footnoteDef)$/.test(up) && !isList(node) && node.type.name !== "detailsContent")) return { node, pos: $pos.before(d), depth: d };
  }
  return null;
}
const current = (state) => (state.selection instanceof NodeSelection && state.selection.node.isBlock ? { node: state.selection.node, pos: state.selection.from } : blockAt(state.selection.$from));

// ── 블록 바꾸기 ──
const KINDS = {
  text: "텍스트", h1: "제목1", h2: "제목2", h3: "제목3", task: "할 일 목록", bullet: "글머리 기호 목록", ordered: "번호 매기기 목록", toggle: "토글 목록", code: "코드", quote: "인용",
};
function kindOf(editor) {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d), t = n.type.name;
    if (t === "heading") return "h" + Math.min(3, n.attrs.level);
    if (t === "codeBlock") return "code";
    if (t === "taskItem") return "task";
    if (t === "listItem") return $from.node(d - 1).type.name === "orderedList" ? "ordered" : "bullet";
    if (t === "blockquote") return "quote";
    if (t === "detailsSummary") return "toggle";
    if (t === "detailsContent") return "text";
  }
  return "text";
}
function toToggle(editor) {
  if (editor.isActive("detailsSummary")) return true;
  if (editor.isActive("listItem") || editor.isActive("taskItem") || editor.isActive("blockquote") || editor.isActive("heading") || editor.isActive("codeBlock")) plain(editor);
  return editor.commands.command(({ state, tr, dispatch }) => {
    const { $from } = state.selection, s = state.schema.nodes, index = $from.index(-1);
    if (!$from.parent.isTextblock || !$from.node(-1).canReplaceWith(index, index + 1, s.details)) return false;
    if (dispatch) {
      const at = $from.before(), text = $from.parent.textContent, off = Math.min($from.parentOffset, text.length);
      tr.replaceWith(at, $from.after(), s.details.create({ open: true }, [s.detailsSummary.create(null, text ? state.schema.text(text) : null), s.detailsContent.create(null, s.paragraph.create())]));
      tr.setSelection(TextSelection.create(tr.doc, at + 2 + off));
    }
    return true;
  });
}
/** 토글을 풀어 제목과 속 내용을 바깥에 늘어놓는다. 속이 비었으면 남기지 않는다 */
function untoggle(editor) {
  return editor.commands.command(({ state, tr, dispatch }) => {
    const { $from } = state.selection, box = $from.node(-1), at = $from.before(-1), inner = box.child(1);
    if (dispatch) {
      const blank = inner.childCount === 1 && inner.firstChild.type.name === "paragraph" && !inner.firstChild.childCount;
      const out = [state.schema.nodes.paragraph.create(null, box.firstChild.content)];
      if (!blank) inner.forEach((n) => out.push(n));
      tr.replaceWith(at, at + box.nodeSize, out).setSelection(TextSelection.create(tr.doc, at + 1 + $from.parentOffset));
    }
    return true;
  });
}
/** 어떤 블록이든 그냥 글로 되돌린다 */
function plain(editor) {
  if (editor.isActive("detailsSummary")) untoggle(editor);
  for (let i = 0; i < 8 && (editor.isActive("listItem") || editor.isActive("taskItem")); i++) if (!editor.commands.liftListItem(kindOf(editor) === "task" ? "taskItem" : "listItem")) break;
  if (editor.isActive("blockquote")) editor.commands.lift("blockquote");
  if (!editor.isActive("paragraph")) editor.commands.setParagraph();
}
export function turn(editor, kind) {
  const now = kindOf(editor);
  if (now === kind && kind !== "text") return true;
  const list = { bullet: ["toggleBulletList", "bulletList"], ordered: ["toggleOrderedList", "orderedList"], task: ["toggleTaskList", "taskList"] }[kind];
  // 목록끼리 바꿀 때는 들여쓰기를 지킨다
  if (list && ["bullet", "ordered", "task"].includes(now)) return swapList(editor, kind);
  if (now !== "text") plain(editor);
  if (list) return editor.commands[list[0]]();
  if (kind[0] === "h") return editor.commands.setHeading({ level: +kind[1] });
  if (kind === "toggle") return toToggle(editor);
  if (kind === "code") return editor.commands.setCodeBlock();
  if (kind === "quote") return editor.commands.wrapIn("blockquote");
  return true;
}
/** 고른 항목만 다른 종류의 목록으로 바꾼다. 앞뒤 항목은 원래 목록에 남는다 */
function swapList(editor, kind) {
  return editor.commands.command(({ state, tr, dispatch }) => {
    const { $from, $to } = state.selection, s = state.schema.nodes;
    let d = $from.depth; while (d > 0 && !isItem($from.node(d))) d--;
    if (!d) return false;
    const list = $from.node(d - 1), start = $from.before(d - 1), a = $from.index(d - 1), b = $to.depth >= d && $to.start(d - 1) === $from.start(d - 1) ? $to.index(d - 1) : a;
    const [listType, itemType] = kind === "task" ? [s.taskList, s.taskItem] : [kind === "ordered" ? s.orderedList : s.bulletList, s.listItem];
    if (!dispatch) return true;
    const kids = []; list.forEach((n) => kids.push(n));
    const out = [];
    if (a > 0) out.push(list.type.create(list.attrs, kids.slice(0, a)));
    out.push(listType.create(null, kids.slice(a, b + 1).map((n) => itemType.create(null, n.content))));
    if (b + 1 < kids.length) out.push(list.type.create(list.attrs, kids.slice(b + 1)));
    const shift = a > 0 ? 2 : 0, from = state.selection.from + shift, to = state.selection.to + shift;
    tr.replaceWith(start, start + list.nodeSize, out).setSelection(TextSelection.create(tr.doc, from, to));
    return true;
  });
}

// ── 블록 옮기기, 복제, 삭제 ──
function duplicate(editor) {
  const b = current(editor.state);
  if (!b) return true;
  const at = b.pos + b.node.nodeSize, off = editor.state.selection.from - b.pos, tr = editor.state.tr.insert(at, b.node);
  tr.setSelection(b.node.isAtom ? NodeSelection.create(tr.doc, at) : TextSelection.near(tr.doc.resolve(at + off)));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
function remove(editor) {
  const b = current(editor.state);
  if (!b) return true;
  const { state } = editor, $p = state.doc.resolve(b.pos);
  let from = b.pos, to = b.pos + b.node.nodeSize;
  if (isItem(b.node) && $p.parent.childCount === 1) { from = $p.before(); to = $p.after(); }
  const tr = state.tr.delete(from, to);
  if (!tr.doc.childCount) tr.insert(0, state.schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size)), -1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
function move(editor, dir) {
  const { state } = editor, b = current(state);
  if (!b) return true;
  let { pos, node } = b;
  let $p = state.doc.resolve(pos), i = $p.index();
  const off = state.selection.from - pos, wasNode = state.selection instanceof NodeSelection;
  if (i + dir < 0 || i + dir >= $p.parent.childCount) return true;
  const next = $p.parent.child(i + dir), tr = state.tr;
  if (dir < 0) tr.delete(pos, pos + node.nodeSize).insert((pos -= next.nodeSize), node);
  else { tr.delete(pos, pos + node.nodeSize).insert((pos += next.nodeSize), node); }
  tr.setSelection(wasNode ? NodeSelection.create(tr.doc, pos) : TextSelection.near(tr.doc.resolve(pos + off)));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

export function createRich({ parent, doc, resolve, onChange, onFiles, onImage, onPublish, onSave }) {
  let parse, last, linkBox, slashOpen = false;

  function addFootnote(ed) {
    const used = []; ed.state.doc.descendants((n) => { if (/^footnote/.test(n.type.name)) used.push(+n.attrs.label || 0); });
    const label = String(Math.max(0, ...used) + 1), s = ed.schema.nodes, tr = ed.state.tr;
    tr.replaceSelectionWith(s.footnoteRef.create({ label }), false);
    let end = tr.doc.content.size;
    if (tr.doc.lastChild.type.name === "paragraph" && !tr.doc.lastChild.childCount) end -= 2; // 맨 끝 빈 줄 앞에
    tr.insert(end, s.footnoteDef.create({ label }, s.paragraph.create()));
    ed.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 2)).scrollIntoView());
  }

  // "/" 메뉴
  const ITEMS = [
    ["텍스트", "", "text plain 글 본문", (e) => turn(e, "text")], ["제목1", "#", "h1 heading # 큰제목", (e) => turn(e, "h1")], ["제목2", "##", "h2 heading ## 중간제목", (e) => turn(e, "h2")], ["제목3", "###", "h3 heading ### 작은제목", (e) => turn(e, "h3")],
    ["글머리 기호 목록", "-", "bullet list ul 목록 점", (e) => turn(e, "bullet")], ["번호 매기기 목록", "1.", "num number ordered list ol 숫자", (e) => turn(e, "ordered")], ["할 일 목록", "[]", "todo task check 체크 박스", (e) => turn(e, "task")], ["토글 목록", ">", "toggle details 접기", (e) => turn(e, "toggle")],
    ["코드", "```", "code 코드블록", (e) => turn(e, "code")], ["인용", '"', "quote 인용구", (e) => turn(e, "quote")], ["구분선", "---", "div divider hr line 줄", (e) => e.commands.setHorizontalRule()],
    ["이미지", "", "image img picture 그림 사진", () => onImage()], ["표", "", "table 테이블", (e) => e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })], ["각주", "[^1]", "footnote 주석", addFootnote],
  ];
  const Slash = Extension.create({
    name: "slash", priority: 2000,
    addProseMirrorPlugins() {
      return [Suggestion({
        editor: this.editor, char: "/", pluginKey: new PluginKey("slash"),
        allow: ({ state, range }) => { const p = state.doc.resolve(range.from).parent; return !p.type.spec.code && p.type.name !== "detailsSummary"; },
        items: ({ query }) => { const q = query.toLowerCase().replace(/\s/g, ""); return ITEMS.filter(([name, , keys]) => !q || name.replace(/\s/g, "").includes(q) || keys.split(" ").some((k) => k.startsWith(q))); },
        command: ({ editor: ed, range, props }) => { ed.chain().focus().deleteRange(range).run(); props[3](ed); },
        render: () => {
          let box, at = 0, props;
          const draw = () => {
            box.hidden = slashOpen = false;
            if (!props.items.length) { box.hidden = true; return; }
            slashOpen = true;
            box.replaceChildren(...props.items.map((it, i) => { const b = el("button", { type: "button", className: "slash-item" }, el("span", { textContent: it[0] }), el("kbd", { textContent: it[1] })); b.setAttribute("role", "option"); b.setAttribute("aria-selected", i === at); b.onmousedown = (e) => { e.preventDefault(); props.command(it); }; b.onmousemove = () => { if (at !== i) { at = i; mark(); } }; return b; }));
            const r = props.clientRect?.();
            if (r) { const h = box.offsetHeight, below = r.bottom + h + 12 < innerHeight; box.style.left = Math.min(r.left, innerWidth - box.offsetWidth - 12) + "px"; box.style.top = Math.max(8, below ? r.bottom + 6 : r.top - h - 6) + "px"; }
          };
          const mark = () => [...box.children].forEach((b, i) => { b.setAttribute("aria-selected", i === at); if (i === at) b.scrollIntoView({ block: "nearest" }); });
          return {
            onStart: (p) => { props = p; at = 0; box = el("div", { className: "slash" }); box.setAttribute("role", "listbox"); box.setAttribute("aria-label", "블록 고르기"); document.body.append(box); draw(); },
            onUpdate: (p) => { props = p; at = 0; draw(); },
            onKeyDown: ({ event: e }) => {
              if (e.isComposing || !props.items.length) return false;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { at = (at + (e.key === "ArrowDown" ? 1 : -1) + props.items.length) % props.items.length; mark(); return true; }
              if (e.key === "Enter" || e.key === "Tab") { props.command(props.items[at]); return true; }
              return false;
            },
            onExit: () => { slashOpen = false; box?.remove(); },
          };
        },
      })];
    },
  });

  // 치면 바로 바뀌는 것. 제목(#)과 구분선(---)은 기본 확장이 한다
  const rule = (find, kind, after) => new InputRule({ find, handler: ({ range, match, chain }) => { const ed = editor; if (kindOf(ed) === kind) return null; chain().deleteRange(range).run(); queueMicrotask(() => { turn(ed, kind); after?.(ed, match); }); } });
  const Notion = Extension.create({
    name: "notion", priority: 1000,
    addInputRules: () => [
      rule(/^[-*+]\s$/, "bullet"), rule(/^(\d+)\.\s$/, "ordered", (ed, m) => { if (+m[1] > 1 && ed.state.selection.$from.index(-2) === 0) ed.commands.updateAttributes("orderedList", { start: +m[1] }); }), rule(/^(?:a|i)\.\s$/, "ordered"),
      rule(/^\[([ xX]?)\]\s$/, "task", (ed, m) => { if (/x/i.test(m[1])) ed.commands.updateAttributes("taskItem", { checked: true }); }),
      rule(/^>\s$/, "toggle"), rule(/^["“”]\s$/, "quote"), rule(/^```$/, "code"),
    ],    addKeyboardShortcuts() {
      const ed = this.editor, to = (k) => () => (turn(ed, k), true);
      return {
        "Mod-Shift-0": to("text"), "Mod-Shift-1": to("h1"), "Mod-Shift-2": to("h2"), "Mod-Shift-3": to("h3"), "Mod-Shift-4": to("task"), "Mod-Shift-5": to("bullet"), "Mod-Shift-6": to("ordered"), "Mod-Shift-7": to("toggle"), "Mod-Shift-8": to("code"),
        "Mod-Shift-s": () => ed.commands.toggleStrike(), "Mod-e": () => ed.commands.toggleCode(), "Mod-k": () => (openLink(), true), "Mod-d": () => duplicate(ed), "Mod-s": () => (onSave(), true),
        "Mod-Shift-ArrowUp": () => move(ed, -1), "Mod-Shift-ArrowDown": () => move(ed, 1), "Mod-/": () => (openMenu(), true),
        "Mod-Enter": () => {
          if (ed.isActive("taskItem")) return ed.commands.updateAttributes("taskItem", { checked: !ed.getAttributes("taskItem").checked });
          if (ed.isActive("detailsSummary")) return ed.commands.updateAttributes("details", { open: !ed.getAttributes("details").open });
          onPublish(); return true;
        },
        // 처음엔 이 블록만, 한 번 더 누르면 전체
        "Mod-a": () => {
          const { $from, $to, from, to: end } = ed.state.selection;
          if (!$from.parent.isTextblock || !$from.sameParent($to) || !$from.parent.content.size || (from === $from.start() && end === $from.end())) return false;
          return ed.commands.setTextSelection({ from: $from.start(), to: $from.end() });
        },
        Escape: () => {
          if (slashOpen) return false;
          const { selection } = ed.state;
          if (selection instanceof NodeSelection) return ed.commands.setTextSelection(selection.to);
          const b = blockAt(selection.$from);
          return b ? ed.commands.setNodeSelection(b.pos) : false;
        },
        // 블록 맨 앞에서 지우면 서식부터 풀린다
        Backspace: () => {
          const { selection } = ed.state, { $from } = selection;
          if (!selection.empty || $from.parentOffset || !$from.parent.isTextblock || selection instanceof NodeSelection) return false;
          const kind = kindOf(ed), first = $from.index(-1) === 0, up = $from.node(-1);
          if (kind[0] === "h" || kind === "code") return ed.commands.setParagraph(); if (kind === "toggle") return untoggle(ed);
          if (up.type.name === "rawBlock") return false;
          if (isItem(up)) return first ? ed.commands.liftListItem(up.type.name) : false;
          if (up.type.name === "blockquote" && first) return ed.commands.lift("blockquote");
          if (up.type.name === "footnoteDef" && first) { if (!up.textContent) { ed.view.dispatch(ed.state.tr.delete($from.before(-1), $from.after(-1))); } return true; }
          return false;
        },
        // 인용 끝에서 Enter 를 치면 밖으로 나온다 (줄만 바꾸려면 Shift+Enter)
        Enter: () => {
          const { selection } = ed.state, { $from } = selection;
          if (!selection.empty || $from.depth < 2 || $from.node(-1).type.name !== "blockquote" || $from.index(-1) !== $from.node(-1).childCount - 1) return false;
          return ed.chain().splitBlock().lift("blockquote").run();
        },
      };
    },
  });
  // 다른 확장(목록 들여쓰기, 표 칸 이동)이 안 쓴 Tab 은 초점이 튀지 않게 막는다
  const LastTab = Extension.create({ name: "lastTab", priority: 1, addKeyboardShortcuts: () => ({ Tab: () => true, "Shift-Tab": () => true }) });

  // 빈 블록에 흐리게 보이는 안내
  const Hint = Extension.create({ name: "hint", addProseMirrorPlugins: () => [new Plugin({ props: { decorations(state) {
    const out = [], hint = (from, node, text) => out.push(BlockDecoration.node(from, from + node.nodeSize, { class: "is-empty", "data-placeholder": text }));
    const { $from, empty } = state.selection, p = $from.parent;
    if (empty && p.isTextblock && !p.childCount && $from.depth) {
      const up = $from.node(-1).type.name;
      const text = p.type.name === "heading" ? `제목${p.attrs.level}` : p.type.name !== "paragraph" ? "" : { listItem: "리스트", taskItem: "할 일", blockquote: "인용", footnoteDef: "각주 내용", tableCell: "", tableHeader: "" }[up] ?? "글을 쓰거나 '/'를 눌러 블록을 고르세요";
      if (text) hint($from.before(), p, text);
    }
    state.doc.descendants((n, pos) => { if (n.type.name === "detailsSummary" && !n.childCount) hint(pos, n, "토글"); return !n.isTextblock; });
    return DecorationSet.create(state.doc, out);
  } } })] });

  // ── 글자를 고르면 뜨는 도구 막대 ──
  const bar = el("div", { className: "bubble" }), kindSel = el("select", { title: "블록 바꾸기" });
  kindSel.setAttribute("aria-label", "블록 바꾸기");
  kindSel.append(...Object.entries(KINDS).map(([v, t]) => el("option", { value: v, textContent: t })));
  kindSel.onchange = () => { turn(editor, kindSel.value); editor.commands.focus(); };
  const btn = (label, face, run, on, key) => { const b = el("button", { type: "button", title: key ? `${label} (${key})` : label }); b.append(face); b.setAttribute("aria-label", label); b.onmousedown = (e) => e.preventDefault(); b.onclick = run; b.on = on; return b; };
  const buttons = [
    btn("굵게", el("b", { textContent: "B" }), () => editor.chain().focus().toggleBold().run(), "bold", "Ctrl+B"), btn("기울임", el("i", { textContent: "I" }), () => editor.chain().focus().toggleItalic().run(), "italic", "Ctrl+I"),
    btn("밑줄", el("u", { textContent: "U" }), () => editor.chain().focus().toggleUnderline().run(), "underline", "Ctrl+U"), btn("취소선", el("s", { textContent: "S" }), () => editor.chain().focus().toggleStrike().run(), "strike", "Ctrl+Shift+S"),
    btn("코드", "</>", () => editor.chain().focus().toggleCode().run(), "code", "Ctrl+E"), btn("링크", "링크", () => openLink(), "link", "Ctrl+K"),
  ];
  bar.append(kindSel, ...buttons);

  // ── 링크 상자 ──
  function closeLink() { const b = linkBox; linkBox = null; b?.remove(); }
  function openLink() {
    closeLink();
    if (editor.isActive("link")) editor.commands.extendMarkRange("link");
    const { from, to, empty } = editor.state.selection, href = editor.getAttributes("link").href ?? "";
    if (empty && !href) return false;
    const input = el("input", { type: "url", value: href, placeholder: "링크 붙여넣기", spellcheck: false }); input.setAttribute("aria-label", "링크 주소");
    const apply = () => {
      const v = input.value.trim(); closeLink();
      const c = editor.chain().focus().setTextSelection({ from, to });
      (v ? c.setLink({ href: /^([a-z][\w+.-]*:|[/#])/i.test(v) ? v : "https://" + v }) : c.unsetLink()).setTextSelection(to).run();
    };
    input.onkeydown = (e) => { if (e.isComposing) return; if (e.key === "Enter") { e.preventDefault(); apply(); } else if (e.key === "Escape") { e.stopPropagation(); closeLink(); editor.commands.focus(); } };
    linkBox = el("div", { className: "linkbox" }, input, el("button", { type: "button", textContent: "적용", onclick: apply }));
    if (href) linkBox.append(el("a", { href, target: "_blank", rel: "noopener", textContent: "열기" }), el("button", { type: "button", textContent: "없애기", onclick: () => { input.value = ""; apply(); } }));
    linkBox.addEventListener("focusout", (e) => { if (linkBox && !linkBox.contains(e.relatedTarget)) closeLink(); });
    document.body.append(linkBox);
    const r = editor.view.coordsAtPos(from);
    linkBox.style.left = Math.max(8, Math.min(r.left, innerWidth - linkBox.offsetWidth - 12)) + "px"; linkBox.style.top = Math.min(r.bottom + 6, innerHeight - linkBox.offsetHeight - 8) + "px";
    input.focus(); input.select();
  }

  // ── 표 도구 ──
  const tableBar = el("div", { className: "tablebar", hidden: true });
  for (const [t, c] of [["행 추가", "addRowAfter"], ["열 추가", "addColumnAfter"], ["행 삭제", "deleteRow"], ["열 삭제", "deleteColumn"], ["표 삭제", "deleteTable"]]) tableBar.append(el("button", { type: "button", textContent: t, onmousedown: (e) => e.preventDefault(), onclick: () => editor.chain().focus()[c]().run() }));

  // ── 블록 왼쪽 손잡이 ──
  const grip = el("div", { className: "grip", hidden: true }), plus = el("button", { type: "button", textContent: "+", title: "아래에 블록 추가" }), dots = el("button", { type: "button", title: "끌어서 옮기기, 눌러서 메뉴 열기", draggable: true });
  plus.setAttribute("aria-label", "아래에 블록 추가"); dots.setAttribute("aria-label", "블록 메뉴");
  dots.innerHTML = '<svg viewBox="0 0 10 16" aria-hidden="true"><g fill="currentColor"><circle cx="2.500" cy="3" r="1.300"/><circle cx="7.500" cy="3" r="1.300"/><circle cx="2.500" cy="8" r="1.300"/><circle cx="7.500" cy="8" r="1.300"/><circle cx="2.500" cy="13" r="1.300"/><circle cx="7.500" cy="13" r="1.300"/></g></svg>';
  grip.append(plus, dots);
  const wrap = el("div", { className: "rich" }), host = el("div", {});
  wrap.append(host, grip, tableBar); parent.append(wrap);
  let hover = null, menu = null;
  const closeMenu = () => { menu?.remove(); menu = null; };

  const make = (content) => new Editor({
    element: host,
    extensions: [
      ...blocks({ resolve }), Slash, Notion, LastTab, Hint,
      BubbleMenu.configure({ element: bar, updateDelay: 80, options: { placement: "top-start", offset: 8 }, shouldShow: ({ editor: ed, state }) => !matchMedia("(hover: none)").matches && !state.selection.empty && !(state.selection instanceof NodeSelection) && !ed.isActive("codeBlock") && !ed.isActive("rawBlock") && !linkBox && (ed.isFocused || bar.contains(document.activeElement)) }),
    ],
    content,
    editorProps: {
      attributes: { "aria-label": "본문", spellcheck: "false", autocapitalize: "off", class: "nt" },
      handlePaste: (_v, e) => { const f = images(e.clipboardData); if (!f.length || e.clipboardData.getData("text/plain")) return false; onFiles(f); return true; },
      handleDrop: (v, e, _s, moved) => { const f = moved ? [] : images(e.dataTransfer); if (!f.length) return false; e.preventDefault(); const p = v.posAtCoords({ left: e.clientX, top: e.clientY }); if (p) editor.commands.setTextSelection(p.pos); onFiles(f); return true; },
      // 마크다운을 붙여넣으면 블록으로 바꾼다
      clipboardTextParser: (text, $at, asPlain) => {
        if (asPlain || $at.parent.type.spec.code || !/^\s*(#{1,6} |[-*+] |\d+[.)] |> |```|\|.+\||!\[|---$)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)/m.test(text)) return undefined;
        try { return Slice.maxOpen(parse(text.replace(/\r\n/g, "\n")).content); } catch { return undefined; }
      },
      clipboardTextSerializer: (slice) => { try { return toMarkdown(slice.content); } catch { return slice.content.textBetween(0, slice.content.size, "\n\n"); } },
      handleClick: (_v, _p, e) => { const a = e.target.closest?.("a[href]"); if (!a) return false; if (e.ctrlKey || e.metaKey) { window.open(a.href, "_blank", "noopener"); return true; } setTimeout(() => editor.isActive("link") && editor.state.selection.empty && openLink()); return false; },
    },
    onUpdate: () => { const md = toMarkdown(editor.state.doc); if (md !== last) { last = md; onChange(md); } },
    onTransaction: ({ editor: ed }) => { // 막대의 눌린 표시와 표 도구 위치
      kindSel.value = kindOf(ed); for (const b of buttons) b.setAttribute("aria-pressed", String(ed.isActive(b.on)));
      requestAnimationFrame(() => {
        if (ed.isDestroyed) return;
        const on = ed.isActive("table") && ed.isFocused; tableBar.hidden = !on;
        if (!on) return;
        const { $from } = ed.state.selection; let d = $from.depth; while (d && $from.node(d).type.name !== "table") d--;
        const t = d && ed.view.nodeDOM($from.before(d)); if (!t) return;
        const r = (t.querySelector?.("table") ?? t).getBoundingClientRect(), o = wrap.getBoundingClientRect(); tableBar.style.left = Math.max(0, r.left - o.left) + "px"; tableBar.style.top = r.bottom - o.top + 6 + "px";
      });
    },
  });
  const images = (dt) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name));

  let editor = make(null);
  parse = makeParser(editor.schema);
  const first = parse(doc); first.check();
  // 처음 내용은 되돌리기(Ctrl+Z) 기록에 남기지 않는다
  editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, first.content).setMeta("addToHistory", false).setMeta("preventUpdate", true));
  editor.commands.setTextSelection(0);
  last = toMarkdown(editor.state.doc);

  // 손잡이: 마우스가 올라간 블록 옆에 띄운다
  const place = () => {
    const dom = hover && editor.view.nodeDOM(hover.pos);
    if (!(dom instanceof HTMLElement)) { grip.hidden = true; return; }
    const r = dom.getBoundingClientRect(), o = wrap.getBoundingClientRect(), line = parseFloat(getComputedStyle(dom.matches("li,.nt>[data-type=details]") ? dom.querySelector("p,summary") ?? dom : dom).lineHeight) || 28;
    grip.hidden = false; grip.style.left = r.left - o.left - (dom.closest("ul:not([data-type=taskList]),ol") && dom.tagName === "LI" ? 74 : 50) + "px";
    grip.style.top = r.top - o.top + (parseFloat(getComputedStyle(dom).paddingTop) || 0) + Math.max(0, (Math.min(line, r.height) - 26) / 2) + "px";
  };
  const track = (e) => {
    if (menu || e.pointerType === "touch" || grip.contains(e.target)) return;
    const o = host.getBoundingClientRect();
    if (e.clientY < o.top || e.clientY > o.bottom) return;
    const p = editor.view.posAtCoords({ left: Math.min(Math.max(e.clientX, o.left + 30), o.right - 8), top: e.clientY });
    if (!p) return;
    const inside = p.inside >= 0 ? editor.state.doc.nodeAt(p.inside) : null;
    const b = inside?.isBlock && inside.isAtom ? { node: inside, pos: p.inside } : blockAt(editor.state.doc.resolve(p.pos));
    if (b) { hover = b; place(); }
  };
  const scroller = parent.closest(".write") ?? parent;
  scroller.addEventListener("pointermove", track);
  const hideGrip = () => { if (!menu) grip.hidden = true; };
  scroller.addEventListener("pointerleave", hideGrip); host.addEventListener("keydown", hideGrip); 
  const outside = (e) => { if (menu && !menu.contains(e.target) && !dots.contains(e.target)) closeMenu(); };
  document.addEventListener("pointerdown", outside);
  plus.onclick = () => {
    const at = hover.pos + hover.node.nodeSize, s = editor.schema.nodes, empty = hover.node.type.name === "paragraph" && !hover.node.childCount;
    const c = editor.chain();
    if (empty) c.setTextSelection(hover.pos + 1);
    else if (isItem(hover.node)) c.insertContentAt(at, { type: hover.node.type.name, content: [{ type: "paragraph" }] }).setTextSelection(at + 2);
    else c.insertContentAt(at, { type: s.paragraph.name }).setTextSelection(at + 1);
    c.focus().insertContent("/").run(); grip.hidden = true;
  };
  function openMenu(at = current(editor.state)) {
    closeMenu();
    if (!at) return;
    const node = editor.state.doc.nodeAt(at.pos);
    if (editor.state.selection.from < at.pos || editor.state.selection.to > at.pos + node.nodeSize) editor.commands.setTextSelection(TextSelection.near(editor.state.doc.resolve(at.pos + 1)).from);
    const go = (f) => () => { closeMenu(); f(); editor.commands.focus(); };
    const pick = (f) => () => { const n = editor.state.doc.nodeAt(at.pos); if (n) editor.commands.setNodeSelection(at.pos); f(); };
    menu = el("div", { className: "slash menu" }); menu.setAttribute("role", "menu");
    const item = (t, k, f, cls = "") => { const b = el("button", { type: "button", className: "slash-item " + cls, onclick: go(f) }, el("span", { textContent: t }), el("kbd", { textContent: k })); b.setAttribute("role", "menuitem"); return b; };
    menu.append(item("복제", "Ctrl+D", pick(() => duplicate(editor))), item("위로 옮기기", "Ctrl+Shift+↑", pick(() => move(editor, -1))), item("아래로 옮기기", "Ctrl+Shift+↓", pick(() => move(editor, 1))), item("삭제", "Del", pick(() => remove(editor)), "bad"));
    if (!node.isAtom && !/^(table|rawBlock|footnoteDef|horizontalRule)$/.test(node.type.name)) menu.append(el("p", { textContent: "전환" }), ...Object.entries(KINDS).map(([k, t], i) => item(t, i < 4 ? `Ctrl+Shift+${i}` : { task: "Ctrl+Shift+4", bullet: "Ctrl+Shift+5", ordered: "Ctrl+Shift+6", toggle: "Ctrl+Shift+7", code: "Ctrl+Shift+8" }[k] ?? "", () => turn(editor, k))));
    menu.onkeydown = (e) => { const b = [...menu.querySelectorAll("button")], i = b.indexOf(document.activeElement); if (e.key === "Escape") { e.stopPropagation(); closeMenu(); editor.commands.focus(); } else if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus(); } };
    document.body.append(menu);
    const anchor = (grip.hidden ? editor.view.nodeDOM(at.pos) : grip).getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(anchor.left, innerWidth - menu.offsetWidth - 12)) + "px"; menu.style.top = Math.max(8, Math.min(anchor.bottom + 4, innerHeight - menu.offsetHeight - 8)) + "px";
    menu.querySelector("button").focus({ preventScroll: true });
  }
  dots.onclick = () => (menu ? closeMenu() : openMenu(hover));
  dots.addEventListener("dragstart", (e) => {
    const { view } = editor, sel = NodeSelection.create(view.state.doc, hover.pos), dom = view.nodeDOM(hover.pos);
    view.dispatch(view.state.tr.setSelection(sel));
    e.dataTransfer.clearData(); e.dataTransfer.setData("text/html", "<!-- block -->"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setDragImage(dom, 0, 0);
    view.dragging = { slice: sel.content(), move: true, node: sel };
    grip.classList.add("dragging");
  });
  dots.addEventListener("dragend", () => { grip.classList.remove("dragging"); grip.hidden = true; editor.view.dragging = null; });

  const NAMES = { h1: "h1", h2: "h2", h3: "h3", quote: "quote", ul: "bullet", ol: "ordered", task: "task", codeblock: "code", toggle: "toggle" };
  return {
    editor, focus: (at) => editor.commands.focus(at),
    run(name) {
      if (name === "menu") return void openMenu();
      if (name === "undo" || name === "redo" || name === "underline" || name === "code") editor.commands[{ undo: "undo", redo: "redo", underline: "toggleUnderline", code: "toggleCode" }[name]]();
      else if (name === "indent" || name === "outdent") editor.commands[name === "indent" ? "sinkListItem" : "liftListItem"](kindOf(editor) === "task" ? "taskItem" : "listItem");
      else if (NAMES[name]) turn(editor, NAMES[name]);
      else if (name === "bold") editor.commands.toggleBold(); else if (name === "italic") editor.commands.toggleItalic(); else if (name === "strike") editor.commands.toggleStrike();
      else if (name === "link") return openLink(); else if (name === "table") editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true }); else if (name === "footnote") addFootnote(editor);
      editor.commands.focus();
    },
    insertImage(src) { editor.chain().insertContent([{ type: "imageBlock", attrs: { src } }, { type: "paragraph" }]).run(); },
    destroy() { closeLink(); closeMenu(); document.querySelectorAll(".slash").forEach((e) => e.remove()); document.removeEventListener("pointerdown", outside); scroller.removeEventListener("pointermove", track); scroller.removeEventListener("pointerleave", hideGrip); editor.destroy(); wrap.remove(); },
  };
}