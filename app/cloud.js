// Akun email dan salinan catatan di Firebase (Google). Dipanggil lewat REST, tanpa pustaka tambahan.
// Selama CONFIG kosong, fitur akun tidak tampil dan tidak ada data yang dikirim.
// apiKey Firebase memang boleh terlihat umum; yang menjaga datanya adalah firestore.rules.
const Cloud = (() => {
  const CONFIG = { apiKey: 'AIzaSyCFXnxVKOeIulHk6vuQG49iw7BlqTfulys', project: 'sisaku-app' };
  const enabled = () => !!(CONFIG.apiKey && CONFIG.project);
  const TEXT = {
    EMAIL_EXISTS: 'Email ini sudah punya akun. Pilih Masuk.', INVALID_EMAIL: 'Tulisan emailnya belum benar.', MISSING_EMAIL: 'Isi emailnya dulu.',
    INVALID_LOGIN_CREDENTIALS: 'Email atau kata sandinya salah.', EMAIL_NOT_FOUND: 'Email atau kata sandinya salah.', INVALID_PASSWORD: 'Email atau kata sandinya salah.',
    WEAK_PASSWORD: 'Kata sandinya terlalu mudah ditebak.', PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'Kata sandinya terlalu mudah ditebak.', USER_DISABLED: 'Akun ini dinonaktifkan.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', RESET_PASSWORD_EXCEED_LIMIT: 'Terlalu banyak permintaan. Coba lagi nanti.', QUOTA_EXCEEDED: 'Batas layanan gratis hari ini habis. Coba lagi besok.',
  };
  const ENDED = ['TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'INVALID_REFRESH_TOKEN', 'MISSING_REFRESH_TOKEN'];
  async function call(url, { method = 'POST', body, token } = {}) {
    let r;
    try {
      r = await fetch(url, { method, signal: AbortSignal.timeout(20000), headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : { 'X-Firebase-Locale': 'id' }) }, body: body && JSON.stringify(body) });
    } catch { throw Object.assign(new Error('Tidak tersambung ke internet. Coba lagi nanti.'), { offline: true }); }
    const out = await r.json().catch(() => ({}));
    if (r.ok) return out;
    const raw = String(out.error?.message || ''); const code = raw.split(/[ :]/)[0]; const status = String(out.error?.status || '');
    throw Object.assign(new Error(TEXT[code] || TEXT[status === 'RESOURCE_EXHAUSTED' ? 'QUOTA_EXCEEDED' : ''] || 'Server sedang bermasalah. Coba lagi nanti.'), {
      code, http: r.status, ended: ENDED.includes(code), conflict: ['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(status),
    });
  }
  const auth = (what, body) => call(`https://identitytoolkit.googleapis.com/v1/accounts:${what}?key=${CONFIG.apiKey}`, { body });
  let live = null; // { uid, idToken, until }, hanya di memori
  const keep = (uid, idToken, seconds) => { live = { uid, idToken, until: Date.now() + (Number(seconds) - 60) * 1000 }; };
  async function enter(what, email, password) {
    const r = await auth(what, { email, password, returnSecureToken: true });
    keep(r.localId, r.idToken, r.expiresIn);
    return { uid: r.localId, email: r.email || email, token: r.refreshToken };
  }
  async function idToken(session) {
    if (live && live.uid === session.uid && live.until > Date.now()) return live.idToken;
    const r = await call(`https://securetoken.googleapis.com/v1/token?key=${CONFIG.apiKey}`, { body: { grant_type: 'refresh_token', refresh_token: session.token } });
    session.token = r.refresh_token || session.token; keep(session.uid, r.id_token, r.expires_in);
    return r.id_token;
  }
  const doc = (uid) => `https://firestore.googleapis.com/v1/projects/${CONFIG.project}/databases/(default)/documents/catatan/${encodeURIComponent(uid)}`;
  async function read(session) {
    try { const r = await call(doc(session.uid), { method: 'GET', token: await idToken(session) }); return { text: r.fields?.data?.stringValue || '', time: r.updateTime }; } catch (e) { if (e.http === 404) return null; throw e; }
  }
  // time: versi yang terakhir dilihat. Kalau di server sudah berubah, penulisan ditolak (conflict).
  async function write(session, text, time) {
    if (new TextEncoder().encode(text).length > 900000) throw new Error('Catatanmu terlalu banyak untuk disimpan di akun. Unduh cadangan, lalu hapus catatan lama.');
    const when = time ? `currentDocument.updateTime=${encodeURIComponent(time)}` : 'currentDocument.exists=false';
    try { return (await call(`${doc(session.uid)}?${when}`, { method: 'PATCH', token: await idToken(session), body: { fields: { data: { stringValue: text } } } })).updateTime; } catch (e) { if (time && e.http === 404) e.conflict = true; throw e; }
  }
  return {
    config: CONFIG, enabled, read, write,
    signUp: (email, password) => enter('signUp', email, password),
    signIn: (email, password) => enter('signInWithPassword', email, password),
    confirmEmail: async (session) => auth('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: await idToken(session) }),
    // Sengaja tidak memberi tahu apakah emailnya terdaftar.
    reset: (email) => auth('sendOobCode', { requestType: 'PASSWORD_RESET', email }).catch((e) => { if (e.code !== 'EMAIL_NOT_FOUND') throw e; }),
    async remove(session) { const token = await idToken(session); await call(doc(session.uid), { method: 'DELETE', token }); await auth('delete', { idToken: token }); live = null; },
    forget: () => { live = null; },
  };
})();
