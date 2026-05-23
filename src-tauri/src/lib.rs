use base64::{Engine as _, engine::general_purpose};
use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use rdev::{Event as KeyboardEvent, EventType, Key, listen};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    AppHandle, Emitter, Manager, WindowEvent,
    menu::{Menu, MenuItem},
    tray::{TrayIconBuilder, TrayIconEvent},
};
use zip::ZipArchive;

const GITHUB_LATEST_RELEASE_URL: &str = "https://api.github.com/repos/quomy-dev/mechvibes-reborn/releases/latest";
const SOUND_PACKS_URL: &str = "https://mechvibes.com/sound-packs";
const CUSTOM_PACKS_DIR_NAME: &str = "MechvibesPacks";

#[derive(Clone, Serialize)]
struct KeyboardPayload {
    keycode: u32,
    kind: &'static str,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Debug, Serialize)]
struct UpdateInfo {
    current_version: String,
    latest_version: String,
    tag_name: String,
    available: bool,
    release_url: String,
    asset_name: Option<String>,
    asset_url: Option<String>,
    checked_at: u64,
}

#[derive(Debug, Serialize)]
struct CustomSoundPackPayload {
    id: String,
    folder: String,
    archive_name: String,
    config: serde_json::Value,
    files: HashMap<String, String>,
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
async fn check_update() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(check_update_blocking)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    asset_url: String,
    asset_name: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        download_and_install_update(app, asset_url, asset_name)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn load_custom_sound_packs() -> Result<Vec<CustomSoundPackPayload>, String> {
    tauri::async_runtime::spawn_blocking(scan_custom_sound_packs)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn custom_sound_packs_path() -> Result<String, String> {
    Ok(ensure_custom_packs_dir()?.to_string_lossy().to_string())
}

#[tauri::command]
fn open_custom_sound_packs_folder() -> Result<(), String> {
    let path = ensure_custom_packs_dir()?;
    open_external(&path.to_string_lossy())
}

#[tauri::command]
fn open_sound_pack_site() -> Result<(), String> {
    open_external(SOUND_PACKS_URL)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name("Mechvibes Reborn")
                .args(["--startup"])
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            app_version,
            check_update,
            install_update,
            load_custom_sound_packs,
            custom_sound_packs_path,
            open_custom_sound_packs_folder,
            open_sound_pack_site
        ])
        .setup(|app| {
            create_tray(app)?;
            start_keyboard_listener(app.handle().clone());
            start_custom_pack_watcher(app.handle().clone());
            let _ = ensure_custom_packs_dir();

            if std::env::args().any(|arg| arg == "--startup") {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn create_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let close = MenuItem::with_id(app, "close", "Close", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &close])?;
    let icon = app
        .default_window_icon()
        .expect("application icon is configured")
        .clone();

    TrayIconBuilder::new()
        .tooltip("Mechvibes Reborn")
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main_window(app),
            "close" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick { .. } = event {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

fn show_main_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn check_update_blocking() -> Result<UpdateInfo, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("Mechvibes-Reborn-Updater")
        .build()
        .map_err(|error| error.to_string())?;

    let release = client
        .get(GITHUB_LATEST_RELEASE_URL)
        .send()
        .and_then(|response| response.error_for_status())
        .map_err(|error| error.to_string())?
        .json::<GitHubRelease>()
        .map_err(|error| error.to_string())?;

    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let latest_version = normalize_release_version(&release.tag_name);
    let available = is_newer_version(&latest_version, &current_version);
    let asset = pick_update_asset(&release.assets);

    Ok(UpdateInfo {
        current_version,
        latest_version,
        tag_name: release.tag_name,
        available,
        release_url: release.html_url,
        asset_name: asset.as_ref().map(|item| item.name.clone()),
        asset_url: asset.map(|item| item.browser_download_url.clone()),
        checked_at: now_unix_seconds(),
    })
}

fn download_and_install_update(
    app: AppHandle,
    asset_url: String,
    asset_name: String,
) -> Result<(), String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(120))
        .user_agent("Mechvibes-Reborn-Updater")
        .build()
        .map_err(|error| error.to_string())?;

    let mut response = client
        .get(asset_url)
        .send()
        .and_then(|response| response.error_for_status())
        .map_err(|error| error.to_string())?;

    let update_dir = std::env::temp_dir().join("MechvibesRebornUpdate");
    fs::create_dir_all(&update_dir).map_err(|error| error.to_string())?;

    let installer_name = sanitize_file_name(&asset_name);
    let installer_path = update_dir.join(installer_name);
    let mut installer = File::create(&installer_path).map_err(|error| error.to_string())?;
    std::io::copy(&mut response, &mut installer).map_err(|error| error.to_string())?;

    spawn_installer_and_restart(app, &installer_path)
}

fn normalize_release_version(tag_name: &str) -> String {
    tag_name
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .to_string()
}

fn is_newer_version(latest: &str, current: &str) -> bool {
    match (Version::parse(latest), Version::parse(current)) {
        (Ok(latest), Ok(current)) => latest > current,
        _ => latest != current,
    }
}

fn pick_update_asset(assets: &[GitHubAsset]) -> Option<&GitHubAsset> {
    let os = std::env::consts::OS;
    let ranked_extensions: &[&str] = match os {
        "windows" => &["setup.exe", ".exe", ".msi"],
        "macos" => &[".dmg", ".app.tar.gz"],
        "linux" => &[".appimage", ".deb", ".rpm"],
        _ => &[],
    };

    for extension in ranked_extensions {
        if let Some(asset) = assets.iter().find(|asset| {
            asset
                .name
                .to_ascii_lowercase()
                .ends_with(&extension.to_ascii_lowercase())
        }) {
            return Some(asset);
        }
    }

    None
}

fn now_unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

fn sanitize_file_name(name: &str) -> String {
    let cleaned = name
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            character => character,
        })
        .collect::<String>();

