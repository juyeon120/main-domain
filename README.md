# studying

공부한 것을 기록하는 블로그. https://kimseongmo.com

나무위키를 참고한 모양의 정적 사이트다. 글은 https://kimseongmo.com/admin/ 에서 쓰고, 발행하면 1분쯤 뒤 사이트에 나온다.

## 글 쓰기

1. `/admin/` 에 GitHub 토큰으로 로그인한다. 브라우저마다 한 번만 하면 된다.
   토큰은 fine-grained로 만들고, 이 레포만 골라 Contents 권한을 Read and write로 준다.
2. 새 글을 쓴다. 쓰는 동안은 그 브라우저에 자동으로 저장된다.
3. 발행을 누르고 주소와 공개 여부를 정한다.

치는 방법은 노션과 같다. 저장되는 것은 마크다운이고, 위쪽 "마크다운" 단추로 원문을 보거나 고친다.

| 줄 맨 앞에 치면 | 되는 것 |
|---|---|
| `-` + 스페이스 | 점 목록. Tab으로 안쪽, Shift+Tab으로 바깥쪽 |
| `1.` + 스페이스 | 번호 목록 |
| `[]` + 스페이스 | 할 일 |
| `#`, `##`, `###` + 스페이스 | 제목 |
| `>` + 스페이스 | 토글 |
| `"` + 스페이스 | 인용 |
| ` ``` ` | 코드 |
| `---` | 구분선 |
| `/` | 표, 이미지, 각주를 포함한 전체 메뉴 |

| 하고 싶은 것 | 방법 |
|---|---|
| 글자 꾸미기 | `**굵게**`, `*기울임*`, `~취소선~`, `` `코드` `` 로 치거나, 글자를 고르면 뜨는 막대를 쓴다 |
| 블록 바꾸기 | Ctrl+Shift+0~8, 또는 블록 왼쪽 ⠿ 를 누른다 |
| 블록 옮기기 | ⠿ 를 끌거나 Ctrl+Shift+↑/↓ |
| 그림 넣기 | 붙여넣거나 끌어다 놓는다. 2048px 이하 WebP로 줄이고 촬영 위치 정보를 지운다 |
| 링크 걸기 | 글자를 고르고 주소를 붙여넣거나 Ctrl+K |
| 발행 창 열기 | Ctrl+Enter. 할 일과 토글 제목에서는 체크하거나 펼친다 |
| 나만 보기 | 발행 창에서 초안을 고른다. 레포가 공개라 GitHub에서는 보인다 |
한 번 발행한 글의 파일 이름은 바꾸지 않는다. 파일 이름이 곧 주소다.

## 구조

서버와 데이터베이스가 없다. 글쓰기 화면이 GitHub API로 마크다운을 커밋하면, GitHub Actions가 Hugo로 빌드해 GitHub Pages에 올린다.

```mermaid
flowchart LR
  CMS["/admin/<br/>글쓰기 화면"] -->|GitHub API로 커밋| MD
  MD["content/posts/*.md<br/>static/images/"] --> H
  L["layouts/, assets/<br/>화면"] --> H
  subgraph GA["GitHub Actions"]
    H["hugo --gc --minify"] --> P["public/<br/>HTML, RSS, index.json"]
  end
  P --> PG["GitHub Pages"] --> U["방문자"]
```

| 경로 | 내용 |
|---|---|
| `content/posts/` | 글 |
| `static/images/` | 글에 넣은 그림 |
| `layouts/` | 페이지 틀. 제목 번호와 목차는 `_partials/headings.html` 이 만든다 |
| `assets/css/` | `tokens.css` 색, `article.css` 글 본문(미리보기와 공용), `site.css` 블로그 틀, `admin.css` 글쓰기 화면 |
| `assets/js/` | 검색, 문단 접기, 각주 미리 보기 |
| `assets/admin/` | 글쓰기 화면. `app.js` 가 시작점, `rich.js` 와 `blocks.js` 가 블록 편집기, `markdown.js` 가 마크다운 변환, `editor.js` 가 원문 편집기다. `vendor.js` 는 묶어 둔 외부 라이브러리다 |
| `tools/editor-vendor/` | `vendor.js` 를 다시 만드는 곳 (`npm install && npm run build`) |
| `tools/test/` | 마크다운 변환 시험 (`node --test tools/test/`) |
| `hugo.yaml` | 사이트 설정 |

쓰는 것: Hugo 0.172.1, Tiptap(블록 편집기), prosemirror-markdown(마크다운 변환), CodeMirror 6(원문 편집기), marked와 DOMPurify(미리보기), Pretendard(글쓰기 화면 글꼴).

## 내 컴퓨터에서 보기

```powershell
git config core.quotepath false   # 처음 한 번. 한글 파일 이름의 수정 시각을 읽는다
hugo server -D    # http://localhost:1313
```

Hugo 버전은 `.github/workflows/hugo.yaml` 에 적힌 것과 맞춘다. "최근 수정 시각"을 커밋에서 읽으므로 Git이 필요하다.