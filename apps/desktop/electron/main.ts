import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  safeStorage,
  screen,
  session,
  Tray,
} from 'electron';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FoundationInfo } from '@senkom/shared-types';
import type {
  Diagnostics,
  DisplayInfo,
  PerformanceSample,
  PresentationEligibility,
  ViewerBootstrap,
  SnapshotState,
  ViewerStatus,
} from '@senkom/shared-types/viewer';
import {
  acceptsInfoRequest,
  assetPath,
  contentSecurityPolicy,
  acceptsRoleRequest,
  recoveryUrl,
  rendererUrl,
  settingsUrl,
} from './security';
import { planDisplays } from './displays';
import { loadPublishedCache, loadSnapshot } from './storage';
import { AdminGate, readAdminCredential } from './admin';
import {
  displayConfigFilename,
  maxDisplayConfigBytes,
  readDisplayConfig,
  validateDisplayConfig,
  writeDisplayConfig,
} from './display-config';
import type { ConfigRead, DisplayConfig } from './display-config';
import {
  deploymentIntent,
  matchesSavedTarget,
  recordCurrentSessionSelection,
  resolveDedicatedTarget,
} from './display-policy';
import { readApiOrigin } from './api-origin';
import { issuePlaybackSession } from './playback-session';
import {
  refreshPublishedSnapshot,
  restorePublishedSnapshot,
} from './published-viewer';
import { prepareViewerToken, readViewerToken } from './viewer-token';
import { startPublishedSync } from './sync-scheduler';
import { createLogger, frameSample, readProfile } from './diagnostics';
import demoMap from '../../../tests/fixtures/demo-map.v1.json';

const startedAt =
  performance.now() -
  Math.max(0, Date.now() - (process.getCreationTime() ?? Date.now()));
app.setName('SENKOM');
app.setPath('userData', join(app.getPath('appData'), 'SENKOM'));
const logger = createLogger(join(app.getPath('userData'), 'logs'));
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'senkom',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

type Role = 'settings' | 'recovery';
const digest = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
const exact = (
  value: unknown,
  names: string[],
): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join(',') === names.sort().join(',');
const revisionInput = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

async function configState(directory: string): Promise<{
  read: ConfigRead;
  revision?: string;
}> {
  const read = await readDisplayConfig(directory);
  if (read.status === 'oversized' || read.status === 'read_failure')
    return { read };
  if (read.status === 'absent')
    return { read, revision: digest('display-config:absent') };
  try {
    const path = join(directory, displayConfigFilename);
    if ((await stat(path)).size > maxDisplayConfigBytes) return { read };
    const raw = await readFile(path);
    if (raw.length > maxDisplayConfigBytes) return { read };
    return {
      read,
      revision: digest(Buffer.concat([Buffer.from(read.status), raw])),
    };
  } catch {
    return { read };
  }
}

function currentDisplays(): {
  displays: DisplayInfo[];
  primaryId: number;
  revision: string;
} | null {
  const displays = screen.getAllDisplays().map((d): DisplayInfo => ({
    id: d.id,
    label: d.label,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
  }));
  const primaryId = screen.getPrimaryDisplay().id;
  if (
    displays.length < 1 ||
    displays.length > 16 ||
    !displays.some((d) => d.id === primaryId) ||
    new Set(displays.map((d) => d.id)).size !== displays.length ||
    displays.some(
      (d) =>
        !Number.isSafeInteger(d.id) ||
        d.label.length > 128 ||
        !Number.isSafeInteger(d.bounds.x) ||
        !Number.isSafeInteger(d.bounds.y) ||
        !Number.isSafeInteger(d.bounds.width) ||
        !Number.isSafeInteger(d.bounds.height) ||
        d.bounds.width <= 0 ||
        d.bounds.height <= 0,
    )
  )
    return null;
  return {
    displays,
    primaryId,
    revision: digest(JSON.stringify({ displays, primaryId })),
  };
}

