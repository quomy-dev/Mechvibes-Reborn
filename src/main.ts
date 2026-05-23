/// <reference types="vite/client" />

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { Howl, Howler } from "howler";

type Sprite = [number, number];
type DefineValue = string | Sprite | null;

type SoundpackConfig = {
  id?: string;
  name: string;
  key_define_type: "single" | "multi";
  includes_numpad?: boolean;
  sound: string;
  soundup?: string;
  defines: Record<string, DefineValue>;
  version?: number;
};

type Soundpack = {
  id: string;
  folder: string;
  name: string;
  config: SoundpackConfig;
  source: "bundled" | "custom";
  archiveName?: string;
  files?: Record<string, string>;
};

type LoadedPack = {
  pack: Soundpack;
  mode: "single" | "multi";
  single?: Howl;
  sounds?: Record<string, Howl>;
};

type KeyboardPayload = {
  keycode: number;
  kind: "down" | "up";
};

type Settings = {
  packId: string;
  volume: number;
  muted: boolean;
  darkTheme: boolean;
};

type CustomSoundpackPayload = {
  id: string;
  folder: string;
  archive_name: string;
  config: SoundpackConfig;
  files: Record<string, string>;
};

type UpdateInfo = {
  current_version: string;
  latest_version: string;
  tag_name: string;
  available: boolean;
  release_url: string;
  asset_name?: string;
  asset_url?: string;
  checked_at: number;
};

const STORAGE_KEY = "mechvibes-reborn-settings";
const FALLBACK_APP_VERSION = "0.1.0";
const SOUND_PACKS_URL = "https://mechvibes.com/sound-packs";
const DEFAULT_SETTINGS: Settings = {
  packId: "",
  volume: 50,
  muted: false,
  darkTheme: true,
};

const STANDARD_KEYS = [
  "1",
  "59",
  "60",
  "61",
  "62",
  "63",
  "64",
  "65",
  "66",
  "67",
  "68",
  "87",
  "88",
  "91",
  "92",
  "93",
  "41",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "58",
  "30",
  "48",
  "46",
  "32",
  "18",
  "33",
  "34",
  "35",
  "23",
  "36",
  "37",
  "38",
  "50",
  "49",
  "24",
  "25",
  "16",
  "19",
  "31",
  "20",
  "22",
  "47",
  "17",
  "45",
  "21",
  "44",
  "26",
  "27",
  "43",
  "39",
  "40",
  "28",
  "51",
  "52",
  "53",
  "57",
  "3639",
  "70",
  "3653",
  "3666",
  "3667",
  "3655",
  "3663",
  "3657",
  "3665",
  "57416",
  "57419",
  "57421",
  "57424",
  "42",
  "54",
  "29",
  "3613",
  "56",
  "3640",
  "3675",
  "3676",
  "3677",
  "69",
  "3637",
  "55",
  "74",
  "3597",
  "78",
  "3612",
  "83",
  "79",
  "80",
  "81",
  "75",
  "76",
  "77",
  "71",
  "72",
  "73",
  "82",
];

