// GitHub API. 토큰은 이 브라우저의 localStorage 에만 둔다.
const KEY = "blog.token";
const BRANCH = "main";
// 레포가 공개라서 계정 이메일 대신 GitHub의 비공개용 주소로 커밋한다
const AUTHOR = { name: "juyeon120", email: "319338523+juyeon120@users.noreply.github.com" };
let repo = "";

export const setRepo = (r) => (repo = r);
export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export class GitHubError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function api(path, { method = "GET", body, token = getToken() } = {}) {
  let res;
  try {
    res = await fetch(path === "/graphql" ? "https://api.github.com/graphql" : `https://api.github.com/repos/${repo}${path}`, {
      method, cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body && JSON.stringify(body),
    });
  } catch { throw new GitHubError("인터넷 연결을 확인해 주세요. 쓰던 글은 이 브라우저에 남아 있습니다.", 0); }
  if (res.ok) return res.status === 204 ? null : res.json();
  const detail = (await res.json().catch(() => ({}))).message ?? "";
  const text =
    res.status === 401 ? "토큰이 만료됐거나 잘못됐습니다. 새 토큰으로 다시 로그인해 주세요."
    : /rate limit/i.test(detail) ? "GitHub 요청이 너무 많았습니다. 잠시 뒤에 다시 해 주세요."
    : res.status === 403 ? "토큰에 쓰기 권한이 없습니다. Contents 권한을 Read and write로 바꿔 주세요."
    : res.status === 404 ? `토큰으로 ${repo} 레포에 들어갈 수 없습니다. 토큰을 만들 때 이 레포를 골랐는지 확인해 주세요.`
    : `GitHub 오류 ${res.status}: ${detail}`;
  throw new GitHubError(text, res.status);
}

const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
const toBase64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});

// 레포를 읽는 것만으로는 쓰기 권한을 알 수 없어서, 어디에도 연결되지 않는 blob 하나를 만들어 본다
export const checkToken = (token) => api("/git/blobs", { method: "POST", token, body: { content: "ok", encoding: "utf-8" } });

export async function listPosts() {
  const [owner, name] = repo.split("/");
  const { data, errors } = await api("/graphql", {
    method: "POST",
    body: {
      query: `query($owner:String!,$name:String!,$at:String!){repository(owner:$owner,name:$name){object(expression:$at){... on Tree{entries{name oid object{... on Blob{text}}}}}}}`,
      variables: { owner, name, at: `${BRANCH}:content/posts` },
    },
  });
  if (!data?.repository) throw new GitHubError(errors?.[0]?.message ?? "글 목록을 읽지 못했습니다.", 404);
  return (data.repository.object?.entries ?? [])
    .filter((e) => e.name.endsWith(".md") && e.name !== "_index.md" && e.object?.text != null)
    .map((e) => ({ path: `content/posts/${e.name}`, sha: e.oid, text: e.object.text }));
}

export async function readPost(path) {
  const r = await api(`/contents/${enc(path)}?ref=${BRANCH}`);
  const bytes = Uint8Array.from(atob(r.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  return { path, sha: r.sha, text: new TextDecoder().decode(bytes) };
}

/**
 * 글과 그림을 커밋 하나로 저장한다.
 * expect: { path, sha } 내가 불러온 뒤 다른 곳에서 바뀌었으면 덮어쓰지 않고 멈춘다. sha가 null이면 없는 파일이어야 한다.
 */
export async function commit({ message, files = [], remove = [], expect }) {
  const blobs = await Promise.all(files.map(async (f) => ({
    path: f.path, mode: "100644", type: "blob",
    ...(f.blob ? { sha: (await api("/git/blobs", { method: "POST", body: { content: await toBase64(f.blob), encoding: "base64" } })).sha } : { content: f.text }),
  })));
  const tree = [...blobs, ...remove.map((path) => ({ path, mode: "100644", type: "blob", sha: null }))];
  for (let tries = 0; ; tries++) {
    const head = (await api(`/git/ref/heads/${BRANCH}`)).object.sha;
    const now = await api(`/contents/${enc(expect.path)}?ref=${head}`).then((r) => r.sha, (e) => { if (e.status === 404) return null; throw e; });
    if (now !== expect.sha) throw Object.assign(new GitHubError(expect.sha ? "다른 곳에서 이 글이 바뀌었습니다." : "같은 주소의 글이 이미 있습니다. 주소를 바꿔 주세요.", 409), { conflict: true, exists: !expect.sha });
    const base = (await api(`/git/commits/${head}`)).tree.sha;
    const made = await api("/git/trees", { method: "POST", body: { base_tree: base, tree } });
    const c = await api("/git/commits", { method: "POST", body: { message, tree: made.sha, parents: [head], author: AUTHOR, committer: AUTHOR } });
    try {
      await api(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: c.sha, force: false } });
      return { commit: c.sha, sha: (files.find((f) => f.path === expect.path) && (await api(`/contents/${enc(expect.path)}?ref=${c.sha}`)).sha) || null };
    } catch (e) { if (e.status !== 422 || tries >= 2) throw e; } // 그 사이 다른 커밋이 들어왔다. 새 기준으로 다시
  }
}