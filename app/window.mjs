import { readFile } from 'node:fs/promises';
import { atomic } from '../server/store.mjs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const webPreferences = (packaged, version) => ({
  preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
  additionalArguments: ['--correchu-version=' + version],
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webSecurity: true,
  webviewTag: false,
  backgroundThrottling: false,
  devTools: !packaged,
});

export async function openWindow({ BrowserWindow, nativeTheme, screen, packaged, version, dataDir, hidden, taller = 0 }) {
  const file = join(dataDir, 'window.json');
  const previous = hidden ? null : await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
  const { workAreaSize } = screen.getPrimaryDisplay();
  const dimension = (value, fallback, min, max) => Number.isInteger(value) && value >= min
    ? Math.max(min, Math.min(value, max)) : fallback;
  const window = new BrowserWindow({
    titleBarStyle: 'hiddenInset',
    width: dimension(previous?.width, 1280, 1040, workAreaSize.width),
    height: dimension(previous?.height, 820 + taller, 700 + taller, workAreaSize.height),
    minWidth: 1040,
    minHeight: 700 + taller,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121517' : '#E9ECEA',
    show: false,
    webPreferences: webPreferences(packaged, version),
  });
  if (!hidden) window.once('ready-to-show', () => window.show());
  let pending = Promise.resolve();
  const themeChanged = () => window.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#121517' : '#E9ECEA');
  nativeTheme.on('updated', themeChanged);
  window.once('closed', () => nativeTheme.off('updated', themeChanged));
  function save() {
    if (hidden || window.isDestroyed()) return pending;
    const { width, height } = window.getNormalBounds();
    pending = pending.then(() => atomic(file, JSON.stringify({ width, height }))).catch(() => {});
    return pending;
  }
  if (!hidden) window.on('close', save);
  return { window, save };
}

/**
 * Puts everything away before the app ends, and only when the window is gone: a page that is asked first and stays open still needs its server.
 * The second quit waits for the next turn. Within the same one, macOS forgets it and keeps the app without a window (electron/electron#55208).
 */
export function closeBeforeEnd(app, close) {
  let done = false, closing;
  app.on('will-quit', event => {
    if (done) return;
    event.preventDefault();
    closing ??= close().then(() => {
      done = true;
      setTimeout(() => app.quit(), 0);
    }, () => app.exit(1));
  });
}

/** In the middle of a visit the page holds its window. Electron keeps it open without a word, so the person is asked here. */
export function askBeforeLeaving({ window, ask, leave }) {
  let asking = false;
  window.webContents.on('will-prevent-unload', () => {
    if (asking) return;
    asking = true;
    void ask().then(yes => yes && leave()).finally(() => { asking = false; });
  });
}

/** Many GB take hours. As long as a model is coming in the app outlives its window and keeps a computer on mains power awake; then it ends by itself.
 * A visit that is going on is asked about first, and its page left. Returns what brings the window back. */
export function outliveWindow({ app, window, ask, powerMonitor, powerSaveBlocker, loading, every = setInterval }) {
  let ending = false, away = false, awake = null, parting = false;
  const page = window.webContents, run = async source => !page.isCrashed() && page.executeJavaScript(source).catch(() => false);
  const hide = () => { away = true; window.hide(); };
  const show = () => {
    if (window.isDestroyed()) return;
    away = false;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };
  app.on('before-quit', () => { ending = true; });
  app.on('activate', show);
  page.on('will-prevent-unload', () => { ending = false; });
  async function part() {
    if (await run('Boolean(globalThis.visiting?.())')) {
      if (!await ask()) return;
      await run("location.hash = '#/'; true");
    }
    if (window.isDestroyed()) return;
    if (!window.isFullScreen()) return hide();
    window.once('leave-full-screen', hide); // a hidden full-screen window leaves a black screen behind
    window.setFullScreen(false);
  }
  window.on('close', event => {
    if (ending || !loading().going) return;
    event.preventDefault();
    if (parting) return;
    parting = true;
    void part().finally(() => { parting = false; });
  });
  const timer = every(() => {
    const { going, moving } = loading(), wanted = moving && !powerMonitor.isOnBatteryPower();
    if (wanted && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
    if (!wanted && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
    if (away && !going) app.quit();
  }, 30_000);
  window.once('closed', () => clearInterval(timer));
  return show;
}

/** Throttling is off, so a page cannot see that its window is covered: it has to be told, or the camera stays on. */
export function watchCover({ window, powerMonitor, tell }) {
  const state = { hidden: false, minimized: false, locked: false, asleep: false };
  let said = false;
  const on = (emitter, name, change) => emitter.on(name, () => {
    Object.assign(state, change);
    const covered = Object.values(state).some(Boolean);
    if (covered !== said) tell(said = covered);
  });
  on(window, 'hide', { hidden: true });
  on(window, 'minimize', { minimized: true });
  on(window, 'show', { hidden: false });
  on(window, 'restore', { hidden: false, minimized: false });
  on(window, 'focus', { hidden: false, minimized: false, locked: false, asleep: false });
  on(powerMonitor, 'lock-screen', { locked: true });
  on(powerMonitor, 'unlock-screen', { locked: false });
  on(powerMonitor, 'suspend', { asleep: true });
  on(powerMonitor, 'resume', { asleep: false });
}
