/* global AbortSignal, fetch, URL */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { connect } from 'node:net';
import { cpus, freemem, platform, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const artifacts = join(root, '.artifacts');
const api = join(root, 'apps/api');
const compose = join(root, 'infrastructure/media-gateway/compose.yaml');
const php = process.env.SENKOM_PHP_BINARY;
const ffmpeg = process.env.FFMPEG_PATH;
const docker = process.env.DOCKER_PATH || 'docker';
const runId = randomBytes(8).toString('hex');
const project = `senkom-measure-${runId}`;
const counts = process.env.SENKOM_MEASURE_COUNTS
  ? process.env.SENKOM_MEASURE_COUNTS.split(',').map(Number)
  : [0, 1, 2, 4, 8];
const evidencePath = join(artifacts, `phase3-measure-${runId}.json`);
const evidence = {
  runId,
  startedAt: new Date().toISOString(),
  scenarios: [],
  cleanup: {},
};
const sensitive = new Set();
let directory;
let server;
let publisher;
let gatewayStarted = false;

function safe(value) {
  let output = String(value);
  for (const secret of sensitive)
    output = output.replaceAll(secret, '[REDACTED]');
  return output.replaceAll(/synthetic-password|synthetic-user/g, '[REDACTED]');
}

function run(
  command,
  args,
  { cwd = root, env = process.env, timeout = 120000 } = {},
) {
  return new Promise((done, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const timer = setTimeout(() => child.kill(), timeout);
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output = (output + chunk).slice(-4000);
      });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) done(output.trim());
      else reject(new Error(safe(`${command} exited ${code}: ${output}`)));
    });
  });
}

async function free(port) {
  return new Promise((done) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      done(false);
    });
    socket.once('error', () => done(true));
    socket.setTimeout(1000, () => {
      socket.destroy();
      done(false);
    });
  });
}

async function ready(url, child) {
  for (let i = 0; i < 100; i++) {
    assert.equal(child.exitCode, null, 'Owned API exited during startup');
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(500) })).ok) return;
    } catch {
      /* bounded readiness retry */
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error('Owned API unavailable');
}

function summary(data) {
  const values = (key) => data.samples.map((sample) => sample[key]);
  const mean = (xs) => xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const before = data.samples[0].players;
  const after = data.samples.at(-1).players;
  const network =
    data.network.before && data.network.after
      ? {
          gatewayRxBytes:
            data.network.after.rxBytes - data.network.before.rxBytes,
          gatewayTxBytes:
            data.network.after.txBytes - data.network.before.txBytes,
          gatewayMemoryMiB: data.network.after.gatewayMemoryBytes / 1048576,
        }
      : null;
  return {
    activeCameras: data.count,
    sampleCount: data.samples.length,
    measurementSeconds: data.measurementSeconds,
    cpuMeanPercent: mean(values('appCpuPercent')),
    cpuPeakPercent: Math.max(...values('appCpuPercent')),
    appWorkingSetMeanMiB: mean(values('appWorkingSetMiB')),
    appWorkingSetPeakMiB: Math.max(...values('appWorkingSetMiB')),
    systemFreeMeanMiB: mean(values('systemFreeMiB')),
    frameDeltas: after.map((player, i) => player.frames - before[i].frames),
    droppedDeltas: after.map((player, i) => player.dropped - before[i].dropped),
    videoDimensions: after.map((player) => `${player.width}x${player.height}`),
    gpuEngineSamples: data.gpu,
    network,
    whepDeleteStatuses: data.cleanup.whepDeleteStatuses,
  };
}

