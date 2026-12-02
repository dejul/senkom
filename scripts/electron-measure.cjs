/* global setTimeout */
const { app } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');

const expected = Number(process.env.SENKOM_MEASURE_COUNT);
const resultPath = process.env.SENKOM_MEASURE_RESULT;
assert.ok([0, 1, 2, 4, 8].includes(expected) && resultPath);
app.setPath('appData', process.env.SENKOM_DESKTOP_APP_DATA);

function containerStats() {
  try {
    const line = execFileSync(
      process.env.DOCKER_PATH || 'docker',
      [
        'stats',
        '--no-stream',
        '--format',
        '{{.NetIO}}|{{.MemUsage}}',
        process.env.SENKOM_MEASURE_GATEWAY_ID,
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    ).trim();
    const [network, memory] = line.split('|');
    const bytes = (value) => {
      const match = value.trim().match(/^([\d.]+)\s*([kMGT]?i?B)$/);
      if (!match) return null;
      const prefix = match[2].slice(0, -1).replace('i', '');
      return (
        Number(match[1]) *
        (match[2].includes('i') ? 1024 : 1000) **
          ['', 'k', 'M', 'G', 'T'].indexOf(prefix)
      );
    };
    const [rx, tx] = network.split('/').map(bytes);
    return {
      rxBytes: rx,
      txBytes: tx,
      gatewayMemoryBytes: bytes(memory.split('/')[0]),
    };
  } catch {
    return null;
  }
}

function gpuSample(pids) {
  try {
    const command = `$ids=@(${pids.join(',')}); @(Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 1 -ErrorAction Stop).CounterSamples | Where-Object { $_.Path -match 'pid_(\\d+)_' -and [int]$matches[1] -in $ids } | ForEach-Object { [pscustomobject]@{ engine=([regex]::Match($_.Path,'engtype_([^)]*)')).Groups[1].Value; percent=$_.CookedValue } } | ConvertTo-Json -Compress`;
    const output = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', command],
      {
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
      },
    ).trim();
    return output ? [JSON.parse(output)].flat() : null;
  } catch {
    return null;
  }
}

app.once('browser-window-created', (_event, window) => {
  window.webContents.setBackgroundThrottling(false);
  const deletes = [];
  window.webContents.session.webRequest.onCompleted(
    { urls: ['http://127.0.0.1:8889/*'] },
    (details) => {
      if (details.method === 'DELETE') deletes.push(details.statusCode);
    },
  );
  window.webContents.once('did-finish-load', () => {
    void (async () => {
      const data = {
        count: expected,
        startedAt: new Date().toISOString(),
        warmupSeconds: 5,
        requestedMeasurementSeconds: 15,
        configuredCodec: 'H.264/libx264',
        configuredResolution: '1280x720',
        configuredFrameRate: 25,
        samples: [],
        gpu: null,
        network: {},
      };
      const video = () =>
        window.webContents.executeJavaScript(`(() => ({
        players: [...document.querySelectorAll('.camera-player')].map(p => {
          const v = p.querySelector('video');
          const q = v?.getVideoPlaybackQuality();
          return { id: p.dataset.cameraId, width: v?.videoWidth || 0,
            height: v?.videoHeight || 0, frames: q?.totalVideoFrames || 0,
            dropped: q?.droppedVideoFrames || 0, paused: v?.paused };
        }),
        visibleTiles: document.querySelectorAll('.camera-button').length,
        mapPresent: !!document.querySelector('.map-canvas, canvas, svg'),
        viewportWidth: innerWidth,
        hidden: document.hidden,
        page: document.querySelector('.carousel-controls span')?.textContent,
        carouselPaused: document.querySelector('.carousel-controls button[aria-pressed]')?.getAttribute('aria-pressed'),
        streamingLabel: document.querySelector('.cctv-heading span')?.textContent,
      }))()`);
      await window.webContents.executeJavaScript(`(async () => {
        const until = Date.now() + 15000;
        while (Date.now() < until) {
          const refresh = [...document.querySelectorAll('button')]
            .find(b => b.textContent === 'Perbarui peta');
          if (refresh) {
            const pause = document.querySelector('.carousel-controls button[aria-pressed="false"]');
            if (!pause) throw new Error('Carousel pause control absent');
            pause.click();
            refresh.click();
            return;
          }
          await new Promise(r => setTimeout(r, 100));
        }
        throw new Error('Map refresh absent');
      })()`);
      const deadline = Date.now() + 40000;
      let current;
      while (Date.now() < deadline) {
        current = await video();
        if (
          current.visibleTiles > 0 &&
          current.players.length === expected &&
          current.players.every((p) => p.width > 0 && p.frames > 0)
        )
          break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      assert.equal(
        current.players.length,
        expected,
        `Active players mismatch: ${JSON.stringify(current)}`,
      );
      assert.ok(
        current.mapPresent &&
          current.players.every(
            (p) => p.width > 0 && p.frames > 0 && !p.paused,
          ),
      );
      data.viewportWidth = current.viewportWidth;
      data.visibleTiles = current.visibleTiles;
      await new Promise((resolve) => setTimeout(resolve, 5000));
      data.network.before = containerStats();
      const start = Date.now();
      for (let i = 0; i < 15; i++) {
        const metrics = app.getAppMetrics();
        const media = await video();
        data.samples.push({
          at: new Date().toISOString(),
          seconds: (Date.now() - start) / 1000,
          appCpuPercent: metrics.reduce(
            (sum, item) => sum + item.cpu.percentCPUUsage,
            0,
          ),
          appWorkingSetMiB:
            metrics.reduce((sum, item) => sum + item.memory.workingSetSize, 0) /
            1024,
          systemFreeMiB: process.getSystemMemoryInfo().free / 1024,
          players: media.players,
        });
        if (media.players.length !== expected) {
          data.invalidAt = { sample: i, media };
          writeFileSync(resultPath, JSON.stringify(data, null, 2) + '\n', {
            mode: 0o600,
          });
          throw new Error(
            `Playback owner changed during measurement: ${JSON.stringify(data.invalidAt)}`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      data.measurementSeconds = (Date.now() - start) / 1000;
      data.network.after = containerStats();
      data.gpu = gpuSample(app.getAppMetrics().map((item) => item.pid));
      data.finishedAt = new Date().toISOString();
      const first = data.samples[0].players;
      const last = data.samples.at(-1).players;
      assert.ok(
        last.every((p, i) => p.frames > first[i].frames),
        'Video frames did not advance',
      );
      if (expected > 0 && expected < 8)
        await window.webContents.executeJavaScript(
          `document.querySelector('[aria-label="Kamera berikutnya"]').click()`,
        );
      else window.hide();
      for (let i = 0; i < 40 && deletes.length < expected; i++)
        await new Promise((resolve) => setTimeout(resolve, 250));
      data.cleanup = { whepDeleteStatuses: deletes };
      writeFileSync(resultPath, JSON.stringify(data, null, 2) + '\n', {
        mode: 0o600,
      });
      assert.ok(
        deletes.length >= expected && deletes.every((status) => status < 400),
        `WHEP cleanup incomplete: ${deletes.join(',')}`,
      );
      console.log(
        `PASS measurement ${expected} active cameras ${data.samples.length} samples`,
      );
      app.exit(0);
    })().catch((error) => {
      console.error(error);
      app.exit(1);
    });
  });
});
require(process.env.SENKOM_DESKTOP_MAIN);