function saveRequest(value: unknown): {
  expectedRevision: string;
  config: DisplayConfig;
  displayRevision?: string;
  selectedDisplayId?: number;
} | null {
  if (
    !exact(value, ['expectedRevision', 'config']) &&
    !exact(value, [
      'expectedRevision',
      'config',
      'displayRevision',
      'selectedDisplayId',
    ])
  )
    return null;
  try {
    if (Buffer.byteLength(JSON.stringify(value)) > maxDisplayConfigBytes)
      return null;
  } catch {
    return null;
  }
  if (!revisionInput(value.expectedRevision)) return null;
  const parsed = validateDisplayConfig(value.config);
  if (parsed.status !== 'valid') return null;
  if (
    parsed.config.mode === 'direct' &&
    exact(value, ['expectedRevision', 'config'])
  )
    return { expectedRevision: value.expectedRevision, config: parsed.config };
  if (
    parsed.config.mode === 'dedicated' &&
    exact(value, [
      'expectedRevision',
      'config',
      'displayRevision',
      'selectedDisplayId',
    ]) &&
    revisionInput(value.displayRevision) &&
    Number.isSafeInteger(value.selectedDisplayId)
  )
    return {
      expectedRevision: value.expectedRevision,
      config: parsed.config,
      displayRevision: value.displayRevision,
      selectedDisplayId: value.selectedDisplayId as number,
    };
  return null;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let window: BrowserWindow | null = null;
  let tray: Tray | null = null;
  let viewerDocument = 0;
  let exiting = false;
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  void app
    .whenReady()
    .then(async () => {
      const directory = app.getPath('userData');
      const admin = new AdminGate(
        await readAdminCredential(join(directory, 'admin-auth.json')),
      );
      const roleWindows: Record<Role, BrowserWindow | null> = {
        settings: null,
        recovery: null,
      };
      const documents: Record<Role, number> = { settings: 0, recovery: 0 };
      const failedRoles: Record<Role, boolean> = {
        settings: false,
        recovery: false,
      };
      app.on('before-quit', () => {
        exiting = true;
        admin.lockAll();
        tray?.destroy();
        tray = null;
      });
      const { profile, invalid } = await readProfile(directory);
      if (invalid) logger.write('view-profile-rejected');
      const api = await readApiOrigin(directory);
      if (api.invalid) logger.write('api-origin-rejected');
      else if (api.origin) logger.write('api-origin-ready');
      try {
        if ((await prepareViewerToken(directory, safeStorage)) === 'ready')
          logger.write('viewer-token-ready');
      } catch {
        logger.write('viewer-token-rejected');
      }
      const published = await loadPublishedCache(directory);
      let map: SnapshotState =
        api.origin || published.snapshot || published.invalid
          ? await restorePublishedSnapshot(directory)
          : await loadSnapshot(
              directory,
              process.argv.includes('--cache-only') ? undefined : demoMap,
            );
      logger.write('snapshot-loaded', {
        source: map.source,
        revision: map.snapshot?.revision ?? null,
        warning: map.warning,
      });
      const detect = () =>
        planDisplays(
          screen.getAllDisplays().map((d): DisplayInfo => ({
            id: d.id,
            label: d.label,
            bounds: d.bounds,
            workArea: d.workArea,
            scaleFactor: d.scaleFactor,
            rotation: d.rotation,
          })),
          screen.getPrimaryDisplay().id,
        );
      let display = detect();
      const boundsNear = (
        actual: Electron.Rectangle,
        expected: Electron.Rectangle,
      ) =>
        (['x', 'y', 'width', 'height'] as const).every(
          (key) => Math.abs(actual[key] - expected[key]) <= 2,
        );
      const setDirectBounds = (target: Electron.Rectangle) => {
        if (!window || window.isDestroyed()) return;
        const current = window.getBounds();
        if (
          current.x === target.x &&
          current.y === target.y &&
          current.width === target.width &&
          current.height === target.height
        )
          return;
        window.setBounds(target);
        const actual = window.getBounds();
        if (actual.width !== target.width || actual.height !== target.height)
          window.setBounds({
            ...target,
            width: target.width * 2 - actual.width,
            height: target.height * 2 - actual.height,
          });
      };
      const initialConfig = await configState(directory);
      const initialIntent = deploymentIntent(initialConfig.read);
      type RuntimeState =
        'direct' | 'suspended' | 'placing' | 'dedicated' | 'recovering';
      let runtime: RuntimeState =
        initialIntent.mode === 'direct' ? 'direct' : 'suspended';
      let activeTargetId: number | null = null;
      let runtimeReason = runtime === 'direct' ? 'ready' : 'apply_required';
      let transitionEpoch = 0;
      let eligibility: PresentationEligibility = {
        eligible: false,
        generation: 0,
        activeMode: 'suspended',
        reason: 'startup',
      };
      const playbackRequests = new Map<string, AbortController>();
      const publishEligibility = (eligible: boolean, reason: string) => {
        for (const controller of playbackRequests.values())
          if (!eligible) controller.abort();
        eligibility = {
          eligible,
          generation: eligibility.generation + 1,
          activeMode: eligible
            ? runtime === 'dedicated'
              ? 'dedicated'
              : 'direct'
            : 'suspended',
          reason,
        };
        if (
          window &&
          !window.isDestroyed() &&
          !window.webContents.isLoadingMainFrame()
        )
          window.webContents.send('viewer:eligibility-changed', eligibility);
      };
      let sample: PerformanceSample | null = null;
      let startupMs: number | null = null;
      let fps: number | null = null;
      let lastFrame = 0;
      let failures = 0;
      let lastRecovery = 0;
      let reflowTimer: ReturnType<typeof setTimeout> | undefined;
      // ponytail: last sync is process-local; persist it only if restart history becomes an acceptance criterion.
      let sync: ViewerStatus['sync'] =
        api.origin || map.source === 'published'
          ? { state: map.snapshot ? 'stale' : 'offline', lastSyncAt: null }
          : null;
      const status = (): ViewerStatus => ({
        display,
        performance: sample,
        adminConfigured: admin.configured,
        sync,
        eligibility,
      });

      session.defaultSession.setPermissionRequestHandler(
        (_contents, _permission, callback) => callback(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      session.defaultSession.on('will-download', (event) =>
        event.preventDefault(),
      );
      protocol.handle('senkom', async (request) => {
        const file = assetPath(request.url, join(__dirname, '../renderer'));
        if (!file || request.method !== 'GET')
          return new Response('Not found', { status: 404 });
        try {
          const response = await net.fetch(pathToFileURL(file).href);
          const headers = new Headers(response.headers);
          headers.set('Content-Security-Policy', contentSecurityPolicy);
          headers.set('X-Content-Type-Options', 'nosniff');
          return new Response(response.body, {
            status: response.status,
            headers,
          });
        } catch {
          return new Response('Asset unavailable', { status: 404 });
        }
      });
      window = new BrowserWindow({
        ...display.bounds,
        frame: false,
        hasShadow: false,
        show: false,
        resizable: true,
        movable: false,
        title: 'SENKOM - DEMO / Phase 1',
        backgroundColor: '#101c2b',
        webPreferences: {
          preload: join(__dirname, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          allowRunningInsecureContent: false,
          webviewTag: false,
          devTools: false,
        },
      });
      window.removeMenu();
      setDirectBounds(display.bounds);
      window.on('resize', () => {
        if (runtime === 'direct' && window?.isVisible())
          setDirectBounds(display.bounds);
      });
      window.on('will-resize', (event) => {
        if (runtime === 'direct') event.preventDefault();
      });
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', (event) => event.preventDefault());
      window.webContents.on('did-start-navigation', () => {
        viewerDocument++;
        publishEligibility(false, 'viewer_navigation');
        admin.lock('viewer');
      });
      window.webContents.on('did-finish-load', () => {
        if (
          runtime === 'direct' &&
          window &&
          !window.isDestroyed() &&
          !window.isVisible()
        ) {
          window.show();
          setDirectBounds(display.bounds);
        }
        if (
          runtime === 'direct' &&
          window &&
          !window.isDestroyed() &&
          window.isVisible() &&
          !window.isFullScreen() &&
          boundsNear(window.getBounds(), display.bounds)
        )
          publishEligibility(true, 'ready');
        else if (
          runtime === 'dedicated' &&
          activeTargetId !== null &&
          verifyTarget(activeTargetId)
        )
          publishEligibility(true, 'ready');
      });
      window.webContents.on('will-attach-webview', (event) =>
        event.preventDefault(),
      );
      window.webContents.on('before-input-event', (event, input) => {
        if (
          input.type === 'keyDown' &&
          input.control &&
          input.alt &&
          input.key.toLowerCase() === 'd'
        ) {
          event.preventDefault();
          window?.webContents.send('viewer:admin-prompt');
        }
      });
      window.on('close', (event) => {
        if (admin.configured && !exiting) {
          event.preventDefault();
          window?.webContents.send('viewer:admin-prompt');
        }
      });
      window.on('hide', () => publishEligibility(false, 'viewer_hidden'));
      window.webContents.on('render-process-gone', (_event, details) => {
        publishEligibility(false, 'viewer_failed');
        failures++;
        if (sample) sample.rendererFailures = failures;
        admin.lock();
        logger.write('renderer-stopped', {
          reason: details.reason,
          exitCode: details.exitCode,
          count: failures,
        });
        if (lastRecovery && Date.now() - lastRecovery < 60000) {
          logger.write('renderer-recovery-limit');
          if (!tray) {
            exiting = true;
            void logger.flush().finally(() => app.exit(1));
          }
        } else {
          lastRecovery = Date.now();
          setTimeout(() => {
            if (window && !window.isDestroyed())
              void window.loadURL(rendererUrl).catch(() => {
                logger.write('renderer-reload-failed');
                if (!tray) app.exit(1);
              });
          }, 1000);
        }
      });

      const handle = (
        channel: string,
        argumentCount: number,
        callback: (...args: unknown[]) => unknown,
      ) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) => {
          if (
            !window ||
            event.sender !== window.webContents ||
            args.length !== argumentCount ||
            !acceptsInfoRequest(
              event.senderFrame?.url ?? '',
              event.senderFrame === window.webContents.mainFrame,
              0,
            )
          )
            throw new Error('IPC request rejected');
          return callback(...args);
        });
      };
      const requireAdmin = () => {
        if (
          !window ||
          !admin.authorized('viewer', window.webContents, viewerDocument)
        )
          throw new Error('Admin authorization required');
      };
      handle('foundation:info', 0, (): FoundationInfo => ({
        version: app.getVersion(),
        phase: 0,
        source: 'demo',
      }));
      handle('viewer:bootstrap', 0, (): ViewerBootstrap => ({
        ...status(),
        phase: 1,
        version: app.getVersion(),
        map,
        publishedConfigured: Boolean(api.origin),
        profile,
      }));
      let refreshing = false;
      const refreshPublished = async (): Promise<SnapshotState> => {
        if (!api.origin || refreshing) throw new Error('Refresh unavailable');
        refreshing = true;
        try {
          const token = await readViewerToken(directory, safeStorage);
          if (!token) throw new Error('Refresh unavailable');
          const next = await refreshPublishedSnapshot(
            directory,
            api.origin,
            token,
          );
          const changed =
            next.source !== map.source ||
            next.snapshot?.revision !== map.snapshot?.revision;
          map = next;
          sync = { state: 'online', lastSyncAt: new Date().toISOString() };
          if (changed && window && !window.isDestroyed()) {
            window.webContents.send('viewer:map-updated', next);
          }
          logger.write('published-map-loaded', {
            revision: map.snapshot?.revision,
          });
          return map;
        } catch {
          sync = {
            state: map.snapshot ? 'stale' : 'offline',
            lastSyncAt: sync?.lastSyncAt ?? null,
          };
          logger.write('published-map-refresh-failed');
          throw new Error('Refresh peta gagal; peta lama dipertahankan.');
        } finally {
          refreshing = false;
        }
      };
      handle('viewer:refresh-published', 0, refreshPublished);
      handle('viewer:issue-playback', 3, async (mapId, cameraId, requestId) => {
        const document = viewerDocument;
        const generation = eligibility.generation;
        if (
          !eligibility.eligible ||
          !window?.isVisible() ||
          !api.origin ||
          sync?.state !== 'online' ||
          map.source !== 'published' ||
          !map.snapshot ||
          !('mapId' in map.snapshot) ||
          map.snapshot.mapId !== mapId ||
          typeof cameraId !== 'string' ||
          typeof requestId !== 'string' ||
          !/^[a-f0-9-]{36}$/.test(requestId) ||
          playbackRequests.has(requestId) ||
          !map.snapshot.cameras.some(
            (camera) => camera.id === cameraId && camera.enabled,
          )
        )
          throw new Error('Playback unavailable');
        const controller = new AbortController();
        playbackRequests.set(requestId, controller);
        try {
          const token = await readViewerToken(directory, safeStorage);
          if (
            !token ||
            controller.signal.aborted ||
            !eligibility.eligible ||
            eligibility.generation !== generation ||
            viewerDocument !== document
          )
            throw new Error('Playback unavailable');
          const result = await issuePlaybackSession(
            api.origin,
            token,
            mapId,
            cameraId,
            controller.signal,
          );
          if (
            controller.signal.aborted ||
            !eligibility.eligible ||
            eligibility.generation !== generation ||
            viewerDocument !== document
          )
            throw new Error('Playback unavailable');
          return result;
        } finally {
          playbackRequests.delete(requestId);
        }
      });
      handle('viewer:cancel-playback', 1, (requestId) => {
        if (typeof requestId !== 'string')
          throw new Error('IPC request rejected');
        playbackRequests.get(requestId)?.abort();
      });
      window.webContents.on('destroyed', () => {
        for (const controller of playbackRequests.values()) controller.abort();
        playbackRequests.clear();
      });
      const stopSync = api.origin
        ? startPublishedSync(async () => {
            if (refreshing) return 'busy';
            try {
              await refreshPublished();
              return 'ok';
            } catch {
              return 'failed';
            }
          })
        : () => undefined;
      handle('viewer:status', 0, status);
      handle('viewer:frame', 1, (input) => {
        const value = frameSample(input);
        if (!value) throw new Error('Invalid frame sample');
        if (Date.now() - lastFrame < 1000) return;
        lastFrame = Date.now();
        fps = value.fps;
        if (value.painted && startupMs === null) {
          startupMs = Math.round(performance.now() - startedAt);
          logger.write('first-map-paint', { startupMs });
        }
      });
      handle('viewer:unlock', 1, async (pin) => {
        const accepted = await admin.unlock(
          pin,
          'viewer',
          window!.webContents,
          viewerDocument,
        );
        logger.write('admin-unlock', { accepted });
        return accepted;
      });
      handle('viewer:lock', 0, () => {
        admin.lock();
      });
      handle('viewer:diagnostics', 0, async (): Promise<Diagnostics> => {
        requireAdmin();
        const info = (await app.getGPUInfo('basic').catch(() => ({}))) as {
          gpuDevice?: {
            deviceString?: string;
            vendorId?: number;
            deviceId?: number;
          }[];
        };
        requireAdmin();
        return {
          ...status(),
          gpuFeatures: Object.fromEntries(
            Object.entries(app.getGPUFeatureStatus()),
          ),
          gpuDevices: (info.gpuDevice ?? []).map((g) => ({
            name: g.deviceString ?? 'GPU',
            vendorId: g.vendorId ?? 0,
            deviceId: g.deviceId ?? 0,
          })),
          update: 'disabled',
        };
      });
      handle('viewer:quit', 0, async () => {
        requireAdmin();
        exiting = true;
        logger.write('admin-exit');
        await logger.flush();
        app.quit();
      });

      const roleWindow = (role: Role) => {
        const existing = roleWindows[role];
        if (existing && !existing.isDestroyed()) return existing;
        const created = new BrowserWindow({
          width: 520,
          height: role === 'settings' ? 650 : 440,
          minWidth: 420,
          minHeight: 340,
          show: false,
          title:
            role === 'settings'
              ? 'SENKOM Display Settings'
              : 'SENKOM Display Recovery',
          backgroundColor: '#101c2b',
          webPreferences: {
            preload: join(__dirname, `${role}-preload.js`),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            webviewTag: false,
            devTools: false,
          },
        });
        roleWindows[role] = created;
        created.removeMenu();
        created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        created.webContents.on('will-navigate', (event) => {
          event.preventDefault();
          admin.lock(role);
        });
        created.webContents.on('will-attach-webview', (event) =>
          event.preventDefault(),
        );
        created.webContents.on('did-start-navigation', () => {
          documents[role]++;
          admin.lock(role);
        });
        created.webContents.on('render-process-gone', () => {
          failedRoles[role] = true;
          if (role === 'recovery' && runtime === 'dedicated')
            suspend('recovery_failed');
          documents[role]++;
          admin.lock(role);
          logger.write(`${role}-renderer-stopped`);
        });
        created.webContents.on('did-finish-load', () => {
          failedRoles[role] = false;
        });
        created.webContents.on('destroyed', () => {
          if (role === 'recovery' && runtime === 'dedicated')
            suspend('recovery_closed');
          documents[role]++;
          admin.lock(role);
        });
        created.on('closed', () => {
          if (role === 'recovery' && runtime === 'dedicated')
            suspend('recovery_closed');
          documents[role]++;
          admin.lock(role);
          if (roleWindows[role] === created) roleWindows[role] = null;
        });
        created.once('ready-to-show', () => created.show());
        void created
          .loadURL(role === 'settings' ? settingsUrl : recoveryUrl)
          .catch(() => {
            logger.write(`${role}-load-failed`);
          });
        return created;
      };
      const showRole = (role: Role) => {
        const current = roleWindows[role];
        if (current && !current.isDestroyed()) {
          if (failedRoles[role]) {
            failedRoles[role] = false;
            void current
              .loadURL(role === 'settings' ? settingsUrl : recoveryUrl)
              .catch(() => logger.write(`${role}-load-failed`));
          }
          if (current.isMinimized()) current.restore();
          current.show();
          current.focus();
          return;
        }
        roleWindow(role);
      };
      const recoveryReady = () =>
        Boolean(
          admin.configured &&
          tray &&
          !tray.isDestroyed() &&
          roleWindows.recovery &&
          !roleWindows.recovery.isDestroyed() &&
          !failedRoles.recovery &&
          roleWindows.recovery.webContents.getURL() === recoveryUrl &&
          roleWindows.settings &&
          !roleWindows.settings.isDestroyed() &&
          !failedRoles.settings,
        );
      const waitForWindow = async (check: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          if (check()) return;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        throw new Error('TRANSITION_FAILED');
      };
      const verifyTarget = (id: number) => {
        const current = currentDisplays();
        const target = current?.displays.find((item) => item.id === id);
        if (
          !current ||
          current.primaryId === id ||
          !target ||
          !window ||
          window.isDestroyed() ||
          !window.isVisible() ||
          !window.isFullScreen() ||
          !recoveryReady()
        )
          return false;
        const bounds = window.getBounds();
        return (
          screen.getDisplayMatching(bounds).id === id &&
          JSON.stringify(bounds) === JSON.stringify(target.bounds)
        );
      };
      const suspend = (reason: string) => {
        const epoch = ++transitionEpoch;
        runtime = 'recovering';
        runtimeReason = reason;
        publishEligibility(false, reason);
        activeTargetId = null;
        if (tray && !tray.isDestroyed())
          queueMicrotask(() => showRole('recovery'));
        else {
          exiting = true;
          void logger.flush().finally(() => app.exit(1));
        }
        void (async () => {
          try {
            if (window && !window.isDestroyed()) {
              window.setOpacity(0);
              if (window.isFullScreen()) {
                const left = once(window, 'leave-full-screen', {
                  signal: AbortSignal.timeout(5000),
                });
                window.setFullScreen(false);
                await left;
              }
              await waitForWindow(
                () => !window || window.isDestroyed() || !window.isFullScreen(),
              );
              await new Promise((resolve) => setTimeout(resolve, 300));
              if (epoch !== transitionEpoch) return;
              window.hide();
              await waitForWindow(
                () => !window || window.isDestroyed() || !window.isVisible(),
              );
              if (window && !window.isDestroyed()) window.setOpacity(1);
            }
            if (epoch !== transitionEpoch) return;
            runtime = 'suspended';
            logger.write('display-suspended', { reason });
          } catch {
            logger.write('display-recovery-timeout');
            exiting = true;
            void logger.flush().finally(() => app.exit(1));
          }
        })();
      };
      const trustedRole = (
        role: Role,
        event: Electron.IpcMainInvokeEvent,
        count: number,
        expected: number,
      ) => {
        const current = roleWindows[role];
        if (
          !current ||
          current.isDestroyed() ||
          event.sender !== current.webContents ||
          !acceptsRoleRequest(
            role,
            event.senderFrame?.url ?? '',
            event.senderFrame === current.webContents.mainFrame,
            count,
            expected,
          )
        )
          throw new Error('IPC_REJECTED');
        return { owner: current.webContents, document: documents[role] };
      };
      const requireRole = (
        role: Role,
        owner: Electron.WebContents,
        document: number,
      ) => {
        if (
          owner.isDestroyed() ||
          roleWindows[role]?.webContents !== owner ||
          documents[role] !== document ||
          !admin.authorized(role, owner, document)
        )
          throw new Error('AUTH_REQUIRED');
      };
      const roleHandle = (
        role: Role,
        channel: string,
        count: number,
        callback: (
          owner: Electron.WebContents,
          document: number,
          ...args: unknown[]
        ) => unknown,
      ) => {
        ipcMain.handle(channel, async (event, ...args: unknown[]) => {
          const { owner, document } = trustedRole(
            role,
            event,
            args.length,
            count,
          );
          return callback(owner, document, ...args);
        });
      };
      const snapshot = () => {
        const value = currentDisplays();
        if (!value) throw new Error('CONFIG_UNAVAILABLE');
        return value;
      };
      const readSettings = async () => {
        const state = await configState(directory);
        const current = snapshot();
        const intent = deploymentIntent(state.read);
        return {
          status: state.read.status,
          desired:
            state.read.status === 'valid' ? state.read.config : undefined,
          revision: state.revision,
          displays: current.displays.map((d) => ({
            id: d.id,
            label: d.label,
            bounds: d.bounds,
            scaleFactor: d.scaleFactor,
            rotation: d.rotation,
            primary: d.id === current.primaryId,
          })),
          displayRevision: current.revision,
          targetStatus:
            intent.mode === 'dedicated'
              ? resolveDedicatedTarget(
                  intent.config,
                  current.displays,
                  current.primaryId,
                ).status
              : intent.mode,
          activeMode:
            runtime === 'direct' || runtime === 'dedicated'
              ? runtime
              : 'suspended',
          activeTargetStatus:
            activeTargetId === null
              ? 'none'
              : current.displays.some((item) => item.id === activeTargetId)
                ? 'present'
                : 'missing',
          transitionState: runtime,
          recoveryReady: recoveryReady(),
          eligibilityGeneration: eligibility.generation,
          runtimeMode:
            runtime === 'direct' || runtime === 'dedicated'
              ? runtime
              : 'suspended',
        };
      };
      let transitionDone: Promise<void> = Promise.resolve();
      let writeQueue: Promise<void> = Promise.resolve();
      let waitingWrites = 0;
      const serialize = <T>(task: () => Promise<T>): Promise<T> => {
        if (waitingWrites >= 8) throw new Error('CONFIG_UNAVAILABLE');
        waitingWrites++;
        const result = writeQueue.then(async () => {
          await transitionDone;
          return task();
        });
        writeQueue = result.then(
          () => {
            waitingWrites--;
          },
          () => {
            waitingWrites--;
          },
        );
        return result;
      };
      const persist = async (config: DisplayConfig) => {
        const result = await writeDisplayConfig(directory, config);
        const observed = await configState(directory);
        if (
          result.status !== 'saved' ||
          observed.read.status !== 'valid' ||
          JSON.stringify(observed.read.config) !== JSON.stringify(config) ||
          !observed.revision
        )
          throw new Error('WRITE_UNCERTAIN');
        return {
          status: 'saved' as const,
          revision: observed.revision,
          readback: observed.read.config,
        };
      };
      for (const role of ['settings', 'recovery'] as const) {
        roleHandle(role, `${role}:unlock`, 1, async (owner, document, pin) => {
          const accepted = await admin.unlock(pin, role, owner, document);
          if (
            !accepted ||
            owner.isDestroyed() ||
            roleWindows[role]?.webContents !== owner ||
            documents[role] !== document
          ) {
            return false;
          }
          logger.write(`${role}-unlock`, { accepted: true });
          return true;
        });
        roleHandle(role, `${role}:lock`, 0, () => {
          admin.lock(role);
          return { status: 'locked' };
        });
      }
      roleHandle('settings', 'settings:read', 0, async (owner, document) => {
        requireRole('settings', owner, document);
        const result = await readSettings();
        requireRole('settings', owner, document);
        return result;
      });
      roleHandle(
        'settings',
        'settings:apply',
        1,
        async (owner, document, input) => {
          requireRole('settings', owner, document);
          const before = await configState(directory);
          requireRole('settings', owner, document);
          if (before.read.status !== 'valid' || !before.revision)
            throw new Error('CONFIG_UNAVAILABLE');
          const desiredConfig = before.read.config;
          const dedicated = desiredConfig.mode === 'dedicated';
          if (
            !exact(
              input,
              dedicated
                ? ['expectedRevision', 'displayRevision', 'selectedDisplayId']
                : ['expectedRevision'],
            ) ||
            !revisionInput(input.expectedRevision) ||
            (dedicated &&
              (!revisionInput(input.displayRevision) ||
                !Number.isSafeInteger(input.selectedDisplayId)))
          )
            throw new Error('INVALID_INPUT');
          if (input.expectedRevision !== before.revision)
            throw new Error('STALE_CONFIGURATION');
          const selectedId = dedicated
            ? (input.selectedDisplayId as number)
            : null;
          const preflight = () => {
            const current = currentDisplays();
            if (!current) throw new Error('STALE_DISPLAY');
            if (dedicated) {
              if (current.revision !== input.displayRevision)
                throw new Error('STALE_DISPLAY');
              const selection = recordCurrentSessionSelection(
                selectedId!,
                current.displays,
                current.primaryId,
              );
              if (
                !selection ||
                !matchesSavedTarget(desiredConfig, selection) ||
                resolveDedicatedTarget(
                  desiredConfig,
                  current.displays,
                  current.primaryId,
                  selection,
                ).status !== 'current_session_candidate'
              )
                throw new Error('STALE_DISPLAY');
            }
            return current;
          };
          preflight();
          if (runtime === 'placing' || runtime === 'recovering')
            throw new Error('TRANSITION_STALE');
          if (dedicated) {
            if (!tray || tray.isDestroyed() || !admin.configured)
              throw new Error('RECOVERY_UNAVAILABLE');
            showRole('recovery');
            await waitForWindow(recoveryReady).catch(() => {
              throw new Error('RECOVERY_UNAVAILABLE');
            });
            requireRole('settings', owner, document);
          }
          const epoch = transitionEpoch;
          const choice = await dialog.showMessageBox(roleWindows.settings!, {
            type: 'warning',
            title: 'Terapkan konfigurasi display',
            message: dedicated
              ? 'Terapkan Dedicated pada display terpilih?'
              : 'Terapkan Direct?',
            detail: `Aktif: ${runtime}. Diinginkan: ${desiredConfig.mode}.`,
            buttons: ['Batal', 'Terapkan'],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
          });
          requireRole('settings', owner, document);
          if (choice.response !== 1) throw new Error('CANCELLED');
          if (epoch !== transitionEpoch) throw new Error('TRANSITION_STALE');
          await writeQueue;
          requireRole('settings', owner, document);
          if (epoch !== transitionEpoch) throw new Error('TRANSITION_STALE');
          if ((await configState(directory)).revision !== before.revision)
            throw new Error('STALE_CONFIGURATION');
          requireRole('settings', owner, document);
          const current = preflight();
          const activeEpoch = ++transitionEpoch;
          runtime = 'placing';
          runtimeReason = 'placing';
          publishEligibility(false, 'placing');
          const check = () => {
            requireRole('settings', owner, document);
            if (transitionEpoch !== activeEpoch || exiting)
              throw new Error('TRANSITION_STALE');
            const next = currentDisplays();
            if (!next || next.revision !== current.revision)
              throw new Error('STALE_DISPLAY');
          };
          const transition = (async () => {
            try {
              if (!window || window.isDestroyed())
                throw new Error('TRANSITION_FAILED');
              window.hide();
              if (window.isFullScreen()) {
                logger.write('display-transition-step', {
                  step: 'leave_fullscreen',
                });
                const left = once(window, 'leave-full-screen', {
                  signal: AbortSignal.timeout(5000),
                });
                window.setFullScreen(false);
                await left;
                await waitForWindow(
                  () =>
                    !!window && !window.isDestroyed() && !window.isFullScreen(),
                );
                await new Promise((resolve) => setTimeout(resolve, 300));
                check();
              }
              if (dedicated) {
                const target = current.displays.find(
                  (item) => item.id === selectedId,
                );
                if (!target) throw new Error('STALE_DISPLAY');
                window.setBounds(target.bounds);
                logger.write('display-transition-step', {
                  step: 'target_bounds',
                });
                await waitForWindow(
                  () =>
                    !!window &&
                    !window.isDestroyed() &&
                    screen.getDisplayMatching(window.getBounds()).id ===
                      selectedId,
                );
                check();
                window.setOpacity(0);
                window.show();
                window.setBounds(target.bounds);
                await waitForWindow(
                  () =>
                    !!window &&
                    !window.isDestroyed() &&
                    screen.getDisplayMatching(window.getBounds()).id ===
                      selectedId,
                );
                window.setResizable(true);
                const entered = once(window, 'enter-full-screen', {
                  signal: AbortSignal.timeout(5000),
                });
                window.setFullScreen(true);
                await entered;
                logger.write('display-transition-step', {
                  step: 'enter_fullscreen',
                });
                await waitForWindow(() => verifyTarget(selectedId!));
                check();
                window.setOpacity(1);
                activeTargetId = selectedId;
                runtime = 'dedicated';
              } else {
                const planned = detect();
                window.setMovable(true);
                window.setResizable(true);
                window.setOpacity(0);
                window.show();
                setDirectBounds(planned.bounds);
                logger.write('display-transition-step', {
                  step: 'direct_bounds',
                });
                await waitForWindow(
                  () =>
                    !!window &&
                    !window.isDestroyed() &&
                    window.isVisible() &&
                    !window.isFullScreen() &&
                    boundsNear(window.getBounds(), planned.bounds),
                );
                check();
                window.setMovable(false);
                if (!boundsNear(window.getBounds(), planned.bounds))
                  throw new Error('TRANSITION_FAILED');
                window.setOpacity(1);
                display = planned;
                activeTargetId = null;
                runtime = 'direct';
              }
              runtimeReason = 'ready';
              publishEligibility(true, 'ready');
              logger.write('display-applied', { mode: runtime });
              return {
                status: 'applied' as const,
                activeMode: runtime,
                generation: eligibility.generation,
              };
            } catch (error) {
              if (window && !window.isDestroyed())
                logger.write('display-transition-failed', {
                  fullscreen: window.isFullScreen(),
                  visible: window.isVisible(),
                  resizable: window.isResizable(),
                  maximized: window.isMaximized(),
                  minimized: window.isMinimized(),
                  plannedBounds: detect().bounds,
                  contentBounds: window.getContentBounds(),
                  bounds: window.getBounds(),
                  matchedId: screen.getDisplayMatching(window.getBounds()).id,
                  targetId: selectedId,
                  recoveryReady: recoveryReady(),
                });
              suspend('transition_failed');
              await logger.flush();
              throw error;
            }
          })();
          transitionDone = transition.then(
            () => undefined,
            () => undefined,
          );
          return transition;
        },
      );
      roleHandle('settings', 'settings:save', 1, (owner, document, input) => {
        requireRole('settings', owner, document);
        const request = saveRequest(input);
        if (!request) throw new Error('INVALID_INPUT');
        return serialize(async () => {
          requireRole('settings', owner, document);
          const before = await configState(directory);
          requireRole('settings', owner, document);
          if (!before.revision) throw new Error('CONFIG_UNAVAILABLE');
          if (before.read.status !== 'absent' && before.read.status !== 'valid')
            throw new Error('CONFIG_UNAVAILABLE');
          if (before.revision !== request.expectedRevision)
            throw new Error('STALE_CONFIGURATION');
          let config = request.config;
          if (config.mode === 'dedicated') {
            const current = snapshot();
            if (current.revision !== request.displayRevision)
              throw new Error('STALE_DISPLAY');
            const selection = recordCurrentSessionSelection(
              request.selectedDisplayId!,
              current.displays,
              current.primaryId,
            );
            if (!selection) throw new Error('STALE_DISPLAY');
            config = {
              version: 1,
              mode: 'dedicated',
              selectedByOperator: true,
              target: selection.target,
            };
            if (
              resolveDedicatedTarget(
                config,
                current.displays,
                current.primaryId,
                selection,
              ).status !== 'current_session_candidate'
            )
              throw new Error('STALE_DISPLAY');
          }
          requireRole('settings', owner, document);
          if ((await configState(directory)).revision !== before.revision)
            throw new Error('STALE_CONFIGURATION');
          requireRole('settings', owner, document);
          const result = await persist(config);
          requireRole('settings', owner, document);
          return result;
        });
      });
      roleHandle('recovery', 'recovery:status', 0, async (owner, document) => {
        requireRole('recovery', owner, document);
        const state = await configState(directory);
        const intent = deploymentIntent(state.read);
        const current = currentDisplays();
        requireRole('recovery', owner, document);
        return {
          status: state.read.status,
          revision: state.revision,
          activeMode:
            runtime === 'direct' || runtime === 'dedicated'
              ? runtime
              : 'suspended',
          reason: runtimeReason,
          recoveryReady: recoveryReady(),
          nextAction: runtime === 'suspended' ? 'open_settings_apply' : 'none',
          targetStatus:
            intent.mode === 'dedicated'
              ? current
                ? resolveDedicatedTarget(
                    intent.config,
                    current.displays,
                    current.primaryId,
                  ).status
                : 'invalid_snapshot'
              : intent.mode,
        };
      });
      roleHandle('recovery', 'recovery:open-settings', 0, (owner, document) => {
        requireRole('recovery', owner, document);
        showRole('settings');
        return { status: 'opened' };
      });
      roleHandle(
        'recovery',
        'recovery:restore-direct',
        1,
        (owner, document, input) => {
          requireRole('recovery', owner, document);
          if (
            !exact(input, ['expectedRevision']) ||
            !revisionInput(input.expectedRevision)
          )
            throw new Error('INVALID_INPUT');
          const expectedRevision = input.expectedRevision;
          return serialize(async () => {
            requireRole('recovery', owner, document);
            const before = await configState(directory);
            requireRole('recovery', owner, document);
            if (!before.revision) throw new Error('CONFIG_UNAVAILABLE');
            if (before.revision !== expectedRevision)
              throw new Error('STALE_CONFIGURATION');
            if (
              before.read.status === 'valid' &&
              before.read.config.mode === 'direct'
            )
              return { status: 'already_direct', revision: before.revision };
            const current = roleWindows.recovery;
            if (!current || current.isDestroyed())
              throw new Error('AUTH_REQUIRED');
            const choice = await dialog.showMessageBox(current, {
              type: 'warning',
              title: 'Simpan konfigurasi Direct',
              message: 'Ganti konfigurasi tersimpan menjadi Direct?',
              detail:
                'Tampilan aktif tidak dipindah. Konfigurasi lama akan diganti.',
              buttons: ['Batal', 'Simpan Direct'],
              defaultId: 0,
              cancelId: 0,
              noLink: true,
            });
            requireRole('recovery', owner, document);
            if (choice.response !== 1) throw new Error('CANCELLED');
            if ((await configState(directory)).revision !== before.revision)
              throw new Error('STALE_CONFIGURATION');
            requireRole('recovery', owner, document);
            const result = await persist({ version: 1, mode: 'direct' });
            requireRole('recovery', owner, document);
            return { status: result.status, revision: result.revision };
          });
        },
      );

      try {
        const icon = await app.getFileIcon(process.execPath, { size: 'small' });
        if (icon.isEmpty()) throw new Error('Tray icon unavailable');
        tray = new Tray(icon);
        tray.setToolTip('SENKOM Display');
        tray.setContextMenu(
          Menu.buildFromTemplate([
            { label: 'Display Settings', click: () => showRole('settings') },
            { label: 'Display Recovery', click: () => showRole('recovery') },
          ]),
        );
        logger.write('display-tray-ready');
      } catch {
        tray?.destroy();
        tray = null;
        logger.write('display-tray-unavailable');
      }

      if (runtime !== 'direct') {
        if (tray && !tray.isDestroyed()) showRole('recovery');
        else {
          exiting = true;
          void logger.flush().finally(() => app.exit(1));
        }
      }

      const reflow = () => {
        if (runtime === 'dedicated' || runtime === 'placing')
          suspend('topology_changed');
        clearTimeout(reflowTimer);
        reflowTimer = setTimeout(() => {
          try {
            display = detect();
            if (runtime === 'direct' && window && !window.isDestroyed()) {
              if (window.isMinimized()) window.restore();
              setDirectBounds(display.bounds);
            }
            logger.write('display-changed', { display });
          } catch {
            logger.write('display-detection-failed');
          }
        }, 300);
      };
      screen.on('display-added', reflow);
      screen.on('display-removed', reflow);
      screen.on('display-metrics-changed', reflow);
      const measure = () => {
        const metrics = app.getAppMetrics();
        const memory = process.getSystemMemoryInfo();
        sample = {
          sampledAt: new Date().toISOString(),
          appCpuPercent: metrics.reduce(
            (sum, p) => sum + p.cpu.percentCPUUsage,
            0,
          ),
          appWorkingSetMiB:
            metrics.reduce((sum, p) => sum + p.memory.workingSetSize, 0) / 1024,
          systemFreeMiB: memory.free / 1024,
          systemTotalMiB: memory.total / 1024,
          rafFps: Date.now() - lastFrame < 10000 ? fps : null,
          startupMs,
          rendererFailures: failures,
        };
      };
      measure();
      const metricsTimer = setInterval(measure, 5000);
      const logTimer = setInterval(
        () => logger.write('performance-sample', { sample }),
        30000,
      );
      logger.write('desktop-start', {
        display,
        adminConfigured: admin.configured,
        phase: 1,
      });
      window.once('ready-to-show', () => {
        if (runtime === 'direct' && window && !window.isDestroyed()) {
          window.show();
          setDirectBounds(display.bounds);
          if (window.isVisible()) publishEligibility(true, 'ready');
        }
      });
      window.on('closed', () => {
        stopSync();
        window = null;
        admin.lock();
        clearTimeout(reflowTimer);
        clearInterval(metricsTimer);
        clearInterval(logTimer);
        screen.removeListener('display-added', reflow);
        screen.removeListener('display-removed', reflow);
        screen.removeListener('display-metrics-changed', reflow);
      });
      await window.loadURL(rendererUrl);
    })
    .catch(() => {
      logger.write('startup-failed');
      void logger.flush().finally(() => app.exit(1));
    });
  app.on('window-all-closed', () => app.quit());
}
