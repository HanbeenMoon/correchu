import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, powerMonitor, powerSaveBlocker, protocol, screen, session, ShareMenu, shell, systemPreferences } from 'electron';
import { join } from 'node:path';
import { BRAND } from '../shared/brand.mjs';
import { getLang, pickLang, setLang, t } from '../shared/i18n.mjs';
import { createApp } from '../server/app.mjs';
import { adoptDataDir } from '../server/adopt.mjs';
import { shellFolder } from '../server/config.mjs';
import { createSample } from '../server/sample.mjs';
import { createServices } from '../server/services.mjs';
import { getHardware } from '../server/models/hardware.mjs';
import { demoLang, goesWith, openDemo, passingFolder } from './demo.mjs';
import { allowOnSamples, allowPermission, attachPermissions, authorizedFrame, openPrivacySettings } from './permissions.mjs';
import { attachProtocol, debuggingAllowed, guardContents, launchAllowed, origin, scheme } from './protocol.mjs';
import { askBeforeLeaving, closeBeforeEnd, openWindow, outliveWindow, watchCover } from './window.mjs';
import { installMenu } from './menu.mjs';
import { createPlayerGate } from './player.mjs';
import { createCards } from './share.mjs';
import { createUpdates } from './updates.mjs';

const hidden = process.argv.includes('--self-test');
const demo = hidden ? null : demoLang(process.argv); // 'ko' or 'en': the app on samples, see demo.mjs
const tested = !app.isPackaged && process.env.CORRECHU_SELF_TEST === '1', extended = hidden && tested;

if (!launchAllowed({ packaged: app.isPackaged, argv: process.argv }) ||
    !debuggingAllowed({ packaged: app.isPackaged, selfTest: extended, commandLine: app.commandLine })) {
  app.exit(1);
} else {
  // Electron emits ready after the main module finishes evaluating.
  void launch().catch(async error => {
    if (hidden || tested) console.error(error.stack ?? error.message);
    else {
      await speak(demo);
      dialog.showErrorBox(t`앱을 시작할 수 없어요.`, t(error.message) + (error.folder ? '\n\n' + error.folder : error.code === 'already_running' ? '' : '\n\n' + t`컴퓨터를 껐다 켠 뒤 다시 열어 보세요.`));
    }
    app.exit(1);
  });
}

async function speak(lang) {
  const { default: EN } = await import('../shared/en.mjs');
  setLang(pickLang(lang, app.getLocale()), EN);
}

