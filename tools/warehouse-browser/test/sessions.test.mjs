import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Sessions, parseIdleMinutes } from '../sessions.mjs';

test('parseIdleMinutes clamps and falls back safely', () => {
  assert.equal(parseIdleMinutes(undefined), 30);
  assert.equal(parseIdleMinutes(0), 0);
  assert.equal(parseIdleMinutes(45), 45);
  assert.equal(parseIdleMinutes(99999), 1440);
  assert.equal(parseIdleMinutes(-5, 20), 20);
});

test('Sessions.list returns active sessions and on-disk profiles', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'wb-profiles-'));
  try {
    await mkdir(path.join(root, 'account_17', 'Default'), { recursive: true });
    await writeFile(path.join(root, 'account_17', 'Default', 'Preferences'), '{}');
    await mkdir(path.join(root, 'account_39'), { recursive: true });

    const sessions = new Sessions({ root, limit: 2, idleTimeoutMinutes: 25, idleSweepIntervalMs: 0 });
    const now = Date.now();
    sessions.active.set(17, {
      id: 17,
      sessionId: 'sess-17',
      state: 'running',
      purpose: 'interactive',
      slot: 0,
      children: [],
      startedAtMs: now,
      startedAt: new Date(now).toISOString(),
      lastActivityAt: now,
      vncClients: 1,
    });

    const data = await sessions.list();
    assert.equal(data.limit, 2);
    assert.equal(data.activeCount, 1);
    assert.equal(data.idleTimeoutMinutes, 25);
    assert.equal(data.sessions.length, 1);
    assert.equal(data.sessions[0].accountId, 17);
    assert.equal(data.sessions[0].vncClients, 1);
    assert.equal(data.profiles.length, 2);
    const p17 = data.profiles.find(p => p.accountId === 17);
    const p39 = data.profiles.find(p => p.accountId === 39);
    assert.equal(p17.hasProfileData, true);
    assert.equal(p39.hasProfileData, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Sessions.sweepIdle closes only idle interactive sessions with 0 VNC clients', async () => {
  const sessions = new Sessions({ root: '/tmp/nonexistent', limit: 3, idleTimeoutMinutes: 15, idleSweepIntervalMs: 0 });
  const oldTime = Date.now() - 20 * 60 * 1000;

  sessions.active.set(10, {
    id: 10, sessionId: 's10', state: 'running', purpose: 'interactive', slot: 0,
    children: [], startedAtMs: oldTime, lastActivityAt: oldTime, vncClients: 0,
  });
  sessions.active.set(11, {
    id: 11, sessionId: 's11', state: 'running', purpose: 'interactive', slot: 1,
    children: [], startedAtMs: oldTime, lastActivityAt: oldTime, vncClients: 1,
  });
  sessions.active.set(12, {
    id: 12, sessionId: 's12', state: 'running', purpose: 'check', slot: 2,
    children: [], startedAtMs: oldTime, lastActivityAt: oldTime, vncClients: 0,
  });

  const closed = await sessions.sweepIdle();
  assert.deepEqual(closed, [10]);
  assert.equal(sessions.active.has(10), false);
  assert.equal(sessions.active.has(11), true);
  assert.equal(sessions.active.has(12), true);

  sessions.touchVnc(11, -1);
  assert.equal(sessions.active.get(11).vncClients, 0);
  // Just disconnected, so lastActivityAt was refreshed -> should NOT close immediately
  const closed2 = await sessions.sweepIdle();
  assert.deepEqual(closed2, []);
});

test('Sessions.closeAllInteractive closes interactive sessions and keeps check sessions', async () => {
  const sessions = new Sessions({ root: '/tmp/nonexistent', limit: 2, idleSweepIntervalMs: 0 });
  sessions.active.set(1, { id: 1, sessionId: 's1', state: 'running', purpose: 'interactive', slot: 0, children: [] });
  sessions.active.set(2, { id: 2, sessionId: 's2', state: 'running', purpose: 'check', slot: 1, children: [] });

  const after = await sessions.closeAllInteractive();
  assert.equal(after.activeCount, 1);
  assert.equal(sessions.active.has(1), false);
  assert.equal(sessions.active.has(2), true);
});

test('Sessions.captureSepayTransactions rejects profile_busy when sepay check is already running', async () => {
  const sessions = new Sessions({ root: '/tmp/nonexistent', sepayRoot: '/tmp/nonexistent-sepay', limit: 2, idleSweepIntervalMs: 0 });
  sessions.active.set('sepay', { id: 'sepay', sessionId: 'sp1', state: 'starting', purpose: 'check', slot: 0, children: [] });
  await assert.rejects(() => sessions.captureSepayTransactions([]), (err) => err.message === 'profile_busy' && err.status === 409);
});

test('Sessions.captureSepayTransactions auto-opens check session and returns login_required when sepay profile is missing', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'wb-sepay-empty-'));
  try {
    const sessions = new Sessions({ root, sepayRoot: path.join(root, 'sepay-missing'), limit: 2, idleSweepIntervalMs: 0 });
    await assert.rejects(
      () => sessions.captureSepayTransactions([]),
      (err) => err.message === 'login_required' && err.status === 422,
    );
    assert.equal(sessions.active.size, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
