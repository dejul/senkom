import { randomBytes, scryptSync } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { AdminGate } from '../apps/desktop/electron/admin';

const verifier = vi.hoisted(() => ({ started: 0, active: 0, maximum: 0 }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    scrypt: (
      pin: string,
      salt: Buffer,
      length: number,
      callback: (error: Error | null, result: Buffer) => void,
    ) => {
      verifier.started++;
      verifier.active++;
      verifier.maximum = Math.max(verifier.maximum, verifier.active);
      return actual.scrypt(pin, salt, length, (error, result) => {
        verifier.active--;
        callback(error, result);
      });
    },
  };
});

const credential = () => {
  const salt = randomBytes(16);
  return {
    salt: salt.toString('hex'),
    hash: scryptSync('synthetic-test-passphrase', salt, 64).toString('hex'),
  };
};

it('SB-NEG01/02/03/05: isolates roles and expires at exact 60-second boundary', async () => {
  let now = 1_000_000;
  const gate = new AdminGate(credential(), () => now);
  const viewer = {};
  const settings = {};
  const recovery = {};
  expect(
    await gate.unlock('wrong-test-passphrase', 'settings', settings, 1),
  ).toBe(false);
  expect(
    await gate.unlock('synthetic-test-passphrase', 'viewer', viewer, 1),
  ).toBe(true);
  expect(gate.authorized('viewer', viewer, 1)).toBe(true);
  expect(gate.authorized('settings', settings, 1)).toBe(false);
  expect(gate.authorized('recovery', recovery, 1)).toBe(false);
  expect(
    await gate.unlock('synthetic-test-passphrase', 'recovery', recovery, 1),
  ).toBe(true);
  expect(gate.authorized('recovery', recovery, 1)).toBe(true);
  expect(gate.authorized('recovery', recovery, 2)).toBe(false);
  now += 60_000;
  expect(gate.authorized('recovery', recovery, 1)).toBe(false);
});

it('SB-NEG19/21/24: revokes document grant and in-flight verification', async () => {
  const gate = new AdminGate(credential());
  const owner = {};
  const pending = gate.unlock(
    'synthetic-test-passphrase',
    'settings',
    owner,
    1,
  );
  gate.lock('settings');
  expect(await pending).toBe(false);
  expect(gate.authorized('settings', owner, 1)).toBe(false);
  expect(
    await gate.unlock('synthetic-test-passphrase', 'settings', owner, 2),
  ).toBe(true);
  expect(gate.authorized('settings', owner, 1)).toBe(false);
  gate.lockAll();
  expect(gate.authorized('settings', owner, 2)).toBe(false);
});

it('SB-NEG23: concurrent role attempts cannot evade shared admission', async () => {
  verifier.started = verifier.active = verifier.maximum = 0;
  let now = 1_000_000;
  const gate = new AdminGate(credential(), () => now);
  const attempts = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      gate.unlock(
        'wrong-test-passphrase',
        i % 2 ? 'settings' : 'recovery',
        {},
        1,
      ),
    ),
  );
  expect(attempts.every((accepted) => !accepted)).toBe(true);
  expect(verifier.started).toBe(1);
  expect(verifier.maximum).toBe(1);
  for (let i = 0; i < 4; i++)
    expect(await gate.unlock('wrong-test-passphrase', 'viewer', {}, 1)).toBe(
      false,
    );
  expect(
    await gate.unlock('synthetic-test-passphrase', 'recovery', {}, 1),
  ).toBe(false);
  expect(verifier.started).toBe(5);
  now += 60_000;
  expect(
    await gate.unlock('synthetic-test-passphrase', 'recovery', {}, 1),
  ).toBe(true);
  expect(verifier.started).toBe(6);
  expect(verifier.active).toBe(0);
  expect(verifier.maximum).toBe(1);
});