const DOM_CODE_TO_KEYCODE: Record<string, number> = {
  Escape: 1,
  F1: 59,
  F2: 60,
  F3: 61,
  F4: 62,
  F5: 63,
  F6: 64,
  F7: 65,
  F8: 66,
  F9: 67,
  F10: 68,
  F11: 87,
  F12: 88,
  Backquote: 41,
  Digit1: 2,
  Digit2: 3,
  Digit3: 4,
  Digit4: 5,
  Digit5: 6,
  Digit6: 7,
  Digit7: 8,
  Digit8: 9,
  Digit9: 10,
  Digit0: 11,
  Minus: 12,
  Equal: 13,
  Backspace: 14,
  Tab: 15,
  CapsLock: 58,
  KeyA: 30,
  KeyB: 48,
  KeyC: 46,
  KeyD: 32,
  KeyE: 18,
  KeyF: 33,
  KeyG: 34,
  KeyH: 35,
  KeyI: 23,
  KeyJ: 36,
  KeyK: 37,
  KeyL: 38,
  KeyM: 50,
  KeyN: 49,
  KeyO: 24,
  KeyP: 25,
  KeyQ: 16,
  KeyR: 19,
  KeyS: 31,
  KeyT: 20,
  KeyU: 22,
  KeyV: 47,
  KeyW: 17,
  KeyX: 45,
  KeyY: 21,
  KeyZ: 44,
  BracketLeft: 26,
  BracketRight: 27,
  Backslash: 43,
  Semicolon: 39,
  Quote: 40,
  Enter: 28,
  Comma: 51,
  Period: 52,
  Slash: 53,
  Space: 57,
  Insert: 3666,
  Delete: 3667,
  Home: 3655,
  End: 3663,
  PageUp: 3657,
  PageDown: 3665,
  ArrowUp: 57416,
  ArrowLeft: 57419,
  ArrowRight: 57421,
  ArrowDown: 57424,
  ShiftLeft: 42,
  ShiftRight: 54,
  ControlLeft: 29,
  ControlRight: 3613,
  AltLeft: 56,
  AltRight: 3640,
  MetaLeft: 3675,
  MetaRight: 3676,
  NumpadDivide: 3637,
  NumpadMultiply: 55,
  NumpadSubtract: 74,
  NumpadAdd: 78,
  NumpadEnter: 3612,
  NumpadDecimal: 83,
  Numpad1: 79,
  Numpad2: 80,
  Numpad3: 81,
  Numpad4: 75,
  Numpad5: 76,
  Numpad6: 77,
  Numpad7: 71,
  Numpad8: 72,
  Numpad9: 73,
  Numpad0: 82,
};

const configModules = import.meta.glob<SoundpackConfig>("./audio/*/config.json", {
  eager: true,
  import: "default",
});

const audioModules = import.meta.glob<string>("./audio/**/*.{mp3,ogg,wav}", {
  eager: true,
  import: "default",
  query: "?url",
});

const isTauri = "__TAURI_INTERNALS__" in window;
const settings = loadSettings();
const pressedKeys = new Set<number>();
const bundledPacks = buildBundledPackList();

let loadedPack: LoadedPack | null = null;
let packs: Soundpack[] = [...bundledPacks];
let latestUpdate: UpdateInfo | null = null;
let activeOptionIndex = 0;
let visiblePacks: Soundpack[] = [];
let keyAnimationTimer: number | undefined;

function el<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) {
    throw new Error(`Missing required UI element: ${selector}`);
  }
  return node;
}

const volume = el<HTMLInputElement>("#volume");
const volumeValue = el<HTMLElement>("#volume-value");
const menuToggle = el<HTMLButtonElement>("#menu-toggle");
const compactMenu = el<HTMLElement>("#compact-menu");
const muteToggle = el<HTMLInputElement>("#mute-toggle");
const autostartToggle = el<HTMLInputElement>("#autostart-toggle");
const themeToggle = el<HTMLButtonElement>("#theme-toggle");
const appVersionLabel = el<HTMLElement>("#app-version");
const updateButton = el<HTMLButtonElement>("#update-button");
const updateStatusLabel = el<HTMLElement>("#update-status");
const customPacksMeta = el<HTMLElement>("#custom-packs-meta");
const openPacksSiteButton = el<HTMLButtonElement>("#open-packs-site");
const openPacksFolderButton = el<HTMLButtonElement>("#open-packs-folder");
const soundKey = el<HTMLElement>("#sound-key");
const soundKeyLabel = el<HTMLElement>("#sound-key-label");
const packSelect = el<HTMLElement>("#pack-select");
const packSelectButton = el<HTMLButtonElement>("#pack-select-button");
const packSelectLabel = el<HTMLElement>("#pack-select-label");
const packSelectPopover = el<HTMLElement>("#pack-select-popover");
const packSearch = el<HTMLInputElement>("#pack-search");
const packOptions = el<HTMLElement>("#pack-options");

window.addEventListener("DOMContentLoaded", () => {
  hydrateUi();
  bindUi();
  void initializeApp();
});

