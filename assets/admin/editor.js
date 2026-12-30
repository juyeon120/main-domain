// 마크다운 원문 편집기 (CodeMirror 6). 기본 편집기는 rich.js 다. 쓰는 글자가 곧 저장되는 마크다운이고, 서식은 그 위에 입힌다
import {
  EditorState, StateField, EditorView, keymap, placeholder, drawSelection, dropCursor, Decoration, WidgetType,
  history, historyKeymap, defaultKeymap, indentWithTab, undo, redo, syntaxHighlighting, HighlightStyle,
  markdown, markdownLanguage, markdownKeymap, autocompletion, completionKeymap, search, searchKeymap, tags as t,
} from "./vendor.js";

const look = HighlightStyle.define([
  { tag: t.heading1, class: "md-h1" }, { tag: t.heading2, class: "md-h2" }, { tag: t.heading3, class: "md-h3" },
  { tag: [t.heading4, t.heading5, t.heading6], class: "md-h4" },
  { tag: t.strong, fontWeight: "700" }, { tag: t.emphasis, fontStyle: "italic" }, { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.monospace, class: "md-code" }, { tag: t.quote, class: "md-quote" }, { tag: [t.link, t.url], class: "md-link" },
  { tag: [t.processingInstruction, t.contentSeparator, t.labelName], class: "md-mark" },
]);

// 그림 줄 아래에 그림을 바로 보여 준다
class ImageBelow extends WidgetType {
  constructor(src) { super(); this.src = src; }
  eq(o) { return o.src === this.src; }
  toDOM(view) {
    const d = document.createElement("div"), i = document.createElement("img");
    d.className = "md-img"; i.src = this.src; i.alt = "";
    i.onload = () => view.requestMeasure();
    i.onerror = () => { d.textContent = "그림을 불러올 수 없습니다"; };
    d.append(i); return d;
  }
}
const imageField = (resolve) => {
  const build = (state) => {
    const out = [];
    for (let n = 1; n <= state.doc.lines; n++) {
      const line = state.doc.line(n);
      const m = /!\[[^\]]*\]\(\s*<?([^)\s>]+)/.exec(line.text) ?? /<img[^>]+src="([^"]+)"/.exec(line.text);
      if (m) out.push(Decoration.widget({ widget: new ImageBelow(resolve(m[1])), block: true, side: 1 }).range(line.to));
    }
    return Decoration.set(out);
  };
  return StateField.define({ create: build, update: (v, tr) => (tr.docChanged ? build(tr.state) : v), provide: (f) => EditorView.decorations.from(f) });
};

