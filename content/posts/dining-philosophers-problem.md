---
title: 'Dining philosophers problem'
date: '2027-01-02T17:18:24+09:00'
draft: true
tags:
  - 'OS'
summary: '교착 상태를 막는 것과 아무도 굶지 않는 것은 다른 문제다'
---

## 이게 무엇인가?

<br>

Five philosophers dine together at the same table. Each philosopher has their own place at the table. There is a fork between each plate. The dish served is a kind of spaghetti which has to be eaten with two forks. Each philosopher can only alternately think and eat. Moreover, a philosopher can only eat their spaghetti when they have both a left and right fork. Thus two forks will only be available when their two nearest neighbors are thinking, not eating. After an individual philosopher finishes eating, they will put down both forks. The problem is how to design a regimen such that no philosopher will starve, assuming that no philosopher can know when others may want to eat or think?

---

**다섯 명의 철학자**가 하나의 원탁에 앉아 식사를 한다. 각각의 철학자들 사이에는 **포크가 하나씩** 있고, 앞에는 접시가 있다. 접시 안에 든 요리는 **양손에 포크를 하나씩 잡고 사용해 먹어야만 하는** [스파게티](https://namu.wiki/w/%EC%8A%A4%ED%8C%8C%EA%B2%8C%ED%8B%B0 "스파게티") 이다. 그리고 각각의 철학자는 다른 철학자에게 말을 할 수 없으며, 번갈아가며 각자 식사하거나 생각하는 것만 가능하다. **따라서 식사를 하기 위해서는 왼쪽과 오른쪽의 인접한 철학자가 모두 식사를 하지 않고 생각하는 중이어야 한다.** **또한 식사를 마치고 나면, 왼손과 오른손에 든 포크를 다른 철학자가 쓸 수 있도록 내려놓아야 한다.** 마지막으로, 각 철학자는 서로가 배가 고픈지 단지 생각하는 중인지 알 수 없다고 가정한다. 이 때, 어떤 철학자도 굶지 않고 식사할 수 있도록 하는 방법은 무엇인가? -출처 나무위키-

<br>

그렇단다.

<br>

## 그래서 이게 왜 중요한데?

철학자를 **스레드**로, 포크를 **잠금**(lock)으로 바꾸면 컴퓨터에서 늘 일어나는 일이 된다. 여럿이 한정된 자원을 나눠 쓰는데, 일을 하려면 자원이 두 개 이상 필요한 상황이다.

원래도 컴퓨터 문제였다. 1965년에 다익스트라가 [시험 문제로 낸 것](https://en.wikipedia.org/wiki/Dining_philosophers_problem)이고, 처음에는 컴퓨터들이 테이프 장치를 두고 다투는 이야기였다.

| 식탁 | 컴퓨터 |
| --- | --- |
| 철학자 | 스레드, 프로세스, 트랜잭션 |
| 포크 | 잠금, DB의 행, GPU |
| 식사 | 자원을 다 잡고 하는 작업 |
| 모두 굶음 | 교착 상태(deadlock) |
| 한 명만 굶음 | 기아(starvation) |

### 가장 쉬운 방법은 멈춘다

"왼쪽 포크를 집고, 오른쪽 포크를 집고, 먹는다"로 짜 봤다.

```python
import sys, threading, time

N = 5
forks = [threading.Lock() for _ in range(N)]
meals = [0] * N

def philosopher(i):
    first, second = i, (i + 1) % N       # 왼쪽, 오른쪽
    if "ordered" in sys.argv:
        first, second = sorted((first, second))
    for _ in range(3):
        with forks[first]:
            time.sleep(0.1)              # 다들 한쪽을 집을 시간
            with forks[second]:
                meals[i] += 1

for i in range(N):
    threading.Thread(target=philosopher, args=(i,), daemon=True).start()

time.sleep(5)
print(meals)
```

그냥 실행하면 5초 뒤에 `[0, 0, 0, 0, 0]`이 나온다. 다섯 명이 동시에 왼쪽 포크를 집고, 서로 오른쪽 포크를 기다리느라 **아무도 한 번도 못 먹었다**.

에러도 안 나고 CPU도 안 쓴다. 그냥 조용히 멈춘다. 게다가 `sleep`을 빼면 타이밍이 맞을 때만 멈춰서, 테스트에서는 멀쩡하다가 운영에서 터질 수 있다.

### 실제로는 이런 데서 나온다

- **DB**: A가 B에게, B가 A에게 동시에 송금하면 두 트랜잭션이 서로 상대가 잠근 행을 기다린다.
- **Kubernetes**: 학습 작업 두 개가 GPU를 반씩 잡으면 둘 다 나머지를 기다리며 시작을 못 한다.

<br>

## 이걸 어떻게 해결하고, 그 해결책이 푸는 문제가 정확히 뭔데?

풀어야 할 문제는 하나가 아니라 셋이다. 해결책마다 푸는 범위가 다르다.

- **교착 상태**: 모두가 서로를 기다리며 멈춘다.
- **기아**: 전체는 돌아가는데 누군가는 계속 못 먹는다.
- **낭비**: 같이 먹을 수 있는데 기다린다. 포크가 5개니 최대 2명이 동시에 먹을 수 있다.

### 교착 상태의 조건

교착 상태는 [네 가지가 모두 맞아야](<https://en.wikipedia.org/wiki/Deadlock_(computer_science)>) 생긴다. 그래서 **하나만 깨면 된다**.

| 조건 | 식탁에서는 |
| --- | --- |
| 상호 배제 | 포크 하나는 한 명만 쓴다 |
| 점유 대기 | 하나를 쥔 채 다른 하나를 기다린다 |
| 비선점 | 남이 쥔 포크를 뺏을 수 없다 |
| 순환 대기 | 기다리는 관계가 한 바퀴 돈다 |

### 해결책

**1. 포크에 번호를 매기고 작은 번호부터 집는다**

위 코드를 `ordered`를 붙여 실행하면 `[3, 3, 3, 3, 3]`이 나온다. 전원이 세 번씩 다 먹었다.

바뀐 것은 4번 철학자뿐이다. 혼자만 오른쪽(0번 포크)부터 집게 되면서 **순환 대기**가 깨진다.

**2. 한 번에 네 명까지만 앉힌다**

네 명이 하나씩 집어도 포크가 하나 남으니 누군가는 반드시 먹는다. 이것도 **순환 대기**를 깬다.

**3. 둘 다 집을 수 있을 때만 집는다**

하나만 쥐고 기다리는 일이 없으니 **점유 대기**가 깨진다.

대신 기아가 생길 수 있다. 0번과 2번이 번갈아 먹으면 그 사이에 앉은 1번은 두 포크가 동시에 비는 순간을 못 만난다. 0, 1, 2번만 앉히고 0번과 2번의 식사가 겹치게 해서 5초 돌려 보니 `[39, 0, 38, 0, 0]`이었다. **1번은 한 번도 못 먹었다.**

**4. 못 집으면 내려놓고 다시 시도한다**

쥔 포크를 도로 내놓게 하니 **비선점**이 깨진다. 다만 다섯 명이 똑같이 집었다 내려놓기를 반복하면 바쁘기만 하고 아무도 못 먹는다. 이것을 라이브락(livelock)이라고 하고, 기다리는 시간을 제각각으로 두어 피한다.

**5. 포크를 달라고 서로 요청한다 (Chandy/Misra, 1984)**

먹고 난 포크는 "더럽다"고 표시하고, 옆 사람이 달라고 하면 닦아서 넘긴다. 방금 먹은 사람이 양보하게 되니 기아까지 풀린다.

대신 철학자끼리 말을 해야 해서, 문제에 있던 "말을 할 수 없다"는 조건을 어긴다.

### 비교

| 방법 | 교착 상태 | 기아 | 단점 |
| --- | --- | --- | --- |
| 번호 순서 | 없음 | 줄을 세우면 없음 | 쓸 자원을 미리 알아야 한다 |
| 네 명까지 | 없음 | 줄을 세우면 없음 | 인원을 세는 곳이 필요하다 |
| 둘 다 한꺼번에 | 없음 | 생길 수 있음 | 상태를 한곳에서 봐야 한다 |
| 내려놓고 재시도 | 없음 | 생길 수 있음 | 라이브락, 헛수고 |
| 서로 요청 | 없음 | 없음 | 메시지를 주고받아야 한다 |

"줄을 세우면"은 포크를 먼저 기다린 사람에게 먼저 준다는 뜻이다. 잠금이 이 순서를 지켜 주지 않으면 여기서도 누군가 계속 밀릴 수 있다.

### 실제로는 뭘 쓰나

- **번호 순서**: [PostgreSQL 문서](https://www.postgresql.org/docs/current/explicit-locking.html)는 모든 프로그램이 같은 순서로 잠그는 것을 가장 좋은 방어로 꼽는다. 송금이라면 계좌 번호가 작은 쪽부터 잠근다.
- **들키면 끊기**: 그래도 교착 상태가 생기면 PostgreSQL이 찾아내 트랜잭션 하나를 취소한다. 취소된 쪽은 다시 시도하면 된다. 이것도 **비선점**을 깨는 방법이다.
- **한꺼번에**: Kubernetes의 [Kueue](https://kueue.sigs.k8s.io/docs/tasks/manage/setup_wait_for_pods_ready/)는 `waitForPodsReady`를 켜면 작업의 Pod가 모두 뜨는지 지켜보고, 안 되면 작업을 통째로 내보내 다시 줄을 세운다.

## 결론

교착 상태를 막았다고 끝이 아니다. **멈추지 않는 것**과 **아무도 굶지 않는 것**은 다른 문제다.

문제가 물은 것은 "어떤 철학자도 굶지 않는 방법"이니, 교착 상태만 없애면 절반만 푼 셈이다.
