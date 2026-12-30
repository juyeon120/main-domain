// 글쓰기 화면이 쓰는 외부 라이브러리를 assets/admin/vendor.js 하나로 묶는다. (npm run build)
// 블록 편집기
export { Editor, Extension, Node, InputRule, getSchema } from "@tiptap/core";
export { default as StarterKit } from "@tiptap/starter-kit";
export { default as Blockquote } from "@tiptap/extension-blockquote";
export { default as Code } from "@tiptap/extension-code";
export { TaskList, TaskItem } from "@tiptap/extension-list";
export { Table, TableRow, TableHeader, TableCell } from "@tiptap/extension-table";
export { Details, DetailsSummary, DetailsContent } from "@tiptap/extension-details";
export { BubbleMenu } from "@tiptap/extension-bubble-menu";
export { default as Suggestion } from "@tiptap/suggestion";
export { NodeSelection, TextSelection, Plugin, PluginKey } from "@tiptap/pm/state";
export { Decoration as BlockDecoration, DecorationSet } from "@tiptap/pm/view";
export { Slice, Fragment } from "@tiptap/pm/model";
export { MarkdownParser, MarkdownSerializer } from "prosemirror-markdown";
export { default as MarkdownIt } from "markdown-it";
// 마크다운 원문 편집기
export { EditorState, StateField, Compartment, EditorSelection } from "@codemirror/state";
export { EditorView, keymap, placeholder, drawSelection, dropCursor, Decoration, WidgetType } from "@codemirror/view";
export { history, historyKeymap, defaultKeymap, indentWithTab, undo, redo } from "@codemirror/commands";
export { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
export { markdown, markdownLanguage, markdownKeymap } from "@codemirror/lang-markdown";
export { autocompletion, completionKeymap } from "@codemirror/autocomplete";
export { search, searchKeymap } from "@codemirror/search";
export { tags } from "@lezer/highlight";
// 미리보기와 파일 형식
export { Marked } from "marked";
export { default as markedFootnote } from "marked-footnote";
export { default as DOMPurify } from "dompurify";
export { load as yamlLoad, dump as yamlDump, CORE_SCHEMA } from "js-yaml";