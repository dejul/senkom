import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type RecoveryState = {
  status: string;
  revision?: string;
  targetStatus: string;
  activeMode: string;
  reason: string;
  recoveryReady: boolean;
  nextAction: string;
};
type Bridge = {
  unlock(pin: string): Promise<boolean>;
  status(): Promise<RecoveryState>;
  openSettings(): Promise<unknown>;
  restoreDirect(value: { expectedRevision: string }): Promise<unknown>;
  lock(): Promise<unknown>;
};
const bridge = (window as unknown as { senkomRecovery: Bridge }).senkomRecovery;

function Recovery() {
  const [pin, setPin] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [state, setState] = useState<RecoveryState | null>(null);
  const [message, setMessage] = useState('');
  const refresh = async () => setState(await bridge.status());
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
      setMessage('Otorisasi berakhir.');
    }
  };
  const restore = async () => {
    if (!state?.revision) return;
    try {
      await bridge.restoreDirect({ expectedRevision: state.revision });
      await refresh();
      setMessage('Konfigurasi Direct tersimpan. Tampilan aktif tidak berubah.');
    } catch {
      setMessage(
        'Pemulihan dibatalkan, ditolak, atau hasil tulis tidak pasti. Muat ulang status.',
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
      <h1>Display Recovery</h1>
      <p>
        Pemulihan konfigurasi tersimpan. Tidak memindahkan viewer atau mengubah
        CCTV.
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
            Aktif: {state?.activeMode ?? '-'}; alasan: {state?.reason ?? '-'};
            Recovery: {state?.recoveryReady ? 'siap' : 'tidak siap'}.
          </p>
          <button onClick={() => void refresh()}>Muat ulang</button>
          <button onClick={() => void bridge.openSettings()}>
            Buka Settings
          </button>
          <button disabled={!state?.revision} onClick={() => void restore()}>
            Simpan konfigurasi Direct
          </button>
          <button
            onClick={() => {
              void bridge.lock();
              setAuthorized(false);
              setState(null);
            }}
          >
            Kunci
          </button>
        </>
      )}
      <p role="status">{message}</p>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Recovery />);
