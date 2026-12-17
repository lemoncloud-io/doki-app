---
type: decision
title: 검색·문서 목록은 매 부름 디스크를 본다 — 감시를 믿으면 12배 빠르지만 쓰자마자 보는 계약을 깬다
date: 2026-12-17
sources: [docs/perf/search.md, src-tauri/tests/ipc_search.rs, crates/doki-wiki/src/docs.rs]
retire-when: "쓰자마자 다음 검색이 본다" 계약(ipc_search a_changed_document_is_read_again)을 감시 알림 뒤로 늦춰도 된다고 정할 때
---

# 검색·문서 목록은 매 부름 디스크를 본다 — 감시를 믿으면 12배 빠르지만 쓰자마자 보는 계약을 깬다

## Context

1만 문서 보관함에서 검색 한 번이 약 22ms(같은 기기, 부하에 따라 31ms), 문서 목록 한 번이 약 19ms 였다. 쪼개 재 보니
맞는 문서가 없는 질의도 25.6ms — 시간은 BM25 채점이 아니라 `PageCache` 가 부를 때마다 문서 루트를 훑고 파일 1만 개를
stat 하는 신선도 확인에 들었다. 목표는 10배(검색 3ms)였다.

## Findings

| 판 | 검색 중앙값 | 문서 목록 warm | 쓰자마자 보임 |
|---|---:|---:|---|
| 전(훑은 뒤 경로마다 stat) | 22.3ms | 19.3ms | 예 |
| 감시를 믿는 스냅숏 | 2.6ms | 0.4ms | 아니오 — 알림이 몇 ms 늦다 |
| 실은 판(나눠 훑으며 폴더 항목의 시각·크기) | 13.3ms | 11.0ms | 예 |

- 동기 신선도의 바닥: 1만 파일 훑기+메타데이터 8갈래 7.0ms(12갈래 7.2ms — APFS 에서 더 늘지 않는다) + 채점 약 2.5ms.
- 채점 안: 질의 항마다 전 문서 부분 일치 횟수 1.8ms, 상위 20건 스니펫 약 1ms(지금은 나눠 만든다).
- 처음 여는 목록(cold)은 병렬 읽기라 이미 순차 읽기 바닥보다 짧다 — 손대지 않았다.

## Decisions

- **매 부름이 디스크를 본다.** `src-tauri/tests/ipc_search.rs` `a_changed_document_is_read_again` 가 "파일을 쓴 바로 다음 검색이 새 글을 찾는다"를
  고정한다. 감시(`doki-vault` notify)의 원시 이벤트도 쓰기보다 몇 ms 늦어, 감시를 믿는 스냅숏은 이 시험을 깼다.
- **훑기와 stat 을 한 번에.** 문서 루트 아래 폴더를 나눠 훑고 시각·크기는 폴더 항목에서 얻는다(`doc_stamps`). 목록·순서·오류는 `vault_doc_paths` 와 같다.
- **예산은 `docs/perf/search.md`** 의 `scorecard-budget` — 1만 문서 검색 16ms·목록 14ms.

## Rejected

- 역색인 — 검색이 부분 문자열 횟수를 세므로(한글 부분 일치) 단순 토큰 색인은 대조 픽스처 답을 바꾼다. 게다가 시간은 채점에 있지 않았다.
- 감시를 믿는 스냅숏 — 위 계약. 대조 시험을 기다리게 바꾸는 것은 시험 완화라 사람 판단으로 넘겼다.
- macOS 폴더 단위 메타데이터(getattrlistbulk) — 작업공간이 `unsafe_code = "forbid"`.
- 디스크에 남는 색인 — 무효화 위험.

## Open

- 감시 신뢰판을 실을지: 앱 안 저장은 렌더러 목록이 300ms 디바운스 뒤에야 바뀌어 화면과 어긋나지 않지만, 밖에서 쓴 직후 몇 ms 안의 검색은 옛 글을 본다.
- `wiki_list_tags` 는 본문까지 복사하는 `list_docs` 를 쓴다(1만 문서 warm 약 16ms) — 태그만 내는 길이 따로 있으면 더 줄어든다.

## Provenance
- session: 2026-12-17, lemoncloud-io/doki-app
- commits: 679b429, 718c428, 686c37a, 00920fa
- sources: docs/perf/search.md, src-tauri/tests/ipc_search.rs, crates/doki-wiki/src/docs.rs