    if cleaned.trim().is_empty() {
        "mechvibes-reborn-update".to_string()
    } else {
        cleaned
    }
}

#[cfg(target_os = "windows")]
fn spawn_installer_and_restart(app: AppHandle, installer_path: &Path) -> Result<(), String> {
    let current_exe = std::env::current_exe().map_err(|error| error.to_string())?;
    let installer = escape_powershell_single_quoted(&installer_path.to_string_lossy());
    let current = escape_powershell_single_quoted(&current_exe.to_string_lossy());
    let extension = installer_path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    let command = if extension == "msi" {
        format!(
            "Start-Process -FilePath 'msiexec.exe' -ArgumentList '/i', '{installer}', '/qn', '/norestart' -Wait; Start-Process -FilePath '{current}'"
        )
    } else {
        format!(
            "Start-Process -FilePath '{installer}' -ArgumentList '/S' -Wait; Start-Process -FilePath '{current}'"
        )
    };

    Command::new("powershell")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &command,
        ])
        .spawn()
        .map_err(|error| error.to_string())?;

    app.exit(0);
    Ok(())
}

#[cfg(target_os = "macos")]
fn spawn_installer_and_restart(app: AppHandle, installer_path: &Path) -> Result<(), String> {
    Command::new("open")
        .arg(installer_path)
        .spawn()
        .map_err(|error| error.to_string())?;
    app.exit(0);
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn spawn_installer_and_restart(app: AppHandle, installer_path: &Path) -> Result<(), String> {
    if installer_path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case("appimage"))
        .unwrap_or(false)
    {
        use std::os::unix::fs::PermissionsExt;

        let mut permissions = fs::metadata(installer_path)
            .map_err(|error| error.to_string())?
            .permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(installer_path, permissions).map_err(|error| error.to_string())?;
    }

    Command::new("xdg-open")
        .arg(installer_path)
        .spawn()
        .map_err(|error| error.to_string())?;
    app.exit(0);
    Ok(())
}

fn scan_custom_sound_packs() -> Result<Vec<CustomSoundPackPayload>, String> {
    let packs_dir = ensure_custom_packs_dir()?;
    let mut packs = Vec::new();

    let entries = fs::read_dir(&packs_dir).map_err(|error| error.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();

        if !is_zip_archive(&path) {
            continue;
        }

        match read_sound_pack_archive(&path) {
            Ok(pack) => packs.push(pack),
            Err(error) => eprintln!("failed to load custom sound pack {:?}: {error}", path),
        }
    }

    packs.sort_by(|left, right| {
        let left_name = left
            .config
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or(left.folder.as_str());
        let right_name = right
            .config
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or(right.folder.as_str());
        left_name.cmp(right_name)
    });

    Ok(packs)
}

