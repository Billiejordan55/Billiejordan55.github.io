// Everything people save is encrypted before it reaches the database, with a key of its own for each person, so a leaked
// copy of the database can't be read. Losing DATA_KEY loses everyone's chats: keep a copy of it somewhere safe.
const bytes = s => new TextEncoder().encode(s);
const VERSION = 1;

export async function keyFor(env, userId) {
  const root = await crypto.subtle.importKey('raw', Uint8Array.from(atob(env.DATA_KEY), c => c.charCodeAt(0)), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: bytes('mira documents'), info: bytes(userId) }, root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// `where` ties the text to its owner and place, so a row moved to another person or name no longer opens.
export async function seal(key, where, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(where) }, key, bytes(text)));
  const out = new Uint8Array(13 + body.length); out[0] = VERSION; out.set(iv, 1); out.set(body, 13); return out;
}
export async function open(key, where, sealed) {
  const b = new Uint8Array(sealed); if (b[0] !== VERSION) throw new Error('unknown seal');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(1, 13), additionalData: bytes(where) }, key, b.subarray(13)));
}