async function initializeApp(): Promise<void> {
  await initializeAudio();
  void initializeAutostart();
  void initializeKeyboardEvents();
  void initializeAppVersion();
  void initializeUpdates();
  void initializeCustomPackWatcher();
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const loaded = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    if (loaded.packId.startsWith("default-")) {
      loaded.packId = `bundled-${loaded.packId.slice("default-".length)}`;
    }
    return loaded;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function buildBundledPackList(): Soundpack[] {
  return Object.entries(configModules)
    .map(([path, config]) => {
      const folder = path.match(/^\.\/audio\/([^/]+)\/config\.json$/)?.[1] ?? "";
      return {
        id: `bundled-${folder}`,
        folder,
        name: config.name,
        config,
        source: "bundled" as const,
      };
    })
    .filter((pack) => pack.folder && pack.config.defines)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function hydrateUi(): void {
  document.body.classList.toggle("dark-comfort", settings.darkTheme);
  muteToggle.checked = settings.muted;
  themeToggle.classList.toggle("is-active", settings.darkTheme);
  volume.value = String(settings.volume);
  volumeValue.textContent = String(settings.volume);
  soundKeyLabel.textContent = "Mechvibes";
  appVersionLabel.textContent = `v${FALLBACK_APP_VERSION}`;
  updateButton.textContent = "Check update";
  updateStatusLabel.textContent = "Ready";
  customPacksMeta.textContent = "Custom packs: 0";
  openPacksFolderButton.disabled = !isTauri;
  updatePackSelectLabel();
  renderPackOptions();
}

function bindUi(): void {
  menuToggle.addEventListener("click", () => {
    const open = !compactMenu.classList.contains("is-open");
    compactMenu.classList.toggle("is-open", open);
    compactMenu.setAttribute("aria-hidden", String(!open));
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.classList.toggle("is-open", open);
  });

  document.addEventListener("click", (event) => {
    const target = event.target as Node;
    if (!compactMenu.contains(target) && !menuToggle.contains(target)) {
      closeMenu();
    }

    if (!packSelect.contains(target)) {
      closePackSelect();
    }
  });

  packSelectButton.addEventListener("click", () => {
    togglePackSelect();
  });

  packSelectButton.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPackSelect();
    }
  });

  packSearch.addEventListener("input", () => {
    activeOptionIndex = 0;
    renderPackOptions();
  });

  packSearch.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePackSelect();
      packSelectButton.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActiveOption(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActiveOption(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const pack = visiblePacks[activeOptionIndex];
      if (pack) {
        choosePack(pack.id);
      }
    }
  });

  packOptions.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const option = target.closest<HTMLButtonElement>("[data-pack-id]");
    if (option) {
      choosePack(option.dataset.packId ?? "");
    }
  });

  volume.addEventListener("input", () => {
    settings.volume = Number(volume.value);
    volumeValue.textContent = volume.value;
    Howler.volume(settings.volume / 100);
    saveSettings();
  });

  muteToggle.addEventListener("change", () => {
    setMuted(muteToggle.checked);
  });

  themeToggle.addEventListener("click", () => {
    setdarkTheme(!settings.darkTheme);
  });

  autostartToggle.addEventListener("change", () => {
    void setAutostart(autostartToggle.checked);
  });

  updateButton.addEventListener("click", () => {
    if (latestUpdate?.available && latestUpdate.asset_url && latestUpdate.asset_name) {
      void installAvailableUpdate(latestUpdate);
    } else {
      void checkForUpdate(true);
    }
  });

  openPacksSiteButton.addEventListener("click", () => {
    void openSoundPacksSite();
  });

  openPacksFolderButton.addEventListener("click", () => {
    void openCustomPacksFolder();
  });

  soundKey.addEventListener("click", () => {
    previewCurrentPack();
  });

  document.addEventListener("keydown", handleAppShortcut, true);
}

async function initializeAudio(): Promise<void> {
  Howler.autoUnlock = true;
  Howler.volume(settings.volume / 100);
  bindAudioUnlock();
  await refreshCustomPacks();
  ensureSelectedPack();
  updatePackSelectLabel();
  renderPackOptions();
  saveSettings();

  if (packs.length === 0) {
    setStatus("No sound packs found.", "error");
    return;
  }

  await loadPackById(settings.packId);
}

async function initializeAutostart(): Promise<void> {
  if (!isTauri) {
    autostartToggle.disabled = true;
    return;
  }

  try {
    autostartToggle.checked = await isEnabled();
  } catch {
    autostartToggle.disabled = true;
  }
}