async function launch() {
  app.enableSandbox();
  app.setName(BRAND.nameEn);
  protocol.registerSchemesAsPrivileged([scheme]);
  let dataDir;
  if (hidden || demo) {
    const folder = passingFolder(hidden ? 'self-test' : 'demo');
    dataDir = join(folder, 'data');
    app.setPath('userData', folder);
  } else {
    dataDir = await adoptDataDir();
    app.setPath('userData', join(dataDir, shellFolder)); // the browser's own files, apart from the person's
  }
  if (hidden) {
    if (process.platform === 'darwin') app.setActivationPolicy('accessory');
    app.dock?.hide();
  }
  if (tested) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  if (extended) app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
  if (!app.requestSingleInstanceLock()) {
    app.exit(0);
    return;
  }

  let handler, opened, blocker, show, gate, cards;
  const keepAwake = on => {
    if (on === true && blocker === undefined) blocker = powerSaveBlocker.start('prevent-display-sleep');
    if (on === false && blocker !== undefined) {
      powerSaveBlocker.stop(blocker);
      blocker = undefined;
    }
    return blocker !== undefined;
  };
  async function close() {
    keepAwake(false);
    await opened?.save();
    await handler?.close();
    await cards?.close();
  }
  closeBeforeEnd(app, close);
  if (demo) goesWith(() => app.quit());
  app.on('window-all-closed', () => app.quit());
  app.on('second-instance', () => show?.());
  app.on('web-contents-created', (_event, contents) => guardContents(contents, () => gate));

  try {
    await app.whenReady();
    if (hidden) console.log('Electron ready.');
    const os = hidden ? {} : { openPath: shell.openPath, openExternal: shell.openExternal, hardware: () => getHardware(dataDir) };
    const log = process.env.CORRECHU_LOG === '1' ? console.log : undefined;
    handler = await (demo ? createSample({ lang: demo, dataDir, os, log }) : createApp({ dataDir, createServices, os, log }));
    if (hidden) console.log('Local services ready.');
    gate = createPlayerGate(session.defaultSession, hidden ? undefined : url => shell.openExternal(url));
    attachProtocol(session.defaultSession, handler, gate);
    attachPermissions(session.defaultSession, demo ? allowOnSamples : allowPermission);
    await gate.attach();
    opened = await openWindow({ BrowserWindow, nativeTheme, screen, packaged: app.isPackaged, version: app.getVersion(), dataDir, hidden, taller: demo ? 72 : 0 });
    const { window } = opened;
    window.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    window.once('closed', () => keepAwake(false));
    window.webContents.on('render-process-gone', () => { keepAwake(false); void gate.set(false); });
    window.webContents.on('did-navigate', () => void gate.set(false)); // the page was loaded anew, and its player is gone
    const answer = { leave: false }; // of the self-test
    const ask = hidden ? async () => answer.leave : demo ? async () => true : async () => (await dialog.showMessageBox(window, {
      type: 'question', message: t`여기서 끝낼까요?`, detail: t`하던 것은 여기서 멈춰요. 이미 저장한 기록은 그대로 있어요.`, buttons: [t`끝내기`, t`계속하기`], defaultId: 1, cancelId: 1,
    })).response === 0;
    askBeforeLeaving({ window, ask, leave: () => opened.save().then(() => window.destroy()) });
    if (!hidden) show = outliveWindow({ app, window, ask, powerMonitor, powerSaveBlocker, loading: handler.loading });
    watchCover({ window, powerMonitor, tell: covered => { if (!window.isDestroyed()) window.webContents.send('shell:covered', covered); } });

    const updates = createUpdates({ file: join(dataDir, 'update.json'), current: app.getVersion() });
    cards = createCards({ window, dialog, ShareMenu });
    const licences = app.isPackaged ? join(process.resourcesPath, 'legal') : join(app.getAppPath(), 'licenses');
    const menu = () => installMenu(Menu, () => { void window.webContents.executeJavaScript("location.hash = '#/settings'"); },
      demo ? null : () => openDemo({ packaged: app.isPackaged, appPath: app.getAppPath(), lang: getLang() }));
    const actions = {
      keepAwake: on => typeof on === 'boolean' && keepAwake(on),
      player: gate.set,
      cameraStatus: () => process.platform === 'darwin' && !demo ? systemPreferences.getMediaAccessStatus('camera') : 'unknown',
      askCamera: () => !demo && (process.platform !== 'darwin' || systemPreferences.askForMediaAccess('camera')),
      openPrivacySettings: kind => openPrivacySettings(shell, kind),
      checkForUpdate: demo ? () => ({ version: null, failed: true }) : updates.checkNow,
      updateState: updates.state,
      saveCard: cards.save,
      shareCard: cards.share,
      openLicences: () => shell.openPath(licences).then(error => !error),
      setLang: async lang => { await speak(lang); menu(); return true; },
    };
    for (const [name, action] of Object.entries(actions)) {
      ipcMain.handle('shell:' + name, (event, ...args) => {
        if (!authorizedFrame(event, window)) throw new Error('여기서는 열 수 없어요.');
        return action(...args);
      });
    }

    if (hidden) {
      const { selfTest } = await import('./selftest.mjs');
      await selfTest({ window, extended, answer });
      console.log('Self-test passed.');
      if (!extended) window.destroy();
      app.quit();
      return;
    }
    const settings = await handler.fetch(new Request(origin + '/api/config')).then(result => result.json());
    await speak(settings.lang);
    menu();
    // Before the page loads, so that its first question about updates waits for this check.
    void updates.atStart(settings.checkUpdates).catch(() => {});
    await window.loadURL(origin + '/');
    if (demo && tested) {
      const { demoTest } = await import('./selftest.mjs');
      await demoTest(window);
      console.log('Demo passed.');
      app.quit();
    }
  } catch (error) {
    await close();
    throw error;
  }
}

