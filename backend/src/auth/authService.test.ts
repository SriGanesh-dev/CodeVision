import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthError, AuthService, verifyAuthToken } from './authService.js';
import { decodeProgressArray, encodeProgressArray } from '../db/progressCodec.js';

test('encodes and decodes Striver progress as a compact signed integer array', () => {
  const encoded = encodeProgressArray({
    's1-io': 'solved',
    's1-prime': 'learning',
    's2-merge': 'solved',
    's1-gcd': 'not_started',
  });

  assert.equal(encoded, '[1,-3,10]');
  assert.deepEqual(decodeProgressArray(encoded), {
    's1-io': 'solved',
    's1-prime': 'learning',
    's2-merge': 'solved',
  });
});

test('registers a user, issues a valid token, and logs in', async () => {
  const service = new AuthService({ useMysql: false });
  const { user, token } = await service.register('Alex Rivera', 'alex@example.com', 'secret123');

  assert.equal(user.name, 'Alex Rivera');
  assert.equal(user.email, 'alex@example.com');
  assert.ok(token.split('.').length === 3);

  const payload = verifyAuthToken(token);
  assert.equal(payload?.sub, user.id);

  const loggedIn = await service.login('ALEX@example.com', 'secret123');
  assert.equal(loggedIn.user.id, user.id);

  await assert.rejects(
    () => service.register('Alex 2', 'alex@example.com', 'secret123'),
    AuthError,
  );
  await assert.rejects(() => service.login('alex@example.com', 'wrongpass'), AuthError);
});

test('updates and sanitizes DSA progress for authenticated user', async () => {
  const service = new AuthService({ useMysql: false });
  const { user } = await service.register('Sam', 'sam@example.com', 'password123');

  const updated = await service.updateProgress(user.id, {
    's1-io': 'solved',
    's2-merge': 'learning',
    'ignored-item': 'not_started',
  });

  assert.deepEqual(updated.progress, {
    's1-io': 'solved',
    's2-merge': 'learning',
  });
});

test('rejects tampered auth tokens', async () => {
  const service = new AuthService({ useMysql: false });
  const { token } = await service.register('Pat', 'pat@example.com', 'password123');
  assert.equal(verifyAuthToken(`${token}tampered`), null);
});
