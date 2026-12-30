// 마크다운이 블록 편집기를 거쳐도 그대로인지 본다.  node --test tools/test/
import test from "node:test";
import assert from "node:assert/strict";
import { getSchema } from "../../assets/admin/vendor.js";
import { blocks } from "../../assets/admin/blocks.js";
import { makeParser, toMarkdown } from "../../assets/admin/markdown.js";

const schema = getSchema(blocks()), parse = makeParser(schema);
const same = [
  "그냥 문단", "# 하나\n\n## 둘\n\n### 셋", "**굵게** *기울임* ~~취소~~ `코드` <u>밑줄</u>", "이것은**굵게**는", "- 하나\n- 둘\n  - 셋\n    - 넷\n- 다섯", "1. 하나\n2. 둘\n   - 안쪽\n3. 셋", "3. 셋부터\n4. 넷", "- 점\n\n* [ ] 할 일\n\n- 점", "1. 하나\n\n1) 다시",
  "- [ ] 할 일\n- [x] 끝난 일\n  - [ ] 안쪽", "> 인용\n>\n> 두 문단", "```js\nconst a = `b`;\n\n  // <b>\n```", "````\n```\n````", "---", "[글자](https://a.com)", "[글](https://a.com \"제목\")", "<https://a.com/x_y>",
  "![](/images/a.webp)", "![대체](/images/a.webp)", "글 사이 ![](/a.png) 그림", '<figure><img src="/images/a.webp" alt=""><figcaption>설명 &amp; 글</figcaption></figure>', "줄\\\n바꿈",
  "| 가 | 나 |\n| --- | :---: |\n| `a\\|b` | 둘<br>줄 |", "각주[^1] 있음\n\n[^1]: 단어", "각주[^1]\n\n[^1]: 내용은 **길게**\n\n    두 번째 문단", "<details><summary>제목 *별* &lt;b&gt;</summary>\n\n내용\n\n- 목록\n\n</details>",
  "<details open><summary>바깥</summary>\n\n<details><summary>안</summary>\n\n속\n\n</details>\n\n</details>", "- 목록\n\n  <details><summary>목록 안</summary>\n\n  속\n\n  </details>", '<div class="x">\n  <b>그대로</b>\n</div>', "{{< youtube abc_d >}}", "글 {{< ref \"a_b.md\" >}} 글",
  "<strong>\"인용\"</strong>은 **맞다**", "위\n\n<br>\n\n아래", "<!-- 메모 -->\n\n글", "글 <kbd>Ctrl</kbd> 글", "snake_case_name", "- 목록\n\n  <details><summary>제목</summary>\n\n  - 속 목록\n\n  </details>\n\n  - 뒤 목록", "`{{</* x */>}}`", "```\n{{</* figure src=\"a\" */>}}\n{{%/* y */%}}\n```", "{\\{% x %}}", "1\\. 숫자", "1\\) 숫자", "\\# 제목 아님", "\\- 목록 아님", "a \\< b & c", "\\*별\\*", "[**굵은** 링크](https://a.com)",
];
for (const md of same) test(JSON.stringify(md).slice(0, 60), () => {
  const doc = parse(md); doc.check();
  assert.equal(toMarkdown(doc), md);
});
test("바뀌어도 뜻은 같다", () => {
  for (const [a, b] of [["**[링크](https://a.com)**", "[**링크**](https://a.com)"], ["* 하나\n* 둘", "- 하나\n- 둘"], ["제목\n===", "# 제목"], ["__굵게__", "**굵게**"], ["[a][1]\n\n[1]: https://a.com", "[a](https://a.com)"], ["<b>굵게</b>", "**굵게**"], ["- 하나\n\n- 둘", "- 하나\n- 둘"], ["    코드", "```\n코드\n```"]]) assert.equal(toMarkdown(parse(a)), b);
});
test("짝이 안 맞는 HTML이 뒤까지 번지지 않는다", () => { assert.equal(toMarkdown(parse("<u>열기만\n\n다음 문단")), "<u>열기만\n\n다음 문단"); });
test("무작위 문서 왕복", () => {
  let seed = 7; const rnd = (n) => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; }, pick = (a) => a[rnd(a.length)];
  const words = ["가나", "abc", "는", "(괄호)", '"인용"', "*", "_", "1.", "#", "-", "<b>", "&lt;", "`", "~", "[x]", "a_b", "|", "!", "끝.", "https://x.y", "=", ">", "+", "{{", "%", "%}}", "\\"];
  const marks = ["bold", "italic", "strike", "underline", "code"];
  const flat = (doc) => { // 글자마다 붙은 서식까지 비교한다
    const out = [];
    doc.descendants((n) => { if (n.isText) for (const c of n.text) if (/\S/.test(c)) out.push(c + n.marks.map((m) => m.type.name).filter((m) => m !== "link").sort().join()); else if (out.length && out.at(-1) !== " ") out.push(" "); });
    if (out.at(-1) === " ") out.pop();
    return out.join("|");
  };
  const bad = [];
  for (let i = 0; i < 6000; i++) {
    const kids = Array.from({ length: 1 + rnd(5) }, () => schema.text(Array.from({ length: 1 + rnd(3) }, () => pick(words)).join(pick(["", " "])), rnd(2) ? marks.filter(() => rnd(4) === 0).reduce((set, m) => schema.marks[m].create().addToSet(set), []) : []));
    const doc = schema.node("doc", null, [schema.node(pick(["paragraph", "paragraph", "heading"]), null, kids)]);
    const md = toMarkdown(doc), back = parse(md);
    if (flat(back) !== flat(doc) || back.childCount !== 1) bad.push(`${flat(doc)}\n   → ${md}\n   → ${flat(back)}`);
  }
  assert.equal(bad.length, 0, `${bad.length}개 어긋남\n` + bad.sort((a, b) => a.length - b.length).slice(0, 14).join("\n"));
});