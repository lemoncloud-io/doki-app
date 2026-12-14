//! 이름 바꾼 뒤 링크 고침 — 위키링크·상대 마크다운 링크·폴더. ui-hangul-ignore: 테스트 코드
use std::fs;
use std::path::Path;

use doki_wiki::relink_after_rename;

fn put(dir: &Path, rel: &str, text: &str) {
    let full = dir.join(rel);
    fs::create_dir_all(full.parent().unwrap()).unwrap();
    fs::write(full, text).unwrap();
}

fn get(dir: &Path, rel: &str) -> String {
    fs::read_to_string(dir.join(rel)).unwrap()
}

/// 이름 바꾸기는 호출 쪽 일 — 여기서는 파일을 먼저 옮기고 링크 고침만 부른다
fn rename(dir: &Path, old: &str, new: &str) -> Vec<String> {
    fs::rename(dir.join(old), dir.join(new)).unwrap();
    relink_after_rename(dir, old, new).unwrap().edited
}

#[test]
fn wikilink_keeps_heading_alias_embed() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/a.md", "# A\n");
    put(
        d,
        "wiki/x.md",
        "[[a]] [[a#h|별칭]] ![[a]] [[A]] [[other]] [[a\\|표]]\n",
    );
    let edited = rename(d, "wiki/a.md", "wiki/b.md");
    assert_eq!(edited, vec!["wiki/x.md"]);
    assert_eq!(
        get(d, "wiki/x.md"),
        "[[b]] [[b#h|별칭]] ![[b]] [[b]] [[other]] [[b\\|표]]\n"
    );
}

#[test]
fn wikilink_skips_code_and_urls() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/a.md", "# A\n");
    put(
        d,
        "wiki/x.md",
        "`[[a]]` http://x/[[a]]\n```\n[[a]]\n```\n[[a]]\n",
    );
    rename(d, "wiki/a.md", "wiki/b.md");
    assert_eq!(
        get(d, "wiki/x.md"),
        "`[[a]]` http://x/[[a]]\n```\n[[a]]\n```\n[[b]]\n"
    );
}

#[test]
fn wikilink_uses_path_form_when_name_is_shared() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/b.md", "# 먼저 있던 b\n");
    put(d, "wiki/p/a.md", "# A\n");
    put(d, "wiki/x.md", "[[a]] [[b]]\n");
    rename(d, "wiki/p/a.md", "wiki/p/b.md");
    assert_eq!(get(d, "wiki/x.md"), "[[p/b]] [[b]]\n");
}

#[test]
fn wikilink_leaves_private_and_unrelated_untouched() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/a.md", "# A\n");
    put(d, "private/me.md", "[[a]]\n");
    put(d, "wiki/y.md", "[[z]] 글\n");
    let edited = rename(d, "wiki/a.md", "wiki/b.md");
    assert!(edited.is_empty());
    assert_eq!(get(d, "private/me.md"), "[[a]]\n");
}

#[test]
fn relative_markdown_links_follow_file_rename() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/a.md", "# A\n");
    put(
        d,
        "projects/p/n.md",
        "[t](../../wiki/a.md#h) [u](https://e.com/a.md) `[c](../../wiki/a.md)`\n",
    );
    let edited = rename(d, "wiki/a.md", "wiki/b.md");
    assert_eq!(edited, vec!["projects/p/n.md"]);
    assert_eq!(
        get(d, "projects/p/n.md"),
        "[t](../../wiki/b.md#h) [u](https://e.com/a.md) `[c](../../wiki/a.md)`\n"
    );
}

#[test]
fn relative_markdown_links_follow_folder_rename() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    put(d, "wiki/old/a.md", "[self](./c.md) [[c]]\n");
    put(d, "wiki/old/c.md", "# C\n");
    put(d, "wiki/x.md", "[a](old/a.md) [c](old/c.md) [[a]] [[c]]\n");
    rename(d, "wiki/old", "wiki/new");
    assert_eq!(
        get(d, "wiki/x.md"),
        "[a](new/a.md) [c](new/c.md) [[a]] [[c]]\n"
    );
    // 폴더 안 문서끼리의 상대 링크는 같이 움직였으니 그대로다
    assert_eq!(get(d, "wiki/new/a.md"), "[self](./c.md) [[c]]\n");
}
