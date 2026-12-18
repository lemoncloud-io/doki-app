//! 이름 바꾼 뒤 링크 고침 — 문서·폴더 이름을 바꾸면 다른 문서가 그것을 가리키던 `[[위키링크]]`·상대 마크다운 링크를
//! 새 이름으로 바꾼다(Obsidian 기본 동작). 위키링크 규칙은 `src/shared/wiki/merge-pages.ts` `rewriteLinks` 와 같다:
//! `#제목`·`|별칭` 은 그대로(`![[…]]` 임베드는 링크처럼 고친다), 코드 블록·인라인 코드·URL·마크다운 링크 안은 건드리지 않는다.
//! ui-hangul-ignore: 개발자 주석

use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::Path;
use std::sync::LazyLock;

use regex::Regex;

use crate::docs::vault_doc_paths;
use crate::parse::{LinkResolver, PageRef, WIKILINK_RE};

static MD_LINK_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\]\(([^)\s#]+)(#[^)\s]*)?\)").expect("markdown link pattern"));
static MASK_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"`[^`]*`|\[[^\]]*\]\([^)]*\)|https?://\S+").expect("mask pattern")
});
static CODE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"`[^`]*`").expect("inline code pattern"));
static FENCE_LINE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\s*(`{3,}|~{3,})").expect("fence pattern"));

fn mask(line: &str, re: &Regex) -> String {
    re.replace_all(line, |caps: &regex::Captures| " ".repeat(caps[0].len()))
        .into_owned()
}

fn slug_of(rel: &str) -> String {
    let unprefixed = rel.strip_prefix("wiki/").unwrap_or(rel);
    unprefixed
        .strip_suffix(".md")
        .unwrap_or(unprefixed)
        .to_string()
}

/// `a/b/../c` → `a/c` — 보관함 밖으로 나가면 None
pub(crate) fn normalize(path: &str) -> Option<String> {
    let mut out: Vec<&str> = Vec::new();
    for seg in path.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                out.pop()?;
            }
            other => out.push(other),
        }
    }
    Some(out.join("/"))
}

/// `from_dir` 에서 `to` 로 가는 상대 경로
fn relative(from_dir: &str, to: &str) -> String {
    let from: Vec<&str> = from_dir.split('/').filter(|s| !s.is_empty()).collect();
    let to: Vec<&str> = to.split('/').collect();
    let common = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
    let mut parts: Vec<&str> = vec![".."; from.len() - common];
    parts.extend(&to[common..]);
    if parts.is_empty() {
        ".".into()
    } else {
        parts.join("/")
    }
}

pub(crate) fn dir_of(rel: &str) -> &str {
    rel.rfind('/').map_or("", |at| &rel[..at])
}

/// 이름 바꾼 뒤의 경로 → 바꾸기 전 경로 (폴더면 그 아래 전부)
fn old_of(rel: &str, old: &str, new: &str) -> String {
    if rel == new {
        old.to_string()
    } else if let Some(rest) = rel.strip_prefix(&format!("{new}/")) {
        format!("{old}/{rest}")
    } else {
        rel.to_string()
    }
}

/// 바꾸기 전 경로 → 바꾼 뒤 경로. 이 이름 바꾸기와 상관없으면 None
fn new_of(target: &str, old: &str, new: &str) -> Option<String> {
    if target == old {
        Some(new.to_string())
    } else {
        target
            .strip_prefix(&format!("{old}/"))
            .map(|rest| format!("{new}/{rest}"))
    }
}

struct Doc {
    /// 바꾼 뒤(지금 디스크) 경로
    rel: String,
    old_rel: String,
}

/// 위키링크 고침 — 바뀐 이름을 가리키던 링크만. 바뀐 줄이 없으면 None
fn rewrite_wikilinks(
    text: &str,
    old_resolver: &LinkResolver,
    renamed: &HashMap<String, String>,
) -> Option<String> {
    let mut fence: Option<String> = None;
    let mut changed = false;
    let lines: Vec<String> = text
        .split('\n')
        .map(|line| {
            let marker = FENCE_LINE_RE.captures(line).map(|c| c[1].to_string());
            if let Some(open) = &fence {
                if marker.as_ref().is_some_and(|m| {
                    m.starts_with(open.chars().next().unwrap_or('`')) && m.len() >= open.len()
                }) {
                    fence = None;
                }
                return line.to_string();
            }
            if marker.is_some() {
                fence = marker;
                return line.to_string();
            }
            if !line.contains("[[") {
                return line.to_string();
            }
            let masked = mask(line, &MASK_RE);
            let mut out = String::new();
            let mut at = 0;
            for caps in WIKILINK_RE.captures_iter(&masked) {
                let group = caps.get(1).expect("target group");
                let target = group.as_str().trim_end_matches('\\');
                let Some(old_rel) = old_resolver.resolve(target.trim()) else {
                    continue;
                };
                let Some(name) = renamed.get(old_rel) else {
                    continue;
                };
                out.push_str(&line[at..group.start()]);
                out.push_str(name);
                at = group.start() + target.len();
                changed = true;
            }
            out.push_str(&line[at..]);
            out
        })
        .collect();
    changed.then(|| lines.join("\n"))
}

