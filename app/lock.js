// Enkripsi catatan dan cadangan: AES-GCM 256 bit, kuncinya diturunkan dari PIN atau kata sandi dengan PBKDF2.
// PIN dan kata sandi tidak pernah disimpan. Kalau salah, pembukaannya gagal.
const Vault = (() => {
  const ITER = 600000;
  const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function derive(secret, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // Kunci siap pakai: { key, salt, iter }
  async function create(secret) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { key: await derive(secret, salt, ITER), salt: toB64(salt), iter: ITER };
  }
  async function seal(text, lock) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock.key, new TextEncoder().encode(text));
    return JSON.stringify({ app: 'sisaku', terkunci: 1, iter: lock.iter, salt: lock.salt, iv: toB64(iv), data: toB64(new Uint8Array(data)) });
  }
  // Mengembalikan amplop kalau teksnya terkunci, selain itu null.
  function envelope(text) {
    let e; try { e = JSON.parse(text); } catch { return null; }
    const ok = e && e.terkunci === 1 && Number.isSafeInteger(e.iter) && e.iter >= 100000 && e.iter <= 2000000 && [e.salt, e.iv, e.data].every((v) => typeof v === 'string');
    return ok ? e : null;
  }
  async function openWith(env, lock) {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.iv) }, lock.key, fromB64(env.data)));
  }
  // Gagal (reject) kalau rahasianya salah atau datanya diubah.
  async function open(env, secret) {
    const lock = { key: await derive(secret, fromB64(env.salt), env.iter), salt: env.salt, iter: env.iter };
    return { text: await openWith(env, lock), lock };
  }
  const weakPin = (pin) => /^(\d)\1+$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin);
  // Jeda setelah beberapa kali salah: 5 kali = 30 detik, lalu berlipat sampai 1 jam.
  const waitAfter = (fails) => (fails < 5 ? 0 : Math.min(3600, 30 * 2 ** (fails - 5)));
  return { create, seal, open, openWith, envelope, weakPin, waitAfter, supported: !!globalThis.crypto?.subtle };
})();

// Sisaku tidak boleh ditempel di dalam situs lain, supaya ketukan pengguna tidak bisa dijebak.
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('Sisaku tidak bisa dibuka di dalam situs lain.'); }
// Tawaran pasang bisa muncul saat layar kunci masih terbuka, jadi disimpan dulu.
let earlyInstall = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); earlyInstall = e; });