fn read_sound_pack_archive(path: &Path) -> Result<CustomSoundPackPayload, String> {
    let file = File::open(path).map_err(|error| error.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|error| error.to_string())?;
    let config_path = find_config_path(&mut archive)?;
    let base_path = config_path
        .rsplit_once('/')
        .map(|(base, _)| base.to_string())
        .unwrap_or_default();

    let config = {
        let mut config_file = archive
            .by_name(&config_path)
            .map_err(|error| error.to_string())?;
        let mut content = String::new();
        config_file
            .read_to_string(&mut content)
            .map_err(|error| error.to_string())?;
        serde_json::from_str::<serde_json::Value>(&content).map_err(|error| error.to_string())?
    };

    if config
        .get("name")
        .and_then(|value| value.as_str())
        .is_none()
        || config.get("defines").is_none()
    {
        return Err("config.json is not a Mechvibes sound pack".to_string());
    }

    let mut files = HashMap::new();
    for index in 0..archive.len() {
        let mut file = archive.by_index(index).map_err(|error| error.to_string())?;
        if file.is_dir() {
            continue;
        }

        let normalized_path = normalize_archive_path(file.name());
        if normalized_path == config_path || !is_audio_path(&normalized_path) {
            continue;
        }

        let relative_path = relative_archive_path(&normalized_path, &base_path);
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)
            .map_err(|error| error.to_string())?;
        files.insert(
            relative_path.clone(),
            data_url_for_file(&relative_path, &bytes),
        );
    }

    if files.is_empty() {
        return Err("sound pack archive has no audio files".to_string());
    }

    let archive_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("custom-pack.zip")
        .to_string();
    let folder = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("custom-pack")
        .to_string();

    Ok(CustomSoundPackPayload {
        id: format!("custom-{}", sanitize_pack_id(&folder)),
        folder,
        archive_name,
        config,
        files,
    })
}

fn find_config_path(archive: &mut ZipArchive<File>) -> Result<String, String> {
    for index in 0..archive.len() {
        let file = archive.by_index(index).map_err(|error| error.to_string())?;
        let path = normalize_archive_path(file.name());
        if path == "config.json" || path.ends_with("/config.json") {
            return Ok(path);
        }
    }

    Err("archive has no config.json".to_string())
}

fn normalize_archive_path(path: &str) -> String {
    path.replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_string()
}

fn relative_archive_path(path: &str, base_path: &str) -> String {
    if base_path.is_empty() {
        return path.to_string();
    }

    path.strip_prefix(&format!("{base_path}/"))
        .unwrap_or(path)
        .to_string()
}

fn data_url_for_file(path: &str, bytes: &[u8]) -> String {
    let mime = match Path::new(path)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        _ => "application/octet-stream",
    };

    format!(
        "data:{mime};base64,{}",
        general_purpose::STANDARD.encode(bytes)
    )
}

fn is_zip_archive(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("zip"))
        .unwrap_or(false)
}

fn is_audio_path(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|value| value.to_str())
        .map(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "mp3" | "ogg" | "wav"
            )
        })
        .unwrap_or(false)
}

fn sanitize_pack_id(name: &str) -> String {
    let sanitized = name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() {
                character.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();

    if sanitized.is_empty() {
        "custom-pack".to_string()
    } else {
        sanitized
    }
}

fn ensure_custom_packs_dir() -> Result<PathBuf, String> {
    let base = dirs::data_dir().ok_or("failed to resolve user data directory")?;
    let path = base.join(CUSTOM_PACKS_DIR_NAME);
    fs::create_dir_all(&path).map_err(|error| error.to_string())?;
    Ok(path)
}

fn start_custom_pack_watcher(app: AppHandle) {
    thread::spawn(move || {
        let packs_dir = match ensure_custom_packs_dir() {
            Ok(path) => path,
            Err(error) => {
                eprintln!("custom sound pack directory unavailable: {error}");
                return;
            }
        };

        let (tx, rx) = mpsc::channel();
        let mut watcher = match RecommendedWatcher::new(
            move |result| {
                let _ = tx.send(result);
            },
            Config::default(),
        ) {
            Ok(watcher) => watcher,
            Err(error) => {
                eprintln!("custom sound pack watcher failed: {error}");
                return;
            }
        };

        if let Err(error) = watcher.watch(&packs_dir, RecursiveMode::NonRecursive) {
            eprintln!("custom sound pack watcher could not watch {packs_dir:?}: {error}");
            return;
        }

        for event in rx {
            match event {
                Ok(event) if is_pack_change_event(&event.kind) => {
                    thread::sleep(Duration::from_millis(350));
                    let _ = app.emit("custom-packs-changed", ());
                }
                Ok(_) => {}
                Err(error) => eprintln!("custom sound pack watcher error: {error}"),
            }
        }
    });
}

fn is_pack_change_event(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_) | EventKind::Any
    )
}

