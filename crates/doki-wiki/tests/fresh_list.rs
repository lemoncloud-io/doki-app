//! 문서 목록·검색의 신선도 — 쓰자마자 다음 부름이 본다(감시를 기다리지 않는다). 나눠 훑은 목록은 `vault_doc_paths` 와 같다.
//! ui-hangul-ignore: 시험 데이터

use std::fs;
use std::path::Path;

use doki_wiki::{PageCache, list_doc_titles, search_docs, vault_doc_paths};

fn write(root: &Path, rel: &str, text: &str) {
    let path = root.join(rel);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn rels(cache: &PageCache, dir: &Path) -> Vec<String> {
    let mut rels: Vec<String> = list_doc_titles(cache, dir)
        .unwrap()
        .into_iter()
        .map(|d| d.rel)
        .collect();
    rels.sort();
    rels
}

#[test]
fn the_list_matches_the_doc_paths_on_an_awkward_tree() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    for rel in [
        "wiki/a.md",
        "wiki/deep/er/b.md",
        "wiki/deep/c.txt",
        "wiki/.hidden/d.md",
        "wiki/node_modules/e.md",
        "wiki/deep/.hidden/g.md",
        "wiki/deep/node_modules/h.md",
        "wiki/deep/.dot.md",
        "projects/doki/raw/초안.md",
        "projects/x.md",
        "areas/daily/2026-12-17.md",
        "private/일기.md",
        "raw/원본.md",
        "Clippings/clip.md",
        "templates/t.md",
        "README.md",
        ".git/HEAD.md",
        "docs/.trash/f.md",
        "outputs/r.md",
    ] {
        write(dir, rel, "# 제목\n\n본문");
    }
    fs::create_dir_all(dir.join("wiki/empty")).unwrap();
    let mut want: Vec<String> = vault_doc_paths(dir)
        .unwrap()
        .into_iter()
        .map(|(_, rel)| rel)
        .collect();
    want.sort();
    assert_eq!(rels(&PageCache::default(), dir), want);
    // 다시 불러도(캐시를 쓰는 길) 같다
    let cache = PageCache::default();
    rels(&cache, dir);
    assert_eq!(rels(&cache, dir), want);
}

#[test]
fn a_write_shows_in_the_very_next_list_and_search() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    write(dir, "wiki/a.md", "# 사과\n\n붉은 열매");
    write(dir, "wiki/b.md", "# 배\n\n노란 열매");
    let cache = PageCache::default();
    assert_eq!(rels(&cache, dir), ["wiki/a.md", "wiki/b.md"]);
    assert!(search_docs(&cache, dir, "포도", None).unwrap().is_empty());

    write(dir, "wiki/a.md", "# 사과\n\n포도 맛이 난다");
    let hits: Vec<String> = search_docs(&cache, dir, "포도", None)
        .unwrap()
        .into_iter()
        .map(|h| h.rel)
        .collect();
    assert_eq!(hits, ["wiki/a.md"]);

    write(dir, "wiki/sub/c.md", "# 감");
    assert_eq!(
        rels(&cache, dir),
        ["wiki/a.md", "wiki/b.md", "wiki/sub/c.md"]
    );

    fs::remove_file(dir.join("wiki/a.md")).unwrap();
    assert_eq!(rels(&cache, dir), ["wiki/b.md", "wiki/sub/c.md"]);
}