async function setAutostart(checked: boolean): Promise<void> {
  if (!isTauri) {
    autostartToggle.checked = false;
    return;
  }

  autostartToggle.disabled = true;
  try {
    if (checked) {
      await enable();
    } else {
      await disable();
    }
    autostartToggle.checked = await isEnabled();
  } catch {
    autostartToggle.checked = !checked;
    setStatus("Auto start is unavailable.", "error");
  } finally {
    autostartToggle.disabled = false;
  }
}

async function initializeAppVersion(): Promise<void> {
  if (!isTauri) {
    appVersionLabel.textContent = `v${FALLBACK_APP_VERSION}`;
    return;
  }

  try {
    const version = await invoke<string>("app_version");
    appVersionLabel.textContent = `v${version}`;
  } catch {
    appVersionLabel.textContent = `v${FALLBACK_APP_VERSION}`;
  }
}

async function initializeUpdates(): Promise<void> {
  if (!isTauri) {
    updateButton.disabled = true;
    updateStatusLabel.textContent = "Desktop only";
    return;
  }

  await checkForUpdate(false);
}

async function checkForUpdate(manual: boolean): Promise<void> {
  if (!isTauri) {
    return;
  }

  updateButton.disabled = true;
  updateButton.textContent = "Checking...";
  updateStatusLabel.textContent = "GitHub release";

  try {
    const update = await invoke<UpdateInfo>("check_update");
    latestUpdate = update;
    appVersionLabel.textContent = `v${update.current_version}`;

    if (update.available && update.asset_url && update.asset_name) {
      updateButton.textContent = `Install v${update.latest_version}`;
      updateStatusLabel.textContent = `${update.tag_name} is ready`;
    } else if (update.available) {
      updateButton.textContent = "Check update";
      updateStatusLabel.textContent = "No installer for this OS";
    } else {
      updateButton.textContent = "Check update";
      updateStatusLabel.textContent = manual ? "Already latest" : "Up to date";
    }
  } catch {
    latestUpdate = null;
    updateButton.textContent = "Check update";
    updateStatusLabel.textContent = "Update check failed";
  } finally {
    updateButton.disabled = false;
  }
}

async function installAvailableUpdate(update: UpdateInfo): Promise<void> {
  if (!update.asset_url || !update.asset_name) {
    return;
  }

  updateButton.disabled = true;
  updateButton.textContent = "Installing...";
  updateStatusLabel.textContent = "Downloading installer";

  try {
    await invoke("install_update", {
      assetUrl: update.asset_url,
      assetName: update.asset_name,
    });
  } catch {
    updateButton.disabled = false;
    updateButton.textContent = `Install v${update.latest_version}`;
    updateStatusLabel.textContent = "Install failed";
  }
}

async function openSoundPacksSite(): Promise<void> {
  if (!isTauri) {
    window.open(SOUND_PACKS_URL, "_blank", "noopener");
    return;
  }

  try {
    await invoke("open_sound_pack_site");
  } catch {
    window.open(SOUND_PACKS_URL, "_blank", "noopener");
  }
}

async function openCustomPacksFolder(): Promise<void> {
  if (!isTauri) {
    return;
  }

  try {
    await invoke("open_custom_sound_packs_folder");
  } catch {
    setStatus("Custom packs folder is unavailable.", "error");
  }
}

async function initializeCustomPackWatcher(): Promise<void> {
  if (!isTauri) {
    return;
  }

  try {
    await listen("custom-packs-changed", () => {
      void reloadCustomPacksFromDisk();
    });
  } catch {
    customPacksMeta.textContent = "Custom packs: watcher off";
  }
}

async function reloadCustomPacksFromDisk(): Promise<void> {
  const currentPackId = loadedPack?.pack.id;
  const currentWasCustom = loadedPack?.pack.source === "custom";

  await refreshCustomPacks();
  ensureSelectedPack();
  updatePackSelectLabel();
  renderPackOptions();
  saveSettings();

  if (packs.length === 0) {
    unloadCurrentPack();
    loadedPack = null;
    setStatus("No sound packs found.", "error");
    return;
  }

  if (settings.packId !== currentPackId || currentWasCustom) {
    await loadPackById(settings.packId);
  } else {
    updateStatus();
  }
}

