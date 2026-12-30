# juyeon120.github.io

공부한 것을 기록하는 기술 블로그. https://kimseongmo.com

Hugo + PaperMod 로 만들었고, `main`에 push하면 GitHub Actions가 빌드해 배포한다.

## 아키텍처

글은 마크다운 파일이고, 서버나 데이터베이스가 없다. 배포할 때 Hugo가 글을 HTML로 바꿔 두면 GitHub Pages가 그 파일을 그대로 보여 준다.

```mermaid
flowchart LR
  CMS["/admin/<br/>글쓰기 화면"] -->|저장하면 커밋| MD
  MD["content/posts/*.md<br/>글"] --> H
  CFG["hugo.yaml<br/>설정·메뉴"] --> H
  TH["themes/PaperMod<br/>테마 (서브모듈)"] --> H
  subgraph GA["GitHub Actions"]
    H["hugo --gc --minify"] --> P["public/<br/>HTML, RSS, index.json"]
  end
  P --> PG["GitHub Pages"] --> U["방문자"]
```

- 배포 과정은 `.github/workflows/hugo.yaml`에 있다. 빌드(`build`)와 배포(`deploy`)로 나뉘고, 배포는 GitHub가 발급하는 임시 토큰(OIDC)을 써서 따로 보관할 비밀 키가 없다.
- 주소는 GitHub Pages 설정의 커스텀 도메인을 따른다. 빌드할 때 `--baseURL` 로 넘겨서 `hugo.yaml` 의 `baseURL` 값을 덮어쓴다.
- Hugo 버전은 워크플로에 고정해 두었다. 로컬과 같은 버전을 써야 미리보기와 배포 결과가 같다.
- 검색도 서버 없이 된다. 빌드할 때 만든 `index.json`을 브라우저가 받아 Fuse.js로 찾는다.

## 기술

| 영역 | 사용한 것 |
|---|---|
| 사이트 생성 | Hugo extended 0.172.1 |
| 테마 | PaperMod (Git 서브모듈) |
| 글 | 마크다운 |
| 글쓰기 화면 | Sveltia CMS |
| 검색 | Fuse.js (테마에 포함) |
| 배포 | GitHub Actions → GitHub Pages |

## 구조

| 경로 | 내용 |
|---|---|
| `content/posts/` | 글. 파일 이름이 주소가 된다 |
| `content/archives.md`, `content/search.md` | 아카이브, 검색 페이지 |
| `archetypes/default.md` | 새 글의 기본 틀 |
| `static/admin/` | 글쓰기 화면과 설정 |
| `static/images/` | 글에 넣은 그림 |
| `hugo.yaml` | 사이트 설정, 메뉴, 글 주소 규칙, 검색 옵션 |
| `themes/PaperMod` | 테마 |

## 글 쓰기

https://kimseongmo.com/admin/ 에서 쓴다. 저장하면 `main`에 커밋되고 자동으로 배포된다.

- 화면은 [Sveltia CMS](https://sveltiacms.app)이고, 설정은 `static/admin/config.yml`에 있다.
- 로그인은 GitHub fine-grained 토큰으로 한다. 이 레포만 고르고 권한은 Contents: Read and write 하나면 된다.
- 그림은 `static/images/`에 저장된다.
- "초안"을 켜고 저장하면 사이트에 나오지 않는다. 레포가 공개라 GitHub에서는 보인다.
- 한 번 발행한 글의 파일 이름은 바꾸지 않는다 (주소가 바뀐다).

### 명령어로 쓸 때

```powershell
hugo new content posts/파일-이름.md   # 파일 이름이 주소가 된다: /posts/파일-이름/
hugo server -D                        # http://localhost:1313 미리보기 (-D: 초안 포함)
```

새 글은 `draft: true`로 생긴다. 발행할 때 `false`로 바꾸고 push한다.

## 클론할 때

테마가 서브모듈이라 `git clone --recurse-submodules`로 받는다.
