import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Display = {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
  rotation: number;
  primary: boolean;
};
type SettingsState = {
  status: string;
  desired?: { version: 1; mode: 'direct' | 'dedicated' };
  revision?: string;
  displays: Display[];
  displayRevision: string;
  targetStatus: string;
  activeMode: 'direct' | 'dedicated' | 'suspended';
  activeTargetStatus: string;
  transitionState: string;
  recoveryReady: boolean;
  eligibilityGeneration: number;
};
type Bridge = {
  unlock(pin: string): Promise<boolean>;
  read(): Promise<SettingsState>;
  save(value: unknown): Promise<unknown>;
  apply(value: unknown): Promise<unknown>;
  lock(): Promise<unknown>;
};
const bridge = (window as unknown as { senkomSettings: Bridge }).senkomSettings;

function Settings() {
  const [pin, setPin] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [state, setState] = useState<SettingsState | null>(null);
  const [mode, setMode] = useState<'direct' | 'dedicated'>('direct');
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    const next = await bridge.read();
    setState(next);
    setMode(next.desired?.mode ?? 'direct');
    setSelected(null);
  };
  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    const accepted = await bridge.unlock(pin);
    setPin('');
    if (!accepted) {
      setMessage('PIN ditolak.');
      return;
    }
    setAuthorized(true);
    try {
      await refresh();
      setMessage('');
    } catch {
      setAuthorized(false);
      setMessage('Otorisasi berakhir. Masukkan PIN lagi.');
    }
  };
  const save = async () => {
    if (!state?.revision) return;
    try {
      const config =
        mode === 'direct'
          ? { version: 1, mode: 'direct' }
          : (() => {
              const display = state.displays.find(
                (item) => item.id === selected,
              );
              if (!display || display.primary) return null;
              return {
                version: 1,
                mode: 'dedicated',
                selectedByOperator: true,
                target: {
                  lastSessionId: display.id,
                  label: display.label,
                  bounds: display.bounds,
                  scaleFactor: display.scaleFactor,
                  rotation: display.rotation,
                },
              };
            })();
      if (!config) return;
      await bridge.save(
        mode === 'direct'
          ? { expectedRevision: state.revision, config }
          : {
              expectedRevision: state.revision,
              config,
              displayRevision: state.displayRevision,
              selectedDisplayId: selected,
            },
      );
      await refresh();
      setMessage('Konfigurasi tersimpan. Tampilan aktif tidak berubah.');
    } catch {
      setMessage(
        'Penyimpanan ditolak atau tidak pasti. Muat ulang status sebelum mencoba lagi.',
      );
      try {
        await refresh();
      } catch {
        setAuthorized(false);
      }
    }
  };
  const apply = async () => {
    if (!state?.revision || state.status !== 'valid') return;
    try {
      await bridge.apply(
        state.desired?.mode === 'dedicated'
          ? {
              expectedRevision: state.revision,
              displayRevision: state.displayRevision,
              selectedDisplayId: selected,
            }
          : { expectedRevision: state.revision },
      );
      await refresh();
      setMessage('Tampilan aktif telah diterapkan dan diverifikasi.');
    } catch {
      setMessage(
        'Apply dibatalkan atau gagal. Muat ulang status dan periksa Recovery.',
      );
      try {
        await refresh();
      } catch {
        setAuthorized(false);
      }
    }
  };
  return (
    <main>
      <h1>Display Settings</h1>
      <p>
        Simpan mengubah konfigurasi yang diinginkan. Apply mengubah tampilan
        aktif setelah konfirmasi sistem.
      </p>
      {!authorized ? (
        <form onSubmit={(event) => void unlock(event)}>
          <label>
            PIN admin{' '}
            <input
              type="password"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button type="submit">Buka</button>
        </form>
      ) : (
        <>
          <p>
            Status: {state?.status ?? 'memuat'}; target:{' '}
            {state?.targetStatus ?? '-'}
          </p>
          <p>
            Aktif: {state?.activeMode ?? '-'}; target aktif:{' '}
            {state?.activeTargetStatus ?? '-'}; transisi:{' '}
            {state?.transitionState ?? '-'}; Recovery:{' '}
            {state?.recoveryReady ? 'siap' : 'tidak siap'}.
          </p>
          <button onClick={() => void refresh()}>Muat ulang</button>
          <button
            onClick={() => {
              void bridge.lock();
              setAuthorized(false);
              setState(null);
            }}
          >
            Kunci
          </button>
          <fieldset>
            <legend>Konfigurasi yang diinginkan</legend>
            <label>
              <input
                type="radio"
                checked={mode === 'direct'}
                onChange={() => setMode('direct')}
              />{' '}
              Direct
            </label>
            <label>
              <input
                type="radio"
                checked={mode === 'dedicated'}
                onChange={() => setMode('dedicated')}
              />{' '}
              Dedicated
            </label>
          </fieldset>
          {mode === 'dedicated' && (
            <fieldset>
              <legend>Target non-primary</legend>
              {state?.displays.filter((d) => !d.primary).length === 0 && (
                <p>Tidak ada target non-primary.</p>
              )}
              {state?.displays
                .filter((d) => !d.primary)
                .map((d) => (
                  <label key={d.id}>
                    <input
                      type="radio"
                      checked={selected === d.id}
                      onChange={() => setSelected(d.id)}
                    />{' '}
                    {d.label || `Display ${d.id}`}
                  </label>
                ))}
            </fieldset>
          )}
          <button
            disabled={
              !state?.revision ||
              !['absent', 'valid'].includes(state.status) ||
              (mode === 'dedicated' && selected === null)
            }
            onClick={() => void save()}
          >
            Simpan
          </button>
          <button
            disabled={
              !state?.revision ||
              state.status !== 'valid' ||
              (state.desired?.mode === 'dedicated' &&
                (selected === null || !state.recoveryReady))
            }
            onClick={() => void apply()}
          >
            Terapkan konfigurasi tersimpan
          </button>
        </>
      )}
      <p role="status">{message}</p>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Settings />);
