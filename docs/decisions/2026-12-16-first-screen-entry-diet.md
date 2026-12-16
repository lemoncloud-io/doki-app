---
type: decision
title: 첫 화면 JS 는 515 KB 에서 멈춘다 — 남은 몫은 React 바닥·보이는 셸·동기 시험이 붙든 대화상자다
date: 2026-12-16
sources: [scripts/entry-size.mjs, scripts/i18n-boot-check.mjs, src/renderer/src/lib/tauri-api/lazy-api.ts]
retire-when: 동기로 열림을 보는 dom 시험(휴지통·이미지 확대·작성란 확인 대화상자)이 지연 받기를 허용하도록 바뀔 때
---

# 첫 화면 JS 는 515 KB 에서 멈춘다 — 남은 몫은 React 바닥·보이는 셸·동기 시험이 붙든 대화상자다

## Context

첫 화면 묶음(`pnpm build:web && node scripts/entry-size.mjs`)이 766,355 B(상한 800,000 B)였다. 요청은 200 KB 이하,
vitest·웹 e2e 는 그대로. React 19 + ReactDOM 만 esbuild 로 압축해도 222,729 B 라 200 KB 는 React 를 바꾸지 않고는 닿지
않는다. 앞선 지연 받기 작업 뒤 묶음이 722,188 B 에서 다시 766,355 B 로 자란 적이 있어, 이긴 숫자를 상한으로 잠그는 것도 목표였다.

## Findings

도달 515,090 B(-33%). 상한은 550,000 B 로 낮췄다. 슬라이스별: 트리 메뉴·팔레트·위키화 칸 지연 → 688,468 B,
사전 나머지 영역 지연 → 641,912 B, IPC 어댑터 몸통 지연 → 527,197 B, 변경 카드·대화 목록 지연 → 515,075 B.

첫 묶음에 남은 몫(이 빌드의 sourcemap 실측):

| 몫 | 바이트 | 남은 까닭 |
|---|---|---|
| react-dom + react + scheduler | 223,514 | 바닥 — React 는 바꾸지 않는다 |
| radix 대화상자 묶음 + 의존 | 40,215 | 휴지통·이미지 확대·작성란 확인 대화상자를 dom 시험이 동기로 연다 |
| tailwind-merge | 28,846 | 클래스 병합 동작이 바뀌면 화면이 어긋날 위험 |
| 채팅 칸 | 약 49K | 첫 화면에 보이는 셸 |
| 레이아웃 + 트리 | 약 37K | 첫 화면에 보이는 셸 |
| 부트 사전 | 약 44K | 보이는 셸이 읽는 영역 |

## Decisions

- **한국어 사전은 부트(`ko/boot.ts`)와 나머지(`ko/rest.ts`)로 나눈다.** 나머지는 첫 페인트 뒤에 받고 `lazyPart` 가 함께
  기다린다. 첫 묶음이 나머지 영역을 읽지 않는지는 `check:entry` 의 `i18n-boot-check.mjs` 가 빌드 산출물에서 본다 —
  압축 뒤에도 속성 이름은 남는다. 구조 분해·`props.t.home` 꼴은 못 잡는다(사전은 useT·getT·currentT 로 바로 읽는다).
- **`window.api` 는 프록시(`lazy-api.ts`)로 먼저 설치하고 어댑터 몸통은 창이 뜨자마자 받는다.** 동기 메서드
  `initialTheme`·`initialLanguage` 만 `bootApi` 가 바로 답한다. 몸통 전 부름은 몸통을 받은 뒤 넘기고, `on*` 구독은
  해제 함수를 바로 돌려준다. 사전 나머지를 못 받아도 IPC 는 막지 않는다.
- **창을 연 직후 Rust 푸시는 일찍 듣는다(`core.ts` `listenEarly`).** 첫 구독자에게 넘기고 이름당 100개까지만 쥔다 —
  없으면 창 연 직후 AI 실행 요청을 launch e2e 5회 중 2회 잃었다.
- **몸통 전 부름의 결과는 다음 태스크(setTimeout)에서 정착한다.** 마이크로태스크로 정착하면 웹뷰 밖에서 기다리는
  CDP awaitPromise(Playwright `evaluate`)가 "수거됨"으로 잃었다(8/8 실패 → 0/8). 앱 안 동작은 같다.
- **상한은 550,000 B 로 잠근다** — 도달치 + 여유 약 7%.

## Rejected

- React 교체(Preact) — radix·react-force-graph·테스트 라이브러리 호환 위험.
- 대화상자·작성란 보조 지연 — 동기로 열림을 보는 dom 시험(`file-tree.dom.test.tsx`, `chat-thread.dom.test.tsx`,
  `chat-permission.dom.test.tsx`)을 바꿔야 한다. 시험을 바꾸지 않는 것이 이 작업의 불변식이었다.
- 나머지 사전을 첫 페인트 전에 await — 바이트를 옮길 뿐 첫 화면은 늦어진다.
- 정착 문제를 시험 도우미에서 고치기 — e2e spec 을 바꾸지 않는 불변식 때문에 앱 쪽에서 다음 태스크로 미뤘다.

## Open

- 동기 dom 시험을 지연 대화상자를 허용하도록 바꿀지(바꾸면 약 40 KB 더 뺄 수 있다 — 미측정).
- `web:state`·`web:open-request`·`vault:sync-changed` 는 `APP_EVENTS` 밖이라 일찍 듣지 않는다.
- 사전 나머지를 못 받으면 어댑터의 실패 문장 변환이 없는 영역을 읽어 원래 오류를 가릴 수 있다.

## Provenance
- session: 2026-12-16, lemoncloud-io/doki-app
- commits: 30ad0cc, b7896ba, 49ae656, 0d86cd8, 671babb
- sources: scripts/entry-size.mjs, scripts/i18n-boot-check.mjs, src/renderer/src/lib/tauri-api/lazy-api.ts, src/renderer/src/lib/tauri-api/core.ts
