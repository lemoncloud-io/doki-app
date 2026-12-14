//! 이름 바꾸기 명령이 다른 문서의 링크도 고치고 한 `edit:` 커밋으로 남기는지 끝까지 본다. ui-hangul-ignore: 테스트 주석

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use doki_git::{Git, GitRuntime, host_target};
use doki_lib::{AppInfo, AppState, specta_builder};
use doki_settings::SettingsStore;
use serde_json::{Value, json};
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{
    INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder, mock_context, noop_assets,
};
use tauri::webview::InvokeRequest;
use tauri::{App, WebviewWindow, WebviewWindowBuilder};

fn git() -> Git {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources/git")
        .join(host_target());
    let empty = std::env::temp_dir().join("doki-ipc-tree-relink-empty.gitconfig");
    fs::write(&empty, "").unwrap();
    let mut base: BTreeMap<String, String> = std::env::vars().collect();
    base.retain(|k, _| !k.starts_with("GIT_"));
    base.insert(
        "GIT_CONFIG_GLOBAL".into(),
        empty.to_string_lossy().into_owned(),
    );
    base.insert(
        "GIT_CONFIG_SYSTEM".into(),
        empty.to_string_lossy().into_owned(),
    );
    Git::new(
        GitRuntime::from_root(root).expect("run node scripts/fetch-git.mjs"),
        base.into_iter().collect(),
    )
    .unwrap()
}

struct Harness {
    _app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
}

fn harness(data: &Path, pick: PathBuf) -> Harness {
    let state = AppState::new(
        SettingsStore::new(data),
        AppInfo::current("0"),
        |_event, _payload| {},
    )
    .with_git(Some(git()))
    .with_folder_picker(move || Some(pick.clone()));
    let app = mock_builder()
        .manage(state)
        .invoke_handler(specta_builder::<MockRuntime>().invoke_handler())
        .build(mock_context(noop_assets()))
        .expect("mock app");
    let window = WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .expect("main window");
    Harness { _app: app, window }
}

impl Harness {
    fn call(&self, cmd: &str, args: Value) -> Result<Value, Value> {
        get_ipc_response(
            &self.window,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: doki_lib::nav::APP_ORIGIN.parse().unwrap(),
                body: InvokeBody::Json(args),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|body| body.deserialize::<Value>().unwrap())
    }
}

/// 뼈대 full 보관함(git 없이도 열린다)
fn vault() -> tempfile::TempDir {
    let tmp = tempfile::tempdir().unwrap();
    let d = tmp.path();
    for dir in ["wiki", "raw", "Clippings", "templates"] {
        fs::create_dir_all(d.join(dir)).unwrap();
        fs::write(d.join(dir).join(".gitkeep"), "").unwrap();
    }
    fs::write(d.join("VAULT_RULES.md"), "# rules\n").unwrap();
    fs::write(d.join("wiki/INDEX.md"), "# 목차\n- [x] 하나\n- [ ] 둘\n").unwrap();
    tmp
}

/// table-stakes: 이름 바꾸면 링크도 고침
#[test]
fn table_stakes_rename_relinks() {
    let v = vault();
    let dir = v.path();
    fs::write(dir.join("wiki/alpha.md"), "# Alpha\n").unwrap();
    fs::write(
        dir.join("wiki/note.md"),
        "[[alpha]] [[alpha#h|별칭]] [a](alpha.md)\n",
    )
    .unwrap();
    let g = git();
    for args in [
        vec!["init", "-q", "-b", "main"],
        vec!["add", "-A"],
        vec![
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "commit",
            "-q",
            "-m",
            "init",
        ],
    ] {
        g.run(dir, &args).unwrap();
    }
    let data = tempfile::tempdir().unwrap();
    let h = harness(data.path(), dir.to_path_buf());
    let status = h.call("vault_open", json!({})).unwrap();
    assert_eq!(status["valid"], true, "{status}");
    let vault_dir = PathBuf::from(status["vaultDir"].as_str().unwrap());

    let next = h
        .call(
            "vault_rename_entry",
            json!({ "rel": "wiki/alpha.md", "name": "beta", "nameHasExt": false }),
        )
        .unwrap();
    assert_eq!(next, json!("wiki/beta.md"));
    assert_eq!(
        fs::read_to_string(vault_dir.join("wiki/note.md")).unwrap(),
        "[[beta]] [[beta#h|별칭]] [a](beta.md)\n"
    );
    // 이름 바꾸기와 링크 고침이 한 커밋이다
    let log = g
        .run(&vault_dir, &["log", "-1", "--format=%s", "--name-only"])
        .unwrap();
    assert!(
        log.contains("edit: rename wiki/alpha.md -> wiki/beta.md"),
        "{log}"
    );
    assert!(log.contains("wiki/note.md"), "{log}");
    assert!(log.contains("wiki/beta.md"), "{log}");
    let status = g
        .run(&vault_dir, &["status", "--porcelain", "--", "wiki"])
        .unwrap();
    assert!(status.trim().is_empty(), "{status}");
}