try {
  assert.equal(process.version, 'v24.22.2');
  assert.ok(
    counts.length > 0 &&
      counts.every((count) => [0, 1, 2, 4, 8].includes(count)),
  );
  assert.ok(
    php &&
      ffmpeg &&
      process.env.SENKOM_TEST_DB_PORT &&
      process.env.SENKOM_TEST_DB_DATABASE?.endsWith('_test'),
  );
  for (const port of [8000, 8554, 8888, 8889])
    assert.ok(await free(port), `Unowned listener on port ${port}`);
  await mkdir(artifacts, { recursive: true });
  directory = await mkdtemp(join(artifacts, 'measure-'));
  const mapId = `measure-${runId}`;
  const env = {
    ...process.env,
    APP_ENV: 'testing',
    APP_DEBUG: 'false',
    APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
    DB_HOST: '127.0.0.1',
    DB_PORT: process.env.SENKOM_TEST_DB_PORT,
    DB_DATABASE: process.env.SENKOM_TEST_DB_DATABASE,
    DB_USERNAME: process.env.SENKOM_TEST_DB_USERNAME,
    DB_PASSWORD: process.env.SENKOM_TEST_DB_PASSWORD,
    SENKOM_INFRASTRUCTURE_ENABLED: 'true',
    SENKOM_MAP_ID: mapId,
    SENKOM_GATEWAY_PUBLISH_PASSWORD: randomBytes(24).toString('hex'),
    SENKOM_PLAYBACK_ALLOWED_ORIGINS: 'http://127.0.0.1:8000,senkom://app',
    SESSION_DRIVER: 'file',
    CACHE_STORE: 'file',
    LARAVEL_STORAGE_PATH: join(directory, 'storage'),
  };
  sensitive.add(env.SENKOM_GATEWAY_PUBLISH_PASSWORD);
  env.SENKOM_PLAYBACK_PATHS = JSON.stringify({
    [mapId]: Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [
        `demo-camera-${String(i + 1).padStart(2, '0')}`,
        'lab',
      ]),
    ),
  });
  for (const path of [
    'framework/sessions',
    'framework/cache/data',
    'framework/views',
    'logs',
  ])
    await mkdir(join(directory, 'storage', path), { recursive: true });
  await run(php, ['artisan', 'migrate', '--force', '--no-interaction'], {
    cwd: api,
    env,
  });
  const credentialsPath = join(directory, 'credentials.json');
  await run(
    php,
    [join(root, 'scripts/phase2-api-fixture.php'), credentialsPath],
    { cwd: api, env },
  );
  const credentials = JSON.parse(await readFile(credentialsPath, 'utf8'));
  sensitive.add(credentials.viewerToken);
  sensitive.add(credentials.password);
  await unlink(credentialsPath);
  assert.equal(credentials.mapId, mapId);
  server = spawn(
    php,
    [
      '-d',
      'variables_order=EGPCS',
      '-S',
      '127.0.0.1:8000',
      '-t',
      'public',
      'public/index.php',
    ],
    { cwd: api, env, windowsHide: true, stdio: 'ignore' },
  );
  await ready('http://127.0.0.1:8000/api/v1/health', server);
  await run(
    docker,
    ['compose', '-p', project, '-f', compose, 'up', '-d', '--pull', 'never'],
    { env, timeout: 60000 },
  );
  gatewayStarted = true;
  const gatewayId = await run(
    docker,
    ['compose', '-p', project, '-f', compose, 'ps', '-q', 'gateway'],
    { env },
  );
  assert.match(gatewayId, /^[a-f0-9]{12,64}$/);
  publisher = spawn(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-re',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=1280x720:rate=25',
      '-an',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-g',
      '50',
      '-f',
      'rtsp',
      '-rtsp_transport',
      'tcp',
      `rtsp://senkom-publisher:${encodeURIComponent(env.SENKOM_GATEWAY_PUBLISH_PASSWORD)}@127.0.0.1:8554/lab`,
    ],
    { cwd: root, windowsHide: true, stdio: 'ignore' },
  );
  await new Promise((done) => setTimeout(done, 2000));
  assert.equal(publisher.exitCode, null, 'Owned synthetic publisher exited');
  const displayWidth = Number(
    await run('powershell', [
      '-NoProfile',
      '-Command',
      '(Get-CimInstance Win32_VideoController | Where-Object CurrentHorizontalResolution | Measure-Object CurrentHorizontalResolution -Maximum).Maximum',
    ]),
  );
  evidence.environment = {
    commit: await run('git', ['rev-parse', 'HEAD']),
    platform: platform(),
    release: release(),
    cpuModel: cpus()[0].model,
    logicalProcessors: cpus().length,
    totalMemoryBytes: totalmem(),
    freeMemoryBeforeBytes: freemem(),
    node: process.version,
    php: (await run(php, ['-r', 'echo PHP_VERSION;'])).trim(),
    docker: await run(docker, ['version', '--format', '{{.Server.Version}}']),
    ffmpeg: (await run(ffmpeg, ['-version'])).split('\n')[0],
    displayWidth,
    gatewayImage: 'MediaMTX 1.21.4 pinned digest',
    buildMode: 'Electron built renderer/main, synthetic loopback lab',
  };
  for (const count of counts) {
    if (count === 8 && displayWidth < 8 * 260 + 7 * 12) {
      evidence.scenarios.push({
        count,
        status: 'NOT_MEASURED',
        reason: `Display ${displayWidth}px cannot contain eight 260px visible tiles plus gaps under accepted carousel sizing.`,
      });
      continue;
    }
    if (freemem() < 2 * 1024 ** 3) {
      evidence.scenarios.push({
        count,
        status: 'NOT_MEASURED',
        reason: 'Host free memory below 2 GiB safety floor.',
      });
      continue;
    }
    const resultPath = join(artifacts, `phase3-measure-${runId}-${count}.json`);
    try {
      await run(
        php,
        [join(root, 'scripts/phase3-measure-fixture.php'), String(count)],
        { cwd: api, env },
      );
      if (count > 0) {
        const response = await fetch(
          `http://127.0.0.1:8000/api/v1/viewer/maps/${mapId}/cameras/demo-camera-01/playback-sessions`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${credentials.viewerToken}`,
              Origin: 'senkom://app',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ protocol: 'webrtc' }),
            signal: AbortSignal.timeout(5000),
          },
        );
        assert.equal(
          response.status,
          200,
          `Direct playback session status ${response.status}`,
        );
        await response.arrayBuffer();
      }
      const output = await run(
        process.execPath,
        [join(root, 'scripts/phase3-electron-playback.mjs')],
        {
          env: {
            ...env,
            SENKOM_GATEWAY_VIEWER_TOKEN: credentials.viewerToken,
            SENKOM_GATEWAY_CAMERA_ID: 'demo-camera-01',
            SENKOM_DESKTOP_SCENARIO: 'measure',
            SENKOM_MEASURE_COUNT: String(count),
            SENKOM_MEASURE_RESULT: resultPath,
            SENKOM_MEASURE_GATEWAY_ID: gatewayId,
          },
          timeout: 150000,
        },
      );
      const data = JSON.parse(await readFile(resultPath, 'utf8'));
      assert.equal(data.count, count);
      evidence.scenarios.push({
        count,
        status: 'MEASURED',
        rawEvidence: resultPath,
        summary: summary(data),
      });
      process.stdout.write(`${output}\n`);
    } catch (error) {
      const scenario = {
        count,
        status: 'FAILED',
        error: safe(error.message),
      };
      try {
        await readFile(resultPath, 'utf8');
        scenario.rawEvidence = resultPath;
      } catch {
        /* no raw sample produced */
      }
      evidence.scenarios.push(scenario);
      throw error;
    }
  }
  evidence.completed = true;
} catch (error) {
  evidence.error = safe(error.stack || error.message);
  process.exitCode = 1;
} finally {
  try {
    if (publisher?.exitCode === null) publisher.kill();
    if (publisher && publisher.exitCode === null)
      await Promise.race([
        new Promise((done) => publisher.once('close', done)),
        new Promise((done) => setTimeout(done, 5000)),
      ]);
    evidence.cleanup.publisherStopped =
      !publisher ||
      publisher.exitCode !== null ||
      publisher.signalCode !== null;
    if (gatewayStarted) {
      await run(
        docker,
        ['compose', '-p', project, '-f', compose, 'down', '--remove-orphans'],
        { timeout: 60000 },
      );
      evidence.cleanup.gatewayStopped = true;
    }
    if (server?.exitCode === null) server.kill();
    if (server && server.exitCode === null)
      await Promise.race([
        new Promise((done) => server.once('close', done)),
        new Promise((done) => setTimeout(done, 5000)),
      ]);
    evidence.cleanup.apiStopped = await free(8000);
    if (directory) {
      await rm(directory, { recursive: true, force: true });
      evidence.cleanup.temporaryFilesRemoved = true;
    }
    assert.ok(
      evidence.cleanup.publisherStopped &&
        evidence.cleanup.apiStopped &&
        evidence.cleanup.temporaryFilesRemoved,
    );
  } catch (error) {
    evidence.cleanupError = safe(error.stack || error.message);
    process.exitCode = 1;
  }
  evidence.finishedAt = new Date().toISOString();
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
  process.stdout.write(`Measurement evidence: ${evidencePath}\n`);
  if (evidence.error) process.stderr.write(`${evidence.error}\n`);
  if (evidence.cleanupError) process.stderr.write(`${evidence.cleanupError}\n`);
}