async function refreshCustomPacks(): Promise<void> {
  if (!isTauri) {
    packs = [...bundledPacks];
    customPacksMeta.textContent = "Custom packs: 0";
    return;
  }

  try {
    const customPacks = await invoke<CustomSoundpackPayload[]>("load_custom_sound_packs");
    const normalizedCustomPacks = customPacks.map(customPayloadToPack);
    packs = [...bundledPacks, ...normalizedCustomPacks].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    customPacksMeta.textContent = `Custom packs: ${normalizedCustomPacks.length}`;
  } catch {
    packs = [...bundledPacks];
    customPacksMeta.textContent = "Custom packs: error";
  }
}

function customPayloadToPack(payload: CustomSoundpackPayload): Soundpack {
  return {
    id: payload.id,
    folder: payload.folder,
    name: payload.config.name,
    config: payload.config,
    source: "custom",
    archiveName: payload.archive_name,
    files: payload.files,
  };
}

function ensureSelectedPack(): void {
  const savedPackExists = packs.some((pack) => pack.id === settings.packId);
  settings.packId = savedPackExists ? settings.packId : packs[0]?.id ?? "";
}

function handleAppShortcut(event: KeyboardEvent): void {
  const target = event.target;
  const isEditable =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement;

  if (event.key === "Escape") {
    closeMenu();
    closePackSelect();
    return;
  }

  if (isEditable) {
    return;
  }

  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;

  if (command && key === "m") {
    event.preventDefault();
    event.stopPropagation();
    setMuted(!settings.muted);
    return;
  }

  if ((command && key === "f") || event.key === "/") {
    event.preventDefault();
    event.stopPropagation();
    openPackSelect();
  }
}

function setMuted(muted: boolean): void {
  settings.muted = muted;
  muteToggle.checked = muted;
  saveSettings();
  updateStatus();
}

function togglePackSelect(): void {
  if (packSelect.classList.contains("is-open")) {
    closePackSelect();
  } else {
    openPackSelect();
  }
}

function openPackSelect(): void {
  closeMenu();
  packSelect.classList.add("is-open");
  packSelectButton.setAttribute("aria-expanded", "true");
  packSelectPopover.setAttribute("aria-hidden", "false");
  packSearch.value = "";
  activeOptionIndex = Math.max(
    0,
    packs.findIndex((pack) => pack.id === settings.packId),
  );
  renderPackOptions();
  window.setTimeout(() => packSearch.focus(), 0);
}

function closePackSelect(): void {
  packSelect.classList.remove("is-open");
  packSelectButton.setAttribute("aria-expanded", "false");
  packSelectPopover.setAttribute("aria-hidden", "true");
}

function choosePack(packId: string): void {
  const pack = packs.find((candidate) => candidate.id === packId);
  if (!pack) {
    return;
  }

  settings.packId = pack.id;
  updatePackSelectLabel();
  renderPackOptions();
  closePackSelect();
  saveSettings();
  void loadPackById(pack.id);
}

function updatePackSelectLabel(): void {
  const pack = packs.find((candidate) => candidate.id === settings.packId);
  packSelectLabel.textContent = pack?.name ?? "No sound packs";
}

function renderPackOptions(): void {
  const query = packSearch.value.trim().toLowerCase();
  visiblePacks = packs.filter((pack) => {
    const haystack = `${pack.name} ${pack.folder}`.toLowerCase();
    return haystack.includes(query);
  });

  if (activeOptionIndex >= visiblePacks.length) {
    activeOptionIndex = Math.max(0, visiblePacks.length - 1);
  }

  packOptions.innerHTML = "";

  if (visiblePacks.length === 0) {
    const empty = document.createElement("div");
    empty.className = "pack-option-empty";
    empty.textContent = "No matches";
    packOptions.append(empty);
    return;
  }

  visiblePacks.forEach((pack, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "pack-option";
    option.dataset.packId = pack.id;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(pack.id === settings.packId));
    option.title = pack.source === "custom" ? `${pack.name} from ${pack.archiveName}` : pack.name;
    option.textContent = pack.source === "custom" ? `${pack.name} (custom)` : pack.name;
    option.classList.toggle("is-selected", pack.id === settings.packId);
    option.classList.toggle("is-active", index === activeOptionIndex);
    packOptions.append(option);
  });
}

