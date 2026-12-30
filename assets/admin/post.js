// 마크다운 파일 <-> 편집 화면의 값
import { yamlLoad, yamlDump, CORE_SCHEMA } from "./vendor.js";

const pad = (n) => String(n).padStart(2, "0");
/** 한국 시간 "2026-12-30T13:00:00+09:00" */
export function kst(date = new Date()) {
  const d = new Date(date.getTime() + 9 * 3600e3);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+09:00`;
}
export const parseDate = (s) => new Date(/([+-]\d\d:?\d\d|Z)$/.test(s) || !/T/.test(s) ? s : s + "+09:00");

export const emptyPost = () => ({ title: "", tags: [], summary: "", date: "", draft: false, body: "", extra: {} });

export function parse(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const { title = "", tags = [], summary = "", date = "", draft = false, ...extra } = (m && yamlLoad(m[1], { schema: CORE_SCHEMA })) || {};
  return {
    title: String(title ?? ""), tags: [tags ?? []].flat().map(String), summary: String(summary ?? ""), date: String(date ?? ""), draft: draft === true,
    extra, // 이 화면이 모르는 항목도 지우지 않고 그대로 돌려놓는다
    body: (m ? text.slice(m[0].length) : text).replace(/\r\n/g, "\n").replace(/^\n+/, ""),
  };
}

export function serialize(p) {
  const meta = { title: p.title.trim(), date: p.date, draft: p.draft, tags: p.tags, summary: p.summary.trim(), ...p.extra };
  return `---\n${yamlDump(meta, { schema: CORE_SCHEMA, lineWidth: -1, forceQuotes: true, quotingType: '"' })}---\n\n${p.body.trim()}\n`;
}

export const slugify = (s) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
export const slugOf = (path) => path.replace(/^.*\//, "").replace(/\.md$/, "");