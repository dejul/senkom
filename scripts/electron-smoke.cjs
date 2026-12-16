const {
  app,
  BrowserWindow,
  safeStorage,
  Tray,
  dialog,
  screen,
  session,
  ipcMain,
} = require('electron');
const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { chmod, mkdir, readFile, stat, writeFile } = require('node:fs/promises');
const fsPromises = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { setTimeout } = require('node:timers');
const { verifyPhase1 } = require('./phase1-smoke.cjs');

let heldConfigRename = null;
let heldConfigRead = null;
let failAfterConfigRename = false;
let configWriteOpens = 0;
const originalRename = fsPromises.rename;
const originalReadFile = fsPromises.readFile;
const originalOpen = fsPromises.open;
fsPromises.open = async (path, ...args) => {
  if (String(path).includes('display-config.json.')) configWriteOpens++;
  return originalOpen(path, ...args);
};
fsPromises.readFile = async (path, ...args) => {
  if (heldConfigRead && String(path).endsWith('display-config.json')) {
    const hold = heldConfigRead;
    heldConfigRead = null;
    hold.enter();
    await hold.release;
  }
  return originalReadFile(path, ...args);
};
fsPromises.rename = async (source, target) => {
  if (heldConfigRename && target.endsWith('display-config.json')) {
    const hold = heldConfigRename;
    heldConfigRename = null;
    hold.enter();
    await hold.release;
  }
  await originalRename(source, target);
  if (failAfterConfigRename && target.endsWith('display-config.json'))
    throw new Error('Synthetic post-rename uncertainty');
};

const artifacts = resolve(__dirname, '../.artifacts');
const roleHandlers = new Map();
let smokeClockOffset = 0;
if (process.env.SENKOM_SMOKE_SCENARIO === 'demo') {
  const actualNow = Date.now;
  Date.now = () => actualNow() + smokeClockOffset;
  const originalHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, handler) => {
    if (channel.startsWith('settings:') || channel.startsWith('recovery:'))
      roleHandlers.set(channel, handler);
    return originalHandle(channel, handler);
  };
  const probe = resolve(artifacts, 'stage-b-ipc-probe.cjs');
  writeFileSync(
    probe,
    `const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('__stageBProbe', { invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args) });`,
  );
  app.whenReady().then(() => {
    session.defaultSession.registerPreloadScript({
      type: 'frame',
      filePath: probe,
      matches: ['senkom://app/*'],
      matchOriginAsFallback: true,
    });
  });
}
let displayTray = null;
let displayMenu = null;
const setContextMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (menu) {
  displayTray = this.getBounds ? this : null;
  displayMenu = menu;
  return setContextMenu.call(this, menu);
};
app.setPath('appData', process.env.SENKOM_SMOKE_APP_DATA);
if (process.env.SENKOM_SMOKE_SCENARIO === 'tray-failure')
  app.getFileIcon = async () => {
    throw new Error('Synthetic tray failure');
  };
