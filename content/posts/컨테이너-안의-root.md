---
title: '컨테이너 안의 root 권한을 막아야 하나?'
date: '2027-01-02T18:08:08+09:00'
draft: true
tags:
  - 'Container'
summary: '.'
---

## 이 글을 쓰게 된 계기

개인 프로젝트로 배포 플랫폼을 만들고 있다. 사용자가 저장소를 push하면 빌드해서 띄워 주는 서비스라서, 내 서버에서 남이 짠 코드가 돌아가게 된다.

앱을 어디까지 가둘지 정하다가 **컨테이너 안에서 root로 실행하는 것을 허용할지** 고민하게 됐다.

처음에는 상관없다고 생각했다. 자기 앱 안에서만 root이고 내 서버의 root는 아니기 때문이다. 그런데 찾아보니 평소에만 맞는 말이었다.

## 결정 선택지

Kubernetes에는 Pod에 무엇까지 허용할지 정해 둔 기준이 있다. 그중 `baseline`과 `restricted`를 놓고 고민했다.

|  | baseline | restricted |
| --- | --- | --- |
| 관리자 권한(privileged)으로 실행 | 거부 | 거부 |
| 서버의 폴더를 붙이기(hostPath) | 거부 | 거부 |
| 컨테이너 안에서 root로 실행 | 허용 | 거부 |
| 위험한 시스템 콜 제한(seccomp) | 안 적어도 됨 | 꼭 켜야 함 |

`baseline`을 고르면 대부분의 이미지가 그대로 돌아간다.

`restricted`를 고르면 root로 시작하는 이미지가 거부된다. 공식 nginx 이미지나 `USER`를 적지 않은 Dockerfile이 여기에 걸린다.

## VM과 컨테이너의 차이

|  | VM | 컨테이너 |
| --- | --- | --- |
| 커널 | VM마다 따로 있다 | 서버의 커널을 같이 쓴다 |
| 서버에서 보면 | 컴퓨터 한 대 | 프로세스 |

컨테이너는 서버에서 도는 프로세스에 커널이 여러 제한을 걸어 둔 것이다.

| 제한 | 리눅스 기능 |
| --- | --- |
| 바깥이 안 보이게 한다 | namespace |
| 위험한 일을 못 하게 한다 | capabilities, seccomp |
| 자원을 정한 만큼만 쓰게 한다 | cgroup |

평소에는 이 제한 때문에 컨테이너 안의 root가 서버를 건드리지 못한다.

하지만 기본 설정에서는 컨테이너 안의 root와 서버의 root가 **같은 0번 사용자**다. 그래서 root로 돌던 컨테이너를 빠져나오면 서버에서도 root 권한을 갖게 된다고 Kubernetes 문서에 나와 있다.

서버의 root가 되면 그 서버에 떠 있는 다른 앱의 비밀 값과 데이터까지 볼 수 있다.

## 컨테이너에 어떤 경우에 구멍이 뚫리는가?

### 1. 설정을 잘못했을 때

버그가 없어도 뚫린다. 서버 쪽에서 허락해 준 것이기 때문이다.

- **관리자 권한으로 실행**: 앞에서 본 제한이 대부분 풀린다.
- **서버의 폴더를 붙임**: 서버의 `/`를 붙이면 그 안의 파일을 그대로 읽고 쓸 수 있다.

이 두 가지는 `baseline`만으로도 막힌다.

### 2. 컨테이너를 실행하는 도구에 버그가 있을 때

runc는 컨테이너를 실제로 띄우는 프로그램이다. 여기서 버그가 나온 적이 있다.

- **CVE-2019-5736**: 컨테이너 안에서 서버에 있는 runc 파일을 덮어쓸 수 있었다. Unit 42의 분석에 따르면 컨테이너 안에서 root여야 가능한 공격이었다.
- **CVE-2024-21626**: runc가 서버의 폴더를 연 채로 컨테이너를 시작해서, 그걸 통해 서버의 파일에 접근할 수 있었다.

### 3. 커널에 버그가 있을 때

커널을 같이 쓰기 때문에 커널의 버그는 컨테이너에도 영향을 준다.

2022년의 Dirty Pipe(CVE-2022-0847)는 읽기만 되는 파일을 덮어쓸 수 있는 버그였다. Datadog은 이 버그로 컨테이너에서 서버의 runc를 덮어쓰는 것을 보여 줬다.

이 버그는 root가 아닌 사용자도 쓸 수 있었다. root를 막는 것만으로는 부족하고 커널 업데이트도 해야 한다.

## 최종 선택 및 이유

root 실행을 막는 `restricted`로 정했다.

**1. 공격자가 컨테이너 안까지 쉽게 들어온다**

보통은 서버를 공격하려면 안으로 들어갈 방법부터 찾아야 한다. 그런데 이 플랫폼은 누가 코드를 올려도 컨테이너에 넣어 실행해 준다.

나쁜 코드를 올린 사람은 벌써 컨테이너 안에 들어와 있는 셈이다. 이제 컨테이너 밖으로 나가는 방법만 찾으면 된다.

**2. 밖으로 나왔을 때 할 수 있는 일이 다르다**

나쁜 앱이 구멍을 찾아서 컨테이너 밖으로 나왔다고 해 보자.

| 컨테이너 안에서 | 서버로 나오면 |
| --- | --- |
| root로 실행했다 | 서버에서도 root다. 다른 앱의 비밀번호를 읽고 서버 설정도 바꿀 수 있다 |
| 일반 사용자로 실행했다 | 서버에서도 일반 사용자다. 그런 파일은 권한이 없어서 못 연다 |

**3. 사용자가 고칠 수 있다**

대부분 Dockerfile에 사용자를 적고 파일 권한을 맞추면 된다.

```dockerfile
RUN useradd --uid 10001 app
USER 10001
```

`USER`에는 이름보다 숫자를 적는 게 좋다. 이름만 적으면 Kubernetes가 실행을 거부한다.

리눅스는 이름이 아니라 번호로 root를 구분한다. 0번이면 이름이 무엇이든 root다. `app`이 몇 번인지는 이미지 안의 `/etc/passwd` 파일에 적혀 있는데, Kubernetes는 컨테이너를 시작하기 전에 이 파일을 열어 보지 않는다.

그래서 `USER app`이라고만 적으면 `app`이 0번인지 아닌지 알 수 없다. `USER 10001`이라고 적으면 0번이 아닌 것을 바로 알 수 있다.

## 출처

- Kubernetes 문서, Pod Security Standards: https://kubernetes.io/docs/concepts/security/pod-security-standards/
- Kubernetes 문서, User Namespaces: https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/
- Unit 42, CVE-2019-5736 분석: https://unit42.paloaltonetworks.com/breaking-docker-via-runc-explaining-cve-2019-5736/
- Red Hat, CVE-2024-21626: https://access.redhat.com/security/vulnerabilities/RHSB-2024-001
- Datadog, Dirty Pipe: https://securitylabs.datadoghq.com/articles/dirty-pipe-container-escape-poc/