function moveActiveOption(direction: 1 | -1): void {
  if (visiblePacks.length === 0) {
    return;
  }

  activeOptionIndex = (activeOptionIndex + direction + visiblePacks.length) % visiblePacks.length;
  renderPackOptions();

  const activeOption = packOptions.querySelector<HTMLElement>(".pack-option.is-active");
  activeOption?.scrollIntoView({ block: "nearest" });
}

async function initializeKeyboardEvents(): Promise<void> {
  bindLocalKeyboardEvents();

  if (isTauri) {
    await listen<KeyboardPayload>("keyboard-event", ({ payload }) => {
      handleKeyboardPayload(payload);
    });
  }
}

function bindLocalKeyboardEvents(): void {
  window.addEventListener("keydown", (event) => {
    const keycode = DOM_CODE_TO_KEYCODE[event.code];
    if (keycode) {
      handleKeyboardPayload({ keycode, kind: "down" });
    }
  });

  window.addEventListener("keyup", (event) => {
    const keycode = DOM_CODE_TO_KEYCODE[event.code];
    if (keycode) {
      handleKeyboardPayload({ keycode, kind: "up" });
    }
  });
}

function bindAudioUnlock(): void {
  const unlock = () => {
    const context = Howler.ctx;
    if (context?.state === "suspended") {
      void context.resume();
    }
  };

  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
}

function previewCurrentPack(): void {
  if (!loadedPack || settings.muted) {
    return;
  }

  playSound({ keycode: 57, kind: "down" });
  animateKey();
}

async function loadPackById(packId: string): Promise<void> {
  const pack = packs.find((candidate) => candidate.id === packId);
  if (!pack) {
    setStatus("Sound pack not found.", "error");
    return;
  }

  setStatus("Loading sounds...", "loading");
  soundKeyLabel.textContent = "Mechvibes";

  try {
    unloadCurrentPack();
    loadedPack = await createLoadedPack(pack);
    setStatus(pack.name, settings.muted ? "muted" : "ready");
  } catch (error) {
    loadedPack = null;
    const message = error instanceof Error ? error.message : "Failed to load sound pack.";
    setStatus(message, "error");
  }
}

async function createLoadedPack(pack: Soundpack): Promise<LoadedPack> {
  if (pack.config.key_define_type === "single") {
    const source = resolveAudioAsset(pack, pack.config.sound);
    const sprite = buildSprite(pack.config.defines);
    const single = new Howl({ src: [source], sprite });
    await waitForHowl(single);
    return { pack, mode: "single", single };
  }

  const sounds: Record<string, Howl> = {};
  const soundCache = new Map<string, Promise<Howl>>();
  const definitions = buildMultiDefinitions(pack.config);

  await Promise.all(
    Object.entries(definitions).map(async ([key, soundPath]) => {
      if (!soundPath) {
        return;
      }

      const source = resolveAudioAsset(pack, soundPath);
      let pendingSound = soundCache.get(source);

      if (!pendingSound) {
        const sound = new Howl({ src: [source], preload: true });
        pendingSound = waitForHowl(sound).then(() => sound);
        soundCache.set(source, pendingSound);
      }

      sounds[`keycode-${key}`] = await pendingSound;
    }),
  );

  return { pack, mode: "multi", sounds };
}

function buildSprite(defines: Record<string, DefineValue>): Record<string, Sprite> {
  return Object.entries(defines).reduce<Record<string, Sprite>>((sprite, [key, value]) => {
    if (Array.isArray(value) && value.length === 2) {
      sprite[`keycode-${key}`] = value;
    }
    return sprite;
  }, {});
}

function buildMultiDefinitions(config: SoundpackConfig): Record<string, string | null> {
  if (config.version === 2) {
    const filled: Record<string, string | null> = {};

    for (const key of STANDARD_KEYS) {
      const down = config.defines[key];
      const up = config.defines[`${key}-up`];
      filled[key] = normalizeSoundPath(down ?? config.sound);
      filled[`${key}-up`] = normalizeSoundPath(up ?? config.soundup ?? config.sound);
    }

    return filled;
  }

  return Object.entries(config.defines).reduce<Record<string, string | null>>((items, [key, value]) => {
    items[key] = normalizeSoundPath(value);
    return items;
  }, {});
}

