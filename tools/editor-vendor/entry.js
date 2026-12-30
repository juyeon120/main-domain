// 글쓰기 화면이 쓰는 외부 라이브러리를 assets/admin/vendor.js 하나로 묶는다. (npm run build)
export { EditorState, StateField, Compartment, EditorSelection } from "@codemirror/state";
export { EditorView, keymap, placeholder, drawSelection, dropCursor, Decoration, WidgetType } from "@codemirror/view";
export { history, historyKeymap, defaultKeymap, indentWithTab, undo, redo } from "@codemirror/commands";
export { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
export { markdown, markdownLanguage, markdownKeymap } from "@codemirror/lang-markdown";
export { autocompletion, completionKeymap } from "@codemirror/autocomplete";
export { search, searchKeymap } from "@codemirror/search";
export { tags } from "@lezer/highlight";
export { Marked } from "marked";
export { default as markedFootnote } from "marked-footnote";
export { default as DOMPurify } from "dompurify";
export { load as yamlLoad, dump as yamlDump, CORE_SCHEMA } from "js-yaml";