#[cfg(target_os = "windows")]
fn open_external(target: &str) -> Result<(), String> {
    let target = escape_powershell_single_quoted(target);
    Command::new("powershell")
        .args([
            "-NoProfile",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &format!("Start-Process -FilePath '{target}'"),
        ])
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn open_external(target: &str) -> Result<(), String> {
    Command::new("open")
        .arg(target)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_external(target: &str) -> Result<(), String> {
    Command::new("xdg-open")
        .arg(target)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn escape_powershell_single_quoted(value: &str) -> String {
    value.replace('\'', "''")
}

fn start_keyboard_listener(app: AppHandle) {
    std::thread::spawn(move || {
        let callback = move |event: KeyboardEvent| match event.event_type {
            EventType::KeyPress(key) => emit_key(&app, key, "down"),
            EventType::KeyRelease(key) => emit_key(&app, key, "up"),
            _ => {}
        };

        if let Err(error) = listen(callback) {
            eprintln!("global keyboard listener failed: {error:?}");
        }
    });
}

fn emit_key(app: &AppHandle, key: Key, kind: &'static str) {
    if let Some(keycode) = key_to_code(key) {
        let _ = app.emit("keyboard-event", KeyboardPayload { keycode, kind });
    }
}

fn key_to_code(key: Key) -> Option<u32> {
    match key {
        Key::Escape => Some(1),
        Key::F1 => Some(59),
        Key::F2 => Some(60),
        Key::F3 => Some(61),
        Key::F4 => Some(62),
        Key::F5 => Some(63),
        Key::F6 => Some(64),
        Key::F7 => Some(65),
        Key::F8 => Some(66),
        Key::F9 => Some(67),
        Key::F10 => Some(68),
        Key::F11 => Some(87),
        Key::F12 => Some(88),
        Key::BackQuote => Some(41),
        Key::Num1 => Some(2),
        Key::Num2 => Some(3),
        Key::Num3 => Some(4),
        Key::Num4 => Some(5),
        Key::Num5 => Some(6),
        Key::Num6 => Some(7),
        Key::Num7 => Some(8),
        Key::Num8 => Some(9),
        Key::Num9 => Some(10),
        Key::Num0 => Some(11),
        Key::Minus => Some(12),
        Key::Equal => Some(13),
        Key::Backspace => Some(14),
        Key::Tab => Some(15),
        Key::CapsLock => Some(58),
        Key::KeyA => Some(30),
        Key::KeyB => Some(48),
        Key::KeyC => Some(46),
        Key::KeyD => Some(32),
        Key::KeyE => Some(18),
        Key::KeyF => Some(33),
        Key::KeyG => Some(34),
        Key::KeyH => Some(35),
        Key::KeyI => Some(23),
        Key::KeyJ => Some(36),
        Key::KeyK => Some(37),
        Key::KeyL => Some(38),
        Key::KeyM => Some(50),
        Key::KeyN => Some(49),
        Key::KeyO => Some(24),
        Key::KeyP => Some(25),
        Key::KeyQ => Some(16),
        Key::KeyR => Some(19),
        Key::KeyS => Some(31),
        Key::KeyT => Some(20),
        Key::KeyU => Some(22),
        Key::KeyV => Some(47),
        Key::KeyW => Some(17),
        Key::KeyX => Some(45),
        Key::KeyY => Some(21),
        Key::KeyZ => Some(44),
        Key::LeftBracket => Some(26),
        Key::RightBracket => Some(27),
        Key::BackSlash | Key::IntlBackslash => Some(43),
        Key::SemiColon => Some(39),
        Key::Quote => Some(40),
        Key::Return => Some(28),
        Key::Comma => Some(51),
        Key::Dot => Some(52),
        Key::Slash => Some(53),
        Key::Space => Some(57),
        Key::PrintScreen => Some(3639),
        Key::ScrollLock => Some(70),
        Key::Pause => Some(3653),
        Key::Insert => Some(3666),
        Key::Delete => Some(3667),
        Key::Home => Some(3655),
        Key::End => Some(3663),
        Key::PageUp => Some(3657),
        Key::PageDown => Some(3665),
        Key::UpArrow => Some(57416),
        Key::LeftArrow => Some(57419),
        Key::RightArrow => Some(57421),
        Key::DownArrow => Some(57424),
        Key::ShiftLeft => Some(42),
        Key::ShiftRight => Some(54),
        Key::ControlLeft => Some(29),
        Key::ControlRight => Some(3613),
        Key::Alt => Some(56),
        Key::AltGr => Some(3640),
        Key::MetaLeft => Some(3675),
        Key::MetaRight => Some(3676),
        Key::NumLock => Some(69),
        Key::KpDivide => Some(3637),
        Key::KpMultiply => Some(55),
        Key::KpMinus => Some(74),
        Key::KpPlus => Some(78),
        Key::KpReturn => Some(3612),
        Key::KpDelete => Some(83),
        Key::Kp1 => Some(79),
        Key::Kp2 => Some(80),
        Key::Kp3 => Some(81),
        Key::Kp4 => Some(75),
        Key::Kp5 => Some(76),
        Key::Kp6 => Some(77),
        Key::Kp7 => Some(71),
        Key::Kp8 => Some(72),
        Key::Kp9 => Some(73),
        Key::Kp0 => Some(82),
        Key::Function | Key::Unknown(_) => None,
    }
}