const surround = (view, mark, hint) => {
  const { from, to } = view.state.selection.main, n = mark.length, doc = view.state.doc;
  const text = view.state.sliceDoc(from, to);
  if (doc.sliceString(from - n, from) === mark && doc.sliceString(to, to + n) === mark)
    view.dispatch({ changes: [{ from: from - n, to: from }, { from: to, to: to + n }], selection: { anchor: from - n, head: to - n } });
  else view.dispatch({ changes: { from, to, insert: mark + (text || hint) + mark }, selection: { anchor: from + n, head: from + n + (text || hint).length } });
};
const LINE = /^(#{1,6} |> |[-*] \[[ x]\] |[-*] |\d+\. )/;
const prefix = (view, make) => {
  const { from, to } = view.state.selection.main, doc = view.state.doc;
  const a = doc.lineAt(from).number, b = doc.lineAt(to).number, changes = [];
  const lines = Array.from({ length: b - a + 1 }, (_, i) => doc.line(a + i));
  const off = lines.every((l, i) => l.text.startsWith(make(i)) && LINE.exec(l.text)?.[0] === make(i));
  lines.forEach((l, i) => changes.push({ from: l.from, to: l.from + (LINE.exec(l.text)?.[0].length ?? 0), insert: off ? "" : make(i) }));
  const set = view.state.changes(changes);
  view.dispatch({ changes: set, selection: { anchor: set.mapPos(from, 1), head: set.mapPos(to, 1) } });
};
const block = (view, text, pick) => {
  const { from, to } = view.state.selection.main, line = view.state.doc.lineAt(from);
  const at = line.text.trim() ? line.to : line.from, end = line.text.trim() ? line.to : Math.max(to, line.to);
  const lead = !line.text.trim() ? "" : "\n\n";
  const s = at + lead.length + (pick ? text.indexOf(pick) : text.length);
  view.dispatch({ changes: { from: at, to: end, insert: lead + text }, selection: { anchor: s, head: s + (pick?.length ?? 0) }, scrollIntoView: true });
};

export const actions = {
  undo, redo,
  h1: (v) => prefix(v, () => "# "), h2: (v) => prefix(v, () => "## "), h3: (v) => prefix(v, () => "### "),
  bold: (v) => surround(v, "**", "굵게"), italic: (v) => surround(v, "*", "기울임"), strike: (v) => surround(v, "~~", "취소선"), code: (v) => surround(v, "`", "코드"),
  quote: (v) => prefix(v, () => "> "), ul: (v) => prefix(v, () => "- "), ol: (v) => prefix(v, (i) => `${i + 1}. `), task: (v) => prefix(v, () => "- [ ] "),
  codeblock: (v) => block(v, "```\n코드\n```\n", "코드"),
  table: (v) => block(v, "| 제목 | 제목 |\n|---|---|\n| 내용 | 내용 |\n", "제목"),
  hr: (v) => block(v, "---\n\n"),
  link: (v) => {
    const { from, to } = v.state.selection.main, text = v.state.sliceDoc(from, to) || "글자";
    v.dispatch({ changes: { from, to, insert: `[${text}](https://)` }, selection: { anchor: from + text.length + 3, head: from + text.length + 11 } });
  },
  footnote: (v) => {
    const doc = v.state.doc, used = [...doc.toString().matchAll(/\[\^(\d+)\]/g)].map((m) => +m[1]), n = Math.max(0, ...used) + 1;
    const at = v.state.selection.main.to, end = doc.toString().trimEnd().length, tail = `\n\n[^${n}]: 각주 내용\n`;
    const ref = `[^${n}]`, pos = Math.max(at, end);
    v.dispatch({ changes: [{ from: at, insert: ref }, { from: pos, to: doc.length, insert: tail }], selection: { anchor: pos + ref.length + tail.indexOf("각주"), head: pos + ref.length + tail.length - 1 }, scrollIntoView: true });
  },
};

const slash = (onImage) => {
  const item = (label, detail, act, keys) => ({
    label: "/" + label, displayLabel: label, detail, keys,
    apply: (view, _c, from, to) => { view.dispatch({ changes: { from, to } }); act(view); view.focus(); },
  });
  const all = [
    item("제목1", "#", actions.h1, "h1 큰제목"), item("제목2", "##", actions.h2, "h2 중간제목"), item("제목3", "###", actions.h3, "h3 작은제목"),
    item("그림", "파일 고르기", onImage, "image 이미지 사진"), item("목록", "-", actions.ul, "list ul"), item("번호 목록", "1.", actions.ol, "ol list"), item("할 일", "- [ ]", actions.task, "todo task 체크"),
    item("인용", ">", actions.quote, "quote"), item("코드 블록", "```", actions.codeblock, "code"), item("표", "| |", actions.table, "table"), item("각주", "[^1]", actions.footnote, "footnote"), item("구분선", "---", actions.hr, "hr line"),
  ];
  return (ctx) => {
    const m = ctx.matchBefore(/^\s*\/[^\s/]*$/) ?? ctx.matchBefore(/\/[^\s/]*/);
    if (!m) return null;
    const line = ctx.state.doc.lineAt(m.from), at = line.from + line.text.indexOf("/");
    if (line.text.slice(0, at - line.from).trim()) return null; // 줄 맨 앞의 / 만
    const q = ctx.state.sliceDoc(at + 1, ctx.pos).toLowerCase();
    const options = all.filter((o) => !q || o.displayLabel.replace(/\s/g, "").includes(q) || o.keys.includes(q));
    return options.length ? { from: at, options, filter: false } : null;
  };
};

export function createEditor({ parent, doc, resolve, onChange, onFiles, onImage, onPublish, onSave }) {
  const files = (dt) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name));
  const run = (f) => (v) => { f(v); return true; };
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        history(), drawSelection(), dropCursor(), EditorView.lineWrapping, search({ top: true }),
        placeholder("본문을 쓰세요. 줄 맨 앞에 / 를 치면 넣을 수 있는 것이 나옵니다."),
        markdown({ base: markdownLanguage, addKeymap: false }), syntaxHighlighting(look), imageField(resolve),
        autocompletion({ override: [slash(onImage)], icons: false }),
        keymap.of([
          { key: "Mod-Enter", run: run(onPublish) }, { key: "Mod-s", run: run(onSave), preventDefault: true },
          { key: "Mod-b", run: run(actions.bold) }, { key: "Mod-i", run: run(actions.italic) }, { key: "Mod-k", run: run(actions.link) },
          { key: "Mod-e", run: run(actions.code) }, { key: "Mod-Shift-x", run: run(actions.strike) },
          { key: "Mod-Alt-1", run: run(actions.h1) }, { key: "Mod-Alt-2", run: run(actions.h2) }, { key: "Mod-Alt-3", run: run(actions.h3) },
          ...completionKeymap, ...markdownKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab,
        ]),
        EditorView.contentAttributes.of({ "aria-label": "본문", spellcheck: "false", autocapitalize: "off" }),
        EditorState.phrases.of({ Find: "찾기", Replace: "바꾸기", next: "다음", previous: "이전", all: "모두", "match case": "대소문자", regexp: "정규식", "by word": "단어", replace: "바꾸기", "replace all": "모두 바꾸기", close: "닫기" }),
        EditorView.domEventHandlers({
          paste(e, v) {
            const f = files(e.clipboardData);
            if (f.length) { e.preventDefault(); onFiles(f); return true; }
            // 글자를 고른 채 주소를 붙여넣으면 링크로 만든다
            const text = e.clipboardData?.getData("text/plain").trim() ?? "", s = v.state.selection.main;
            if (!s.empty && /^https?:\/\/\S+$/.test(text)) { e.preventDefault(); v.dispatch(v.state.replaceSelection(`[${v.state.sliceDoc(s.from, s.to)}](${text})`)); return true; }
            return false;
          },
          drop(e, v) {
            const f = files(e.dataTransfer);
            if (!f.length) return false;
            e.preventDefault();
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos != null) v.dispatch({ selection: { anchor: pos } });
            onFiles(f); return true;
          },
        }),
        EditorView.updateListener.of((u) => u.docChanged && onChange(u.state.doc.toString())),
      ],
    }),
  });
  return {
    view, focus: () => view.focus(), run: (name) => { actions[name](view); view.focus(); }, undo: () => undo(view), redo: () => redo(view),
    insertImage: (src) => block(view, `![](${src})\n\n`),
    destroy: () => view.destroy(),
  };
}