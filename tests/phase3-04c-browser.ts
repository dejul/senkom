import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Camera } from '@senkom/shared-types';
import type { ViewerBridge } from '@senkom/shared-types/viewer';
import { CameraCarousel } from '../apps/desktop/src/CameraCarousel';

const cameras = [
  { id: 'camera-a', code: 'A', enabled: true },
  { id: 'camera-b', code: 'B', enabled: true },
] as Camera[];
const calls = {
  a: 0,
  b: 0,
  posts: 0,
  postsA: 0,
  deletes: 0,
  cancelled: 0,
  authorizations: [] as string[],
};
const peers: FakePeer[] = [];
let activePosts = 0;
let maximumPosts = 0;
let failRemainingA = 2;
let terminalA = false;
let deferA = false;
let resolveA:
  | ((value: {
      endpoint: string;
      authUsername: string;
      accessToken: string;
    }) => void)
  | undefined;
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (!String(input).startsWith('http://127.0.0.1:8889/'))
    return originalFetch(input, init);
  if (init?.method === 'DELETE') {
    calls.deletes++;
    return new Response(null, { status: 200 });
  }
  calls.posts++;
  calls.authorizations.push(
    atob(String(new Headers(init?.headers).get('Authorization')).slice(6)),
  );
  if (String(input).includes('/lab/whep')) calls.postsA++;
  maximumPosts = Math.max(maximumPosts, ++activePosts);
  await Promise.resolve();
  activePosts--;
  return new Response('v=0', {
    status: 201,
    headers: { Location: '/lab/whep/session' },
  });
};

class FakePeer {
  connectionState = 'connected';
  iceGatheringState = 'complete';
  localDescription = { sdp: 'v=0' };
  ontrack?: (event: { streams: MediaStream[] }) => void;
  onconnectionstatechange?: () => void;
  constructor() {
    peers.push(this);
  }
  addTransceiver() {}
  createOffer() {
    return Promise.resolve({ type: 'offer' });
  }
  setLocalDescription() {
    return Promise.resolve();
  }
  setRemoteDescription() {
    this.ontrack?.({ streams: [new MediaStream()] });
    return Promise.resolve();
  }
  getReceivers() {
    return [];
  }
  close() {}
}
Object.assign(window, { RTCPeerConnection: FakePeer });
HTMLMediaElement.prototype.play = function () {
  queueMicrotask(() => this.dispatchEvent(new Event('playing')));
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = () => undefined;

const bridge = {
  async issuePlayback(_mapId: string, cameraId: string) {
    if (cameraId === 'camera-a') {
      calls.a++;
      if (terminalA) throw new Error('Playback unavailable');
      if (failRemainingA-- > 0)
        throw new Error('Playback temporarily unavailable');
    } else calls.b++;
    const session = {
      endpoint:
        'http://127.0.0.1:8889/' +
        (cameraId === 'camera-a' ? 'lab' : 'lab-b') +
        '/whep',
      authUsername: 'senkom-viewer',
      accessToken: `synthetic-${cameraId}-${cameraId === 'camera-a' ? calls.a : calls.b}`,
    };
    if (cameraId === 'camera-a' && deferA)
      return new Promise<typeof session>((resolve) => {
        resolveA = resolve;
      });
    return session;
  },
  async cancelPlayback() {
    calls.cancelled++;
  },
} as unknown as ViewerBridge;
Object.assign(window, { senkomViewer: bridge });

const root = createRoot(document.getElementById('root')!);
let playback = true;
let slots = 2;
function render() {
  root.render(
    createElement(CameraCarousel, {
      cameras,
      profile: {
        rows: { header: 1, map: 1, cctv: 1, status: 1 },
        bezelSafeDip: 0,
        carouselSlots: slots,
        carouselIntervalMs: 100_000,
      },
      mapId: 'map-1',
      playback,
    }),
  );
}
render();
Object.assign(window, {
  retryProbe: {
    calls,
    get maximumPosts() {
      return maximumPosts;
    },
    failA() {
      const peer = [...peers]
        .reverse()
        .find((item) => item.connectionState === 'connected');
      if (peer) {
        peer.connectionState = 'failed';
        peer.onconnectionstatechange?.();
      }
    },
    disableA() {
      cameras[0]!.enabled = false;
      render();
    },
    enableA() {
      cameras[0]!.enabled = true;
      render();
    },
    setFailures(count: number) {
      failRemainingA = count;
      terminalA = false;
    },
    setTerminal() {
      terminalA = true;
    },
    online() {
      playback = true;
      render();
    },
    oneSlot() {
      slots = 1;
      render();
    },
    deferA() {
      deferA = true;
    },
    resolveA() {
      resolveA?.({
        endpoint: 'http://127.0.0.1:8889/lab/whep',
        authUsername: 'senkom-viewer',
        accessToken: 'synthetic',
      });
      resolveA = undefined;
    },
    offline() {
      playback = false;
      render();
    },
  },
});
