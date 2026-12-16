import { useEffect, useRef, useState } from 'react';
import type { Camera } from '@senkom/shared-types';
import type { ViewProfile } from '@senkom/shared-types/viewer';
import { cameraPage } from './map-model';
import { CameraPlayer } from './CameraPlayer';

export function CameraTile({
  camera,
  focused = false,
}: {
  camera: Camera;
  focused?: boolean;
}) {
  // ponytail: Phase 1 metadata-only placeholder; replace this body with a gateway player in Phase 3.
  return (
    <div
      className={`camera-tile ${focused ? 'camera-focused' : ''}`}
      data-camera-id={camera.id}
    >
      <span className="camera-crosshair" aria-hidden="true">
        +
      </span>
      <div className="camera-label">
        <strong>{camera.code}</strong>
        <span>{camera.enabled ? 'PLACEHOLDER' : 'PLACEHOLDER / NONAKTIF'}</span>
      </div>
      <span className="camera-note">TIDAK ADA STREAM</span>
    </div>
  );
}

export function CameraCarousel({
  cameras,
  profile,
  mapId,
  playback,
}: {
  cameras: Camera[];
  profile: ViewProfile;
  mapId: string | undefined;
  playback: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(1);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [selected, setSelected] = useState<Camera | null>(null);
  const visible = cameraPage(cameras, page, slots);
  const focused =
    (!mapId || playback) && selected && cameras.includes(selected)
      ? selected
      : null;
  const shown = focused ? [focused] : visible.items;
  // ponytail: Visible page owns players; add prewarm only if measured startup requires it.
  const streaming = playback && mapId && !hidden;
  useEffect(() => {
    if (mapId && !playback) queueMicrotask(() => setSelected(null));
  }, [mapId, playback]);
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSlots(
        Math.max(
          1,
          Math.min(
            profile.carouselSlots,
            Math.floor(element.clientWidth / 260),
          ),
        ),
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [profile.carouselSlots]);
  useEffect(() => {
    const changed = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useEffect(() => {
    if (
      (mapId && !playback) ||
      paused ||
      hover ||
      focusInside ||
      focused ||
      hidden ||
      visible.pages <= 1
    )
      return;
    const timer = setInterval(
      () => setPage((p) => p + 1),
      profile.carouselIntervalMs,
    );
    return () => clearInterval(timer);
  }, [
    paused,
    playback,
    mapId,
    hover,
    focusInside,
    focused,
    hidden,
    visible.pages,
    profile.carouselIntervalMs,
  ]);
  return (
    <section
      className="cctv-section"
      aria-label="Carousel CCTV"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocusInside(false);
      }}
    >
      <div className="cctv-heading">
        <h2>
          CCTV{' '}
          <span>
            {focused
              ? `FOKUS ${focused.code}`
              : streaming && visible.items.some((camera) => camera.enabled)
                ? 'STREAM AKTIF'
                : 'PREVIEW DEMO'}
          </span>
        </h2>
        <div className="carousel-controls">
          {focused && (
            <button type="button" onClick={() => setSelected(null)}>
              Kembali ke carousel
            </button>
          )}
          <span aria-live="polite">
            {visible.page + 1} / {visible.pages}
          </span>
          <button
            type="button"
            disabled={!!focused || visible.pages <= 1}
            aria-label="Kamera sebelumnya"
            onClick={() => setPage(visible.page - 1)}
          >
            Sebelum
          </button>
          <button
            type="button"
            aria-pressed={paused}
            onClick={() => setPaused((v) => !v)}
          >
            {paused ? 'Lanjut otomatis' : 'Jeda otomatis'}
          </button>
          <button
            type="button"
            disabled={!!focused || visible.pages <= 1}
            aria-label="Kamera berikutnya"
            onClick={() => setPage(visible.page + 1)}
          >
            Berikut
          </button>
        </div>
      </div>
      <div ref={strip} className="camera-strip" data-testid="camera-strip">
        {shown.map((camera) => (
          <button
            className={`camera-button ${focused ? 'camera-button-focused' : ''}`}
            type="button"
            key={camera.id}
            aria-label={
              focused
                ? `Kamera ${camera.code} dalam fokus`
                : `Fokus ${camera.code}`
            }
            onClick={() => {
              if (!focused) setSelected(camera);
            }}
          >
            {streaming && mapId && camera.enabled ? (
              <CameraPlayer
                bridge={window.senkomViewer}
                mapId={mapId}
                cameraId={camera.id}
              />
            ) : (
              <CameraTile camera={camera} />
            )}
          </button>
        ))}
        {!cameras.length && <p>Tidak ada kamera pada snapshot ini.</p>}
      </div>
    </section>
  );
}
