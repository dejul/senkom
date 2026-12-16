const { app } = require('electron');
const assert = require('node:assert/strict');

app.setPath('appData', process.env.SENKOM_DESKTOP_APP_DATA);
app.once('browser-window-created', (_event, window) => {
  window.webContents.setBackgroundThrottling(false);
  const posts = [];
  window.webContents.session.webRequest.onCompleted(
    { urls: ['http://127.0.0.1:8889/*'] },
    (details) => {
      if (details.method === 'POST') posts.push(details.url);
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
        const deadline = Date.now() + 15000;
        let refresh;
        while (Date.now() < deadline) {
          refresh = [...document.querySelectorAll('button')].find(
            item => item.textContent === 'Perbarui peta'
          );
          if (refresh) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!refresh) throw new Error('Viewer refresh absent');
        refresh.click();
        const player = id =>
          document.querySelector('.camera-player[data-camera-id="' + id + '"]');
        const a = 'demo-camera-01';
        const b = 'demo-camera-04';
        const ready = Date.now() + 35000;
        while (Date.now() < ready) {
          const statusA = player(a)?.querySelector('[role=status]')?.textContent || '';
          const videoB = player(b)?.querySelector('video');
          if (statusA.includes('mencoba ulang') && videoB?.videoWidth > 0 &&
              videoB.getVideoPlaybackQuality().totalVideoFrames > 0) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        const videoB = player(b)?.querySelector('video');
        if (!videoB || !player(a)?.querySelector('[role=status]')?.textContent.includes('mencoba ulang'))
          throw new Error('Healthy camera not playing during A retry: ' +
            JSON.stringify({
              page: document.querySelector('.carousel-controls span')?.textContent,
              players: [...document.querySelectorAll('.camera-player')].map(item => ({
                id: item.dataset.cameraId,
                status: item.querySelector('[role=status]')?.textContent,
                width: item.querySelector('video')?.videoWidth,
                frames: item.querySelector('video')?.getVideoPlaybackQuality().totalVideoFrames,
              })),
            }));
        const beforeB = videoB.getVideoPlaybackQuality().totalVideoFrames;
        const pageBefore = document.querySelector('.carousel-controls span')?.textContent.trim();
        const map = document.querySelector('.map-canvas, canvas, svg');
        const site = document.querySelector('[data-site-id]');
        site?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const recovered = Date.now() + 25000;
        while (Date.now() < recovered) {
          const videoA = player(a)?.querySelector('video');
          if (videoA?.videoWidth > 0 &&
              videoA.getVideoPlaybackQuality().totalVideoFrames > 0) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        const videoA = player(a)?.querySelector('video');
        if (!videoA) throw new Error('A player missing after recovery');
        const framesA = videoA.getVideoPlaybackQuality().totalVideoFrames;
        const afterB = videoB.getVideoPlaybackQuality().totalVideoFrames;
        const sameB = player(b)?.querySelector('video') === videoB;
        const statusB = player(b)?.querySelector('[role=status]')?.textContent;
        const focus = [...document.querySelectorAll('[aria-label^="Fokus "]')]
          .find(button => button.querySelector('.camera-player')?.dataset.cameraId === a);
        if (!focus) throw new Error('A focus control missing');
        focus.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const focusedA = player(a)?.querySelector('video') === videoA;
        const focusedBAbsent = !player(b);
        document.querySelector('.carousel-controls button').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        return {
          framesA, beforeB, afterB, sameB, focusedA, focusedBAbsent,
          restoredA: player(a)?.querySelector('video') === videoA,
          pageBefore, pageAfter: document.querySelector('.carousel-controls span')?.textContent.trim(),
          mapPresent: !!map, mapSelectable: !!site,
          statusA: player(a)?.querySelector('[role=status]')?.textContent,
          statusB,
        };
      })()`);
      assert.ok(result.framesA > 0, JSON.stringify(result));
      assert.ok(result.afterB > result.beforeB, JSON.stringify(result));
      assert.ok(
        result.sameB &&
          result.focusedA &&
          result.focusedBAbsent &&
          result.restoredA,
      );
      assert.ok(result.mapPresent && result.mapSelectable);
      assert.equal(result.pageAfter, result.pageBefore);
      assert.match(result.statusA, /LANGSUNG/);
      assert.match(result.statusB, /LANGSUNG/);
      assert.equal(posts.filter((url) => url.includes('/lab/whep')).length, 1);
      assert.ok(posts.filter((url) => url.includes('/lab-b/whep')).length >= 1);
      const postsBeforeHide = posts.length;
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
      assert.equal(hidden.playerCount, 0);
      await new Promise((done) => globalThis.setTimeout(done, 1200));
      assert.equal(posts.length, postsBeforeHide, 'Retry continued after hide');
      console.log(
        'PASS Electron retry-isolation A frames=' +
          result.framesA +
          ' B frames=' +
          result.beforeB +
          '-' +
          result.afterB +
          ' A WHEP POST=1 focus/map/page stable',
      );
      app.exit(0);
    })().catch((error) => {
      console.error(error);
      app.exit(1);
    });
  });
});
require(process.env.SENKOM_DESKTOP_MAIN);
