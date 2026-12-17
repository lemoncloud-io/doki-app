# 검색·문서 목록 시간

`crates/doki-wiki` 의 `search_docs`·`list_doc_titles`·`list_docs` 는 부를 때마다 문서 루트를 훑어 파일의 시각·크기를 보고, 바뀐 파일만 다시 읽는다(`PageCache`).
1만 문서 보관함에서 그 확인이 검색 시간의 대부분이었다 — 맞는 문서가 하나도 없는 질의도 25.6ms 였다.
문서 루트 아래 폴더를 나눠 훑으며 폴더 항목에서 시각·크기를 얻고(파일마다 경로로 다시 stat 하지 않는다), 검색 스니펫을 나눠 만든 전후 측정.

## 재는 법

```sh
cargo run --release -p doki-wiki --example search_bench            # 1,000·3,000·10,000문서 — 목록 cold·warm·읽기 바닥, 검색
cargo run --release -p doki-wiki --example search_bench -- gate    # 10,000문서만, 마지막 줄 gate: met|missed
```

- 합성 보관함: 문서 하나에 낱말 420개(20개 낱말에서 고름)·링크·태그, `wiki/topic-0..39` 에 나눠 둔다. 각 값은 11회 중앙값.
- `cold` — 새 캐시로 처음 부른 목록(보관함을 처음 열 때). `warm` — 같은 캐시로 다시 부른 목록. `read_floor_ms` — 파일을 차례로 읽기만 하는 시간.
- 검색은 질의 넷("승인 병합"·"설계 결정 기록"·"고유77"·"graph review")의 중앙값.
- 다른 일로 기기가 바쁘면 값이 두세 배까지 흔들린다. 전후는 같은 시각에 번갈아 3회씩 잰다.

## 결과 (2026-12-17, macOS 개발 기기, release, 10,000문서)

| 값 | 전 | 후 |
|---|---:|---:|
| 검색 중앙값(warm) | 22.3ms | 13.3ms |
| 문서 목록(제목) warm | 19.3ms | 11.0ms |

- 전 = 커밋 679b429(측정 도구만 바꾼 판), 후 = 718c428. 같은 시각에 번갈아 3회 돌린 `gate` 줄의 중앙값.
- 처음 여는 목록(cold)은 손대지 않았다. 병렬로 읽어 이미 순차 읽기 바닥보다 짧다(cold 140ms, 읽기 바닥 183ms).

### 바닥

- 매 부름이 디스크를 본다 — "쓰자마자 다음 검색이 본다"(`src-tauri/tests/ipc_search.rs` `a_changed_document_is_read_again`)가 계약이다.
  1만 파일을 훑으며 시각·크기를 읽는 데 순차 16.3ms, 8갈래 7.0ms, 12갈래 7.2ms(APFS 에서 더 늘지 않는다). 검색은 그 위에 채점 약 2.5ms
  (질의 항마다 전 문서 부분 일치 횟수 1.8ms, 상위 20건 스니펫).
- 보관함 감시(`doki-vault` 의 OS 감시)가 "바뀐 것 없음"을 말하는 동안 지난 목록을 쓰면 검색 2.6ms·목록 0.4ms 까지 갔다.
  그러나 감시 알림은 쓰기보다 몇 ms 늦어 위 계약을 깬다 — 싣지 않았다.
- macOS 의 폴더 단위 메타데이터 읽기(getattrlistbulk)는 작업공간이 `unsafe_code = "forbid"` 라 쓰지 않는다.

## 예산

`node scripts/scorecard.mjs --only scale` 이 읽는다(n1000 두 줄). n10000 은 `gate` 의 목표와 같다.

```scorecard-budget
search.list_docs.n1000.cold_ms: 27
search.search_docs.n1000.median_ms: 8
search.search_docs.n10000.median_ms: 16
search.list_doc_titles.n10000.warm_ms: 14
```
