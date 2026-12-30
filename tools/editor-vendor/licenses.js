// 묶어 넣은 라이브러리의 라이선스를 vendor.LICENSES.txt 로 모은다
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;
const out = [];
for (const [dir, p] of Object.entries(lock)) {
  if (!dir || dir.includes("esbuild") || p.optional) continue;
  const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
  out.push(`${dir.replace(/^.*node_modules\//, "")} ${p.version} (${p.license})\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : ""}`);
}
writeFileSync("../../assets/admin/vendor.LICENSES.txt", out.join("\n\n" + "-".repeat(70) + "\n\n") + "\n");
console.log(out.length + " packages");