if (process.env.SENKOM_SMOKE_SCENARIO === 'published-refresh') {
  const snapshot = JSON.parse(
    readFileSync(
      resolve(__dirname, '../tests/fixtures/demo-map.v1.json'),
      'utf8',
    ),
  );
  snapshot.schemaVersion = 2;
  snapshot.mapId = 'main';
  snapshot.dataOrigin = 'production';
  delete snapshot.demoLabel;
  snapshot.revision = 'published-smoke-next';
  snapshot.layout.nodes[0].label = 'Published Next Node';
  snapshot.layout.nodes[0].symbol = 'switch';
  const body = JSON.stringify({
    data: snapshot,
    meta: { apiVersion: '1', schemaVersion: 2 },
  });
  const hash = createHash('sha256').update(body).digest('hex');
  let requestCount = 0;
  global.fetch = async (url, options) => {
    assert.equal(
      url,
      'https://viewer.example.test/api/v1/viewer/map?schemaVersion=2',
    );
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(
      createHash('sha256')
        .update(options.headers.get('Authorization').slice(7))
        .digest('hex'),
      process.env.SENKOM_SMOKE_TOKEN_HASH,
    );
    requestCount++;
    if (requestCount === 2)
      assert.equal(options.headers.get('If-None-Match'), `"sha256:${hash}"`);
    const response =
      requestCount === 1 || requestCount === 4
        ? new globalThis.Response(body, {
            status: 200,
            headers: { ETag: `"sha256:${hash}"`, 'X-Content-SHA256': hash },
          })
        : requestCount === 2
          ? new globalThis.Response(null, {
              status: 304,
              headers: { ETag: `"sha256:${hash}"`, 'X-Content-SHA256': hash },
            })
          : new globalThis.Response(null, { status: 401 });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
}
if (process.env.SENKOM_SMOKE_SCENARIO === 'stage-c-active-hardware') {
  const nativeFetch = global.fetch;
  global.fetch = async (input, options) => {
    const requested = String(input);
    if (!requested.startsWith('https://viewer.example.test/'))
      return nativeFetch(input, options);
    const url = new globalThis.URL(requested);
    const response = await nativeFetch(
      `http://127.0.0.1:8000${url.pathname}${url.search}`,
      options,
    );
    Object.defineProperty(response, 'url', { value: requested });
    return response;
  };
}
async function stageCActiveHardware(window) {
  const delay = (ms) => new Promise((done) => setTimeout(done, ms));
  const observe = async (check, label, timeout = 15000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = await check();
      if (value) return value;
      await delay(100);
    }
    throw new Error(`${label} timed out`);
  };
  const renderer = (source) => window.webContents.executeJavaScript(source);
  const openRole = async (label, title) => {
    displayMenu.items.find((item) => item.label === label).click();
    return observe(
      () =>
        BrowserWindow.getAllWindows().find(
          (item) =>
            item.getTitle().includes(title) &&
            !item.webContents.isLoading() &&
            item.webContents.getURL(),
        ),
      title,
    );
  };
  const pin = JSON.stringify(process.env.SENKOM_SMOKE_PIN);
  const currentVideo = () =>
    renderer(`(() => {
    const video = document.querySelector('.camera-player video');
    return video ? { frames: video.getVideoPlaybackQuality().totalVideoFrames,
      width: video.videoWidth, playerCount: document.querySelectorAll('.camera-player').length,
      page: document.querySelector('.carousel-controls span')?.textContent.trim(),
      focused: !!document.querySelector('.camera-button-focused') } : null;
  })()`);
  const frames = async () =>
    observe(
      async () => {
        const first = await currentVideo();
        if (!first?.width || first.frames < 2) return null;
        await delay(600);
        const second = await currentVideo();
        return second?.frames > first.frames ? { first, second } : null;
      },
      'advancing CCTV',
      35000,
    );
  let whepPosts = 0;
  let whepDeletes = 0;
  window.webContents.session.webRequest.onCompleted(
    { urls: ['http://127.0.0.1:8889/*'] },
    (details) => {
      if (details.method === 'POST') whepPosts++;
      if (details.method === 'DELETE' && details.statusCode < 400)
        whepDeletes++;
    },
  );
  await observe(() => window.isVisible(), 'Direct Viewer visibility');
  assert.equal(
    (await renderer('window.senkomViewer.status()')).eligibility.eligible,
    true,
  );
  const settings = await openRole('Display Settings', 'Display Settings');
  assert.equal(
    await settings.webContents.executeJavaScript(
      `window.senkomSettings.unlock(${pin})`,
    ),
    true,
  );
  const nativeDialog = dialog.showMessageBox;
  dialog.showMessageBox = async (_owner, options) => {
    assert.equal(options.defaultId, 0);
    assert.equal(options.cancelId, 0);
    return { response: 1, checkboxChecked: false };
  };
  try {
    const saveDedicated = async () => {
      const state = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      const selected = state.displays.find((item) => !item.primary);
      assert.ok(selected);
      const config = {
        version: 1,
        mode: 'dedicated',
        selectedByOperator: true,
        target: {
          lastSessionId: selected.id,
          label: selected.label,
          bounds: selected.bounds,
          scaleFactor: selected.scaleFactor,
          rotation: selected.rotation,
        },
      };
      await settings.webContents.executeJavaScript(
        `window.senkomSettings.save(${JSON.stringify({
          expectedRevision: state.revision,
          config,
          displayRevision: state.displayRevision,
          selectedDisplayId: selected.id,
        })})`,
      );
      return selected.id;
    };
    const applyDedicated = async (selectedId) => {
      const state = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      const result = await settings.webContents.executeJavaScript(
        `window.senkomSettings.apply(${JSON.stringify({
          expectedRevision: state.revision,
          displayRevision: state.displayRevision,
          selectedDisplayId: selectedId,
        })})`,
      );
      assert.equal(result.activeMode, 'dedicated');
      assert.equal(window.isFullScreen(), true);
      assert.equal(
        screen.getDisplayMatching(window.getBounds()).id,
        selectedId,
      );
      assert.equal(
        (await renderer('window.senkomViewer.status()')).eligibility.eligible,
        true,
      );
    };
    await applyDedicated(await saveDedicated());
    await renderer(`(async () => {
      const refresh = [...document.querySelectorAll('button')].find(item => item.textContent === 'Perbarui peta');
      refresh?.click();
      const pause = document.querySelector('.carousel-controls button[aria-pressed="false"]');
      pause?.click();
      for (let attempt = 0; attempt < 100 && !document.querySelector('[data-site-id]'); attempt++)
        await new Promise(resolve => setTimeout(resolve, 50));
      document.querySelector('[data-site-id]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    })()`);
    const initial = await frames();
    assert.equal(initial.second.playerCount, 1);
    assert.ok(whepPosts > 0);
    const recovery = await openRole('Display Recovery', 'Display Recovery');
    assert.equal(
      await recovery.webContents.executeJavaScript(
        `window.senkomRecovery.unlock(${pin})`,
      ),
      true,
    );
    const beforeRestore = await recovery.webContents.executeJavaScript(
      'window.senkomRecovery.status()',
    );
    const bounds = window.getBounds();
    const generation = (await renderer('window.senkomViewer.status()'))
      .eligibility.generation;
    const postsBeforeRestore = whepPosts;
    const continuous = renderer(`new Promise(resolve => {
      const video = document.querySelector('.camera-player video');
      const before = video.getVideoPlaybackQuality().totalVideoFrames;
      const page = document.querySelector('.carousel-controls span')?.textContent.trim();
      const selected = !!document.querySelector('[data-testid="details"]');
      setTimeout(() => resolve({ same: document.querySelector('.camera-player video') === video,
        before, after: video.getVideoPlaybackQuality().totalVideoFrames,
        page, nextPage: document.querySelector('.carousel-controls span')?.textContent.trim(),
        selected, nextSelected: !!document.querySelector('[data-testid="details"]') }), 1800);
    })`);
    await recovery.webContents.executeJavaScript(
      `window.senkomRecovery.restoreDirect(${JSON.stringify({
        expectedRevision: beforeRestore.revision,
      })})`,
    );
    const stable = await continuous;
    assert.ok(
      stable.same && stable.after > stable.before,
      JSON.stringify(stable),
    );
    assert.equal(stable.selected, true);
    assert.equal(stable.page, stable.nextPage);
    assert.equal(stable.selected, stable.nextSelected);
    assert.equal(window.isFullScreen(), true);
    assert.deepEqual(window.getBounds(), bounds);
    assert.equal(
      (await renderer('window.senkomViewer.status()')).eligibility.generation,
      generation,
    );
    assert.equal(whepPosts, postsBeforeRestore);
    const direct = await settings.webContents.executeJavaScript(
      'window.senkomSettings.read()',
    );
    assert.equal(direct.desired.mode, 'direct');
    assert.equal(direct.activeMode, 'dedicated');
    const directResult = await settings.webContents.executeJavaScript(
      `window.senkomSettings.apply(${JSON.stringify({
        expectedRevision: direct.revision,
      })})`,
    );
    assert.equal(directResult.activeMode, 'direct');
    assert.equal(window.isFullScreen(), false);
    await observe(() => whepDeletes > 0, 'Apply Direct WHEP cleanup');
    await applyDedicated(await saveDedicated());
    await frames();
    await renderer(`document.querySelector('[aria-label^="Fokus "]')?.click()`);
    assert.equal((await currentVideo()).focused, true);
    const pageBeforeLoss = (await currentVideo()).page;
    const postsBeforeLoss = whepPosts;
    const deletesBeforeLoss = whepDeletes;
    console.log('STAGE_C_ACTIVE_READY_DISCONNECT');
    const targetId = screen
      .getAllDisplays()
      .find((item) => item.id !== screen.getPrimaryDisplay().id).id;
    await observe(
      () => !screen.getAllDisplays().some((item) => item.id === targetId),
      'physical target removal',
      120000,
    );
    await observe(
      () => !window.isVisible() && !window.isFullScreen(),
      'safe suspension',
    );
    const lost = await renderer(`(async () => ({
      status: await window.senkomViewer.status(),
      players: document.querySelectorAll('.camera-player').length,
      focused: !!document.querySelector('.camera-button-focused'),
      page: document.querySelector('.carousel-controls span')?.textContent.trim(),
    }))()`);
    assert.equal(lost.status.eligibility.eligible, false);
    assert.equal(lost.players, 0);
    assert.equal(lost.focused, false);
    assert.equal(lost.page, pageBeforeLoss);
    await assert.rejects(
      renderer(
        `window.senkomViewer.issuePlayback('main', 'demo-camera-01', crypto.randomUUID())`,
      ),
      /Playback unavailable/,
    );
    await observe(
      () => whepDeletes > deletesBeforeLoss,
      'target loss WHEP cleanup',
    );
    assert.ok(
      (await openRole('Display Recovery', 'Display Recovery')).isVisible(),
    );
    console.log('STAGE_C_ACTIVE_READY_RECONNECT');
    await observe(
      () => screen.getAllDisplays().length >= 2,
      'physical reconnect',
      120000,
    );
    assert.equal(
      (await renderer('window.senkomViewer.status()')).eligibility.eligible,
      false,
    );
    assert.equal(window.isVisible(), false);
    assert.equal(whepPosts, postsBeforeLoss);
    await settings.webContents.executeJavaScript(
      `window.senkomSettings.unlock(${pin})`,
    );
    await delay(1500);
    await applyDedicated(await saveDedicated());
    const restored = await frames();
    assert.equal(restored.second.playerCount, 1);
    assert.ok(whepPosts > postsBeforeLoss);
    console.log(
      `PASS Stage C active hardware: restore-direct ${stable.before}-${stable.after} frames same player; loss/reconnect cleanup and fresh playback ${restored.first.frames}-${restored.second.frames}.`,
    );
  } finally {
    dialog.showMessageBox = nativeDialog;
  }
}
app.once('browser-window-created', (_event, window) => {
  if (
    ![
      'window-visibility',
      'stage-c-hardware',
      'stage-c-disconnect',
      'stage-c-reapply',
      'stage-c-active-hardware',
      'stage-c-fullscreen-probe',
    ].includes(process.env.SENKOM_SMOKE_SCENARIO)
  )
    window.show = () => undefined;
  window.webContents.setBackgroundThrottling(false);
  const errors = [];
  window.webContents.on('preload-error', () => errors.push('preload-error'));
  window.webContents.once('did-finish-load', () => {
    void (async () => {
      const preferences = window.webContents.getLastWebPreferences();
      assert.equal(preferences.contextIsolation, true);
      assert.equal(preferences.nodeIntegration, false);
      assert.equal(preferences.sandbox, true);
      if (process.env.SENKOM_SMOKE_SCENARIO === 'stage-c-active-hardware') {
        await stageCActiveHardware(window);
        app.exit(0);
        return;
      }
      const result = await window.webContents.executeJavaScript(`(async () => {
        const info = await window.senkom.getInfo();
        for (let attempt = 0; attempt < 100; attempt++) {
          if (document.querySelector('footer')?.textContent.includes('renderer terisolasi') &&
            ${
              ['published', 'published-refresh'].includes(
                process.env.SENKOM_SMOKE_SCENARIO,
              )
                ? "document.body.innerText.includes('Published Smoke Node')"
                : process.env.SENKOM_SMOKE_SCENARIO === 'published-empty'
                  ? "document.body.innerText.includes('Peta belum tersedia')"
                  : 'true'
            }) break;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        return { info, keys: Object.keys(window.senkom), requireType: typeof require, processType: typeof process,
          title: document.title, text: document.body.innerText,
          networkBlocked: await fetch('https://example.invalid').then(() => false, () => true) };
      })()`);
      assert.equal(result.info.phase, 0);
      assert.equal(result.info.source, 'demo');
      assert.deepEqual(result.keys, ['getInfo']);
      assert.equal(result.requireType, 'undefined');
      assert.equal(result.processType, 'undefined');
      assert.equal(result.networkBlocked, true);
      assert.match(
        result.text,
        process.env.SENKOM_SMOKE_SCENARIO?.startsWith('published')
          ? /PUBLISHED \/ BUKAN MONITORING LIVE/
          : /DEMO \/ BUKAN MONITORING LIVE/,
      );
      assert.match(result.text, /renderer terisolasi/);
      assert.deepEqual(errors, []);
      if (process.env.SENKOM_SMOKE_SCENARIO === 'demo') {
        assert.equal(await safeStorage.isAsyncEncryptionAvailable(), true);
        const userData = join(process.env.SENKOM_SMOKE_APP_DATA, 'SENKOM');
        const protectedFile = await readFile(
          join(userData, 'viewer-token.protected.json'),
          'utf8',
        );
        const encrypted = JSON.parse(protectedFile);
        const { result: token } = await safeStorage.decryptStringAsync(
          Buffer.from(encrypted.ciphertext, 'base64'),
        );
        assert.equal(
          createHash('sha256').update(token).digest('hex'),
          process.env.SENKOM_SMOKE_TOKEN_HASH,
        );
        assert.ok(!protectedFile.includes(token));
        await assert.rejects(stat(join(userData, 'viewer-token.pending')), {
          code: 'ENOENT',
        });
        const bootstrap = await window.webContents.executeJavaScript(
          '(async () => JSON.stringify(await window.senkomViewer.bootstrap()))()',
        );
        assert.ok(!bootstrap.includes(token));
        assert.ok(
          !(
            await readFile(join(userData, 'logs/desktop.jsonl'), 'utf8')
          ).includes(token),
        );
      }
      await mkdir(artifacts, { recursive: true });
      if (process.env.SENKOM_SMOKE_SCENARIO === 'published') {
        const bootstrap = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.bootstrap())()',
        );
        assert.equal(bootstrap.map.source, 'published');
        assert.equal(bootstrap.map.snapshot.revision, 'published-smoke');
        assert.equal(bootstrap.sync.state, 'stale');
        assert.equal(bootstrap.sync.lastSyncAt, null);
        assert.match(result.text, /PUBLISHED \/ OFFLINE \/ STALE/);
        assert.match(result.text, /Published Smoke Node/);
        assert.doesNotMatch(result.text, /CACHE DEMO/);
        console.log(
          'PASS Electron published cache: v2 restore, label, view-only, no DEMO fallback.',
        );
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'published-refresh') {
        const oldCache = await readFile(
          join(
            process.env.SENKOM_SMOKE_APP_DATA,
            'SENKOM',
            'published-map-cache.v2.json',
          ),
          'utf8',
        );
        assert.match(result.text, /Published Smoke Node/);
        const swapped = await window.webContents
          .executeJavaScript(`(async () => {
          const button = [...document.querySelectorAll('button')].find(item => item.textContent === 'Perbarui peta');
          button.click();
          for (let attempt = 0; attempt < 100; attempt++) {
            if (document.body.innerText.includes('Published Next Node')) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          return { text: document.body.innerText, map: (await window.senkomViewer.bootstrap()).map };
        })()`);
        assert.match(swapped.text, /Published Next Node/);
        assert.doesNotMatch(swapped.text, /Published Smoke Node/);
        assert.equal(swapped.map.snapshot.revision, 'published-smoke-next');
        const online = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.status())()',
        );
        assert.equal(online.sync.state, 'online');
        assert.ok(Date.parse(online.sync.lastSyncAt));
        const onlineText = await window.webContents
          .executeJavaScript(`(async () => {
          for (let attempt = 0; attempt < 120; attempt++) {
            if (document.body.innerText.includes('PUBLISHED / ONLINE')) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          return document.body.innerText;
        })()`);
        assert.match(onlineText, /PUBLISHED \/ ONLINE/);
        assert.match(onlineText, /SYNC TERAKHIR/);
        const cachePath = join(
          process.env.SENKOM_SMOKE_APP_DATA,
          'SENKOM',
          'published-map-cache.v2.json',
        );
        const newCache = await readFile(cachePath, 'utf8');
        assert.notEqual(newCache, oldCache);
        assert.equal(JSON.parse(newCache).revision, 'published-smoke-next');
        const unchanged = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.refreshPublished())()',
        );
        assert.equal(unchanged.snapshot.revision, 'published-smoke-next');
        const after304 = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.status())()',
        );
        assert.equal(after304.sync.state, 'online');
        assert.equal(await readFile(cachePath, 'utf8'), newCache);
        const failed = await window.webContents
          .executeJavaScript(`(async () => {
          const button = [...document.querySelectorAll('button')].find(item => item.textContent === 'Perbarui peta');
          button.click();
          for (let attempt = 0; attempt < 100; attempt++) {
            if (document.body.innerText.includes('Refresh peta gagal')) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          return document.body.innerText;
        })()`);
        assert.match(failed, /Refresh peta gagal/);
        assert.match(failed, /Published Next Node/);
        const stale = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.status())()',
        );
        assert.equal(stale.sync.state, 'stale');
        assert.equal(stale.sync.lastSyncAt, after304.sync.lastSyncAt);
        assert.match(failed, /CCTV/);
        assert.equal(await readFile(cachePath, 'utf8'), newCache);
        const staleText = await window.webContents
          .executeJavaScript(`(async () => {
          for (let attempt = 0; attempt < 120; attempt++) {
            if (document.body.innerText.includes('PUBLISHED / OFFLINE / STALE')) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          return document.body.innerText;
        })()`);
        assert.match(staleText, /PUBLISHED \/ OFFLINE \/ STALE/);
        const recovered = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.refreshPublished())()',
        );
        assert.equal(recovered.snapshot.revision, 'published-smoke-next');
        const reconnected = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.status())()',
        );
        assert.equal(reconnected.sync.state, 'online');
        assert.ok(reconnected.sync.lastSyncAt);
        const protectedToken = JSON.parse(
          await readFile(
            join(
              process.env.SENKOM_SMOKE_APP_DATA,
              'SENKOM',
              'viewer-token.protected.json',
            ),
            'utf8',
          ),
        );
        const { result: token } = await safeStorage.decryptStringAsync(
          Buffer.from(protectedToken.ciphertext, 'base64'),
        );
        assert.ok(!JSON.stringify(swapped).includes(token));
        assert.ok(!failed.includes(token));
        assert.ok(
          !(
            await readFile(
              join(
                process.env.SENKOM_SMOKE_APP_DATA,
                'SENKOM',
                'logs/desktop.jsonl',
              ),
              'utf8',
            )
          ).includes(token),
        );
        console.log(
          'PASS Electron published refresh: UI swap, atomic cache, 304, unauthorized keeps map.',
        );
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'published-empty') {
        const bootstrap = await window.webContents.executeJavaScript(
          '(async () => await window.senkomViewer.bootstrap())()',
        );
        assert.equal(bootstrap.publishedConfigured, true);
        assert.equal(bootstrap.map.snapshot, null);
        assert.equal(bootstrap.sync.state, 'offline');
        assert.match(result.text, /PUBLISHED \/ OFFLINE/);
        assert.doesNotMatch(result.text, /DEMO \/ VIEW ONLY/);
        console.log(
          'PASS Electron published first-run: empty state, no DEMO fallback.',
        );
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'tray-failure') {
        assert.equal(displayTray, null);
        assert.equal(
          BrowserWindow.getAllWindows().filter((item) =>
            /Display (Settings|Recovery)/.test(item.getTitle()),
          ).length,
          0,
        );
        assert.equal(
          await window.webContents.executeJavaScript(
            'window.senkomViewer.diagnostics().then(() => false, () => true)',
          ),
          true,
        );
        assert.equal(
          await window.webContents.executeJavaScript(
            'typeof window.senkomSettings + "/" + typeof window.senkomRecovery',
          ),
          'undefined/undefined',
        );
        const log = join(
          process.env.SENKOM_SMOKE_APP_DATA,
          'SENKOM',
          'logs/desktop.jsonl',
        );
        for (let i = 0; i < 20; i++) {
          if (
            (await readFile(log, 'utf8')).includes('display-tray-unavailable')
          )
            break;
          await new Promise((done) => setTimeout(done, 25));
        }
        assert.match(await readFile(log, 'utf8'), /display-tray-unavailable/);
        console.log(
          'PASS Stage B tray initialization failure: viewer remains protected.',
        );
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'window-visibility') {
        const openVisible = async (label, title) => {
          displayMenu.items.find((item) => item.label === label).click();
          for (let i = 0; i < 200; i++) {
            const found = BrowserWindow.getAllWindows().find((item) =>
              item.getTitle().includes(title),
            );
            if (found?.isVisible() && !found.webContents.isLoading())
              return found;
            await new Promise((done) => setTimeout(done, 25));
          }
          throw new Error(`Window not visible: ${title}`);
        };
        window.hide();
        const settings = await openVisible(
          'Display Settings',
          'Display Settings',
        );
        await assert.rejects(
          settings.webContents.executeJavaScript(
            'window.senkomSettings.read()',
          ),
          /AUTH_REQUIRED/,
        );
        const recovery = await openVisible(
          'Display Recovery',
          'Display Recovery',
        );
        await assert.rejects(
          recovery.webContents.executeJavaScript(
            'window.senkomRecovery.status()',
          ),
          /AUTH_REQUIRED/,
        );
        console.log(
          'PASS Stage B visible Settings and locked Recovery with hidden Viewer.',
        );
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'stage-c-fullscreen-probe') {
        const target = screen
          .getAllDisplays()
          .find((item) => item.id !== screen.getPrimaryDisplay().id);
        assert.ok(target);
        const results = [];
        for (const [name, options] of [
          ['default', {}],
          ['frameless', { frame: false }],
          [
            'frameless-locked',
            { frame: false, resizable: false, movable: false },
          ],
          ['no-thick-frame', { frame: false, thickFrame: false }],
          [
            'locked',
            {
              frame: false,
              thickFrame: false,
              resizable: false,
              movable: false,
            },
          ],
        ]) {
          const probe = new BrowserWindow({
            ...target.bounds,
            ...options,
            show: false,
          });
          probe.show();
          probe.setFullScreen(true);
          await new Promise((done) => setTimeout(done, 500));
          results.push({
            name,
            fullscreen: probe.isFullScreen(),
            visible: probe.isVisible(),
            bounds: probe.getBounds(),
          });
          probe.destroy();
        }
        console.log(JSON.stringify(results));
        app.exit(0);
        return;
      }
      if (process.env.SENKOM_SMOKE_SCENARIO === 'stage-c-reapply') {
        assert.equal(
          window.isVisible(),
          false,
          'Persisted Dedicated activated at restart',
        );
        assert.equal(
          (
            await window.webContents.executeJavaScript(
              'window.senkomViewer.status()',
            )
          ).eligibility.eligible,
          false,
        );
        assert.ok(displayMenu);
        const recovery = BrowserWindow.getAllWindows().find((item) =>
          item.getTitle().includes('Display Recovery'),
        );
        assert.ok(
          recovery && !recovery.isDestroyed(),
          'Recovery unavailable on restart',
        );
        displayMenu.items
          .find((item) => item.label === 'Display Settings')
          .click();
        let settings;
        for (let attempt = 0; attempt < 100; attempt++) {
          settings = BrowserWindow.getAllWindows().find((item) =>
            item.getTitle().includes('Display Settings'),
          );
          if (
            settings &&
            !settings.webContents.isLoading() &&
            settings.webContents.getURL()
          )
            break;
          await new Promise((done) => setTimeout(done, 50));
        }
        assert.ok(settings);
        assert.equal(
          await settings.webContents.executeJavaScript(
            `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
          ),
          true,
        );
        const fresh = await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
        assert.equal(fresh.desired.mode, 'dedicated');
        assert.equal(fresh.activeMode, 'suspended');
        const target = fresh.displays.find((item) => !item.primary);
        assert.ok(target, 'Reconnected physical target absent');
        const desired = {
          version: 1,
          mode: 'dedicated',
          selectedByOperator: true,
          target: {
            lastSessionId: target.id,
            label: target.label,
            bounds: target.bounds,
            scaleFactor: target.scaleFactor,
            rotation: target.rotation,
          },
        };
        await settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: fresh.revision,
            config: desired,
            displayRevision: fresh.displayRevision,
            selectedDisplayId: target.id,
          })})`,
        );
        const saved = await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
        const originalDialog = dialog.showMessageBox;
        dialog.showMessageBox = async () => ({
          response: 1,
          checkboxChecked: false,
        });
        try {
          const applied = await settings.webContents.executeJavaScript(
            `window.senkomSettings.apply(${JSON.stringify({
              expectedRevision: saved.revision,
              displayRevision: saved.displayRevision,
              selectedDisplayId: target.id,
            })})`,
          );
          assert.equal(applied.activeMode, 'dedicated');
          assert.equal(window.isFullScreen(), true);
          assert.equal(
            screen.getDisplayMatching(window.getBounds()).id,
            target.id,
          );
          assert.equal(
            (
              await window.webContents.executeJavaScript(
                'window.senkomViewer.status()',
              )
            ).eligibility.eligible,
            true,
          );
        } finally {
          dialog.showMessageBox = originalDialog;
        }
        console.log(
          'PASS Stage C persisted Dedicated restart: hidden, Recovery, fresh selection and Apply.',
        );
        app.exit(0);
        return;
      }
      if (
        ['stage-c-hardware', 'stage-c-disconnect'].includes(
          process.env.SENKOM_SMOKE_SCENARIO,
        )
      ) {
        const displays = screen.getAllDisplays();
        assert.ok(displays.length >= 2, 'Second Windows display required');
        const primary = screen.getPrimaryDisplay();
        const target = displays.find((item) => item.id !== primary.id);
        assert.ok(target);
        for (let attempt = 0; attempt < 100 && !window.isVisible(); attempt++)
          await new Promise((done) => setTimeout(done, 50));
        assert.ok(window.isVisible());
        const directBounds = window.getBounds();
        const openRole = async (label, title) => {
          displayMenu.items.find((item) => item.label === label).click();
          for (let attempt = 0; attempt < 100; attempt++) {
            const found = BrowserWindow.getAllWindows().find((item) =>
              item.getTitle().includes(title),
            );
            if (
              found &&
              !found.webContents.isLoading() &&
              found.webContents.getURL()
            )
              return found;
            await new Promise((done) => setTimeout(done, 50));
          }
          throw new Error(`${title} unavailable`);
        };
        const settings = await openRole('Display Settings', 'Display Settings');
        assert.equal(
          await settings.webContents.executeJavaScript(
            `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
          ),
          true,
        );
        const initial = await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
        const selected = initial.displays.find((item) => item.id === target.id);
        assert.ok(selected && !selected.primary);
        const desired = {
          version: 1,
          mode: 'dedicated',
          selectedByOperator: true,
          target: {
            lastSessionId: selected.id,
            label: selected.label,
            bounds: selected.bounds,
            scaleFactor: selected.scaleFactor,
            rotation: selected.rotation,
          },
        };
        await settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: initial.revision,
            config: desired,
            displayRevision: initial.displayRevision,
            selectedDisplayId: selected.id,
          })})`,
        );
        const saved = await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
        assert.equal(saved.activeMode, 'direct');
        assert.equal(window.isFullScreen(), false);
        assert.deepEqual(window.getBounds(), directBounds);
        assert.ok(saved.revision !== initial.revision);
        const originalDialog = dialog.showMessageBox;
        dialog.showMessageBox = async (_owner, options) => {
          assert.equal(options.defaultId, 0);
          assert.equal(options.cancelId, 0);
          return { response: 1, checkboxChecked: false };
        };
        try {
          const applied = await settings.webContents.executeJavaScript(
            `window.senkomSettings.apply(${JSON.stringify({
              expectedRevision: saved.revision,
              displayRevision: saved.displayRevision,
              selectedDisplayId: selected.id,
            })})`,
          );
          assert.equal(applied.status, 'applied');
          assert.equal(applied.activeMode, 'dedicated');
          assert.equal(window.isFullScreen(), true);
          assert.equal(
            screen.getDisplayMatching(window.getBounds()).id,
            target.id,
          );
          assert.equal(
            (
              await window.webContents.executeJavaScript(
                'window.senkomViewer.status()',
              )
            ).eligibility.eligible,
            true,
          );
          if (process.env.SENKOM_SMOKE_SCENARIO === 'stage-c-disconnect') {
            console.log('STAGE_C_READY_DISCONNECT');
            const deadline = Date.now() + 120_000;
            while (
              Date.now() < deadline &&
              screen.getAllDisplays().some((item) => item.id === target.id)
            )
              await new Promise((done) => setTimeout(done, 100));
            assert.ok(
              !screen.getAllDisplays().some((item) => item.id === target.id),
              'Physical target removal absent',
            );
            for (
              let attempt = 0;
              attempt < 100 && window.isFullScreen();
              attempt++
            )
              await new Promise((done) => setTimeout(done, 50));
            for (
              let attempt = 0;
              attempt < 100 && window.isVisible();
              attempt++
            )
              await new Promise((done) => setTimeout(done, 50));
            const lost = await window.webContents.executeJavaScript(
              'window.senkomViewer.status()',
            );
            assert.equal(lost.eligibility.eligible, false);
            assert.equal(window.isVisible(), false);
            assert.equal(window.isFullScreen(), false);
            const recovery = await openRole(
              'Display Recovery',
              'Display Recovery',
            );
            assert.ok(recovery.isVisible());
            console.log('STAGE_C_READY_RECONNECT');
            const reconnectDeadline = Date.now() + 120_000;
            while (
              Date.now() < reconnectDeadline &&
              screen.getAllDisplays().length < 2
            )
              await new Promise((done) => setTimeout(done, 100));
            assert.ok(
              screen.getAllDisplays().length >= 2,
              'Physical target reconnect absent',
            );
            const still = await window.webContents.executeJavaScript(
              'window.senkomViewer.status()',
            );
            assert.equal(
              still.eligibility.eligible,
              false,
              'Dedicated auto-restored',
            );
            assert.equal(window.isVisible(), false, 'Viewer auto-restored');
            assert.equal(
              await settings.webContents.executeJavaScript(
                `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
              ),
              true,
            );
            const fresh = await settings.webContents.executeJavaScript(
              'window.senkomSettings.read()',
            );
            const currentTarget = fresh.displays.find((item) => !item.primary);
            assert.ok(currentTarget);
            const resaved = {
              version: 1,
              mode: 'dedicated',
              selectedByOperator: true,
              target: {
                lastSessionId: currentTarget.id,
                label: currentTarget.label,
                bounds: currentTarget.bounds,
                scaleFactor: currentTarget.scaleFactor,
                rotation: currentTarget.rotation,
              },
            };
            await settings.webContents.executeJavaScript(
              `window.senkomSettings.save(${JSON.stringify({
                expectedRevision: fresh.revision,
                config: resaved,
                displayRevision: fresh.displayRevision,
                selectedDisplayId: currentTarget.id,
              })})`,
            );
            const afterSave = await settings.webContents.executeJavaScript(
              'window.senkomSettings.read()',
            );
            assert.equal(afterSave.activeMode, 'suspended');
            const reapplied = await settings.webContents.executeJavaScript(
              `window.senkomSettings.apply(${JSON.stringify({
                expectedRevision: afterSave.revision,
                displayRevision: afterSave.displayRevision,
                selectedDisplayId: currentTarget.id,
              })})`,
            );
            assert.equal(reapplied.activeMode, 'dedicated');
            assert.equal(window.isFullScreen(), true);
            assert.equal(
              screen.getDisplayMatching(window.getBounds()).id,
              currentTarget.id,
            );
            console.log(
              'PASS Stage C physical disconnect/reconnect: revoke, Recovery, no auto-restore, fresh Apply.',
            );
            app.exit(0);
            return;
          }
          const recovery = await openRole(
            'Display Recovery',
            'Display Recovery',
          );
          assert.equal(
            await recovery.webContents.executeJavaScript(
              `window.senkomRecovery.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
            ),
            true,
          );
          const beforeRestore = await recovery.webContents.executeJavaScript(
            'window.senkomRecovery.status()',
          );
          const dedicatedBounds = window.getBounds();
          const generation = (
            await window.webContents.executeJavaScript(
              'window.senkomViewer.status()',
            )
          ).eligibility.generation;
          await recovery.webContents.executeJavaScript(
            `window.senkomRecovery.restoreDirect(${JSON.stringify({ expectedRevision: beforeRestore.revision })})`,
          );
          assert.equal(window.isFullScreen(), true);
          assert.deepEqual(window.getBounds(), dedicatedBounds);
          assert.equal(
            (
              await window.webContents.executeJavaScript(
                'window.senkomViewer.status()',
              )
            ).eligibility.generation,
            generation,
          );
          const direct = await settings.webContents.executeJavaScript(
            'window.senkomSettings.read()',
          );
          assert.equal(direct.activeMode, 'dedicated');
          assert.equal(direct.desired.mode, 'direct');
          const directApplied = await settings.webContents.executeJavaScript(
            `window.senkomSettings.apply(${JSON.stringify({ expectedRevision: direct.revision })})`,
          );
          assert.equal(directApplied.activeMode, 'direct');
          assert.equal(window.isFullScreen(), false);
          assert.equal(
            (
              await window.webContents.executeJavaScript(
                'window.senkomViewer.status()',
              )
            ).eligibility.eligible,
            true,
          );
        } finally {
          dialog.showMessageBox = originalDialog;
        }
        await writeFile(
          resolve(artifacts, 'stage-c-hardware.json'),
          JSON.stringify(
            {
              displays: displays.map((item) => ({
                id: item.id,
                label: item.label,
                bounds: item.bounds,
                workArea: item.workArea,
                scaleFactor: item.scaleFactor,
                rotation: item.rotation,
                displayFrequency: item.displayFrequency,
              })),
              primaryId: primary.id,
              selectedId: target.id,
              directBounds,
              finalBounds: window.getBounds(),
              finalFullScreen: window.isFullScreen(),
            },
            null,
            2,
          ),
        );
        console.log(
          'PASS Stage C physical displays: Save, Apply Dedicated, restore desired Direct, Apply Direct.',
        );
        app.exit(0);
        return;
      }
      await verifyPhase1(window, artifacts);
      if (process.env.SENKOM_SMOKE_SCENARIO !== 'demo') {
        app.exit(0);
        return;
      }
      assert.ok(displayTray && !displayTray.isDestroyed());
      assert.deepEqual(
        displayMenu.items.map((item) => item.label),
        ['Display Settings', 'Display Recovery'],
      );
      const openRole = async (label, title) => {
        displayMenu.items.find((item) => item.label === label).click();
        for (let i = 0; i < 100; i++) {
          const found = BrowserWindow.getAllWindows().find((item) =>
            item.getTitle().includes(title),
          );
          if (
            found &&
            !found.webContents.isLoading() &&
            found.webContents.getURL()
          )
            return found;
          await new Promise((done) => setTimeout(done, 25));
        }
        throw new Error(`Stage B window unavailable: ${title}`);
      };
      const settings = await openRole('Display Settings', 'Display Settings');
      assert.equal(settings.webContents.getURL(), 'senkom://app/settings.html');
      assert.equal(
        await settings.webContents.executeJavaScript(
          'typeof window.__stageBProbe?.invoke',
        ),
        'function',
      );
      assert.equal(
        await window.webContents.executeJavaScript(
          'typeof window.senkomSettings + "/" + typeof window.senkomRecovery',
        ),
        'undefined/undefined',
      );
      assert.deepEqual(
        await settings.webContents.executeJavaScript(
          'Object.keys(window.senkomSettings)',
        ),
        ['unlock', 'read', 'save', 'apply', 'lock'],
      );
      assert.equal(
        await settings.webContents.executeJavaScript(
          'typeof require + "/" + typeof process',
        ),
        'undefined/undefined',
      );
      await assert.rejects(
        settings.webContents.executeJavaScript('window.senkomSettings.read()'),
      );
      const frameBlocked = await settings.webContents
        .executeJavaScript(`new Promise((resolve) => {
        const frame = document.createElement('iframe');
        const timeout = setTimeout(() => { frame.remove(); resolve(null); }, 1000);
        document.addEventListener('securitypolicyviolation', (event) => {
          clearTimeout(timeout);
          frame.remove();
          resolve({ directive: event.violatedDirective, blockedURI: event.blockedURI });
        }, { once: true });
        frame.src = 'senkom://app/recovery.html';
        document.body.append(frame);
      })`);
      assert.deepEqual(frameBlocked, {
        directive: 'frame-src',
        blockedURI: 'senkom',
      });
      assert.equal(
        await settings.webContents.executeJavaScript(
          'window.senkomSettings.unlock("wrong-test-passphrase")',
        ),
        false,
      );
      assert.equal(
        await settings.webContents.executeJavaScript(
          `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const settingsState = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      assert.equal(settingsState.status, 'absent');
      assert.equal(settingsState.runtimeMode, 'direct');
      assert.equal(settingsState.activeMode, 'direct');
      assert.equal(
        await window.webContents.executeJavaScript(
          'typeof window.senkomEligibility?.onEligibilityChanged',
        ),
        'function',
      );
      await assert.rejects(
        settings.webContents.executeJavaScript(
          `window.senkomSettings.apply(${JSON.stringify({ expectedRevision: settingsState.revision })})`,
        ),
        /CONFIG_UNAVAILABLE/,
      );
      await assert.rejects(
        window.webContents.executeJavaScript(
          `window.__stageBProbe.invoke('settings:apply', ${JSON.stringify({ expectedRevision: settingsState.revision })})`,
        ),
        /IPC_REJECTED/,
      );
      await assert.rejects(
        settings.webContents.executeJavaScript(
          "window.__stageBProbe.invoke('settings:apply')",
        ),
        /IPC_REJECTED/,
      );
      const configPath = join(
        process.env.SENKOM_SMOKE_APP_DATA,
        'SENKOM',
        'display-config.json',
      );
      const directRequest = {
        expectedRevision: settingsState.revision,
        config: { version: 1, mode: 'direct' },
      };
      const beforeUnauthorizedWrites = configWriteOpens;
      await assert.rejects(
        window.webContents.executeJavaScript(
          `window.__stageBProbe.invoke('settings:save', ${JSON.stringify(directRequest)})`,
        ),
        /IPC_REJECTED/,
      );
      await assert.rejects(
        settings.webContents.executeJavaScript(
          "window.__stageBProbe.invoke('recovery:status')",
        ),
        /IPC_REJECTED/,
      );
      await assert.rejects(
        roleHandlers.get('settings:read')({
          sender: settings.webContents,
          senderFrame: { url: 'senkom://app/settings.html' },
        }),
        /IPC_REJECTED/,
      );
      for (const [args, expected] of [
        ['[]', /INVALID_INPUT/],
        ['', /IPC_REJECTED/],
        [`${JSON.stringify(directRequest)}, null`, /IPC_REJECTED/],
      ])
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.__stageBProbe.invoke('settings:save'${args ? `, ${args}` : ''})`,
          ),
          expected,
        );
      await assert.rejects(stat(configPath), { code: 'ENOENT' });
      assert.equal(configWriteOpens, beforeUnauthorizedWrites);
      const rejectedSaves = [
        'null',
        '{}',
        JSON.stringify({
          expectedRevision: settingsState.revision,
          config: { version: 2, mode: 'direct' },
        }),
        JSON.stringify({
          expectedRevision: settingsState.revision,
          config: { version: 1, mode: 'direct' },
          extra: true,
        }),
        JSON.stringify({
          expectedRevision: settingsState.revision,
          config: {
            version: 1,
            mode: 'dedicated',
            selectedByOperator: true,
            target: {
              lastSessionId: 1,
              label: 'Synthetic',
              bounds: { x: 0, y: 0, width: 100, height: 100 },
              scaleFactor: 1,
              rotation: 0,
            },
          },
          displayRevision: settingsState.displayRevision,
          selectedDisplayId: settingsState.displays.find((d) => d.primary).id,
        }),
      ];
      for (const [index, value] of rejectedSaves.entries())
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.senkomSettings.save(${value})`,
          ),
          index === 4 ? /STALE_DISPLAY/ : /INVALID_INPUT/,
        );
      await assert.rejects(stat(configPath), { code: 'ENOENT' });
      assert.equal(configWriteOpens, beforeUnauthorizedWrites);
      const foreign = new BrowserWindow({
        show: false,
        webPreferences: {
          preload: resolve(
            __dirname,
            '../apps/desktop/dist/main/settings-preload.js',
          ),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
        },
      });
      await foreign.loadURL('senkom://app/settings.html');
      await assert.rejects(
        foreign.webContents.executeJavaScript('window.senkomSettings.read()'),
      );
      foreign.destroy();
      let settingsFocuses = 0;
      const settingsFocus = settings.focus.bind(settings);
      settings.focus = () => {
        settingsFocuses++;
        settingsFocus();
      };
      const sameSettings = await openRole(
        'Display Settings',
        'Display Settings',
      );
      assert.equal(sameSettings.id, settings.id);
      assert.equal(settingsFocuses, 1);
      assert.equal(
        BrowserWindow.getAllWindows().filter((item) =>
          item.getTitle().includes('Display Settings'),
        ).length,
        1,
      );
      assert.equal(
        (
          await settings.webContents.executeJavaScript(
            'window.senkomSettings.read()',
          )
        ).status,
        'absent',
      );
      await settings.webContents.executeJavaScript(
        `window.senkomSettings.save(${JSON.stringify({
          expectedRevision: settingsState.revision,
          config: { version: 1, mode: 'direct' },
        })})`,
      );
      await assert.rejects(
        settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: settingsState.revision,
            config: { version: 1, mode: 'direct' },
          })})`,
        ),
        /STALE_CONFIGURATION/,
      );
      assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')), {
        version: 1,
        mode: 'direct',
      });
      const startedState = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      const beforeApplyBounds = window.getBounds();
      const beforeApplyGeneration = (
        await window.webContents.executeJavaScript(
          'window.senkomViewer.status()',
        )
      ).eligibility.generation;
      const originalApplyDialog = dialog.showMessageBox;
      dialog.showMessageBox = async (_owner, options) => {
        assert.equal(options.defaultId, 0);
        assert.equal(options.cancelId, 0);
        return { response: 0, checkboxChecked: false };
      };
      try {
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.senkomSettings.apply(${JSON.stringify({ expectedRevision: startedState.revision })})`,
          ),
          /CANCELLED/,
        );
      } finally {
        dialog.showMessageBox = originalApplyDialog;
      }
      assert.deepEqual(window.getBounds(), beforeApplyBounds);
      assert.equal(
        (
          await window.webContents.executeJavaScript(
            'window.senkomViewer.status()',
          )
        ).eligibility.generation,
        beforeApplyGeneration,
      );
      assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')), {
        version: 1,
        mode: 'direct',
      });
      let enterRename;
      let releaseRename;
      const renameStarted = new Promise((done) => (enterRename = done));
      const renameReleased = new Promise((done) => (releaseRename = done));
      heldConfigRename = { enter: enterRename, release: renameReleased };
      const startedSave = settings.webContents.executeJavaScript(
        `window.senkomSettings.save(${JSON.stringify({
          expectedRevision: startedState.revision,
          config: { version: 1, mode: 'direct' },
        })})`,
      );
      const startedRejected = assert.rejects(startedSave, /AUTH_REQUIRED/);
      await renameStarted;
      await settings.webContents.executeJavaScript(
        'window.senkomSettings.lock()',
      );
      releaseRename();
      await startedRejected;
      assert.deepEqual(
        JSON.parse(
          await readFile(
            join(
              process.env.SENKOM_SMOKE_APP_DATA,
              'SENKOM',
              'display-config.json',
            ),
          ),
        ),
        { version: 1, mode: 'direct' },
      );
      assert.equal(
        await settings.webContents.executeJavaScript(
          `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      assert.equal(
        BrowserWindow.getAllWindows().filter((item) =>
          item.getTitle().includes('Display Recovery'),
        ).length,
        0,
      );
      window.hide();
      const recovery = await openRole('Display Recovery', 'Display Recovery');
      assert.equal(recovery.webContents.getURL(), 'senkom://app/recovery.html');
      assert.equal(
        await settings.webContents.executeJavaScript(
          'typeof window.senkomRecovery',
        ),
        'undefined',
      );
      assert.equal(
        await recovery.webContents.executeJavaScript(
          'typeof window.senkomSettings',
        ),
        'undefined',
      );
      assert.deepEqual(
        await recovery.webContents.executeJavaScript(
          'Object.keys(window.senkomRecovery)',
        ),
        ['unlock', 'status', 'openSettings', 'restoreDirect', 'lock'],
      );
      assert.equal(
        await recovery.webContents.executeJavaScript(
          'typeof require + "/" + typeof process',
        ),
        'undefined/undefined',
      );
      await assert.rejects(
        recovery.webContents.executeJavaScript(
          'window.senkomRecovery.status()',
        ),
      );
      const lockedRevision = (
        await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        )
      ).revision;
      const lockedConfig = await readFile(configPath, 'utf8');
      const beforeLockedWrites = configWriteOpens;
      const beforeLockedDialog = dialog.showMessageBox;
      let lockedDialogCalled = false;
      dialog.showMessageBox = async () => {
        lockedDialogCalled = true;
        return { response: 1 };
      };
      try {
        await assert.rejects(
          recovery.webContents.executeJavaScript(
            `window.__stageBProbe.invoke('recovery:restore-direct', ${JSON.stringify({ expectedRevision: lockedRevision })})`,
          ),
          /AUTH_REQUIRED/,
        );
        assert.equal(lockedDialogCalled, false);
        assert.equal(await readFile(configPath, 'utf8'), lockedConfig);
        assert.equal(configWriteOpens, beforeLockedWrites);
      } finally {
        dialog.showMessageBox = beforeLockedDialog;
      }
      let recoveryFocuses = 0;
      const recoveryFocus = recovery.focus.bind(recovery);
      recovery.focus = () => {
        recoveryFocuses++;
        recoveryFocus();
      };
      assert.equal(
        (await openRole('Display Recovery', 'Display Recovery')).id,
        recovery.id,
      );
      assert.equal(recoveryFocuses, 1);
      assert.equal(
        BrowserWindow.getAllWindows().filter((item) =>
          item.getTitle().includes('Display Recovery'),
        ).length,
        1,
      );
      assert.equal(
        await recovery.webContents.executeJavaScript(
          `window.senkomRecovery.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const recoveryState = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      assert.equal(recoveryState.status, 'valid');
      assert.equal(recoveryState.targetStatus, 'direct');
      await assert.rejects(
        recovery.webContents.executeJavaScript(
          `window.__stageBProbe.invoke('settings:save', ${JSON.stringify({ expectedRevision: recoveryState.revision, config: { version: 1, mode: 'direct' } })})`,
        ),
        /IPC_REJECTED/,
      );
      assert.equal(await readFile(configPath, 'utf8'), lockedConfig);
      assert.equal(configWriteOpens, beforeLockedWrites);
      await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.openSettings()',
      );
      assert.equal(
        BrowserWindow.getAllWindows().filter((item) =>
          item.getTitle().includes('Display Settings'),
        ).length,
        1,
      );
      const priorDialog = dialog.showMessageBox;
      let dialogCalled = false;
      dialog.showMessageBox = async () => {
        dialogCalled = true;
        return { response: 1, checkboxChecked: false };
      };
      try {
        const direct = await recovery.webContents.executeJavaScript(
          `window.senkomRecovery.restoreDirect(${JSON.stringify({
            expectedRevision: recoveryState.revision,
          })})`,
        );
        assert.equal(direct.status, 'already_direct');
        assert.equal(dialogCalled, false);
      } finally {
        dialog.showMessageBox = priorDialog;
      }
      const realDisplays = screen.getAllDisplays;
      const realPrimary = screen.getPrimaryDisplay;
      const primary = realPrimary.call(screen);
      const target = {
        ...primary,
        id: primary.id + 500,
        label: 'Synthetic non-primary target',
        bounds: {
          ...primary.bounds,
          x: primary.bounds.x + primary.bounds.width,
        },
        workArea: {
          ...primary.workArea,
          x: primary.workArea.x + primary.bounds.width,
        },
      };
      try {
        screen.getAllDisplays = () => [primary, target];
        const selectedState = await settings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
        const selectedRequest = {
          expectedRevision: selectedState.revision,
          config: {
            version: 1,
            mode: 'dedicated',
            selectedByOperator: true,
            target: {
              lastSessionId: target.id,
              label: target.label,
              bounds: target.bounds,
              scaleFactor: target.scaleFactor,
              rotation: target.rotation,
            },
          },
          displayRevision: selectedState.displayRevision,
          selectedDisplayId: target.id,
        };
        screen.getAllDisplays = () => [primary];
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.senkomSettings.save(${JSON.stringify(selectedRequest)})`,
          ),
          /STALE_DISPLAY/,
        );
        screen.getAllDisplays = () => [
          primary,
          { ...target, bounds: { ...target.bounds, x: target.bounds.x + 1 } },
        ];
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.senkomSettings.save(${JSON.stringify(selectedRequest)})`,
          ),
          /STALE_DISPLAY/,
        );
        screen.getAllDisplays = () => [primary, target];
        screen.getPrimaryDisplay = () => target;
        await assert.rejects(
          settings.webContents.executeJavaScript(
            `window.senkomSettings.save(${JSON.stringify(selectedRequest)})`,
          ),
          /STALE_DISPLAY/,
        );
        screen.getPrimaryDisplay = () => primary;
        const savedDedicated = await settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify(selectedRequest)})`,
        );
        assert.equal(savedDedicated.status, 'saved');
        assert.equal(savedDedicated.readback.mode, 'dedicated');
      } finally {
        screen.getAllDisplays = realDisplays;
        screen.getPrimaryDisplay = realPrimary;
      }
      const dedicated = {
        version: 1,
        mode: 'dedicated',
        selectedByOperator: true,
        target: {
          lastSessionId: 999,
          label: 'Synthetic missing target',
          bounds: { x: 1920, y: 0, width: 1920, height: 1080 },
          scaleFactor: 1,
          rotation: 0,
        },
      };
      await writeFile(configPath, '{invalid');
      const invalidSettings = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      assert.equal(invalidSettings.status, 'invalid_json');
      await assert.rejects(
        settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: invalidSettings.revision,
            config: { version: 1, mode: 'direct' },
          })})`,
        ),
        /CONFIG_UNAVAILABLE/,
      );
      assert.equal(await readFile(configPath, 'utf8'), '{invalid');
      await writeFile(configPath, JSON.stringify(dedicated));
      const pendingRestore = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      assert.equal(pendingRestore.status, 'valid');
      const currentSettings = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      let dialogEntered;
      let releaseDialog;
      const entered = new Promise((done) => {
        dialogEntered = done;
      });
      dialog.showMessageBox = () => {
        dialogEntered();
        return new Promise((done) => {
          releaseDialog = done;
        });
      };
      try {
        const heldRestore = recovery.webContents.executeJavaScript(
          `window.senkomRecovery.restoreDirect(${JSON.stringify({
            expectedRevision: pendingRestore.revision,
          })})`,
        );
        await entered;
        const queuedSave = settings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: currentSettings.revision,
            config: { version: 1, mode: 'direct' },
          })})`,
        );
        const queuedRejected = assert.rejects(queuedSave, /AUTH_REQUIRED/);
        await settings.webContents.executeJavaScript(
          'window.senkomSettings.lock()',
        );
        releaseDialog({ response: 0, checkboxChecked: false });
        await assert.rejects(heldRestore, /CANCELLED/);
        await queuedRejected;
        assert.deepEqual(JSON.parse(await readFile(configPath)), dedicated);
      } finally {
        dialog.showMessageBox = priorDialog;
      }
      dialog.showMessageBox = async () => ({
        response: 0,
        checkboxChecked: false,
      });
      try {
        await assert.rejects(
          recovery.webContents.executeJavaScript(
            `window.senkomRecovery.restoreDirect(${JSON.stringify({
              expectedRevision: pendingRestore.revision,
            })})`,
          ),
          /CANCELLED/,
        );
        assert.deepEqual(JSON.parse(await readFile(configPath)), dedicated);
      } finally {
        dialog.showMessageBox = priorDialog;
      }
      dialog.showMessageBox = async (_owner, options) => {
        dialogCalled = true;
        assert.match(options.message, /Direct/);
        return { response: 1, checkboxChecked: false };
      };
      assert.equal(
        await settings.webContents.executeJavaScript(
          `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const runtimeBefore = await settings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      const cameraBefore = await window.webContents.executeJavaScript(
        "Array.from(document.querySelectorAll('video'), (video) => ({src: video.currentSrc, paused: video.paused, networkState: video.networkState}))",
      );
      const viewerBounds = window.getBounds();
      const viewerFullscreen = window.isFullScreen();
      try {
        const restored = await recovery.webContents.executeJavaScript(
          `window.senkomRecovery.restoreDirect(${JSON.stringify({
            expectedRevision: pendingRestore.revision,
          })})`,
        );
        assert.equal(restored.status, 'saved');
        assert.deepEqual(JSON.parse(await readFile(configPath)), {
          version: 1,
          mode: 'direct',
        });
        assert.equal(dialogCalled, true);
        assert.deepEqual(window.getBounds(), viewerBounds);
        assert.equal(window.isFullScreen(), viewerFullscreen);
        assert.equal(runtimeBefore.runtimeMode, 'direct');
        assert.equal(
          (
            await settings.webContents.executeJavaScript(
              'window.senkomSettings.read()',
            )
          ).runtimeMode,
          'direct',
        );
        assert.deepEqual(
          await window.webContents.executeJavaScript(
            "Array.from(document.querySelectorAll('video'), (video) => ({src: video.currentSrc, paused: video.paused, networkState: video.networkState}))",
          ),
          cameraBefore,
        );
        console.log(`STAGE_B_CAMERA_VIDEO_COUNT=${cameraBefore.length}`);
      } finally {
        dialog.showMessageBox = priorDialog;
      }
      await assert.rejects(
        recovery.webContents.executeJavaScript(
          `window.senkomRecovery.restoreDirect(${JSON.stringify({
            expectedRevision: pendingRestore.revision,
          })})`,
        ),
      );
      await writeFile(configPath, JSON.stringify(dedicated));
      const readOnlyState = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      await chmod(configPath, 0o444);
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
      try {
        await assert.rejects(
          recovery.webContents.executeJavaScript(
            `window.senkomRecovery.restoreDirect(${JSON.stringify({
              expectedRevision: readOnlyState.revision,
            })})`,
          ),
        );
        assert.deepEqual(JSON.parse(await readFile(configPath)), dedicated);
      } finally {
        dialog.showMessageBox = priorDialog;
        await chmod(configPath, 0o666);
      }
      const beforeUncertain = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
      failAfterConfigRename = true;
      try {
        await assert.rejects(
          recovery.webContents.executeJavaScript(
            `window.senkomRecovery.restoreDirect(${JSON.stringify({ expectedRevision: beforeUncertain.revision })})`,
          ),
          /WRITE_UNCERTAIN/,
        );
      } finally {
        failAfterConfigRename = false;
        dialog.showMessageBox = priorDialog;
      }
      assert.deepEqual(JSON.parse(await readFile(configPath, 'utf8')), {
        version: 1,
        mode: 'direct',
      });
      const afterUncertain = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      assert.notEqual(afterUncertain.revision, beforeUncertain.revision);
      assert.equal(afterUncertain.status, 'valid');
      await writeFile(configPath, JSON.stringify(dedicated));
      assert.equal(window.isVisible(), false);
      assert.ok(!displayTray.isDestroyed());
      await writeFile(
        resolve(artifacts, 'stage-b-settings.png'),
        (await settings.webContents.capturePage()).toPNG(),
      );
      await writeFile(
        resolve(artifacts, 'stage-b-recovery.png'),
        (await recovery.webContents.capturePage()).toPNG(),
      );
      const reloadedSettings = new Promise((done) =>
        settings.webContents.once('did-finish-load', done),
      );
      let enterRead;
      let releaseRead;
      const readEntered = new Promise((done) => (enterRead = done));
      const readReleased = new Promise((done) => (releaseRead = done));
      heldConfigRead = { enter: enterRead, release: readReleased };
      const pendingOldRead = roleHandlers.get('settings:read')({
        sender: settings.webContents,
        senderFrame: settings.webContents.mainFrame,
      });
      const oldReadRejected = assert.rejects(pendingOldRead, /AUTH_REQUIRED/);
      await readEntered;
      settings.webContents.reload();
      await reloadedSettings;
      releaseRead();
      await oldReadRejected;
      await assert.rejects(
        settings.webContents.executeJavaScript('window.senkomSettings.read()'),
      );
      await settings.loadURL('senkom://app/recovery.html');
      await assert.rejects(
        settings.webContents.executeJavaScript('window.senkomSettings.read()'),
      );
      await writeFile(
        resolve(artifacts, 'stage-b-windows.json'),
        JSON.stringify(
          {
            trayBounds: displayTray.getBounds(),
            menu: displayMenu.items.map((item) => item.label),
            settingsUrl: settings.webContents.getURL(),
            recoveryUrl: recovery.webContents.getURL(),
            viewerHidden: !window.isVisible(),
            settingsStatus: settingsState.status,
            recoveryStatus: recoveryState.status,
          },
          null,
          2,
        ),
      );
      console.log(
        'PASS Stage B Electron: tray, independent windows, locked bridges, PIN, config revision, hidden viewer.',
      );
      const settingsClosed = new Promise((done) =>
        settings.once('closed', done),
      );
      const destroyedSender = settings.webContents;
      const destroyedFrame = destroyedSender.mainFrame;
      settings.close();
      await settingsClosed;
      await assert.rejects(
        roleHandlers.get('settings:read')({
          sender: destroyedSender,
          senderFrame: destroyedFrame,
        }),
        /IPC_REJECTED/,
      );
      const closingSettings = await openRole(
        'Display Settings',
        'Display Settings',
      );
      assert.equal(
        await closingSettings.webContents.executeJavaScript(
          `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const closingState = await closingSettings.webContents.executeJavaScript(
        'window.senkomSettings.read()',
      );
      const closingRecoveryState = await recovery.webContents.executeJavaScript(
        'window.senkomRecovery.status()',
      );
      let releaseCloseDialog;
      let closeDialogEntered;
      const closeEntered = new Promise((done) => {
        closeDialogEntered = done;
      });
      dialog.showMessageBox = () => {
        closeDialogEntered();
        return new Promise((done) => {
          releaseCloseDialog = done;
        });
      };
      try {
        const held = recovery.webContents.executeJavaScript(
          `window.senkomRecovery.restoreDirect(${JSON.stringify({
            expectedRevision: closingRecoveryState.revision,
          })})`,
        );
        await closeEntered;
        const queued = closingSettings.webContents.executeJavaScript(
          `window.senkomSettings.save(${JSON.stringify({
            expectedRevision: closingState.revision,
            config: { version: 1, mode: 'direct' },
          })})`,
        );
        const queuedRejected = assert.rejects(queued);
        closingSettings.close();
        releaseCloseDialog({ response: 0, checkboxChecked: false });
        await assert.rejects(held);
        await queuedRejected;
        assert.deepEqual(JSON.parse(await readFile(configPath)), dedicated);
      } finally {
        dialog.showMessageBox = priorDialog;
      }
      await writeFile(
        resolve(artifacts, 'desktop.png'),
        (await window.webContents.capturePage()).toPNG(),
      );
      const admin = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false,
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
        },
      });
      await admin.loadURL(process.env.SENKOM_ADMIN_SMOKE_URL);
      const adminText = await admin.webContents
        .executeJavaScript(`(async () => {
        for (let attempt = 0; attempt < 100; attempt++) {
          if (document.querySelector('[role="alert"]')) break;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        return document.body.innerText;
      })()`);
      assert.match(adminText, /WEB ADMIN/);
      assert.match(adminText, /Permintaan API gagal\./);
      await writeFile(
        resolve(artifacts, 'admin.png'),
        (await admin.webContents.capturePage()).toPNG(),
      );
      admin.setContentSize(390, 844);
      await admin.webContents.executeJavaScript(
        'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      );
      assert.equal(
        await admin.webContents.executeJavaScript(
          'document.documentElement.scrollWidth <= window.innerWidth',
        ),
        true,
      );
      await writeFile(
        resolve(artifacts, 'admin-mobile.png'),
        (await admin.webContents.capturePage()).toPNG(),
      );
      const expiringSettings = await openRole(
        'Display Settings',
        'Display Settings',
      );
      assert.equal(
        await expiringSettings.webContents.executeJavaScript(
          `window.senkomSettings.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const expiringState =
        await expiringSettings.webContents.executeJavaScript(
          'window.senkomSettings.read()',
        );
      const beforeExpiry = await readFile(configPath, 'utf8');
      const beforeExpiryWrites = configWriteOpens;
      smokeClockOffset += 30_000;
      assert.equal(
        (await openRole('Display Settings', 'Display Settings')).id,
        expiringSettings.id,
      );
      smokeClockOffset += 30_100;
      await assert.rejects(
        expiringSettings.webContents.executeJavaScript(
          `window.__stageBProbe.invoke('settings:save', ${JSON.stringify({ expectedRevision: expiringState.revision, config: { version: 1, mode: 'direct' } })})`,
        ),
        /AUTH_REQUIRED/,
      );
      assert.equal(await readFile(configPath, 'utf8'), beforeExpiry);
      assert.equal(configWriteOpens, beforeExpiryWrites);
      await assert.rejects(
        recovery.webContents.executeJavaScript(
          'window.senkomRecovery.status()',
        ),
        /AUTH_REQUIRED/,
      );
      assert.equal(
        await recovery.webContents.executeJavaScript(
          `window.senkomRecovery.unlock(${JSON.stringify(process.env.SENKOM_SMOKE_PIN)})`,
        ),
        true,
      );
      const beforeViewerFailure = await readFile(configPath, 'utf8');
      const viewerBoundsBeforeFailure = window.getBounds();
      const viewerFullscreenBeforeFailure = window.isFullScreen();
      const viewerGone = new Promise((done) =>
        window.webContents.once('render-process-gone', done),
      );
      window.webContents.forcefullyCrashRenderer();
      await viewerGone;
      const recoveryAfterViewerFailure = await openRole(
        'Display Recovery',
        'Display Recovery',
      );
      assert.equal(recoveryAfterViewerFailure.id, recovery.id);
      assert.equal(await readFile(configPath, 'utf8'), beforeViewerFailure);
      assert.deepEqual(window.getBounds(), viewerBoundsBeforeFailure);
      assert.equal(window.isFullScreen(), viewerFullscreenBeforeFailure);
      assert.equal(
        (
          await recovery.webContents.executeJavaScript(
            'window.senkomRecovery.status()',
          )
        ).status,
        'valid',
      );
      console.log(
        'PASS Electron: launch, sandbox, bridge allowlist, CSP network denial; recovery after viewer failure; admin: desktop/mobile render.',
      );
      app.exit(0);
    })().catch((error) => {
      console.error(error);
      app.exit(1);
    });
  });
});
require('../apps/desktop/dist/main/main.js');
