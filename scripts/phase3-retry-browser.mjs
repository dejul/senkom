/* global window, document, Event */
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';

const root = fileURLToPath(new globalThis.URL('..', import.meta.url));
const directory = await mkdtemp(join(root, '.artifacts/retry-browser-'));
async function removeFixture() {
  if (
    dirname(resolve(directory)) !== resolve(root, '.artifacts') ||
    !basename(directory).startsWith('retry-browser-')
  )
    throw new Error('Refusing to remove unowned browser fixture');
  await rm(directory, { recursive: true, force: true });
}
let browser;
try {
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      outDir: directory,
      emptyOutDir: false,
      lib: {
        entry: join(root, 'tests/phase3-04c-browser.ts'),
        formats: ['iife'],
        name: 'RetryFixture',
        fileName: 'fixture',
      },
    },
  });
  const html = join(directory, 'index.html');
  await writeFile(
    html,
    '<style>.camera-strip{width:800px}</style><button data-site-id>Map site</button><div id="root"></div><script src="./fixture.iife.js"></script>',
  );
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  page.on('pageerror', (error) => process.stderr.write(error.message + '\n'));
  page.on('console', (message) => {
    if (message.type() === 'error') process.stderr.write(message.text() + '\n');
  });
  await page.clock.pauseAt(new Date('2026-12-01T00:00:00Z'));
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(
    () =>
      window.retryProbe?.calls.a === 1 &&
      window.retryProbe?.calls.b === 1 &&
      document.querySelectorAll('.camera-player').length === 2,
  );
  const initial = await page.evaluate(() => {
    window.savedB = document.querySelector('[data-camera-id="camera-b"] video');
    window.mapClicks = 0;
    document
      .querySelector('[data-site-id]')
      .addEventListener('click', () => window.mapClicks++);
    document.querySelector('[data-site-id]').click();
    return {
      a: window.retryProbe.calls.a,
      b: window.retryProbe.calls.b,
      aStatus: document.querySelector(
        '.camera-player[data-camera-id="camera-a"] [role=status]',
      )?.textContent,
      bStatus: document.querySelector(
        '.camera-player[data-camera-id="camera-b"] [role=status]',
      )?.textContent,
      mapClicks: window.mapClicks,
    };
  });
  assert.equal(initial.a, 1);
  assert.equal(initial.b, 1);
  assert.match(initial.aStatus, /mencoba ulang/);
  assert.match(initial.bStatus, /LANGSUNG/);
  assert.equal(initial.mapClicks, 1);
  await page.clock.runFor(999);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 1);
  await page.clock.runFor(1);
  await page.waitForFunction(() => window.retryProbe.calls.a === 2);
  await page.clock.runFor(1999);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 2);
  await page.clock.runFor(1);
  await page.waitForFunction(() => window.retryProbe.calls.a === 3);
  await page.waitForFunction(() =>
    document
      .querySelector('.camera-player[data-camera-id="camera-a"] [role=status]')
      ?.textContent.includes('LANGSUNG'),
  );
  const isolation = await page.evaluate(() => ({
    b: window.retryProbe.calls.b,
    sameB:
      window.savedB ===
      document.querySelector('[data-camera-id="camera-b"] video'),
    maximumPosts: window.retryProbe.maximumPosts,
    page: document.querySelector('.carousel-controls span')?.textContent,
  }));
  assert.equal(isolation.b, 1);
  assert.ok(isolation.sameB);
  assert.equal(isolation.maximumPosts, 1);
  assert.match(isolation.page, /1\s*\/\s*1/);
  await page.evaluate(() => window.retryProbe.failA());
  await page.waitForFunction(() =>
    document
      .querySelector('.camera-player[data-camera-id="camera-a"] [role=status]')
      ?.textContent.includes('mencoba ulang'),
  );
  await page.clock.runFor(999);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 3);
  await page.getByRole('button', { name: 'Fokus B' }).click();
  await page.clock.runFor(2_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 3);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.b), 1);
  assert.ok(
    await page.evaluate(
      () =>
        window.savedB ===
        document.querySelector('[data-camera-id="camera-b"] video'),
    ),
  );
  await page.getByRole('button', { name: 'Kembali ke carousel' }).click();
  await page.waitForFunction(() => window.retryProbe.calls.a === 4);
  await page.waitForFunction(() => window.retryProbe.calls.postsA === 2);
  const authorizations = await page.evaluate(
    () => window.retryProbe.calls.authorizations,
  );
  assert.deepEqual(
    authorizations.filter((value) =>
      value.startsWith('senkom-viewer:synthetic-camera-a-'),
    ),
    [
      'senkom-viewer:synthetic-camera-a-3',
      'senkom-viewer:synthetic-camera-a-4',
    ],
  );
  await page.evaluate(() => window.retryProbe.disableA());
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 4);
  await page.evaluate(() => window.retryProbe.offline());
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.b), 1);
  assert.equal(await page.locator('.camera-player').count(), 0);
  await page.evaluate(() => {
    window.retryProbe.setFailures(10);
    window.retryProbe.enableA();
    window.retryProbe.online();
  });
  await page.waitForFunction(() => window.retryProbe.calls.a === 5);
  for (const [delay, count] of [
    [1_000, 6],
    [2_000, 7],
    [4_000, 8],
    [8_000, 9],
  ]) {
    await page.clock.runFor(delay);
    await page.waitForFunction(
      (expected) => window.retryProbe.calls.a === expected,
      count,
    );
  }
  await page.clock.runFor(20_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 9);
  assert.match(
    await page
      .locator('.camera-player[data-camera-id="camera-a"] [role=status]')
      .textContent(),
    /Playback CCTV gagal/,
  );
  await page.evaluate(() => window.retryProbe.disableA());
  await page
    .locator('.camera-player[data-camera-id="camera-a"]')
    .waitFor({ state: 'detached' });
  await page.evaluate(() => {
    window.retryProbe.setTerminal();
    window.retryProbe.enableA();
  });
  await page.waitForFunction(() => window.retryProbe.calls.a === 10);
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 10);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('.camera-player').first().waitFor({ state: 'detached' });
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.b), 2);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    window.retryProbe.setFailures(10);
    window.retryProbe.oneSlot();
  });
  await page.waitForFunction(() => window.retryProbe.calls.a === 11);
  await page.getByRole('button', { name: 'Kamera berikutnya' }).click();
  await page.locator('.camera-player[data-camera-id="camera-a"]').waitFor({
    state: 'detached',
  });
  await page.clock.runFor(10_000);
  assert.equal(await page.evaluate(() => window.retryProbe.calls.a), 11);
  await page.evaluate(() => {
    window.retryProbe.setFailures(0);
    window.retryProbe.deferA();
  });
  await page.getByRole('button', { name: 'Kamera sebelumnya' }).click();
  await page.waitForFunction(() => window.retryProbe.calls.a === 12);
  const postsA = await page.evaluate(() => window.retryProbe.calls.postsA);
  await page.getByRole('button', { name: 'Kamera berikutnya' }).click();
  await page.locator('.camera-player[data-camera-id="camera-a"]').waitFor({
    state: 'detached',
  });
  await page.evaluate(() => window.retryProbe.resolveA());
  await page.clock.runFor(10_000);
  assert.equal(
    await page.evaluate(() => window.retryProbe.calls.postsA),
    postsA,
  );
  console.log(
    'PASS browser retry 1/2/4/8s cap, fresh authorization, recovery, terminal denial, healthy owner stable, focus/disable/offline/hidden/page cancellation, stale result, map interaction',
  );
} finally {
  await browser?.close();
  await removeFixture();
}
