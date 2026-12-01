import { useEffect, useRef, useState } from 'react';
import type { ViewerBridge } from '@senkom/shared-types/viewer';
import { readBoundedText } from './bounded-response';

// ponytail: Four consecutive retries at 1, 2, 4, 8 seconds; add jitter only if synchronized recovery overloads gateway.
export function retryDelay(failures: number): number | null {
  return failures < 4 ? Math.min(1_000 * 2 ** failures, 8_000) : null;
}

class TransientPlaybackError extends Error {}

export function CameraPlayer({
  bridge,
  mapId,
  cameraId,
}: {
  bridge: ViewerBridge;
  mapId: string;
  cameraId: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const retries = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<
    'loading' | 'retrying' | 'playing' | 'unavailable' | 'error'
  >('loading');

  useEffect(() => {
    retries.current = 0;
  }, [mapId, cameraId]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let stopped = false;
    let failed = false;
    let peer: RTCPeerConnection | undefined;
    let resource: string | undefined;
    let authorization: string | undefined;
    const startupTimer = setTimeout(() => fail(true), 30_000);
    const requestId = crypto.randomUUID();
    const abort = new AbortController();
    let responseSignal: AbortSignal | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let cleanupPromise: Promise<void> | undefined;
    const cleanup = () => {
      if (cleanupPromise) return cleanupPromise;
      clearTimeout(startupTimer);
      clearTimeout(retryTimer);
      abort.abort();
      const closingPeer = peer;
      peer = undefined;
      closingPeer?.getReceivers().forEach((receiver) => receiver.track?.stop());
      const stream = element.srcObject;
      if (stream instanceof MediaStream)
        stream.getTracks().forEach((track) => track.stop());
      element.pause();
      element.srcObject = null;
      cleanupPromise = (async () => {
        await bridge.cancelPlayback(requestId).catch(() => undefined);
        if (resource && authorization)
          await fetch(resource, {
            method: 'DELETE',
            redirect: 'error',
            signal: AbortSignal.timeout(5_000),
            headers: { Authorization: authorization },
          }).catch(() => undefined);
        closingPeer?.close();
      })();
      return cleanupPromise;
    };
    const fail = (retryable = false, unavailable = false) => {
      if (!stopped && !failed) {
        failed = true;
        const delay = retryable ? retryDelay(retries.current) : null;
        if (delay !== null) setState('retrying');
        void cleanup().then(() => {
          if (stopped) return;
          if (delay === null) setState(unavailable ? 'unavailable' : 'error');
          else {
            retries.current++;
            retryTimer = setTimeout(
              () => setAttempt((value) => value + 1),
              delay,
            );
          }
        });
      }
    };
    const mediaError = () => fail();
    const playing = () => {
      if (!stopped && !failed) {
        clearTimeout(startupTimer);
        retries.current = 0;
        setState('playing');
      }
    };
    element.addEventListener('error', mediaError);
    element.addEventListener('playing', playing);
    setState('loading');
    void (async () => {
      try {
        const session = await bridge.issuePlayback(mapId, cameraId, requestId);
        if (stopped || failed) return;
        authorization = `Basic ${btoa(`${session.authUsername}:${session.accessToken}`)}`;
        peer = new RTCPeerConnection();
        peer.addTransceiver('video', { direction: 'recvonly' });
        peer.ontrack = (event) => {
          if (stopped || failed) return;
          element.srcObject =
            event.streams[0] || new MediaStream([event.track]);
          void element.play().catch(() => fail());
        };
        peer.onconnectionstatechange = () => {
          if (peer?.connectionState === 'failed') fail(true);
        };
        await peer.setLocalDescription(await peer.createOffer());
        if (peer.iceGatheringState !== 'complete')
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => {
              release();
              reject(new TransientPlaybackError());
            }, 10_000);
            const release = () => {
              clearTimeout(timer);
              peer?.removeEventListener('icegatheringstatechange', finish);
              abort.signal.removeEventListener('abort', finish);
            };
            const finish = () => {
              if (
                peer?.iceGatheringState !== 'complete' &&
                !abort.signal.aborted
              )
                return;
              release();
              if (abort.signal.aborted) reject(new Error());
              else resolve();
            };
            peer?.addEventListener('icegatheringstatechange', finish);
            abort.signal.addEventListener('abort', finish, { once: true });
          });
        if (stopped || failed) return;
        const signal = AbortSignal.any([
          abort.signal,
          AbortSignal.timeout(15_000),
        ]);
        responseSignal = signal;
        let response: Response;
        try {
          response = await fetch(session.endpoint, {
            method: 'POST',
            redirect: 'error',
            signal,
            headers: {
              Authorization: authorization,
              'Content-Type': 'application/sdp',
            },
            body: peer.localDescription!.sdp,
          });
        } catch (error) {
          if (
            !abort.signal.aborted &&
            (error instanceof TypeError ||
              (error instanceof DOMException && error.name === 'TimeoutError'))
          )
            throw new TransientPlaybackError();
          throw error;
        }
        if (response.status === 429 || response.status >= 500)
          throw new TransientPlaybackError();
        if (!response.ok || response.redirected) throw new Error();
        const location = response.headers.get('Location');
        if (location) {
          const url = new URL(location, session.endpoint);
          if (url.origin !== new URL(session.endpoint).origin)
            throw new Error();
          resource = url.href;
        }
        if (stopped || failed) {
          if (resource && authorization)
            void fetch(resource, {
              method: 'DELETE',
              redirect: 'error',
              signal: AbortSignal.timeout(5_000),
              headers: { Authorization: authorization },
            }).catch(() => undefined);
          return;
        }
        const answer = await readBoundedText(response, 32_768, signal);
        if (stopped || failed) throw new Error();
        await peer.setRemoteDescription({ type: 'answer', sdp: answer });
      } catch (error) {
        if (stopped || failed) return;
        const message = error instanceof Error ? error.message : '';
        fail(
          error instanceof TransientPlaybackError ||
            message.endsWith('Playback temporarily unavailable') ||
            (responseSignal?.aborted === true && !abort.signal.aborted),
          message.endsWith('Playback unavailable'),
        );
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      element.removeEventListener('error', mediaError);
      element.removeEventListener('playing', playing);
      void cleanup();
    };
  }, [bridge, mapId, cameraId, attempt]);

  return (
    <div className="camera-player" data-camera-id={cameraId}>
      <video
        ref={video}
        muted
        autoPlay
        playsInline
        aria-label="CCTV langsung"
      />
      <span role="status">
        {state === 'loading'
          ? 'Menghubungkan CCTV...'
          : state === 'retrying'
            ? 'Playback CCTV gagal; mencoba ulang...'
            : state === 'playing'
              ? 'LANGSUNG / TANPA SUARA'
              : state === 'unavailable'
                ? 'Sumber CCTV tidak tersedia'
                : 'Playback CCTV gagal'}
      </span>
    </div>
  );
}
