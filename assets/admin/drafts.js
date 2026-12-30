// 쓰는 중인 글과 아직 안 올린 그림을 이 브라우저(IndexedDB)에 저장한다
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open("blog-editor", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("drafts", { keyPath: "key" });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db;
async function run(mode, fn) {
  db ??= open();
  const tx = (await db).transaction("drafts", mode), req = fn(tx.objectStore("drafts"));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => no(tx.error); });
}
export const getDraft = (key) => run("readonly", (s) => s.get(key));
export const allDrafts = () => run("readonly", (s) => s.getAll());
export const putDraft = (d) => run("readwrite", (s) => s.put(d));
export const dropDraft = (key) => run("readwrite", (s) => s.delete(key));