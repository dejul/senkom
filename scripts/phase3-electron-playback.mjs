import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron';

const root = resolve(fileURLToPath(new globalThis.URL('..', import.meta.url)));
const directory = await mkdtemp(join(root, '.artifacts/desktop-playback-'));
let proxy;
let child;
let publisherB;
let injectedFailures = 0;
const isolation = process.env.SENKOM_DESKTOP_SCENARIO === 'retry-isolation';
const measuring = process.env.SENKOM_DESKTOP_SCENARIO === 'measure';
try {
  const openssl =
    'C:/laragon/bin/apache/httpd-2.4.62-240904-win64-VS17/bin/openssl.exe';
  const cert = join(directory, 'cert.pem');
  const key = join(directory, 'key.pem');
  const config = join(directory, 'openssl.cnf');
  await writeFile(config, '[req]\ndistinguished_name=req_dn\n[req_dn]\n');
  const generated = spawnSync(
    openssl,
    [
      'req',
      '-config',
      config,
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
      '-addext',
      'basicConstraints=critical,CA:TRUE',
    ],
    { windowsHide: true, stdio: 'ignore', timeout: 10000 },
  );
  assert.equal(
    generated.status,
    0,
    'Trusted lab certificate generation failed',
  );
  proxy = createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    async (request, response) => {
      try {
        if (
          isolation &&
          request.method === 'POST' &&
          request.url?.includes(
            '/cameras/' +
              process.env.SENKOM_GATEWAY_CAMERA_ID +
              '/playback-sessions',
          ) &&
          injectedFailures < 4
        ) {
          injectedFailures++;
          response.writeHead(503).end();
          return;
        }
        const upstream = await globalThis.fetch(
          `http://127.0.0.1:8000${request.url}`,
          {
            method: request.method,
            headers: Object.fromEntries(
              Object.entries(request.headers).filter(
                ([name]) => name !== 'host',
              ),
            ),
            body:
              request.method === 'POST'
                ? await new Promise((done, reject) => {
                    const chunks = [];
                    request.on('data', (chunk) => chunks.push(chunk));
                    request.on('end', () => done(Buffer.concat(chunks)));
                    request.on('error', reject);
                  })
                : undefined,
          },
        );
        response.writeHead(
          upstream.status,
          Object.fromEntries(upstream.headers),
        );
        response.end(Buffer.from(await upstream.arrayBuffer()));
      } catch {
        response.writeHead(502).end();
      }
    },
  );
  await new Promise((done) => proxy.listen(0, '127.0.0.1', done));
  const address = proxy.address();
  assert.ok(address && typeof address !== 'string');
  const viewerToken = process.env.SENKOM_GATEWAY_VIEWER_TOKEN;
  assert.match(viewerToken || '', /^[a-f0-9]{64}$/);
  const mapResponse = await globalThis.fetch(
    'http://127.0.0.1:8000/api/v1/viewer/map?schemaVersion=2',
    {
      headers: { Authorization: `Bearer ${viewerToken}` },
    },
  );
  assert.equal(mapResponse.status, 200);
  const snapshot = (await mapResponse.json()).data;
  assert.ok(
    snapshot.cameras.some(
      (camera) => camera.id === process.env.SENKOM_GATEWAY_CAMERA_ID,
    ),
  );
  const appData = join(directory, 'app-data');
  const userData = join(appData, 'SENKOM');
  await mkdir(userData, { recursive: true });
  await writeFile(
    join(appData, 'package.json'),
    JSON.stringify({
      name: 'senkom-desktop-playback',
      version: '0.1.0',
      main: join(
        root,
        measuring
          ? 'scripts/electron-measure.cjs'
          : isolation
            ? 'scripts/electron-retry-isolation.cjs'
            : 'scripts/electron-playback.cjs',
      ),
    }),
  );
  await writeFile(
    join(userData, 'api-origin.json'),
    JSON.stringify({ origin: `https://127.0.0.1:${address.port}` }),
  );
  await writeFile(join(userData, 'viewer-token.pending'), viewerToken);
  await writeFile(
    join(userData, 'view-profile.json'),
    JSON.stringify({
      rows: { header: 5, map: 75, cctv: 17, status: 3 },
      bezelSafeDip: 16,
      carouselIntervalMs: 3000,
      carouselSlots: measuring
        ? Math.max(1, Number(process.env.SENKOM_MEASURE_COUNT))
        : isolation
          ? 2
          : 1,
    }),
  );
  await writeFile(
    join(userData, 'published-map-cache.v2.json'),
    JSON.stringify({
      cacheVersion: 1,
      revision: snapshot.revision,
      fetchedAt: new Date().toISOString(),
      checksum: createHash('sha256')
        .update(JSON.stringify(snapshot))
        .digest('hex'),
      etag: `"sha256:${'a'.repeat(64)}"`,
      snapshot,
    }),
  );
  if (isolation) {
    assert.ok(
      snapshot.cameras.some(
        (camera) =>
          camera.id === process.env.SENKOM_GATEWAY_CAMERA_B_ID &&
          camera.enabled,
      ),
      'Second synthetic camera unavailable',
    );
    assert.ok(process.env.FFMPEG_PATH, 'Trusted FFmpeg path missing');
    publisherB = spawn(
      process.env.FFMPEG_PATH,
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
        'rtsp://senkom-publisher:' +
          encodeURIComponent(process.env.SENKOM_GATEWAY_PUBLISH_PASSWORD) +
          '@127.0.0.1:8554/lab-b',
      ],
      { cwd: root, windowsHide: true, stdio: 'ignore' },
    );
    const secondSession = await globalThis.fetch(
      'http://127.0.0.1:8000/api/v1/viewer/maps/' +
        snapshot.mapId +
        '/cameras/' +
        process.env.SENKOM_GATEWAY_CAMERA_B_ID +
        '/playback-sessions',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + viewerToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ protocol: 'hls' }),
      },
    );
    assert.equal(secondSession.status, 200);
    const session = (await secondSession.json()).data;
    const authorization =
      'Basic ' +
      Buffer.from(session.authUsername + ':' + session.accessToken).toString(
        'base64',
      );
    let ready = false;
    for (let attempt = 0; attempt < 60 && !ready; attempt++) {
      assert.equal(publisherB.exitCode, null, 'Second publisher exited');
      const playlist = await globalThis
        .fetch(session.endpoint, {
          headers: { Authorization: authorization },
          signal: globalThis.AbortSignal.timeout(2_000),
        })
        .catch(() => null);
      ready = playlist?.ok === true;
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(ready, 'Second synthetic publisher not ready');
  }
  const env = {
    ...process.env,
    NODE_EXTRA_CA_CERTS: cert,
    SENKOM_DESKTOP_APP_DATA: appData,
    SENKOM_DESKTOP_MAIN: join(root, 'apps/desktop/dist/main/main.js'),
  };
  const probe = measuring
    ? null
    : spawn(
        process.execPath,
        [
          '-e',
          `fetch(process.env.SENKOM_DESKTOP_API, {method:'POST', headers:{Authorization:'Bearer '+process.env.SENKOM_GATEWAY_VIEWER_TOKEN, Origin:'senkom://app','Content-Type':'application/json'}, body:JSON.stringify({protocol:'webrtc'})}).then(r=>{console.log(r.status,r.url); process.exit(r.ok?0:1)}).catch(e=>{console.error(e.cause?.code||e.name);process.exit(1)})`,
        ],
        {
          env: {
            ...env,
            SENKOM_DESKTOP_API: `https://127.0.0.1:${address.port}/api/v1/viewer/maps/${snapshot.mapId}/cameras/${isolation ? process.env.SENKOM_GATEWAY_CAMERA_B_ID : process.env.SENKOM_GATEWAY_CAMERA_ID}/playback-sessions`,
          },
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
  if (probe) {
    let probeOutput = '';
    for (const stream of [probe.stdout, probe.stderr])
      stream.on('data', (data) => (probeOutput += data.toString()));
    const probeExit = await Promise.race([
      new Promise((done) => probe.once('close', done)),
      new Promise((_, reject) =>
        setTimeout(() => {
          probe.kill();
          reject(new Error('Trusted proxy probe timeout'));
        }, 10000),
      ),
    ]);
    assert.equal(
      probeExit,
      process.env.SENKOM_DESKTOP_SCENARIO === 'unavailable' ? 1 : 0,
      `Trusted proxy probe failed: ${probeOutput}`,
    );
  }
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(electron, [appData], {
    cwd: root,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const exit = await Promise.race([
    new Promise((done) => {
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (data) => (output += data.toString().slice(0, 1000)));
      child.once('close', done);
    }),
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('Electron playback timeout')),
        measuring ? 100000 : 60000,
      ),
    ),
  ]);
  assert.equal(exit, 0, output.replaceAll(viewerToken, '[REDACTED]'));
  if (isolation) assert.equal(injectedFailures, 4);
  assert.match(output, measuring ? /PASS measurement / : /PASS Electron /);
  process.stdout.write(
    output.match(
      measuring ? /PASS measurement [^\r\n]+/ : /PASS Electron [^\r\n]+/,
    )[0] + '\n',
  );
} finally {
  if (child?.exitCode === null) child.kill();
  if (publisherB?.exitCode === null) {
    publisherB.kill();
    await Promise.race([
      new Promise((resolve) => publisherB.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
    if (publisherB.exitCode === null) publisherB.kill('SIGKILL');
  }
  if (proxy) await new Promise((done) => proxy.close(done));
  await rm(directory, { recursive: true, force: true });
}
