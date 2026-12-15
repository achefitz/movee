/**
 * End-to-end encryption for chat messages, using TweetNaCl (audited, pure JS: same code on phones and web).
 *
 * Every device has its own X25519 key pair; the secret key never leaves the device. To send, the sender
 * makes a fresh random message key, encrypts the text with it (XSalsa20-Poly1305 `secretbox`), then
 * encrypts that message key for each recipient device with `box` (sender device secret + recipient
 * public key), which also proves which device sent it. The server stores only the envelope.
 *
 * Nothing here touches storage or the network, so it runs in Node tests too (`npm run test:e2ee`).
 */
import nacl from 'tweetnacl';

/** What's stored in the `sealed` column. All binary fields are base64. */
export type Envelope = {
  v: 1;
  /** secretbox nonce */
  n: string;
  /** secretbox(text, n, messageKey) */
  c: string;
  /** Sender's device id (look up its public key to open and authenticate). */
  d: string;
  /** recipient device id → nonce (24 bytes) || box(messageKey, nonce, recipientPublic, senderSecret) */
  k: Record<string, string>;
};
export type DeviceKey = { deviceId: string; publicKey: string };
export type MyDevice = DeviceKey & { secretKey: string };

export function newDevice(deviceId: string): MyDevice {
  const kp = nacl.box.keyPair();
  return { deviceId, publicKey: toB64(kp.publicKey), secretKey: toB64(kp.secretKey) };
}

/** Encrypts `text` so only the listed devices can read it. Include your own devices to read it back later. */
export function seal(text: string, from: MyDevice, to: DeviceKey[]): Envelope {
  const key = nacl.randomBytes(nacl.secretbox.keyLength);
  const n = nacl.randomBytes(nacl.secretbox.nonceLength);
  const c = nacl.secretbox(utf8Encode(text), n, key);
  const secret = fromB64(from.secretKey);
  const k: Record<string, string> = {};
  for (const d of to) {
    if (k[d.deviceId]) continue;
    const nonce = nacl.randomBytes(nacl.box.nonceLength);
    const boxed = nacl.box(key, nonce, fromB64(d.publicKey), secret);
    k[d.deviceId] = toB64(concat(nonce, boxed));
  }
  return { v: 1, n: toB64(n), c: toB64(c), d: from.deviceId, k };
}

/**
 * The text, or null if this device can't read it: it wasn't a recipient (a new device, or you joined
 * the group later), the sender's key is unknown, or the envelope was tampered with.
 */
export function open(env: Envelope, me: MyDevice, senderPublicKey: string | undefined): string | null {
  try {
    const mine = env?.k?.[me.deviceId];
    if (!mine || !senderPublicKey) return null;
    const raw = fromB64(mine);
    const nonce = raw.subarray(0, nacl.box.nonceLength);
    const key = nacl.box.open(raw.subarray(nacl.box.nonceLength), nonce, fromB64(senderPublicKey), fromB64(me.secretKey));
    if (!key) return null;
    const text = nacl.secretbox.open(fromB64(env.c), fromB64(env.n), key);
    return text ? utf8Decode(text) : null;
  } catch {
    return null;
  }
}

// ───────── Encoding (no TextEncoder/atob: not every phone JS engine has them) ─────────

const concat = (a: Uint8Array, b: Uint8Array) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };

export function utf8Encode(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else { out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return Uint8Array.from(out);
}

export function utf8Decode(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const x = b[i++];
    let c: number;
    if (x < 0x80) c = x;
    else if (x < 0xe0) c = ((x & 31) << 6) | (b[i++] & 63);
    else if (x < 0xf0) c = ((x & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else c = ((x & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = Object.fromEntries([...B64].map((ch, i) => [ch, i]));

export function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return s;
}

export function fromB64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let j = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64_INDEX[clean[i]] << 18) | ((B64_INDEX[clean[i + 1]] ?? 0) << 12) | ((B64_INDEX[clean[i + 2]] ?? 0) << 6) | (B64_INDEX[clean[i + 3]] ?? 0);
    out[j++] = n >> 16;
    if (j < out.length) out[j++] = (n >> 8) & 255;
    if (j < out.length) out[j++] = n & 255;
  }
  return out;
}
