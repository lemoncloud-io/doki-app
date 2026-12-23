//! 결과 항목의 `updated`(YYYY-MM-DD) — 커밋된 문서는 마지막으로 바꾼 커밋 날짜, 아니면 머리말·파일 이름·파일 시각(로컬 날짜).
//! git 날짜는 `git log` 한 번으로 「경로 → 날짜」 맵을 만들고 HEAD 가 바뀔 때만 다시 만든다(파일마다 git 을 띄우지 않는다).
//! git 은 앱에 실린 번들 git 만 쓴다(`doki-git`) — 사용자 PC 의 git 을 띄우지 않는다. 못 찾으면 대체 날짜만 쓴다.
//! 경로는 NFC 로 맞춘다 — macOS 에서 파일 이름이 NFD 여도 git 이 NFC 로 적은 경로와 만나게.
//! ui-hangul-ignore: 개발자 주석

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use doki_git::{Git, GitRuntime};
use doki_wiki::PageCache;
use serde_json::{Map, Value};
use unicode_normalization::UnicodeNormalization;

/// 번들 git 폴더를 알려 주는 환경 변수 — Doki 채팅·하네스가 싣는다(앱의 `DOKI_GIT_ROOT` 와 같은 이름)
pub const GIT_ROOT_ENV: &str = "DOKI_GIT_ROOT";
/// 번들 git 폴더를 적은 파일 — Doki 가 고정 실행 파일 옆에 쓴다(Claude 앱·Codex 에 등록한 서버가 읽는다)
pub const GIT_ROOT_FILE: &str = "git-root";

/// git 을 다시 보는 간격 — 한 턴에 몰리는 도구 호출이 git 을 한 번만 띄운다.
/// ponytail: 막 받은 볼트는 색인이 racy 라 `git diff` 가 수백 ms — 간격으로 묶는다. 더 줄일 땐 결과 경로만 diff
const FRESH: Duration = Duration::from_secs(2);

/// 커밋 머리 표시 — 경로에 들어갈 리 없는 제어 문자
const HEAD_MARK: char = '\u{1}';

#[derive(Default)]
struct Snapshot {
    head: Option<String>,
    dates: HashMap<String, String>,
    /// HEAD 와 내용이 다른(고치고 아직 커밋하지 않은) 추적 파일 — 커밋 날짜 대신 파일 시각
    dirty: HashSet<String>,
    checked: Option<Instant>,
    /// git 기록을 읽었다(맵을 만들었거나 아직 커밋이 없는 저장소) — 아니면 git 저장소의 파일 시각을 믿지 않는다
    trusted: bool,
}

pub struct GitDates {
    git: Option<Git>,
    inner: Mutex<Snapshot>,
}

fn nfc(path: &str) -> String {
    path.nfc().collect()
}

/// 번들 git — `DOKI_GIT_ROOT`, 없으면 이 실행 파일 옆 `git-root` 파일이 가리키는 폴더
fn bundled_git() -> Option<Git> {
    let from_file = || {
        let exe = std::env::current_exe().ok()?;
        let text = std::fs::read_to_string(exe.parent()?.join(GIT_ROOT_FILE)).ok()?;
        Some(PathBuf::from(text.trim()))
    };
    let root = std::env::var_os(GIT_ROOT_ENV)
        .filter(|r| !r.is_empty())
        .map(PathBuf::from)
        .or_else(from_file)?;
    let runtime = GitRuntime::from_root(root).ok()?;
    Git::new(runtime, std::env::vars().collect()).ok()
}

/// `git ls-tree -r -z HEAD .` → 경로별 지금 블롭(경로는 보관함 기준)
fn parse_tree(out: &str) -> HashMap<String, String> {
    out.split('\0')
        .filter_map(|entry| {
            let (meta, path) = entry.split_once('\t')?;
            let blob = meta.split(' ').nth(2)?;
            Some((nfc(path), blob.to_string()))
        })
        .collect()
}

/// `git log --raw -z` 출력 → 경로별 「지금 블롭을 만든 가장 최근 커밋」의 날짜.
/// 블롭을 맞춰 보는 까닭: 곁가지에서 고쳤다가 병합 때 버린 변경은 `git log -1 -- <경로>` 처럼 세지 않는다
fn parse_log(out: &str, tree: &HashMap<String, String>) -> HashMap<String, String> {
    let mut dates = HashMap::new();
    let mut date = "";
    let mut blob: Option<&str> = None;
    for token in out.split('\0') {
        let token = token.trim_start_matches('\n');
        if let Some(d) = token.strip_prefix(HEAD_MARK) {
            date = d;
        } else if token.starts_with(':') {
            // `:모드… 옛블롭… 새블롭 상태` — 병합(`::`)도 끝에서 두 번째가 결과 블롭
            blob = token.split(' ').rev().nth(1);
        } else if let Some(made) = blob.take()
            && !date.is_empty()
        {
            let path = nfc(token);
            if tree.get(&path).is_some_and(|now| now == made) {
                dates.entry(path).or_insert_with(|| date.to_string());
            }
        }
    }
    dates
}