/// 상대 마크다운 링크 고침 — `doc` 은 링크를 쓴 문서(옛·새 자리 모두 필요: 문서도 같이 옮겨졌을 수 있다)
fn rewrite_md_links(text: &str, doc: &Doc, old: &str, new: &str) -> Option<String> {
    let mut fence: Option<String> = None;
    let mut changed = false;
    let lines: Vec<String> = text
        .split('\n')
        .map(|line| {
            let marker = FENCE_LINE_RE.captures(line).map(|c| c[1].to_string());
            if let Some(open) = &fence {
                if marker.as_ref().is_some_and(|m| {
                    m.starts_with(open.chars().next().unwrap_or('`')) && m.len() >= open.len()
                }) {
                    fence = None;
                }
                return line.to_string();
            }
            if marker.is_some() {
                fence = marker;
                return line.to_string();
            }
            if !line.contains("](") {
                return line.to_string();
            }
            let masked = mask(line, &CODE_RE);
            let mut out = String::new();
            let mut at = 0;
            for caps in MD_LINK_RE.captures_iter(&masked) {
                let group = caps.get(1).expect("target group");
                let raw = group.as_str();
                if raw.contains("://") || raw.starts_with('/') || raw.starts_with("mailto:") {
                    continue;
                }
                let encoded = raw.contains("%20");
                let plain = if encoded {
                    raw.replace("%20", " ")
                } else {
                    raw.to_string()
                };
                let Some(abs) = normalize(&format!("{}/{plain}", dir_of(&doc.old_rel))) else {
                    continue;
                };
                let Some(target_new) = new_of(&abs, old, new) else {
                    continue;
                };
                let mut next = relative(dir_of(&doc.rel), &target_new);
                if next == plain.trim_start_matches("./") {
                    continue; // 문서도 같이 옮겨져 상대 위치가 그대로
                }
                if encoded {
                    next = next.replace(' ', "%20");
                }
                out.push_str(&line[at..group.start()]);
                out.push_str(&next);
                at = group.end();
                changed = true;
            }
            out.push_str(&line[at..]);
            out
        })
        .collect();
    changed.then(|| lines.join("\n"))
}

/// 링크 고침 결과 — 쓰다 실패해도 그때까지 고친 문서는 `edited` 에 남아 호출 쪽이 커밋할 수 있다
#[derive(Debug)]
pub struct Relinked {
    pub edited: Vec<String>,
    pub error: Option<io::Error>,
}

/// 이름 바꾸기(`old_rel` → `new_rel`, 문서·폴더)가 끝난 뒤 불러, 다른 문서의 링크를 새 이름으로 고친다.
/// 돌려주는 것은 고친 문서의 보관함 상대경로(바꾼 뒤 자리) — 커밋·알림에 쓴다. `private/` 는 건드리지 않는다
pub fn relink_after_rename(vault: &Path, old_rel: &str, new_rel: &str) -> io::Result<Relinked> {
    let docs: Vec<Doc> = vault_doc_paths(vault)?
        .into_iter()
        .filter(|(_, rel)| !rel.starts_with("private/"))
        .map(|(_, rel)| Doc {
            old_rel: old_of(&rel, old_rel, new_rel),
            rel,
        })
        .collect();
    let old_index: Vec<PageRef> = docs
        .iter()
        .map(|d| PageRef {
            rel: d.old_rel.clone(),
            slug: slug_of(&d.old_rel),
        })
        .collect();
    let new_index: Vec<PageRef> = docs
        .iter()
        .map(|d| PageRef {
            rel: d.rel.clone(),
            slug: slug_of(&d.rel),
        })
        .collect();
    let old_resolver = LinkResolver::new(&old_index);
    let new_resolver = LinkResolver::new(&new_index);
    // 바뀐 문서마다 새 이름 — 파일 이름만으로 하나로 풀리면 그 이름, 겹치면 경로형
    let mut renamed: HashMap<String, String> = HashMap::new();
    for doc in docs.iter().filter(|d| d.rel != d.old_rel) {
        let slug = slug_of(&doc.rel);
        let base = slug.rsplit('/').next().unwrap_or(&slug).to_string();
        let name = if new_resolver.resolve(&base) == Some(doc.rel.as_str()) {
            base
        } else {
            slug
        };
        renamed.insert(doc.old_rel.clone(), name);
    }
    let mut edited = Vec::new();
    for doc in &docs {
        let full = vault.join(&doc.rel);
        let Ok(text) = fs::read_to_string(&full) else {
            continue;
        };
        let mut next = text.clone();
        if !renamed.is_empty()
            && let Some(done) = rewrite_wikilinks(&next, &old_resolver, &renamed)
        {
            next = done;
        }
        if let Some(done) = rewrite_md_links(&next, doc, old_rel, new_rel) {
            next = done;
        }
        if next != text {
            if let Err(err) = fs::write(&full, next) {
                return Ok(Relinked {
                    edited,
                    error: Some(err),
                });
            }
            edited.push(doc.rel.clone());
        }
    }
    Ok(Relinked {
        edited,
        error: None,
    })
}