function normalizeSoundPath(value: DefineValue | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const range = value.match(/\{(\d+)-(\d+)\}/);
  if (!range) {
    return value;
  }

  const start = Number(range[1]);
  const end = Number(range[2]);
  const picked = Math.floor(Math.random() * (end - start + 1)) + start;
  return value.replace(range[0], String(picked));
}

function resolveAudioAsset(pack: Soundpack, soundPath: string): string {
  const normalizedPath = soundPath.replace(/\\/g, "/").replace(/^\.\//, "");

  if (pack.source === "custom") {
    const asset = pack.files?.[normalizedPath];
    if (!asset) {
      throw new Error(`Missing audio file: ${pack.archiveName ?? pack.folder}/${normalizedPath}`);
    }
    return asset;
  }

  const key = `./audio/${pack.folder}/${normalizedPath}`;
  const asset = audioModules[key];

  if (!asset) {
    throw new Error(`Missing audio file: ${pack.folder}/${normalizedPath}`);
  }

  return asset;
}

function waitForHowl(sound: Howl): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("Sound pack took too long to load.")), 5000);

    const done = () => {
      window.clearTimeout(timeout);
      resolve();
    };

    const failed = (_id: number, error: unknown) => {
      window.clearTimeout(timeout);
      reject(error instanceof Error ? error : new Error("Audio failed to load."));
    };

    if (sound.state() === "loaded") {
      done();
      return;
    }

    sound.once("load", done);
    sound.once("loaderror", failed);
  });
}

function unloadCurrentPack(): void {
  if (!loadedPack) {
    return;
  }

  if (loadedPack.single) {
    loadedPack.single.unload();
  }

  if (loadedPack.sounds) {
    const uniqueSounds = new Set(Object.values(loadedPack.sounds));
    uniqueSounds.forEach((sound) => sound.unload());
  }
}

function handleKeyboardPayload(payload: KeyboardPayload): void {
  if (!loadedPack || settings.muted) {
    return;
  }

  if (payload.kind === "down") {
    if (pressedKeys.has(payload.keycode)) {
      return;
    }
    pressedKeys.add(payload.keycode);
  } else {
    if (!pressedKeys.has(payload.keycode)) {
      return;
    }
    pressedKeys.delete(payload.keycode);
  }

  playSound(payload);
  animateKey();
}

function playSound(payload: KeyboardPayload): void {
  if (!loadedPack) {
    return;
  }

  const context = Howler.ctx;
  if (context?.state === "suspended") {
    void context.resume();
  }

  const suffix = payload.kind === "up" ? "-up" : "";
  const soundId = `keycode-${payload.keycode}${suffix}`;

  if (loadedPack.mode === "single") {
    loadedPack.single?.play(soundId);
    return;
  }

  loadedPack.sounds?.[soundId]?.play();
}

function animateKey(): void {
  if (keyAnimationTimer !== undefined) {
    window.clearTimeout(keyAnimationTimer);
  }

  soundKey.classList.remove("is-pressed");
  void soundKey.offsetWidth;
  soundKeyLabel.textContent = "Mechvibes";
  soundKey.classList.add("is-pressed");
  keyAnimationTimer = window.setTimeout(() => {
    soundKey.classList.remove("is-pressed");
    keyAnimationTimer = undefined;
  }, 110);
}

function setdarkTheme(enabled: boolean): void {
  settings.darkTheme = enabled;
  document.body.classList.toggle("dark-comfort", enabled);
  themeToggle.classList.toggle("is-active", enabled);
  saveSettings();
}

function updateStatus(): void {
  if (!loadedPack) {
    setStatus("Loading sounds...", "loading");
    return;
  }

  setStatus(loadedPack.pack.name, settings.muted ? "muted" : "ready");
}

function setStatus(message: string, state: "ready" | "loading" | "muted" | "error"): void {
  document.body.dataset.state = state;
  document.body.dataset.status = message;
  if (state === "error") {
    console.warn(message);
  }
}

function closeMenu(): void {
  compactMenu.classList.remove("is-open");
  compactMenu.setAttribute("aria-hidden", "true");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.classList.remove("is-open");
}
