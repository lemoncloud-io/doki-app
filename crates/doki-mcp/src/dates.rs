//! 결과 항목의 `updated`(YYYY-MM-DD) — 커밋된 문서는 마지막으로 바꾼 커밋 날짜, 아니면 머리말·파일 이름·파일 시각(로컬 날짜).
//! git 날짜는 `git log` 한 번으로 「경로 → 날짜」 맵을 만들고 HEAD 가 바뀔 때만 다시 만든다(파일마다 git 을 띄우지 않는다).
//! git 은 PATH 의 것 — Doki 채팅은 엔진 환경 PATH 앞에 번들 git 을 둔다. 없으면 맵이 비고 대체 날짜를 쓴다.
//! ui-hangul-ignore: 개발자 주석

use std::collections::HashMap;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Mutex, PoisonError};

use doki_wiki::PageCache;
use serde_json::{Map, Value};

/// 커밋 머리 표시 — 경로에 들어갈 리 없는 제어 문자
const HEAD_MARK: char = '\u{1}';

#[derive(Default)]
struct Snapshot {
    head: Option<String>,
    dates: HashMap<String, String>,
}

#[derive(Default)]
pub struct GitDates {
    inner: Mutex<Snapshot>,
}

fn git(vault: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let out = Command::new("git")
        .arg("-C")
        .arg(vault)
        .args(["--no-pager", "-c", "core.quotepath=off"])
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    out.status.success().then_some(out.stdout)
}

/// `git ls-tree -r -z HEAD .` → 경로별 지금 블롭(경로는 보관함 기준)
fn parse_tree(out: &[u8]) -> HashMap<String, String> {
    String::from_utf8_lossy(out)
        .split('\0')
        .filter_map(|entry| {
            let (meta, path) = entry.split_once('\t')?;
            let blob = meta.split(' ').nth(2)?;
            Some((path.to_string(), blob.to_string()))
        })
        .collect()
}

/// `git log --raw -z` 출력 → 경로별 「지금 블롭을 만든 가장 최근 커밋」의 날짜.
/// 블롭을 맞춰 보는 까닭: 곁가지에서 고쳤다가 병합 때 버린 변경은 `git log -1 -- <경로>` 처럼 세지 않는다
fn parse_log(out: &[u8], tree: &HashMap<String, String>) -> HashMap<String, String> {
    let text = String::from_utf8_lossy(out);
    let mut dates = HashMap::new();
    let mut date = "";
    let mut blob: Option<&str> = None;
    for token in text.split('\0') {
        let token = token.trim_start_matches('\n');
        if let Some(d) = token.strip_prefix(HEAD_MARK) {
            date = d;
        } else if token.starts_with(':') {
            // `:모드… 옛블롭… 새블롭 상태` — 병합(`::`)도 끝에서 두 번째가 결과 블롭
            blob = token.split(' ').rev().nth(1);
        } else if let Some(made) = blob.take()
            && !date.is_empty()
            && tree.get(token).is_some_and(|now| now == made)
        {
            dates
                .entry(token.to_string())
                .or_insert_with(|| date.to_string());
        }
    }
    dates
}

fn build(vault: &Path) -> HashMap<String, String> {
    let Some(tree) = git(vault, &["ls-tree", "-r", "-z", "HEAD", "."]) else {
        return HashMap::new();
    };
    let tree = parse_tree(&tree);
    git(
        vault,
        &[
            "log",
            "--format=%x01%cs",
            "--raw",
            "--no-abbrev",
            "--no-renames",
            "--diff-merges=dense-combined",
            "-z",
            "--relative",
        ],
    )
    .map(|out| parse_log(&out, &tree))
    .unwrap_or_default()
}

impl GitDates {
    /// HEAD 가 지난번과 다를 때만 맵을 다시 만든다 — 페이지 캐시가 (시각, 크기)로 다시 읽을지 정하듯
    pub fn refresh(&self, vault: &Path) {
        let mut snap = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
        let head = git(vault, &["rev-parse", "HEAD"])
            .map(|h| String::from_utf8_lossy(&h).trim().to_string());
        if head.is_some() && head == snap.head {
            return;
        }
        let dates = head.as_ref().map(|_| build(vault)).unwrap_or_default();
        *snap = Snapshot { head, dates };
    }

    fn get(&self, rel: &str) -> Option<String> {
        let snap = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
        snap.dates.get(rel).cloned()
    }

    /// 순서: git 커밋 날짜 → 머리말 updated·date·created → 파일 이름 앞 날짜 → 파일 시각(로컬 날짜)
    pub fn updated(&self, pages: &PageCache, vault: &Path, rel: &str) -> Option<String> {
        self.get(rel)
            .or_else(|| {
                doki_wiki::read_page(pages, vault, rel)
                    .ok()
                    .and_then(|p| front_date(p.frontmatter.as_ref()))
            })
            .or_else(|| {
                let name = rel.rsplit('/').next().unwrap_or(rel);
                as_date(name)
            })
            .or_else(|| file_date(&vault.join(rel)))
    }
}

/// 앞 10글자가 YYYY-MM-DD 이면 그 날짜
fn as_date(text: &str) -> Option<String> {
    let head = text.get(..10)?;
    let ok = head.char_indices().all(|(i, c)| match i {
        4 | 7 => c == '-',
        _ => c.is_ascii_digit(),
    });
    ok.then(|| head.to_string())
}

fn front_date(front: Option<&Map<String, Value>>) -> Option<String> {
    let front = front?;
    ["updated", "date", "created"]
        .iter()
        .find_map(|k| front.get(*k)?.as_str().and_then(as_date))
}

/// 파일 시각의 로컬 날짜 — git `%cs` 가 커밋한 사람의 시간대를 따르듯
fn file_date(full: &Path) -> Option<String> {
    let modified = std::fs::metadata(full).ok()?.modified().ok()?;
    let at = jiff::Timestamp::try_from(modified).ok()?;
    Some(
        at.to_zoned(jiff::tz::TimeZone::system())
            .strftime("%Y-%m-%d")
            .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn newest_commit_that_made_the_current_blob_wins() {
        let tree = parse_tree(b"100644 blob bbb\twiki/a.md\x00100644 blob ccc\tnotes/b c.md\0");
        let out = b"\x012026-12-01\0\n:100644 100644 bbb xxx M\0wiki/a.md\0\
\x012026-11-26\0\n::100644 100644 100644 aaa aab bbb MM\0wiki/a.md\0\
\x012026-09-22\0\n:000000 100644 000 aaa A\0wiki/a.md\0:000000 100644 000 ccc A\0notes/b c.md\0";
        let dates = parse_log(out, &tree);
        // 12-01 의 곁가지 변경(xxx)은 지금 내용이 아니다
        assert_eq!(dates["wiki/a.md"], "2026-11-26");
        assert_eq!(dates["notes/b c.md"], "2026-09-22");
    }

    #[test]
    fn a_fresh_file_gets_todays_local_date() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("a.md");
        std::fs::write(&file, "x").unwrap();
        let today = jiff::Zoned::now().strftime("%Y-%m-%d").to_string();
        assert_eq!(file_date(&file), Some(today));
    }

    #[test]
    fn date_prefix() {
        assert_eq!(
            as_date("2026-11-26 meeting.md").as_deref(),
            Some("2026-11-26")
        );
        assert_eq!(
            as_date("2026-11-26T09:00:00Z").as_deref(),
            Some("2026-11-26")
        );
        assert_eq!(as_date("topic.md"), None);
        assert_eq!(as_date("2026/11/26"), None);
    }
}
