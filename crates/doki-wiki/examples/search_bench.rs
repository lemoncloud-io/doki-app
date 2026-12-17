//! 검색·문서 목록 측정 — 합성 보관함(1,000·3,000·10,000문서)을 임시 폴더에 만들고 잰다.
//! 사용: `cargo run --release -p doki-wiki --example search_bench [-- list|search|gate]`. ui-hangul-ignore: 개발자 도구
//! `gate` 는 10,000문서만 재고 마지막 줄에 `gate: met|missed` — 검색 중앙값과 warm 목록이 둘 다 목표 안이어야 met

use std::fmt::Write as _;
use std::fs;
use std::hint::black_box;
use std::path::Path;
use std::time::Instant;

use doki_wiki::{PageCache, list_doc_titles, list_docs, search_docs, vault_doc_paths};

const RUNS: usize = 11;
const COLD_TARGET_MS: f64 = 27.0;
const SEARCH_TARGET_MS: f64 = 8.0;
/// 10,000문서 목표 — 같은 상태로 다시 부를 때(warm). 이 기기에서 바꾸기 전 22.3·19.3ms, 바꾼 뒤 13.3·11.0ms(docs/perf/search.md)
const GATE_SEARCH_MS: f64 = 16.0;
const GATE_WARM_LIST_MS: f64 = 14.0;
const QUERIES: [&str; 4] = ["승인 병합", "설계 결정 기록", "고유77", "graph review"];

const WORDS: &[&str] = &[
    "위키",
    "문서",
    "자료",
    "정리",
    "검색",
    "그래프",
    "링크",
    "승인",
    "병합",
    "회의",
    "설계",
    "결정",
    "Knowledge",
    "vault",
    "commit",
    "index",
    "review",
    "graph",
    "기록",
    "팀",
];

/// 문서마다 다른 글 — 실제 글처럼 낱말이 섞이고 대부분의 문서는 드문 낱말을 갖지 않는다
fn body(i: usize, count: usize) -> String {
    let mut out = format!(
        "---\ntitle: 문서 {i}\ntags: [주제{}, 공통]\n---\n# 문서 {i}\n\n",
        i % 37
    );
    let mut seed = i.wrapping_mul(2_654_435_761).wrapping_add(17);
    for n in 0..420 {
        seed = seed
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        out.push_str(WORDS[(seed >> 33) % WORDS.len()]);
        out.push(if n % 18 == 17 { '\n' } else { ' ' });
        if n % 60 == 30 {
            let _ = write!(out, "[[문서 {}]] #태그{} ", (i + n) % count, n % 11);
        }
    }
    let _ = write!(out, "고유{i} ```\ncode #아님\n```\n");
    out
}

fn make_vault(dir: &Path, count: usize) {
    for i in 0..count {
        let folder = dir.join(format!("wiki/topic-{}", i % 40));
        fs::create_dir_all(&folder).expect("create the folder");
        fs::write(folder.join(format!("문서 {i}.md")), body(i, count)).expect("write a document");
    }
}

fn median(mut values: Vec<f64>) -> f64 {
    values.sort_by(f64::total_cmp);
    values[values.len() / 2]
}

fn timed(mut run: impl FnMut()) -> f64 {
    median(
        (0..RUNS)
            .map(|_| {
                let started = Instant::now();
                run();
                started.elapsed().as_secs_f64() * 1000.0
            })
            .collect(),
    )
}

fn verdict(value: f64, target: f64) -> &'static str {
    if value <= target { "met" } else { "missed" }
}

/// 파일을 읽기만 하는 시간 — 처음 여는 목록(cold)의 바닥
fn read_floor(vault: &Path) -> f64 {
    let paths = vault_doc_paths(vault).expect("paths");
    timed(|| {
        for (full, _) in &paths {
            black_box(fs::read(full).expect("read"));
        }
    })
}

/// 같은 상태로 다시 부를 때의 문서 목록(앱의 문서 목록 IPC 가 부르는 제목 목록)·검색 중앙값
fn warm(cache: &PageCache, vault: &Path, count: usize) -> (f64, f64) {
    list_doc_titles(cache, vault).expect("list");
    let list = timed(|| {
        assert_eq!(
            black_box(list_doc_titles(cache, vault).expect("list")).len(),
            count
        );
    });
    let docs = timed(|| {
        assert_eq!(
            black_box(list_docs(cache, vault).expect("list")).len(),
            count
        );
    });
    println!("warm n={count} list_doc_titles_warm_ms={list:.1} list_docs_warm_ms={docs:.1}");
    let mut all = Vec::new();
    for query in QUERIES {
        let ms = timed(|| {
            let hits = search_docs(cache, vault, query, None).expect("search");
            black_box(hits.len());
        });
        println!("query n={count} {query:?} median_ms={ms:.1}");
        all.push(ms);
    }
    (list, median(all))
}

/// 처음 여는 목록(cold)·다시 부르는 목록(warm)·읽기 바닥
fn list(vault: &Path, count: usize) {
    let cold = timed(|| {
        let docs = list_docs(&PageCache::default(), vault).expect("list");
        assert_eq!(black_box(docs).len(), count);
    });
    let titles = timed(|| {
        let docs = list_doc_titles(&PageCache::default(), vault).expect("list");
        assert_eq!(black_box(docs).len(), count);
    });
    println!(
        "list_doc_titles n={count} cold_ms={titles:.1} target_ms={COLD_TARGET_MS} {}",
        verdict(titles, COLD_TARGET_MS)
    );
    let cache = PageCache::default();
    list_docs(&cache, vault).expect("list");
    let warm = timed(|| {
        black_box(list_docs(&cache, vault).expect("list").len());
    });
    let floor = read_floor(vault);
    println!(
        "list_docs n={count} cold_ms={cold:.1} warm_ms={warm:.1} read_floor_ms={floor:.1} target_ms={COLD_TARGET_MS} {}",
        verdict(cold, COLD_TARGET_MS)
    );
}

fn gate(vault: &Path) {
    let count = 10_000;
    make_vault(vault, count);
    list(vault, count);
    let cache = PageCache::default();
    let (list, search) = warm(&cache, vault, count);
    let met = search <= GATE_SEARCH_MS && list <= GATE_WARM_LIST_MS;
    println!(
        "gate n={count} search_median_ms={search:.1} target_ms={GATE_SEARCH_MS} warm_list_ms={list:.1} target_ms={GATE_WARM_LIST_MS}"
    );
    println!("gate: {}", if met { "met" } else { "missed" });
}

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_default();
    let tmp = std::env::temp_dir().join(format!("doki-search-bench-{}", std::process::id()));
    if mode == "gate" {
        gate(&tmp.join("gate"));
        fs::remove_dir_all(&tmp).expect("remove the bench vault");
        return;
    }
    for count in [1000, 3000, 10_000] {
        let vault = tmp.join(count.to_string());
        make_vault(&vault, count);
        if mode != "search" {
            list(&vault, count);
        }
        if mode != "list" {
            let cache = PageCache::default();
            let (_, ms) = warm(&cache, &vault, count);
            println!(
                "search_docs n={count} median_ms={ms:.1} target_ms={SEARCH_TARGET_MS} {}",
                verdict(ms, SEARCH_TARGET_MS)
            );
        }
    }
    fs::remove_dir_all(&tmp).expect("remove the bench vault");
}
