---
title: 'Dining philosophers problem'
date: '2027-01-02T17:43:26+09:00'
draft: true
tags:
  - 'OS'
summary: '철학자 다섯 명과 포크 다섯 개로 보는 교착 상태와 기아'
---

## 이게 무엇인가?

> Five philosophers dine together at the same table. Each philosopher has their own place at the table. There is a fork between each plate. The dish served is a kind of spaghetti which has to be eaten with two forks.
>
> Each philosopher can only alternately think and eat. Moreover, a philosopher can only eat their spaghetti when they have both a left and right fork. Thus two forks will only be available when their two nearest neighbors are thinking, not eating. After an individual philosopher finishes eating, they will put down both forks.
>
> The problem is how to design a regimen such that no philosopher will starve, assuming that no philosopher can know when others may want to eat or think?
>
> 출처: [Wikipedia](https://en.wikipedia.org/wiki/Dining_philosophers_problem)

> **다섯 명의 철학자**가 하나의 원탁에 앉아 식사를 한다. 각각의 철학자들 사이에는 **포크가 하나씩** 있고, 앞에는 접시가 있다. 접시 안에 든 요리는 **양손에 포크를 하나씩 잡고 사용해 먹어야만 하는** [스파게티](https://namu.wiki/w/%EC%8A%A4%ED%8C%8C%EA%B2%8C%ED%8B%B0 "스파게티")이다.
>
> 그리고 각각의 철학자는 다른 철학자에게 말을 할 수 없으며, 번갈아가며 각자 식사하거나 생각하는 것만 가능하다. **따라서 식사를 하기 위해서는 왼쪽과 오른쪽의 인접한 철학자가 모두 식사를 하지 않고 생각하는 중이어야 한다.** **또한 식사를 마치고 나면, 왼손과 오른손에 든 포크를 다른 철학자가 쓸 수 있도록 내려놓아야 한다.**
>
> 마지막으로, 각 철학자는 서로가 배가 고픈지 단지 생각하는 중인지 알 수 없다고 가정한다. 이때, 어떤 철학자도 굶지 않고 식사할 수 있도록 하는 방법은 무엇인가?
>
> 출처: 나무위키

<br>

그렇단다.

<br>

## 그래서 이게 왜 중요한데?

철학자는 **프로그램**이고, 포크는 **한 번에 하나만 쓸 수 있는 자원**을 의미한다.

1965년에 [다익스트라가 낸 시험 문제](https://en.wikipedia.org/wiki/Dining_philosophers_problem)다.

| 식탁 | 컴퓨터 |
| --- | --- |
| 철학자 | 동시에 돌아가는 프로그램 (스레드, 프로세스) |
| 포크 | 한 번에 하나만 쓸 수 있는 자원 (잠금, DB의 행, GPU) |
| 식사 | 필요한 자원을 다 잡고 일하기 |
| 다 같이 굶음 | 교착 상태(deadlock) |
| 한 명만 계속 굶음 | 기아(starvation) |

잠금(lock)이 걸리면 풀릴 때까지 다음 프로그램은 기다린다.

### 이렇게 풀까?

제일 먼저 떠오르는 방법은 이렇다.

1. 왼쪽 포크를 집는다.
2. 오른쪽 포크를 집는다.
3. 먹고 나서 둘 다 내려놓는다.

그런데 다섯 명이 동시에 왼쪽을 집으면 남는 포크가 없다. 다들 오른쪽 포크를 기다리는데, 그걸 쥔 옆 사람도 똑같이 기다리고 있다. **아무도 안 내려놓으니 영원히 못 먹는다.** 이게 교착 상태다.

항상 이러면 차라리 찾기 쉬울 텐데, 타이밍이 겹칠 때만 멈추고 오류도 발생하지 않는다. 그래서 테스트할 때는 멀쩡하다가 실제 서비스에서 멈출 수 있다.

### 예시

- **송금**: A는 B에게, B는 A에게 동시에 돈을 보낸다. 한쪽은 A 계좌를 잠그고 B 계좌를 기다리고, 다른 쪽은 B 계좌를 잠그고 A 계좌를 기다린다.
- **GPU**: GPU가 4개 있는데, 4개씩 필요한 학습 작업 두 개가 2개씩 나눠 잡았다. 둘 다 나머지 2개를 기다리느라 시작을 못 한다.

<br>

## 그렇다면 이걸 어떻게 해결하고, 그 해결책이 정확히 무엇을 푸는가?

풀어야 할 건 이 세 가지다. 해결책마다 풀어 주는 게 다르다.

- 다 같이 멈추면 안 된다. (교착 상태)
- 한 명만 계속 굶어도 안 된다. (기아)
- 먹을 수 있는 사람을 괜히 기다리게 하면 아깝다. 포크가 5개니까 동시에 2명까지는 먹을 수 있다.

### 교착 상태의 조건

아래 [네 가지가 다 맞아야](<https://en.wikipedia.org/wiki/Deadlock_(computer_science)>) 교착 상태가 생긴다. 그래서 **하나만 못 하게 막으면 된다**.

| 조건 | 식탁에서는 |
| --- | --- |
| 상호 배제 | 포크 하나는 한 명만 쓴다 |
| 점유 대기 | 하나를 쥔 채로 다른 하나를 기다린다 |
| 비선점 | 남이 쥔 포크를 못 뺏는다 |
| 순환 대기 | 서로 기다리는 줄이 한 바퀴 돌아 이어진다 |

### 해결책

**1. 번호가 작은 포크부터 집는다**

포크에 0번부터 4번까지 번호를 붙인다. 0번 철학자 앞에는 0번과 1번, 1번 철학자 앞에는 1번과 2번이 있다. 한 바퀴를 돌아서 4번 철학자 앞에는 4번과 0번이 있다.

작은 번호부터 집으라고 하면 다들 왼쪽부터 집는데, 4번 철학자만 오른쪽에 있는 0번부터 집는다. 그러면 다섯 명이 동시에 왼쪽을 쥘 일이 없다. **순환 대기**를 막은 것이다.

**2. 네 명까지만 앉힌다**

네 명이 하나씩 집어도 포크가 하나 남는다. 그러면 누군가는 두 개를 채워서 먹을 수 있다. 이것도 **순환 대기**를 막는다.

**3. 두 개 다 비었을 때만 집는다**

하나만 쥐고 기다리는 사람이 없어진다. **점유 대기**를 막은 것이다.

대신 굶는 사람이 생길 수 있다. 0번이 다 먹기 전에 2번이 먹기 시작하고, 2번이 다 먹기 전에 0번이 또 먹는다고 해 보자. 사이에 앉은 1번은 양쪽 포크가 같이 비는 때가 없어서 계속 못 먹는다.

**4. 못 집으면 내려놓고 다시 해 본다**

쥔 포크를 도로 내놓게 하니 **비선점**을 막은 것이다.

그런데 다섯 명이 똑같이 집었다가 똑같이 내려놓으면 계속 그것만 반복한다. 이걸 라이브락(livelock)이라고 한다. 그래서 다시 집기 전에 기다리는 시간을 사람마다 다르게 준다.

**5. 옆 사람에게 포크를 달라고 한다 (Chandy/Misra, 1984)**

먹고 난 포크는 더러운 포크가 된다. 옆 사람이 달라고 하면 더러운 포크는 닦아서 줘야 한다. 방금 먹은 사람이 양보하는 셈이라 계속 굶는 사람도 안 생긴다.

다만 "다른 철학자에게 말을 할 수 없다"는 원래 조건은 어기게 된다.

### 비교

다섯 가지 모두 교착 상태는 막는다. 차이는 굶는 사람이 생기느냐다.

| 방법 | 계속 굶는 사람 | 아쉬운 점 |
| --- | --- | --- |
| 작은 번호부터 | 먼저 온 순서대로 주면 없다 | 어떤 자원을 쓸지 미리 알아야 한다 |
| 네 명까지만 | 먼저 온 순서대로 주면 없다 | 몇 명 앉았는지 세야 한다 |
| 둘 다 비었을 때만 | 생길 수 있다 | 포크 상태를 한곳에서 봐야 한다 |
| 내려놓고 다시 | 생길 수 있다 | 헛수고가 많고 라이브락이 생길 수 있다 |
| 달라고 하기 | 없다 | 서로 말을 해야 한다 |

### 사례

[PostgreSQL 문서](https://www.postgresql.org/docs/current/explicit-locking.html)는 **다들 같은 순서로 잠그는 게** 제일 좋은 방법이라고 한다. 1번 방법과 같다. 송금이라면 계좌 번호가 작은 쪽부터 잠그면 된다.

그래도 교착 상태가 생기면 PostgreSQL이 알아서 찾아내고, 한쪽 작업을 취소해 버린다. 취소된 쪽은 다시 하면 된다.

GPU 예시 같은 상황은 Kubernetes에서 [Kueue](https://kueue.sigs.k8s.io/docs/tasks/manage/setup_wait_for_pods_ready/)로 피할 수 있다. `waitForPodsReady`를 켜면 작업에 필요한 Pod가 다 떴는지 보고, 안 떴으면 그 작업을 통째로 빼서 다시 줄을 세운다.

이렇게 필요한 만큼 다 잡을 수 있을 때만 시작하게 하는 것을 **갱 스케줄링**이라고 한다. Kubernetes 자체에도 [1.37부터 베타로](https://kubernetes.io/docs/concepts/scheduling-eviction/gang-scheduling/) 들어 있는데, 기본으로는 꺼져 있다.

## 결론

다 같이 멈추는 것만 막으려면 작은 번호부터 집게 하면 된다.

문제에서 물어본 건 아무도 안 굶는 방법이니까, 거기에 **먼저 기다린 사람부터 준다**는 규칙까지 있어야 한다.
