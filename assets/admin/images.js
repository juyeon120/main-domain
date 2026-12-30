import { kst } from "./post.js";
const MAX = 2048;

/** 사진을 웹용으로 줄인다. 다시 그리면서 촬영 위치 같은 EXIF도 지워진다. 움직이는 GIF와 SVG는 그대로 둔다. */
export async function prepareImage(file) {
  const keep = { "image/gif": "gif", "image/svg+xml": "svg" }[file.type];
  const name = `${kst().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 8)}`;
  if (keep) return { path: `static/images/${name}.${keep}`, blob: file };
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error(/hei[cf]$/i.test(file.name) ? "이 브라우저는 HEIC 사진을 못 읽습니다. JPG로 바꿔서 넣어 주세요." : `${file.name || "이 파일"}은 그림으로 읽을 수 없습니다.`); }
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", file.type === "image/png" ? 0.92 : 0.85));
  if (!blob) throw new Error("그림을 변환하지 못했습니다.");
  return { path: `static/images/${name}.${blob.type === "image/webp" ? "webp" : "png"}`, blob };
}
export const publicPath = (path) => path.replace(/^static/, "");