/// 만들지 못하면 None — 빈 맵을 이 HEAD 의 답으로 남기지 않는다(다음 호출이 다시 만든다)
fn build(git: &Git, vault: &Path) -> Option<HashMap<String, String>> {
    let tree = parse_tree(&git.run(vault, &["ls-tree", "-r", "-z", "HEAD", "."]).ok()?);
    let log = git
        .run(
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
        .ok()?;
    Some(parse_log(&log, &tree))
}

/// HEAD 와 다른 추적 파일(스테이지 포함) — 색인 잠금을 잡지 않는다. 실패하면 None
fn dirty(git: &Git, vault: &Path) -> Option<HashSet<String>> {
    git.run(
        vault,
        &[
            "--no-optional-locks",
            "diff",
            "--name-only",
            "-z",
            "--relative",
            "HEAD",
        ],
    )
    .ok()
    .map(|out| out.split('\0').filter(|p| !p.is_empty()).map(nfc).collect())
}

impl GitDates {
    pub fn new() -> Self {
        let git = bundled_git();
        if git.is_none() {
            // 조용히 꺼지지 않게 — MCP 는 stdout 만 쓰니 답에는 섞이지 않는다
            eprintln!(
                "doki-mcp: bundled git not found ({GIT_ROOT_ENV}); dates come from front matter and file times"
            );
        }
        Self {
            git,
            inner: Mutex::default(),
        }
    }

    /// `FRESH` 마다 HEAD·고친 파일을 본다. 맵은 HEAD 가 지난번과 다를 때만 다시 만든다 — 페이지 캐시가 (시각, 크기)로 다시 읽을지 정하듯
    pub fn refresh(&self, vault: &Path) {
        let Some(git) = self.git.as_ref() else {
            return;
        };
        let mut snap = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
        if snap.checked.is_some_and(|at| at.elapsed() < FRESH) {
            return;
        }
        snap.checked = Some(Instant::now());
        let Some(head) = git
            .run(vault, &["rev-parse", "HEAD"])
            .ok()
            .map(|h| h.trim().to_string())
        else {
            // HEAD 가 없다 — 커밋 전 저장소면 파일 시각이 맞고, 저장소를 못 읽으면(소유자 검사·손상) 믿지 않는다
            let empty_repo = git.run(vault, &["rev-parse", "--git-dir"]).is_ok();
            *snap = Snapshot {
                checked: snap.checked,
                trusted: empty_repo,
                ..Snapshot::default()
            };
            return;
        };
        if snap.head.as_deref() != Some(head.as_str()) {
            let built = build(git, vault);
            snap.trusted = built.is_some();
            snap.head = built.is_some().then_some(head);
            snap.dates = built.unwrap_or_default();
        }
        match dirty(git, vault) {
            Some(files) => snap.dirty = files,
            // 지난 목록을 두고 다음 확인에 다시 본다
            None => eprintln!("doki-mcp: git diff failed; keeping the last list of edited files"),
        }
    }

    /// 순서: git 커밋 날짜 → 머리말 updated·date·created → 파일 이름 앞 날짜 → 파일 시각(로컬 날짜).
    /// 고치고 아직 커밋하지 않은 추적 파일은 바로 파일 시각(머리말은 고칠 때 같이 고치지 않는 일이 많다)
    pub fn updated(&self, pages: &PageCache, vault: &Path, rel: &str) -> Option<String> {
        self.refresh(vault);
        let key = nfc(rel);
        let (committed, dirty, trusted) = {
            let snap = self.inner.lock().unwrap_or_else(PoisonError::into_inner);
            let committed = snap.dates.get(&key).cloned();
            (committed, snap.dirty.contains(&key), snap.trusted)
        };
        if dirty {
            return file_date(&vault.join(rel));
        }
        committed
            .or_else(|| {
                doki_wiki::read_page(pages, vault, rel)
                    .ok()
                    .and_then(|p| front_date(p.frontmatter.as_ref()))
            })
            .or_else(|| {
                let name = rel.rsplit('/').next().unwrap_or(rel);
                as_date(name)
            })
            .or_else(|| {
                // git 저장소인데 git 기록을 못 읽었으면 파일 시각은 받은(clone·pull) 날이라 틀린 「최신」이 된다 — 비워 둔다
                let blind = !trusted && vault.join(".git").exists();
                (!blind).then(|| file_date(&vault.join(rel))).flatten()
            })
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
        let tree = parse_tree("100644 blob bbb\twiki/a.md\x00100644 blob ccc\tnotes/b c.md\0");
        let out = "\x012026-12-01\0\n:100644 100644 bbb xxx M\0wiki/a.md\0\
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
