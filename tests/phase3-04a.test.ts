import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { Camera } from '@senkom/shared-types';
import { CameraCarousel } from '../apps/desktop/src/CameraCarousel';

const cameras = [
  { id: 'camera-a', code: 'A', enabled: true },
  { id: 'camera-b', code: 'B', enabled: true },
] as Camera[];
const profile = {
  rows: { header: 1, map: 1, cctv: 1, status: 1 },
  bezelSafeDip: 0,
  carouselIntervalMs: 1000,
  carouselSlots: 2,
};

afterEach(() => vi.unstubAllGlobals());

it('mounts player only for visible enabled camera while page is active', () => {
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('window', { senkomViewer: {} });
  const render = (playback: boolean) =>
    renderToStaticMarkup(
      createElement(CameraCarousel, {
        cameras,
        profile,
        mapId: 'map-1',
        playback,
      }),
    );

  expect(render(true)).toContain('data-camera-id="camera-a"');
  expect(render(true)).not.toContain('data-camera-id="camera-b"');
  expect(render(true)).toContain('<video');
  expect(render(false)).not.toContain('<video');
  cameras[0]!.enabled = false;
  expect(render(true)).not.toContain('<video');
  cameras[0]!.enabled = true;
  vi.stubGlobal('document', { hidden: true });
  expect(render(true)).not.toContain('<video');
});
