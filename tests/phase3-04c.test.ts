import { expect, it, vi } from 'vitest';
import { retryDelay } from '../apps/desktop/src/CameraPlayer';
import { issuePlaybackSession } from '../apps/desktop/electron/playback-session';

const origin = 'https://viewer.example.test';
const token = 'a'.repeat(64);
const target =
  origin + '/api/v1/viewer/maps/map-1/cameras/camera-a/playback-sessions';
const issue = (fetcher: typeof fetch) =>
  issuePlaybackSession(
    origin,
    token,
    'map-1',
    'camera-a',
    new AbortController().signal,
    fetcher,
  );
const response = (status: number) => {
  const result = new Response(null, { status });
  Object.defineProperty(result, 'url', { value: target });
  return result;
};

it('bounds consecutive retry delays without jitter or an immediate loop', () => {
  expect([0, 1, 2, 3, 4, 5].map(retryDelay)).toEqual([
    1000,
    2000,
    4000,
    8000,
    null,
    null,
  ]);
});

it.each([429, 500, 502, 503, 504])(
  'marks Laravel HTTP %i transient without response details',
  async (status) => {
    await expect(
      issue(vi.fn(async () => response(status)) as unknown as typeof fetch),
    ).rejects.toThrow('Playback temporarily unavailable');
  },
);

it.each([400, 401, 403, 404, 422])(
  'does not retry Laravel HTTP %i',
  async (status) => {
    await expect(
      issue(vi.fn(async () => response(status)) as unknown as typeof fetch),
    ).rejects.toThrow(
      status === 404 ? 'Playback unavailable' : 'Playback request failed',
    );
  },
);

it('marks network failure transient but cancellation terminal', async () => {
  await expect(
    issue(
      vi.fn(async () => {
        throw new TypeError('private network detail');
      }) as unknown as typeof fetch,
    ),
  ).rejects.toThrow('Playback temporarily unavailable');
  await expect(
    issue(
      vi.fn(async () => {
        throw new DOMException('request timed out', 'TimeoutError');
      }) as unknown as typeof fetch,
    ),
  ).rejects.toThrow('Playback temporarily unavailable');
  const controller = new AbortController();
  controller.abort();
  await expect(
    issuePlaybackSession(
      origin,
      token,
      'map-1',
      'camera-a',
      controller.signal,
      vi.fn(async () => {
        throw new TypeError('cancelled');
      }) as unknown as typeof fetch,
    ),
  ).rejects.toThrow('Playback request failed');
});

it('does not retry a malformed session URL TypeError', async () => {
  const malformed = new Response(
    JSON.stringify({ data: { endpoint: 'not a URL' } }),
    { status: 200 },
  );
  Object.defineProperty(malformed, 'url', { value: target });
  await expect(
    issue(vi.fn(async () => malformed) as unknown as typeof fetch),
  ).rejects.toThrow('Playback request failed');
});
