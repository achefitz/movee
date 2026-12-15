// Tests for the chat encryption core: npm run test:e2ee
import { test } from 'node:test';
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import { fromB64, newDevice, open, seal, toB64, utf8Decode, utf8Encode } from '../src/lib/e2eeCore.ts';

const alicePhone = newDevice('a-phone');
const aliceWeb = newDevice('a-web');
const bob = newDevice('b-phone');
const eve = newDevice('e-phone');
const pub = ({ deviceId, publicKey }) => ({ deviceId, publicKey });

test('every recipient device opens it, including the sender\'s other devices', () => {
  const env = seal('Saturday 9pm? 🍿', alicePhone, [alicePhone, aliceWeb, bob].map(pub));
  assert.equal(open(env, bob, alicePhone.publicKey), 'Saturday 9pm? 🍿');
  assert.equal(open(env, aliceWeb, alicePhone.publicKey), 'Saturday 9pm? 🍿');
  assert.equal(open(env, alicePhone, alicePhone.publicKey), 'Saturday 9pm? 🍿');
});

test('a device that was not a recipient cannot open it', () => {
  const env = seal('secret', alicePhone, [alicePhone, bob].map(pub));
  assert.equal(open(env, eve, alicePhone.publicKey), null);
  // Even pretending to be Bob's device id doesn't help without Bob's secret key.
  assert.equal(open(env, { ...eve, deviceId: bob.deviceId }, alicePhone.publicKey), null);
});

test('the envelope holds no plaintext', () => {
  const env = seal('meet at the popcorn stand', alicePhone, [bob].map(pub));
  assert.ok(!JSON.stringify(env).includes('popcorn'));
  assert.deepEqual(Object.keys(env).sort(), ['c', 'd', 'k', 'n', 'v']);
});

test('a forged sender is rejected (wrong sender key)', () => {
  const env = seal('hi', eve, [bob].map(pub));
  // Eve claims to be Alice's device: opening with Alice's public key fails.
  assert.equal(open({ ...env, d: alicePhone.deviceId }, bob, alicePhone.publicKey), null);
  assert.equal(open(env, bob, undefined), null);
});

test('tampering is detected', () => {
  const env = seal('hello', alicePhone, [bob].map(pub));
  const c = fromB64(env.c); c[0] ^= 1;
  assert.equal(open({ ...env, c: toB64(c) }, bob, alicePhone.publicKey), null);
  assert.equal(open({ ...env, n: toB64(nacl.randomBytes(24)) }, bob, alicePhone.publicKey), null);
  assert.equal(open(/** @type any */ ({}), bob, alicePhone.publicKey), null);
});

test('each message uses fresh randomness', () => {
  const a = seal('same', alicePhone, [bob].map(pub));
  const b = seal('same', alicePhone, [bob].map(pub));
  assert.notEqual(a.c, b.c);
  assert.notEqual(a.k[bob.deviceId], b.k[bob.deviceId]);
});

test('UTF-8 and base64 round trips match the built-ins', () => {
  for (const s of ['', 'a', 'héllo', '日本語', '👍🏽 emoji', 'x'.repeat(1000)]) {
    assert.deepEqual(utf8Encode(s), new TextEncoder().encode(s));
    assert.equal(utf8Decode(utf8Encode(s)), s);
  }
  for (let n = 0; n < 70; n++) {
    const b = nacl.randomBytes(n);
    assert.equal(toB64(b), Buffer.from(b).toString('base64'));
    assert.deepEqual(fromB64(toB64(b)), b);
  }
  assert.match(newDevice('x').publicKey, /^[A-Za-z0-9+/]{43}=$/); // what the database accepts
});
