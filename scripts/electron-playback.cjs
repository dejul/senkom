const { app } = require('electron');
const assert = require('node:assert/strict');

app.setPath('appData', process.env.SENKOM_DESKTOP_APP_DATA);
app.once('browser-window-created', (_event, window) => {
  window.webContents.setBackgroundThrottling(false);
  const deleteStatuses = [];
  const postStatuses = [];
  window.webContents.session.webRequest.onCompleted(
    { urls: ['http://127.0.0.1:8889/*'] },
    (details) => {
      if (details.method === 'DELETE') deleteStatuses.push(details.statusCode);
      if (details.method === 'POST') postStatuses.push(details.statusCode);
    },
  );
  window.webContents.once('did-finish-load', () => {
    void (async () => {
      for (let attempt = 0; attempt < 100 && !window.isVisible(); attempt++)
        await new Promise((done) => globalThis.setTimeout(done, 50));
      assert.equal(window.isVisible(), true, 'Viewer must be visible');
      const presentation = await window.webContents.executeJavaScript(
        'window.senkomViewer.status().then(value => value.eligibility)',
      );
      assert.equal(presentation.eligible, true, 'Main must grant presentation');
      assert.equal(presentation.activeMode, 'direct');
      const result = await window.webContents.executeJavaScript(`(async () => {
        const scenario = ${JSON.stringify(process.env.SENKOM_DESKTOP_SCENARIO || 'playing')};
        const readyDeadline = Date.now() + 10000;
        let button;
        while (Date.now() < readyDeadline) {
          button = [...document.querySelectorAll('button')].find(item => item.textContent === 'Perbarui peta');
          if (button) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!button) return { error: document.body.innerText.slice(-500), url: location.href };
        const pause = document.querySelector('.carousel-controls button[aria-pressed="false"]');
        if (!pause) return { error: 'Carousel pause control absent' };
        pause.click();
        button.click();
        const deadline = Date.now() + 35000;
        while (Date.now() < deadline) {
          if (document.querySelector('.camera-player video')?.videoWidth > 0) break;
          if (scenario !== 'playing' && /gagal|tidak tersedia/.test(document.querySelector('.camera-player [role=status]')?.textContent || '')) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        const video = document.querySelector('.camera-player video');
        if (!video) return { error: document.body.innerText.slice(-500) };
        const before = video.getVideoPlaybackQuality().totalVideoFrames;
        let callbacks = 0;
        const frame = () => { callbacks++; if (callbacks < 100) video.requestVideoFrameCallback(frame); };
        video.requestVideoFrameCallback(frame);
        await new Promise(resolve => setTimeout(resolve, 3000));
        const map = document.querySelector('.map-canvas, canvas, svg');
        const site = document.querySelector('[data-site-id]');
        site?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return { width: video.videoWidth, height: video.videoHeight, readyState: video.readyState,
          paused: video.paused, muted: video.muted, before,
          after: video.getVideoPlaybackQuality().totalVideoFrames, callbacks,
          status: document.querySelector('.camera-player [role=status]')?.textContent,
          mapPresent: !!map, mapSelectable: !!site, playerCount: document.querySelectorAll('.camera-player video').length };
      })()`);
      assert.ok(
        result.mapPresent && result.mapSelectable,
        JSON.stringify(result),
      );
      assert.equal(result.playerCount, 1);
      if (
        process.env.SENKOM_DESKTOP_SCENARIO === 'unavailable' ||
        process.env.SENKOM_DESKTOP_SCENARIO === 'gateway-offline' ||
        process.env.SENKOM_DESKTOP_SCENARIO === 'unsupported-codec'
      ) {
        assert.equal(result.after, 0);
        assert.match(result.status, /tidak tersedia|gagal/);
        console.log(
          `PASS Electron ${process.env.SENKOM_DESKTOP_SCENARIO} no video, safe status, map usable`,
        );
        app.exit(0);
        return;
      }
      assert.ok(result.width > 0 && result.height > 0, JSON.stringify(result));
      assert.ok(result.readyState >= 2 && !result.paused && result.muted);
      assert.ok(result.after > result.before && result.callbacks > 0);
      assert.match(result.status, /LANGSUNG/);
      assert.ok(postStatuses.length > 0, 'WHEP session POST absent');
      const postsBeforeFocus = postStatuses.length;
      const focus = await window.webContents.executeJavaScript(`(async () => {
        const page = () => document.querySelector('.carousel-controls span')?.textContent.trim();
        const pause = () => document.querySelector('.carousel-controls button[aria-pressed]');
        const video = document.querySelector('.camera-player video');
        const beforePage = page();
        pause().click();
        document.querySelector('[aria-label^="Fokus "]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const focusedCamera = document.querySelector('.camera-button-focused .camera-player')?.dataset.cameraId;
        const beforeFrames = video.getVideoPlaybackQuality().totalVideoFrames;
        await new Promise(resolve => setTimeout(resolve, 3500));
        const duringPage = page();
        const afterFrames = video.getVideoPlaybackQuality().totalVideoFrames;
        const focusedCount = document.querySelectorAll('.camera-player').length;
        const focusedPaused = pause().getAttribute('aria-pressed');
        document.querySelector('.carousel-controls button').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const restoredPage = page();
        const restoredPaused = pause().getAttribute('aria-pressed');
        pause().click();
        document.querySelector('[aria-label^="Fokus "]').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        document.querySelector('.carousel-controls button').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const manualPauseRestored = pause().getAttribute('aria-pressed');
        pause().click();
        return { beforePage, duringPage, restoredPage, focusedCamera,
          beforeFrames, afterFrames, focusedCount, focusedPaused, restoredPaused,
          manualPauseRestored, sameVideo: document.querySelector('.camera-player video') === video,
          mapPresent: !!document.querySelector('.map-canvas, canvas, svg') };
      })()`);
      assert.equal(focus.focusedCamera, process.env.SENKOM_GATEWAY_CAMERA_ID);
      assert.equal(focus.duringPage, focus.beforePage);
      assert.equal(focus.restoredPage, focus.beforePage);
      assert.equal(focus.focusedCount, 1);
      assert.equal(focus.focusedPaused, 'false');
      assert.equal(focus.restoredPaused, 'false');
      assert.equal(focus.manualPauseRestored, 'true');
      assert.ok(focus.sameVideo && focus.mapPresent);
      assert.ok(focus.afterFrames > focus.beforeFrames, JSON.stringify(focus));
      assert.equal(
        postStatuses.length,
        postsBeforeFocus,
        'Focus created duplicate WHEP session',
      );
      const removed = await window.webContents.executeJavaScript(`(async () => {
        document.querySelector('[aria-label="Kamera berikutnya"]').click();
        await new Promise(resolve => setTimeout(resolve, 300));
        return [...document.querySelectorAll('.camera-player')].map(player => player.dataset.cameraId);
      })()`);
      assert.ok(
        !removed.includes(process.env.SENKOM_GATEWAY_CAMERA_ID),
        'Previous camera player remains mounted after page change',
      );
      for (let attempt = 0; attempt < 30 && !deleteStatuses.length; attempt++)
        await new Promise((resolve) => globalThis.setTimeout(resolve, 100));
      assert.ok(deleteStatuses.length > 0, 'WHEP session DELETE absent');
      assert.ok(
        deleteStatuses.some((status) => status < 400),
        `WHEP DELETE failed: ${deleteStatuses.join(',')}`,
      );
      const autoPage = await window.webContents
        .executeJavaScript(`(async () => {
        const page = () => document.querySelector('.carousel-controls span')?.textContent.trim();
        document.activeElement?.blur();
        const before = page();
        await new Promise(resolve => setTimeout(resolve, 3500));
        return { before, after: page() };
      })()`);
      assert.notEqual(
        autoPage.after,
        autoPage.before,
        'Carousel did not resume paging',
      );
      const postsBeforeHide = postStatuses.length;
      window.hide();
      const hidden = await window.webContents.executeJavaScript(`(async () => {
        for (let attempt = 0; attempt < 50; attempt++) {
          if (!(await window.senkomViewer.status()).eligibility.eligible &&
              !document.querySelector('.camera-player')) break;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        return { eligibility: (await window.senkomViewer.status()).eligibility,
          playerCount: document.querySelectorAll('.camera-player').length };
      })()`);
      assert.equal(window.isVisible(), false);
      assert.equal(hidden.eligibility.eligible, false);
      assert.equal(hidden.playerCount, 0, 'Hidden Viewer retained player');
      await assert.rejects(
        window.webContents.executeJavaScript(
          `window.senkomViewer.issuePlayback(${JSON.stringify(process.env.SENKOM_GATEWAY_MAP_ID || 'main')}, ${JSON.stringify(process.env.SENKOM_GATEWAY_CAMERA_ID)}, crypto.randomUUID())`,
        ),
        /Playback unavailable/,
      );
      assert.equal(postStatuses.length, postsBeforeHide);
      console.log(
        `PASS Electron ${result.width}x${result.height} readyState=${result.readyState} frames=${result.before}-${result.after} rendered=${result.callbacks} muted=${result.muted} focusFrames=${focus.beforeFrames}-${focus.afterFrames} focusPage=${focus.duringPage} restoredPage=${focus.restoredPage} autoPage=${autoPage.before}-${autoPage.after} whepDelete=${deleteStatuses.join(',')}`,
      );
      app.exit(0);
    })().catch((error) => {
      console.error(error);
      app.exit(1);
    });
  });
});
require(process.env.SENKOM_DESKTOP_MAIN);
