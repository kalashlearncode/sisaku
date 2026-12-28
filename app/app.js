(async () => {
  const L = Logic;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const KEY = 'sisaku';
  const DEFAULTS = { savedStart: 0 };
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const today = () => L.iso(new Date());
  const ICON = {
    warn: '<svg viewBox="0 0 20 20" role="img" aria-label="Perlu perhatian"><path d="M10 2 19 18H1Z" fill="var(--warn)"/><path d="M10 8v4.5M10 15.2v.1" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
    good: '<svg viewBox="0 0 20 20" role="img" aria-label="Terpenuhi"><circle cx="10" cy="10" r="9" fill="var(--good)"/><path d="m6 10.4 2.7 2.7L14 7.6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 20 20" role="img" aria-label="Info"><circle cx="10" cy="10" r="9" fill="var(--series)"/><path d="M10 9.2V14M10 6v.1" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
    open: '<svg viewBox="0 0 20 20" role="img" aria-label="Belum terpenuhi"><circle cx="10" cy="10" r="8" fill="none" stroke="var(--control)" stroke-width="2"/></svg>',
  };
  const TILE = { makan: 'Makan', jajan: 'Jajan', transport: 'Transportasi', kos: 'Kos & kuota', kuliah: 'Kuliah', hiburan: 'Hiburan', belanja: 'Belanja', sehat: 'Kesehatan', lain: 'Lainnya', tabungan: 'Nabung' };
  const BASE_TILES = Object.keys(TILE);
  const catsOf = (type) => (type === 'in' ? L.IN : L.OUT);
  const badge = (cat, type, small) => (type !== 'in' && L.OUT[cat]?.custom ? `<span class="badge ${small ? 'small ' : ''}k-lain letter" aria-hidden="true">${esc(L.OUT[cat].name[0].toUpperCase())}</span>` : `<span class="badge ${small ? 'small ' : ''}${type === 'in' ? 'k-in' : `k-${cat}`}">${icon(cat)}</span>`);
  document.querySelectorAll('[data-icon]').forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

  // ---------- Data ----------
  const PLAN_KEYS = ['fund', 'kos', 'kosTimes', 'kuota', 'kuotaTimes', 'pagi', 'siang', 'malam', 'ride', 'every', 'lain'];
  const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && L.iso(L.parse(d)) === d;
  function cleanPlan(raw) {
    if (!raw || typeof raw !== 'object' || !['motor', 'umum', 'jalan'].includes(raw.mode)) return null;
    let p = raw;
    // Rencana versi lama memakai tanggal uang masuk dan hitungan per minggu.
    if (p.income && p.payday >= 1 && p.payday <= 31) {
      const { start, next } = L.cycle(today(), p.payday);
      p = { ...p, fund: p.income, start, until: L.addDays(next, -1), kosTimes: p.kos ? 1 : 0, every: Math.max(1, Math.round(7 / (p.rides || 7))) };
    }
    // Dulu kuota dan kebutuhan lain diisi per bulan lalu dipotong per hari.
    if (p.kuotaTimes === undefined && validDate(p.start) && validDate(p.until)) p = { ...p, kuotaTimes: p.kuota ? L.guessKuotaTimes(L.planDays(p)) : 0, lain: Math.ceil((p.lain * L.planDays(p)) / 30 / 1000) * 1000 };
    if (!PLAN_KEYS.every((key) => Number.isSafeInteger(p[key]) && p[key] >= 0) || !p.fund) return null;
    if (!validDate(p.start) || !validDate(p.until) || p.until < p.start || L.planDays(p) > 800) return null;
    const kept = Object.fromEntries([...PLAN_KEYS, 'start', 'until', 'mode'].map((key) => [key, p[key]]));
    if (validDate(p.ended) && p.ended >= p.start) kept.ended = p.ended;
    for (const key of ['nabung', 'jajan']) if (Number.isSafeInteger(p[key]) && p[key] >= 0) kept[key] = p[key];
    return kept;
  }
  const validTx = (t) => t && typeof t === 'object' && ['in', 'out'].includes(t.type)
    && Number.isSafeInteger(t.amount) && t.amount > 0
    && validDate(t.date);
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.txs)) throw new Error('bukan data Sisaku');
    const own = L.cleanCats(raw.settings?.cats); const ids = new Set(own.map((c) => c.id));
    // Nomor catatan dipertahankan supaya perangkat lain mengenalinya.
    const used = new Set(); const idOf = (id) => { const ok = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) && !used.has(id); const x = ok ? id : crypto.randomUUID(); used.add(x); return x; };
    const txs = raw.txs.filter(validTx).map((t) => {
      const extra = t.type === 'out' && t.extra === true && t.cat !== 'tabungan';
      const cover = {};
      if (extra) for (const key of ['cadangan', 'senang', 'tabungan', 'simpanan', 'makan']) { const n = t.cover?.[key]; if (Number.isSafeInteger(n) && n > 0) cover[key] = n; }
      return {
        ...(t.akhir === true && t.type === 'out' && t.cat === 'tabungan' ? { akhir: true } : {}),
        ...(extra ? { extra, cover: L.trimCover(cover, t.amount), ...(t.reset === true ? { reset: true } : {}) } : {}),
        id: idOf(t.id), type: t.type, amount: t.amount, date: t.date,
        cat: (t.type === 'in' ? Object.hasOwn(L.IN, t.cat) : BASE_TILES.includes(t.cat) || ids.has(t.cat)) ? t.cat : (t.type === 'in' ? 'lainin' : 'lain'), note: String(t.note || '').slice(0, 80),
      };
    });
    const settings = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) if (Number.isSafeInteger(raw.settings?.[k]) && raw.settings[k] >= 0) settings[k] = raw.settings[k];
    if (own.length) settings.cats = own;
    return { txs, settings, plan: cleanPlan(raw.plan), demo: raw.demo === true, dropped: raw.txs.length - txs.length };
  }
  // Kategori buatan pengguna tetap ada saat data contoh dimuat atau dihapus.
  const freshSettings = () => ({ ...DEFAULTS, ...(state.settings.cats ? { cats: state.settings.cats } : {}) });
  function useCats() {
    const own = state.settings.cats || []; L.setCustom(own);
    for (const c of Object.keys(TILE)) if (!BASE_TILES.includes(c)) delete TILE[c];
    for (const c of own) TILE[c.id] = c.name;
  }
  function problem(text) { $('problem').textContent = text; $('problem').hidden = !text; }

  // ---------- Kunci PIN ----------
  let lock = null; // kunci enkripsi, hanya ada di memori selama aplikasi terbuka
  let writing = Promise.resolve();
  const TRIES = `${KEY}-coba`;
  const waitText = (ms) => (ms > 90000 ? `${Math.ceil(ms / 60000)} menit` : `${Math.ceil(ms / 1000)} detik`);
  // Mengembalikan { text, lock } kalau PIN benar, atau { error }.
  async function tryPin(pin) {
    let t = null; try { t = JSON.parse(localStorage.getItem(TRIES)); } catch { /* hitung dari awal */ }
    if (!Number.isSafeInteger(t?.n) || !Number.isFinite(t.until)) t = { n: 0, until: 0 };
    const left = t.until - Date.now();
    if (left > 0 && left <= 3600000) return { error: `Terlalu banyak salah. Coba lagi dalam ${waitText(left)}.` };
    await writing;
    const env = Vault.envelope(localStorage.getItem(KEY));
    if (!env) { location.reload(); return { error: 'Memuat ulang…' }; }
    try { const r = await Vault.open(env, pin); localStorage.removeItem(TRIES); return r; } catch {
      const n = t.n + 1; const wait = Vault.waitAfter(n) * 1000;
      localStorage.setItem(TRIES, JSON.stringify({ n, until: wait ? Date.now() + wait : 0 }));
      return { error: wait ? `PIN salah. Coba lagi dalam ${waitText(wait)}.` : 'PIN salah. Coba lagi.' };
    }
  }
  // Tombol angka untuk PIN. onPin mengembalikan pesan kesalahan, atau kosong kalau berhasil.
  function pinPad(el, onPin, error = '') {
    let pin = ''; let busy = false;
    el.innerHTML = `<div class="dots" role="status"></div><p class="error" role="alert">${esc(error)}</p>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0].map((k) => (k === '' ? '<span></span>' : `<button type="button" data-pin="${k}">${k}</button>`)).join('')}<button type="button" data-pin="del" aria-label="Hapus angka terakhir">${icon('erase')}</button></div>`;
    const show = () => { const d = el.querySelector('.dots'); d.innerHTML = Array.from({ length: 6 }, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('') + `<span class="sr">${pin.length} dari 6 angka terisi</span>`; };
    const press = async (k) => {
      if (busy) return;
      if (k === 'del') pin = pin.slice(0, -1); else if (pin.length < 6) pin += k;
      show(); if (k !== 'del') el.querySelector('.error').textContent = '';
      if (pin.length < 6) return;
      busy = true; const err = await onPin(pin);
      busy = false; pin = '';
      if (err && el.querySelector('.dots')) { show(); el.querySelector('.error').textContent = err; }
    };
    el.onclick = (e) => { const b = e.target.closest('[data-pin]'); if (b) press(b.dataset.pin); };
    el.closest('dialog').onkeydown = (e) => { if (!el.isConnected || !el.querySelector('.dots')) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    show();
  }
  function lockScreen() {
    return new Promise((done) => {
      const el = $('lock'); let locked = true;
      el.oncancel = (e) => e.preventDefault();
      el.onclose = () => { if (locked) el.showModal(); };
      const draw = () => {
        el.innerHTML = `<div class="lock-box"><span class="badge k-topic">${icon('kunci')}</span><h2 id="lock-title" tabindex="-1">Masukkan PIN</h2><div data-pad></div><button type="button" class="plain" data-forgot>Lupa PIN?</button></div>`;
        pinPad(el.querySelector('[data-pad]'), async (pin) => {
          const r = await tryPin(pin); if (r.error) return r.error;
          lock = r.lock; locked = false; el.close(); el.innerHTML = ''; done(r.text); return '';
        });
        el.querySelector('[data-forgot]').onclick = forgot;
      };
      const forgot = () => {
        el.innerHTML = `<div class="lock-box"><h2 id="lock-title" tabindex="-1">Lupa PIN?</h2><p>PIN tidak bisa dipulihkan, dan catatan di perangkat ini tidak bisa dibuka tanpanya.</p><p>Kalau punya file cadangan, hapus catatan di sini, lalu pulihkan dari file itu lewat Pengaturan.</p>
          <button type="button" class="primary full" data-back>Coba PIN lagi</button><button type="button" class="soft full danger" data-wipe style="margin-top:8px">Hapus catatan di perangkat ini</button></div>`;
        el.querySelector('[data-back]').onclick = draw;
        el.querySelector('[data-wipe]').onclick = (e) => {
          if (!e.target.dataset.sure) { e.target.dataset.sure = '1'; e.target.textContent = 'Ketuk lagi untuk menghapus semuanya'; return; }
          for (const k of [KEY, `${KEY}-rusak`, TRIES]) localStorage.removeItem(k);
          location.reload();
        };
      };
      draw(); if (!el.open) el.showModal();
    });
  }

  let state = { txs: [], settings: { ...DEFAULTS }, plan: null, demo: false };
  // Akun yang tersambung: { uid, email, token, time, base }. Terpisah dari state supaya Urungkan tidak mengubahnya.
  let sync = null;
  const isMarks = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const cleanSync = (s) => (s && [s.uid, s.email, s.token].every((x) => typeof x === 'string' && x) ? { uid: s.uid, email: s.email, token: s.token, time: typeof s.time === 'string' ? s.time : null, base: isMarks(s.base) && isMarks(s.base.txs) && isMarks(s.base.cats) ? s.base : null } : null);
  const stored = localStorage.getItem(KEY);
  if (stored) {
    const text = Vault.envelope(stored) ? await lockScreen() : stored;
    try { const raw = JSON.parse(text); state = clean(raw); sync = cleanSync(raw.sync); } catch {
      // Jangan menimpa data yang tidak terbaca; simpan salinannya.
      localStorage.setItem(`${KEY}-rusak`, stored);
      problem('Catatan lama tidak bisa dibaca. Salinannya disimpan di browser. Kalau punya file cadangan, pulihkan lewat Pengaturan.');
    }
  }
  function saveFailed() { problem('Catatan gagal disimpan karena penyimpanan browser penuh atau diblokir. Unduh cadangan lewat Pengaturan.'); }
  function save(quiet) {
    const text = JSON.stringify({ txs: state.txs, settings: state.settings, plan: state.plan, demo: state.demo, ...(sync ? { sync } : {}) });
    if (sync && !quiet) syncSoon();
    if (!lock) { try { localStorage.setItem(KEY, text); } catch { saveFailed(); } return; }
    // Enkripsi berjalan di belakang; antrean menjaga supaya catatan terbaru selalu tersimpan terakhir.
    const use = lock;
    writing = writing.then(async () => localStorage.setItem(KEY, await Vault.seal(text, use))).catch(saveFailed);
  }

  // Sesaat setelah diperbarui, browser bisa masih memakai sebagian file lama. Fitur akun menunggu sampai semuanya baru.
  const hasCloud = () => typeof Cloud !== 'undefined' && Cloud.enabled() && !!L.merge && !!$('backup-note');
  let syncTimer; let syncing = false; let syncAgain = false; let syncNote = ''; let syncedAt = null;
  if (state.plan) save(true); // rencana versi lama langsung tersimpan dalam bentuk baru
  let month = today().slice(0, 7);
  let filter = null;
  let market = null;

  // ---------- Beranda ----------
  function renderHero() {
    const s = L.summary(state.txs, state.settings, today(), state.plan);
    $('balance').textContent = L.rp(s.balance);
    if (!s.active) {
      $('today').innerHTML = `<p>${state.plan ? `Rencanamu selesai pada ${L.longDate(state.plan.ended || state.plan.until)}. Buat yang baru untuk melihat jatah harian.` : 'Isi danamu dan pilih harus cukup sampai kapan. Jatah harianmu langsung dihitung.'}</p>`;
      return;
    }
    const span = `Harus cukup sampai ${L.longDate(s.until)}, ${s.daysLeft === 1 ? 'hari ini hari terakhir' : `${s.daysLeft} hari lagi`}.`;
    if (s.avail <= 0) { $('today').innerHTML = `<p>${s.balance < 0 ? 'Catatanmu minus.' : s.balance === 0 ? 'Belum ada uang yang tercatat.' : 'Uangmu terpakai semua untuk tagihan dan target tabungan.'} ${span}</p>`; return; }
    const left = s.safeDaily - s.todaySpent;
    const down = (n) => L.rp(Math.floor(n / 1000) * 1000);
    $('today').innerHTML = `<div class="today-row"><b>${left >= 0 ? `Hari ini masih ${down(left)}` : `Hari ini lewat ${L.rp(-left)}`}</b><span>dari jatah ${down(s.safeDaily)}</span></div>
      <div class="day-bar"><i style="width:${Math.min(100, (s.todaySpent / s.safeDaily) * 100)}%"></i></div>
      <p>${span}${s.billsLeft ? ` Sudah disisihkan ${L.rp(s.billsLeft)} untuk tagihan${s.savingLeft ? ` dan ${L.rp(s.savingLeft)} untuk ditabung` : ''}.` : s.savingLeft ? ` Sudah disisihkan ${L.rp(s.savingLeft)} untuk ditabung.` : ''}</p>`;
  }

  const outTiles = () => Object.keys(TILE).map((c) => `<button type="button" class="tile" data-add="${c}">${badge(c, 'out')}${esc(TILE[c])}</button>`).join('') + `<button type="button" class="tile" data-add="baru"><span class="badge new">${icon('plus')}</span>Buat sendiri</button>`;
  const inTile = '<button type="button" class="tile wide" data-add="in"><span class="badge k-in">' + icon('masuk') + '</span>Uang masuk</button>';
  function renderQuick() {
    $('tiles').innerHTML = outTiles() + inTile;
    $('surprise').innerHTML = surpriseBtn; $('surprise').firstElementChild.onclick = openSurprise;
    const favs = L.favorites(state.txs, today());
    $('favorites').innerHTML = favs.length ? `<p class="fav-title">Ulangi dengan sekali ketuk</p><div class="favs">${favs.map((f, i) => `<button type="button" class="fav" data-fav="${i}">${badge(f.cat, 'out')}<span>${esc(f.note || TILE[f.cat])} ${L.short(f.amount)}</span></button>`).join('')}</div>` : '';
    $('favorites').querySelectorAll('[data-fav]').forEach((b) => { b.onclick = () => { const f = favs[b.dataset.fav]; addTx({ type: 'out', cat: f.cat, amount: f.amount, note: f.note, date: today() }); }; });
  }

  function envRows(list) {
    return list.map((e) => {
      const left = e.budget - e.spent; const none = !e.budget; const over = left < 0 && !none;
      const daily = ['makan', 'transport', 'senang'].includes(e.key) && left > 0 && e.daysLeft > 0 ? `, ${L.rp(Math.floor(left / e.daysLeft / 500) * 500)} per hari` : '';
      const text = none ? `Terpakai ${L.rp(e.spent)}` : e.key === 'tabungan' ? (left > 0 ? `Kurang ${L.rp(left)}` : 'Tercapai') : over ? `Lewat ${L.rp(-left)}` : `Sisa ${L.rp(left)}`;
      return `<div class="env ${over && e.key !== 'tabungan' ? 'over' : ''}">${badge(e.key, 'out', true)}<div><div class="env-line"><b>${esc(e.name)}</b><span>${text}</span></div>
        ${none ? '<p class="sub">Tidak punya jatah di rencana ini</p>' : `<div class="meter"><i style="width:${Math.min(100, (e.spent / e.budget) * 100)}%"></i></div>
        <p class="sub">${L.rp(e.spent)} dari ${L.rp(e.budget)}${daily}</p>`}</div></div>`;
    }).join('');
  }

  const shiftMonth = (m, n) => { const d = L.parse(`${m}-01`); d.setMonth(d.getMonth() + n); return L.iso(d).slice(0, 7); };
  const monthName = (m) => L.parse(`${m}-01`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  function renderMonths() {
    document.querySelectorAll('[data-months]').forEach((el) => {
      if (!el.innerHTML) {
        el.innerHTML = `<button type="button" class="round" aria-label="Bulan sebelumnya">${icon('back')}</button><span aria-live="polite"></span><button type="button" class="round" aria-label="Bulan berikutnya">${icon('next')}</button>`;
        const [a, b] = el.querySelectorAll('button');
        a.onclick = () => setMonth(shiftMonth(month, -1)); b.onclick = () => setMonth(shiftMonth(month, 1));
      }
      el.querySelector('span').textContent = monthName(month);
      el.lastElementChild.disabled = month >= today().slice(0, 7);
    });
  }
  function setMonth(m) { month = m; filter = null; renderMonths(); renderWhere(); renderHistory(); }

  function renderWhere() {
    const { total, rows } = L.byCategory(state.txs, month);
    if (!rows.length) { $('where').innerHTML = `<p class="empty">Belum ada pengeluaran di ${monthName(month)}.</p>`; return; }
    // Bulan berjalan dibandingkan dengan tanggal yang sama bulan lalu supaya adil.
    const prevMonth = shiftMonth(month, -1); const isCurrent = month === today().slice(0, 7);
    const limit = isCurrent ? today().slice(8) : '31';
    const prev = L.sum(state.txs.filter((t) => L.isSpend(t) && t.date.startsWith(prevMonth) && t.date.slice(8) <= limit));
    const R = 17.5; const C = 2 * Math.PI * R; const gap = rows.length > 1 ? 0.45 : 0; let at = 0;
    const arcs = rows.map((r) => {
      const len = r.share * C; const seg = `<circle cx="21" cy="21" r="${R}" data-seg="${r.cat}" stroke="var(--c-${r.cat}, var(--c-lain))" stroke-dasharray="${Math.max(len - gap, 0.15)} ${C}" stroke-dashoffset="${-at}"/>`;
      at += len; return seg;
    }).join('');
    $('where').innerHTML = `<div class="donut"><svg viewBox="0 0 42 42" aria-hidden="true">${arcs}</svg><div><small></small><b></b></div></div>
      ${prev ? `<p class="compare">${L.rp(Math.abs(total - prev))} ${total >= prev ? 'lebih banyak' : 'lebih sedikit'} dari ${isCurrent ? 'tanggal yang sama ' : ''}bulan sebelumnya</p>` : ''}
      ${rows.map((r) => `<button type="button" class="item" data-cat="${r.cat}">${badge(r.cat, 'out', true)}<span><b>${esc(r.name)}</b><small>${r.count} kali, ${L.pct(r.share * 100, 0)}</small></span><span>${L.rp(r.amount)}</span></button>`).join('')}`;
    const mid = $('where').querySelector('.donut div');
    const focus = (cat) => {
      const r = rows.find((x) => x.cat === cat);
      mid.innerHTML = `<small>${r ? esc(TILE[r.cat]) : 'Total keluar'}</small><b>${L.rp(r ? r.amount : total)}</b>`;
      $('where').querySelectorAll('circle').forEach((c) => c.classList.toggle('dim', !!r && c.dataset.seg !== cat));
    };
    focus();
    $('where').querySelectorAll('[data-seg], [data-cat]').forEach((el) => {
      const cat = el.dataset.seg || el.dataset.cat;
      el.onpointerenter = () => focus(cat); el.onpointerleave = (e) => { if (e.pointerType === 'mouse') focus(); };
      el.onclick = el.dataset.seg ? () => focus(cat) : () => { filter = cat; renderHistory(); location.hash = 'riwayat'; };
    });
  }

  const tipList = (tips) => tips.map((t) => `<article class="tip">${ICON[t.tone]}<div><h3>${esc(t.title)}</h3><p>${esc(t.body)}</p></div></article>`).join('');
  function renderAdvice() {
    const tips = L.advise(state.txs, state.settings, today(), state.plan);
    $('advice').innerHTML = tips.length ? tipList(tips)
      : `<p class="empty">${state.txs.length ? 'Belum ada yang perlu diubah. Belanjamu sejalan dengan uang yang tersedia.' : 'Saran muncul dari catatanmu sendiri: kebiasaan jajan, belanja akhir pekan, dan apakah danamu cukup sampai tanggal yang kamu pilih.'}</p>`;
    const r = L.readiness(state.txs, state.settings, today(), state.plan);
    $('ready-message').textContent = r.message;
    $('ready-steps').innerHTML = r.steps.map((s) => `<li>${s.ok ? ICON.good : ICON.open}<div><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></div></li>`).join('');
  }

  // ---------- Riwayat ----------
  function renderHistory() {
    const list = state.txs.filter((t) => t.date.startsWith(month) && (!filter || (filter === 'tabungan' ? isSaving(t) : t.type === 'out' && t.cat === filter)));
    $('clear-filter').hidden = !filter;
    if (filter) $('clear-filter').textContent = `Hanya ${filter === 'tabungan' ? 'Tabungan' : TILE[filter]}. Tampilkan semua`;
    if (!list.length) { $('history').innerHTML = `<p class="empty">Belum ada catatan di ${monthName(month)}. Ketuk Catat untuk menambah.</p>`; return; }
    const days = {};
    list.forEach((t) => (days[t.date] ||= []).push(t));
    $('history').innerHTML = `<p class="hint">Ketuk catatan untuk mengubah atau menghapusnya.</p>${Object.keys(days).sort().reverse().map((d) => {
      const name = d === today() ? 'Hari ini' : d === L.addDays(today(), -1) ? 'Kemarin' : L.parse(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
      return `<div class="day"><h3>${name}</h3>${days[d].slice().reverse().map((t) => {
        const cat = catsOf(t.type)[t.cat].name;
        const info = [t.note && cat, t.extra && 'tak terduga', t.cover?.simpanan && `${L.rp(t.cover.simpanan)} dari tabungan`].filter(Boolean).join(', ');
        return `<button type="button" class="item" data-edit="${t.id}">${badge(t.cat, t.type, true)}<span><b>${esc(t.note || cat)}</b>${info ? `<small>${esc(info)}</small>` : ''}</span><span>${t.type === 'in' ? '+' : '−'}${L.rp(t.amount)}</span></button>`;
      }).join('')}</div>`;
    }).join('')}`;
  }

  // ---------- Rencana ----------
  const planParts = (plan, txs) => { const p = L.adjustedPlan(plan, txs); return [...Object.entries(p.budgets).map(([k, v]) => ({ k, name: L.GROUPS[k].name, v })), { k: 'cadangan', name: 'Cadangan', v: p.cadangan }, { k: 'kejutan', name: 'Tak terduga', v: p.shock }].filter((x) => x.v > 0); };
  const range = (a) => `${L.longDate(a.start)} sampai ${L.longDate(a.until)} (${L.planDays(a)} hari)`;
  function planDetail(plan, txs = []) {
    const parts = planParts(plan, txs); const p = L.adjustedPlan(plan, txs);
    const kos = plan.kos * plan.kosTimes; const kuota = plan.kuota * plan.kuotaTimes;
    const per = {
      makan: `${L.rp(plan.pagi + plan.siang + plan.malam)} per hari, ${p.days} hari${p.cut.makan ? `, dihemat ${L.rp(p.cut.makan)}` : ''}`,
      transport: plan.mode === 'motor' ? `Bensin ${L.rp(plan.ride)}, ${p.rides} kali isi` : `${L.rp(plan.ride)} sehari, ${p.rides} hari`,
      tagihan: [kos && `Kos ${plan.kosTimes} kali bayar`, kuota && `${kos ? 'kuota' : 'Kuota'} ${plan.kuotaTimes} kali beli`].filter(Boolean).join(', '),
      kebutuhan: 'Sabun, laundry, fotokopi', tabungan: 'Dipisahkan di awal', cadangan: 'Untuk hal mendadak', kejutan: 'Sudah dipakai, pos lain dikurangi',
      senang: p.budgets.senang / p.days >= 500 ? `Sekitar ${L.rp(Math.floor(p.budgets.senang / p.days / 500) * 500)} per hari` : 'Untuk sekali-sekali',
    };
    const total = parts.reduce((t, x) => t + x.v, 0);
    return `<p class="sub">${range(plan)}</p><p class="total">${p.left < 0 ? `Biayanya ${L.rp(p.needs)}, kurang <b>${L.rp(-p.left)}</b> dari danamu ${L.rp(plan.fund)}.` : `Dari ${L.rp(plan.fund)}, biayanya ${L.rp(p.needs)}. Sisanya <b>${L.rp(p.left)}</b>${p.left && !p.shock ? ' sudah dibagi' : ''}.`}${p.shock ? ` Pengeluaran tak terduga memakai ${L.rp(p.shock)}${p.over ? `, dan <b>${L.rp(p.over)}</b> belum tertutup` : ', dan pos lain sudah disesuaikan'}.` : ''}</p>
      <div class="split" aria-hidden="true">${parts.map((x) => `<i class="k-${x.k}" style="flex:${x.v / total}"></i>`).join('')}</div>
      ${parts.map((x) => `<div class="item">${['cadangan', 'kejutan'].includes(x.k) ? `<span class="badge small k-${x.k}">${icon(x.k === 'kejutan' ? 'kejutan' : 'plus')}</span>` : badge(x.k, 'out', true)}<span><b>${x.name}</b><small>${per[x.k]}</small></span><span>${L.rp(x.v)}</span></div>`).join('')}`;
  }
  function renderPlan() {
    const plan = state.plan; const active = L.isActive(plan, today());
    $('invite').hidden = active; $('savings').classList.toggle('o1', !active); $('env-card').hidden = !active; $('load-demo').hidden = state.txs.length > 0;
    const box = $('rencana');
    if (!plan) {
      box.innerHTML = `<section class="invite"><div><h2>Danamu cukup sampai kapan?</h2><p>Isi dana yang kamu punya dan pilih tanggal akhirnya, bebas berapa hari pun. Ketuk harga makan, transportasi, dan kos di tempatmu, lalu Sisaku menghitung sisanya.</p></div><div class="invite-actions"><button type="button" class="primary" data-new>Buat rencana</button></div></section>`;
    } else {
      const env = L.envelopes(state.txs, plan, today());
      $('env-title').textContent = `Jatah sampai ${L.longDate(plan.until)}`;
      $('env-home').innerHTML = envRows(env);
      box.innerHTML = `${active ? '' : `<section class="invite"><div><h2>Rencana ini sudah selesai</h2><p>Harga yang pernah kamu isi masih tersimpan. Tinggal isi dana dan tanggal yang baru.</p></div><div class="invite-actions"><button type="button" class="primary" data-new>Buat rencana baru</button></div></section>`}
        <section class="card"><div class="head"><h2>Pembagian dana</h2>${active ? '<button type="button" class="plain" data-edit-plan>Ubah rencana</button>' : ''}</div>${planDetail(plan, state.txs)}
        ${active ? '<button type="button" class="soft full" data-surprise style="margin-top:14px">Ada pengeluaran tak terduga</button><button type="button" class="soft full" data-new style="margin-top:8px">Mulai rencana baru</button><button type="button" class="soft full" data-finish style="margin-top:8px">Selesaikan rencana</button>' : !plan.ended && L.summary(state.txs, state.settings, today(), plan).balance > 0 ? '<button type="button" class="soft full" data-finish style="margin-top:14px">Pindahkan sisa uang ke tabungan</button>' : ''}<button type="button" class="soft full danger" data-drop style="margin-top:8px">Hapus rencana</button></section>
        <div class="view one"><section class="card"><h2>Terpakai sejak ${L.longDate(plan.start)}</h2>${envRows(env)}</section>
        <section class="card"><h2>Saran dari harga di tempatmu</h2>${tipList(L.planTips(plan, state.txs))}</section></div>`;
    }
    box.querySelectorAll('[data-surprise]').forEach((b) => { b.onclick = openSurprise; });
    box.querySelectorAll('[data-new]').forEach((b) => { b.onclick = () => openPlanner(false); });
    box.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = dropPlan; });
    box.querySelectorAll('[data-finish]').forEach((b) => { b.onclick = finishPlan; });
    box.querySelectorAll('[data-edit-plan]').forEach((b) => { b.onclick = () => openPlanner(true); });
  }

  // Menutup rencana sekarang juga, dan memindahkan sisa uangnya ke tabungan kalau diinginkan.
  function finishPlan() {
    const s = L.summary(state.txs, state.settings, today(), state.plan);
    const safe = s.balance - s.billsLeft; const active = s.active;
    const finish = (amount) => {
      const undo = snapshot();
      if (active) state.plan = { ...state.plan, ended: today() };
      if (amount > 0) state.txs.push({ id: crypto.randomUUID(), type: 'out', cat: 'tabungan', amount, note: 'Sisa rencana', date: today(), akhir: true });
      month = today().slice(0, 7); save(); render();
      toast(`${active ? 'Rencana selesai. ' : ''}${amount > 0 ? `${L.rp(amount)} masuk tabungan.` : active ? 'Sisa uangmu tidak berubah.' : ''}`, undo);
    };
    const move = [];
    if (safe > 0) move.push([safe, `Pindahkan ${L.rp(safe)} ke tabungan`]);
    if (s.balance > 0 && s.billsLeft > 0) move.push([s.balance, `Pindahkan semua, ${L.rp(s.balance)}`]);
    if (s.balance > 0) move.push(['lain', 'Pilih jumlah lain']);
    if (active) move.push([0, s.balance > 0 ? 'Biarkan di Sisa uang' : 'Selesaikan rencana']);
    if (safe <= 0 && active) move.unshift(move.pop()); // uangnya hanya cukup untuk tagihan: utamakan tidak dipindahkan
    const el = openPanel(active ? 'Selesaikan rencana' : 'Pindahkan sisa uang', `<p class="fine">Sisa uangmu</p><p class="saved" style="margin-bottom:12px">${L.rp(s.balance)}</p>
      ${s.balance > 0 && s.billsLeft > 0 ? `<div class="tip">${ICON.warn}<div><h3>Tagihan belum dibayar</h3><p>Kos atau kuota ${L.rp(s.billsLeft)} belum tercatat dibayar.${safe > 0 ? ' Sebaiknya uangnya disisakan.' : ' Sebaiknya jangan dipindahkan dulu.'}</p></div></div>` : ''}
      ${active ? '<p class="fine">Rencana ditutup hari ini. Semua catatanmu tetap ada, dan kamu bisa langsung membuat rencana baru.</p>' : ''}
      ${move.map(([n, name], i) => `<button type="button" class="${i ? 'soft' : 'primary'} full" data-move="${n}"${i ? ' style="margin-top:8px"' : ''}>${name}</button>`).join('')}`);
    el.querySelectorAll('[data-move]').forEach((b) => { b.onclick = () => {
      el.close();
      if (b.dataset.move !== 'lain') { finish(Number(b.dataset.move)); return; }
      openSheet({ title: 'Pindahkan ke tabungan', badge: badge('tabungan', 'out', true), chips: k(20, 50, 100, 200, 500).filter((n) => n < s.balance), max: s.balance, maxName: 'Sisa uangmu', cta: active ? 'Pindahkan dan selesaikan' : 'Pindahkan', onSave: (v) => finish(v.amount) });
    }; });
  }

  // Menghapus rencana beserta semua catatan di dalamnya, sehingga uangnya kembali seperti sebelum rencana dibuat.
  function dropPlan() {
    const { plan } = state; const mine = state.txs.filter((t) => L.inPlanRange(t, plan)); const rest = state.txs.filter((t) => !L.inPlanRange(t, plan));
    const now = L.summary(state.txs, state.settings, today(), plan); const after = L.summary(rest, state.settings, today(), null);
    const total = (test) => L.sum(mine.filter(test));
    const rows = [['Uang masuk', total((t) => t.type === 'in' && t.cat !== 'ambil')], ['Pengeluaran', total(L.isSpend)], ['Ditabung', total((t) => t.cat === 'tabungan')], ['Diambil dari tabungan', total((t) => t.cat === 'ambil')]].filter(([, n]) => n);
    const change = (name, a, b) => `<div class="item"><span></span><span><b>${name}</b><small>Sekarang ${L.rp(a)}</small></span><span>Jadi ${L.rp(b)}</span></div>`;
    const el = openPanel('Hapus rencana dan isinya?', `<p class="fine">${mine.length ? `Rencana ini dihapus bersama ${mine.length} catatan sejak ${L.longDate(plan.start)}: ${rows.map(([name, n]) => `${name.toLowerCase()} ${L.rp(n)}`).join(', ')}.` : 'Rencana ini belum punya catatan, jadi hanya pembagian jatahnya yang dihapus.'}</p>
      <div class="drop-rows">${change('Sisa uang', now.balance, after.balance)}${change('Tabungan', now.saved, after.saved)}</div>
      ${rest.length ? '<p class="fine" style="margin-top:12px">Catatan dari luar rencana ini tidak ikut dihapus.</p>' : ''}
      <button type="button" class="primary full" data-drop-all style="margin-top:12px">Hapus semuanya</button><button type="button" class="soft full" data-close style="margin-top:8px">Batal</button>`);
    el.querySelector('[data-drop-all]').onclick = () => {
      const undo = snapshot();
      state = { ...state, txs: rest, plan: null, demo: state.demo && rest.length > 0 };
      filter = null; el.close(); save(); render(); scrollTo(0, 0); toast('Rencana dan isinya dihapus.', undo);
    };
  }

  function render() {
    useCats();
    $('demo-bar').hidden = !state.demo;
    renderHero(); renderSavings(); renderQuick(); renderPlan(); renderMonths(); renderWhere(); renderAdvice(); renderHistory();
  }

  // ---------- Berpindah halaman ----------
  const VIEWS = { beranda: 'Beranda', rencana: 'Rencana', pasar: 'Pasar', riwayat: 'Riwayat' };
  function route(first) {
    const name = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'beranda';
    if (name !== 'riwayat' && filter) { filter = null; renderHistory(); }
    Object.keys(VIEWS).forEach((v) => { $(v).hidden = v !== name; });
    document.querySelectorAll('.tabs a').forEach((a) => { if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('view-title').textContent = VIEWS[name];
    if (first !== true) { scrollTo(0, 0); $('view-title').focus({ preventScroll: true }); }
    if (name === 'pasar') drawCharts();
  }

  // ---------- Pasar ----------
  const shortDate = (d) => L.parse(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const when = (q) => (q.date === today() ? 'Data hari ini' : `Data terakhir ${L.parse(q.date).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}`);
  const move = (p) => (p == null ? 'perubahan harian tidak tersedia' : Math.abs(p) < 0.005 ? 'tidak berubah' : `${p > 0 ? '▲ naik' : '▼ turun'} ${L.pct(p)}`);
  function sinceText(points, thing) {
    if (points.length < 2) return '';
    const a = points[0]; const b = points[points.length - 1];
    return `Contoh: Rp\u00a0100.000 yang mengikuti ${thing} sejak ${L.longDate(a.d)} menjadi sekitar ${L.rp((100000 * b.v) / a.v)}, belum termasuk biaya.`;
  }

  // series: [{ name, points }], paling banyak dua. Semua garis memakai sumbu yang sama.
  function lineChart(el, series, tick, full) {
    const W = el.clientWidth; const H = 150; const left = 58; const right = 10; const top = 10; const bottom = 24;
    if (!W) return;
    const days = [...new Set(series.flatMap((s) => s.points.map((p) => p.d)))].sort();
    const at0 = new Map(days.map((d, i) => [d, i])); const two = series.length > 1;
    const vals = series.flatMap((s) => s.points.map((p) => p.v));
    const lo = Math.min(...vals); const hi = Math.max(...vals);
    const rough = (hi - lo || hi * 0.01) / 3; const mag = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= rough);
    const y0 = Math.floor(lo / step) * step; const y1 = Math.max(Math.ceil(hi / step) * step, y0 + step);
    const last = days.length - 1;
    const x = (i) => left + (i / last) * (W - left - right);
    const y = (v) => top + (1 - (v - y0) / (y1 - y0)) * (H - top - bottom);
    let grid = '';
    for (let v = y0; v <= y1 + step / 2; v += step) grid += `<line class="grid" x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${tick(v)}</text>`;
    const paths = series.map((s) => s.points.map((p, i) => `${i ? 'L' : 'M'}${x(at0.get(p.d)).toFixed(1)} ${y(p.v).toFixed(1)}`).join(''));
    // Harga yang berlaku di hari itu: catatan terakhir sampai tanggal tersebut.
    const valueAt = (s, i) => { let r = null; for (const p of s.points) if (p.d <= days[i]) r = p; return r; };
    const say = series.map((s) => `${two ? `${s.name} ` : ''}dari ${full(s.points[0].v)} ke ${full(s.points[s.points.length - 1].v)}`).join(', ');
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Grafik ${shortDate(days[0])} sampai ${shortDate(days[last])}, ${say}. Tombol panah kiri dan kanan untuk membaca tiap hari.">
      ${grid}${two ? '' : `<path class="area" d="${paths[0]}L${x(last)} ${H - bottom}L${left} ${H - bottom}Z"/>`}${paths.map((p, i) => `<path class="line s${i}" d="${p}"/>`).join('')}
      <text x="${left}" y="${H - 5}">${shortDate(days[0])}</text><text x="${W - right}" y="${H - 5}" text-anchor="end">${shortDate(days[last])}</text>
      <line class="cross" y1="${top}" y2="${H - bottom}" visibility="hidden"/>${series.map((s, i) => `<circle class="dot s${i}" r="5"/>`).join('')}</svg><div class="tooltip" hidden></div>`;
    const svg = el.firstElementChild; const tip = el.lastElementChild; const dots = [...svg.querySelectorAll('.dot')]; const cross = svg.querySelector('.cross');
    let at = last;
    const place = (i) => series.forEach((s, k) => { const p = valueAt(s, i); dots[k].style.display = p ? '' : 'none'; if (p) { dots[k].setAttribute('cx', x(i)); dots[k].setAttribute('cy', y(p.v)); } });
    const rest = () => series.forEach((s, k) => { const p = s.points[s.points.length - 1]; dots[k].style.display = ''; dots[k].setAttribute('cx', x(at0.get(p.d))); dots[k].setAttribute('cy', y(p.v)); });
    rest();
    const show = (i) => {
      at = Math.max(0, Math.min(last, i)); place(at);
      cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at)); cross.setAttribute('visibility', 'visible');
      const now = series.map((s) => [s, valueAt(s, at)]).filter(([, p]) => p);
      tip.innerHTML = two ? `${shortDate(days[at])}${now.map(([s, p]) => `<br>${s.name} ${full(p.v)}`).join('')}` : `${shortDate(days[at])}: ${full(now[0][1].v)}`; tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.max(half, Math.min(W - half, x(at)))}px`;
      // Pindah ke bawah kalau garisnya ada di balik tooltip.
      tip.style.top = Math.min(...now.map(([, p]) => y(p.v))) < tip.offsetHeight + 12 ? `${H - bottom - tip.offsetHeight - 2}px` : '0';
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); at = last; rest(); };
    svg.onpointermove = (e) => show(Math.round(((e.clientX - svg.getBoundingClientRect().left - left) / (W - left - right)) * last));
    svg.onpointerdown = svg.onpointermove;
    svg.onpointerleave = hide; svg.onblur = hide; svg.onfocus = () => { if (svg.matches(':focus-visible')) show(last); };
    svg.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
  }

  const plain = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 0 });
  const juta = (v) => `${(v / 1e6).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} jt`;
  let charts = [];
  const drawCharts = () => charts.forEach((c) => { const el = $(c.id); if (el) lineChart(el, c.series, c.tick, c.full); });
  const tableOf = (series, full) => {
    const days = [...new Set(series.flatMap((s) => s.points.map((p) => p.d)))].sort().reverse(); const maps = series.map((s) => new Map(s.points.map((p) => [p.d, p.v])));
    return `<details><summary>Lihat angka harian</summary><table><tr><th scope="col">Tanggal</th>${series.map((s) => `<th scope="col">${s.name || 'Nilai'}</th>`).join('')}</tr>${days.map((d) => `<tr><td>${shortDate(d)}</td>${maps.map((m) => `<td>${m.has(d) ? full(m.get(d)) : '-'}</td>`).join('')}</tr>`).join('')}</table></details>`;
  };

  // Hasil uji aturan tren pada harga harian 2016-2026: berapa persen harga lebih tinggi 3 bulan kemudian, dibanding hari biasa.
  const PROOF = { ihsg: { name: 'IHSG', naik: 47, turun: 61, campuran: 57, biasa: 53 }, gold: { name: 'emas (dalam dolar)', naik: 66, turun: 72, campuran: 53, biasa: 66 } };
  const TREND = { naik: 'tren naik', turun: 'tren turun', campuran: 'arah belum jelas' };
  const proofText = (p, trend) => `Aturan ini kami uji pada harga ${p.name} dari 2016 sampai 2026. Setelah tanda "${TREND[trend]}", harganya lebih tinggi 3 bulan kemudian pada <b>${p[trend]}%</b> kejadian. Di hari biasa <b>${p.biasa}%</b>. ${trend === 'turun' ? 'Artinya, tanda turun tidak berarti harga akan terus turun.' : trend === 'naik' ? 'Artinya, tanda naik tidak membuat kenaikan lebih mungkin terjadi.' : 'Artinya, tanda ini tidak memberi kepastian.'} Jangan mengambil keputusan dari tanda ini saja.`;
  function analysis(long, fmt, proof) {
    const m = L.analyze(long);
    if (!m) return '<p class="sub">Analisis muncul setelah riwayat harga setahun berhasil dimuat.</p>';
    const v = L.marketView(m, fmt); const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    return `<div class="analysis"><div class="tip">${ICON[v.tone]}<div><h3>${v.title}</h3><p>${esc(v.body)}</p></div></div>
      <h4>Kapan orang biasanya membeli</h4>${list(v.buy)}<h4>Kapan orang biasanya menjual</h4>${list(v.sell)}
      <div class="proof"><h4>Seberapa bisa dipercaya?</h4><p>${proofText(proof, m.trend)}</p></div>
      <details><summary>Lihat dasar analisisnya</summary><dl>${v.reads.map(([t, b]) => `<dt>${esc(t)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></details></div>`;
  }

  function quote({ id, name, price, unit, q, moveText, points, movePoints = points, tick, full, explain, thing, long, proof, label = '', second = null, note = '' }) {
    const series = [{ name: label, points }, ...(second ? [second] : [])].filter((s) => s.points.length > 1);
    if (series.length) charts.push({ id, series, tick, full });
    const keys = second && series.length > 1 ? `<div class="legend">${series.map((s, i) => `<span><i class="s${i}"></i>${s.name}</span>`).join('')}</div>` : '';
    return `<article class="quote"><h3>${name}</h3><p class="price">${price} <small>${unit}</small></p><p>${moveText}</p>
      <p class="sub">${when(q)}, ${esc(q.source)}${q.stale ? '. Sumber sedang tidak bisa dihubungi, ini data simpanan' : ''}</p>
      ${note}${series.length ? `${keys}<div class="chart" id="${id}"></div>` : ''}<p>${explain} ${L.describeMove(movePoints, q.changePct)} ${sinceText(points, thing)}</p>
      ${analysis(long, full, proof)}
      ${series.length ? tableOf(series, full) : ''}</article>`;
  }

  function renderMarket() {
    charts = [];
    const { ihsg, gold, usdidr, goldid } = market.items; const local = goldid?.points?.length ? goldid : null;
    const g = L.goldInRupiah(gold, usdidr);
    const missing = (name) => `<article class="quote"><h3>${name}</h3><p class="empty">Data belum bisa diambil. Periksa koneksi internet, lalu tekan Muat ulang.</p></article>`;
    const a = ihsg ? quote({
      id: 'chart-ihsg', name: 'Saham Indonesia (IHSG)', price: ihsg.price.toLocaleString('id-ID', { maximumFractionDigits: 1 }), unit: 'poin', q: ihsg,
      moveText: move(ihsg.changePct), points: ihsg.points, tick: plain, full: plain, thing: 'IHSG',
      long: L.readLong(ihsg.long), proof: PROOF.ihsg,
      explain: 'IHSG merangkum harga saham di Bursa Efek Indonesia.',
    }) : missing('Saham Indonesia (IHSG)');
    const b = g ? quote({
      id: 'chart-gold', name: 'Emas dunia dan Indonesia', label: 'Emas dunia', second: local && { name: 'Pegadaian', points: local.points },
      note: local ? `<p style="margin-top:10px"><b>Di Indonesia: ${L.rp(local.price)}</b> untuk 1 gram emas batangan Pegadaian, ${L.pct((local.price / g.price - 1) * 100, 0)} lebih ${local.price >= g.price ? 'tinggi' : 'rendah'} dari harga dunia.</p><p class="sub">Data ${shortDate(local.date)}, ${esc(local.source)}</p>` : '', price: L.rp(g.price), unit: 'per gram', q: gold,
      moveText: gold.changePct == null ? move(null) : `${move(gold.changePct)} dalam dolar`, points: g.points, movePoints: gold.points, tick: juta, full: L.rp, thing: 'harga ini',
      long: L.goldInRupiah({ ...gold, points: L.readLong(gold.long) }, { ...usdidr, points: L.readLong(usdidr.long) }).points, proof: PROOF.gold,
      explain: 'Harga dunia dirupiahkan per gram. Harga di Indonesia lebih tinggi karena ada biaya cetak dan keuntungan penjual, dan harga jual kembalinya lebih rendah.',
    }) : missing('Emas dunia dan Indonesia');
    const fx = usdidr ? `<p class="sub" style="padding-top:12px">Kurs ${L.rp(usdidr.price)} per dolar AS. Saat rupiah melemah, harga emas dalam rupiah ikut naik.</p>` : '';
    $('market').innerHTML = `<div class="quotes">${a}${b}</div>${fx}`;
    renderStocks();
    drawCharts();
  }

  // ---------- Saham dan rumus penilaiannya ----------
  const VALUE = {
    murah: ['good', 'Jauh di bawah nilai wajar', (r) => `Harganya sudah di bawah batas aman ${L.rp(r.safe)}. Menurut rumusnya, di titik seperti inilah pembeli ala Graham dan Buffett mulai tertarik, setelah memastikan perusahaannya sehat.`],
    bawah: ['info', 'Di bawah nilai wajar', (r) => `Harganya lebih rendah dari hitungan rumus, tetapi belum melewati batas aman ${L.rp(r.safe)}.`],
    antara: ['info', 'Di sekitar nilai wajar', (r) => `Rumusnya berbeda pendapat: nilainya antara ${L.rp(r.low)} dan ${L.rp(r.high)}.`],
    atas: ['warn', 'Di atas nilai wajar', (r) => `Harganya lebih tinggi dari semua hitungan rumus. Pembeli ala Graham dan Buffett biasanya menunggu. Pasar mungkin memperkirakan labanya akan tumbuh cepat.`],
    kosong: ['open', 'Belum bisa dinilai', () => 'Rumus ini hanya cocok untuk perusahaan yang selalu untung dalam beberapa tahun terakhir dan laporannya lengkap.'],
  };
  const n1 = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  const pctSigned = (x) => `${x < 0 ? '−' : ''}${L.pct(x * 100, 0)}`;
  const signed = (x) => `${x < 0 ? 'turun' : 'naik'} ${L.pct(x * 100, 0)}`;
  const MODELS = {
    graham: ['Graham Number (Benjamin Graham)', (r) => `√(22,5 × laba per saham ${L.rp(r.eps)} × modal per saham ${L.rp(r.book)})`],
    buffett: ['Owner earnings (Warren Buffett)', () => 'Rata-rata arus kas bebas per saham, diproyeksikan 10 tahun, lalu dihitung nilainya sekarang dengan hasil 12% setahun. Pertumbuhannya dibatasi paling tinggi 5%.'],
    bank: ['Nilai wajar bank (model Gordon)', (r) => `Modal per saham ${L.rp(r.book)} × (ROE ${L.pct(r.roe * 100, 0)} − 5%) ÷ (12% − 5%)`],
  };
  const CHECKS = {
    roe: ['Untung besar dari modalnya (Buffett)', (v) => `ROE rata-rata ${pctSigned(v)}, patokannya minimal 15%.`],
    laba: ['Selalu untung dan bertumbuh (Buffett)', (v) => (v === null ? 'Pernah rugi dalam beberapa tahun terakhir.' : `Laba ${signed(v)} per tahun.`)],
    utang: ['Utangnya kecil (Buffett)', (v) => `Utang ${L.pct(v * 100, 0)} dari modal, patokannya paling tinggi 50%.`],
    kas: ['Kasnya selalu positif (Buffett)', ([a, b]) => `Arus kas bebasnya positif di ${a} dari ${b} tahun terakhir.`],
    pe: ['Harga wajar terhadap laba (Graham)', (v) => (v === null ? 'Perusahaan sedang rugi.' : `PER ${n1(v)} kali, patokannya paling tinggi 15.`)],
    peg: ['Harga sepadan dengan pertumbuhan (Peter Lynch)', (v) => (v === null ? 'Labanya tidak bertumbuh.' : `PEG ${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })}, patokannya paling tinggi 1.`)],
  };
  const valued = () => (Array.isArray(market?.stocks) ? market.stocks : []).filter((s) => s && L.STOCKS[s.code]).map((s) => ({ s, r: L.valuate(s, market.items.usdidr?.price) }));
  function renderStocks() {
    const list = valued(); $('stocks-card').hidden = !list.length;
    $('stocks').innerHTML = list.map(({ s, r }) => `<button type="button" class="item stock" data-stock="${r.code}"><span class="ticker">${r.code}</span><span><b>${r.name}</b><small>${r.sector}</small></span><span>${L.rp(s.price)}<small>${VALUE[r.status][1]}</small>${r.falling ? '<small>Laba menurun</small>' : ''}</span></button>`).join('');
  }
  $('stocks').onclick = (e) => { const b = e.target.closest('[data-stock]'); if (b) openStock(b.dataset.stock); };
  function openStock(code) {
    const { s, r } = valued().find((x) => x.r.code === code); const v = VALUE[r.status];
    const trend = s.ma200 ? `Rata-rata 200 hari ${L.rp(s.ma200)}, jadi harganya sedang ${s.price >= s.ma200 ? 'di atas' : 'di bawah'} tren jangka panjang. ` : '';
    openPanel(`${r.name} (${r.code})`, `<p class="price">${L.rp(s.price)} <small>per saham</small></p><p>${move(s.changePct)}</p><p class="sub">${when(s)}. Dijual per lot isi 100 saham, atau ${L.rp(s.price * 100)}.</p>
      <div class="analysis"><div class="tip">${ICON[r.falling ? 'warn' : v[0]]}<div><h3>${v[1]}${r.falling ? ', tetapi labanya menurun' : ''}</h3><p>${v[2](r)}${r.falling ? ` Laba tahunannya ${signed(r.growth)} per tahun, sehingga hitungan ini bisa terlalu tinggi.` : ''}</p></div></div>
      ${r.models.length ? `<h4>Kapan menarik dan kapan mahal</h4><ul><li><b>Batas aman untuk membeli:</b> ${L.rp(r.safe)} atau kurang. Itu 25% di bawah nilai wajar terendah (margin of safety).</li><li><b>Dianggap mahal:</b> di atas ${L.rp(r.high)}. Sebagian orang mulai menjual di titik ini, atau saat perusahaannya memburuk.</li></ul>
      <h4>Hitungan nilai wajar</h4><dl>${r.models.map((m) => `<dt class="pair"><span>${MODELS[m.key][0]}</span><span>${L.rp(m.value)}</span></dt><dd>${MODELS[m.key][1](r)}</dd>`).join('')}</dl>` : ''}
      ${r.checks.length ? `<h4>Pemeriksaan perusahaan: ${r.checks.filter((c) => c.ok).length} dari ${r.checks.length} terpenuhi</h4><ul class="checks">${r.checks.map((c) => `<li>${c.ok ? ICON.good : ICON.open}<div><b>${CHECKS[c.key][0]}</b><p>${CHECKS[c.key][1](c.value)}</p></div></li>`).join('')}</ul>
      <p class="sub">${trend}PBV ${r.pbv > 0 ? n1(r.pbv) : '-'} kali. Dividen sekitar ${L.pct(r.yieldPct * 100, 1)} setahun. Laporan keuangan sampai ${L.parse(r.date).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}, Yahoo Finance.</p>` : ''}
      <div class="proof"><h4>Seberapa bisa dipercaya?</h4><p>Rumus ini belum kami uji di masa lalu, dan hasilnya berubah banyak kalau asumsinya diubah. Harga murah bisa berarti perusahaannya sedang bermasalah. Baca laporan dan beritanya dulu, dan jangan taruh semua uang di satu saham.</p></div></div>`);
  }

  // Tanpa server Sisaku (di HP), emas dan kurs diambil langsung. Sumber ini hanya punya harga terakhir, tanpa grafik.
  async function directMarket(ihsg = savedMarket()?.items.ihsg) {
    const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    const [gold, fx] = await Promise.allSettled([get('https://api.gold-api.com/price/XAU'), get('https://open.er-api.com/v6/latest/USD')]);
    // IHSG tidak punya sumber langsung, jadi pakai data terakhir yang pernah tersimpan.
    const items = { ihsg: ihsg || null, gold: null, usdidr: null, goldid: savedMarket()?.items.goldid || null };
    if (gold.value?.price > 0) items.gold = { price: gold.value.price, changePct: null, points: [], date: String(gold.value.updatedAt).slice(0, 10), source: 'gold-api.com' };
    if (fx.value?.rates?.IDR > 0) items.usdidr = { price: fx.value.rates.IDR, changePct: null, points: [], date: new Date(fx.value.time_last_update_unix * 1000).toISOString().slice(0, 10), source: 'exchangerate-api.com' };
    if (!items.gold && !items.usdidr) throw new Error('semua sumber gagal');
    return { items, stocks: savedMarket()?.stocks };
  }
  async function fetchMarket() {
    // Di komputer data datang dari server.ps1; di alamat internet dari market.json yang diperbarui GitHub Actions.
    try {
      const r = await fetch(isLocal ? 'api/market' : 'market.json', { cache: 'no-cache', signal: AbortSignal.timeout(isLocal ? 60000 : 15000) });
      if (!r.ok) throw new Error(String(r.status));
      const m = await r.json();
      // Kalau pembaruan otomatis berhenti, emas dan kurs tetap diambil langsung.
      if (Date.now() - Date.parse(m.fetchedAt) > 2 * 864e5) {
        if (m.items.ihsg) m.items.ihsg.stale = true;
        try { const d = await directMarket(m.items.ihsg); d.items.gold ||= m.items.gold; d.items.usdidr ||= m.items.usdidr; d.stocks = m.stocks; d.items.goldid = m.items.goldid; return d; } catch { /* pakai data terakhir */ }
      }
      return m;
    } catch { return directMarket(); }
  }
  const MARKET_KEY = `${KEY}-pasar`;
  // Data terakhir disimpan supaya halaman Pasar tetap berisi saat offline.
  function savedMarket() {
    try { const m = JSON.parse(localStorage.getItem(MARKET_KEY)); Object.values(m.items).forEach((q) => { if (q) q.stale = true; }); return m; } catch { return null; }
  }
  async function loadMarket() {
    const btn = $('refresh-market');
    btn.disabled = true; btn.textContent = 'Memuat…';
    if (!market) $('market').innerHTML = $('market-mini').innerHTML = '<p class="empty">Mengambil data pasar…</p>';
    try {
      market = await fetchMarket();
      try { localStorage.setItem(MARKET_KEY, JSON.stringify(market)); } catch { /* penyimpanan penuh; tidak penting untuk pasar */ }
      renderMarket(); renderMini();
    } catch {
      if (!market && (market = savedMarket())) { renderMarket(); renderMini(); } else if (!market) $('market').innerHTML = '<p class="empty">Data pasar belum bisa diambil. Pastikan internet tersambung, lalu tekan Muat ulang. Catatan keuanganmu tetap bisa dipakai.</p>';
      else toast('Data pasar gagal dimuat ulang. Yang tampil masih data sebelumnya.');
    }
    if (!market) renderMini();
    btn.disabled = false; btn.textContent = 'Muat ulang';
  }

  // Kartu kecil di Beranda; rinciannya di halaman Pasar.
  function renderMini() {
    if (!market) { $('market-mini').innerHTML = '<p class="empty">Data pasar belum bisa diambil. Catatanmu tetap bisa dipakai.</p>'; return; }
    const { ihsg, gold, usdidr } = market.items; const g = L.goldInRupiah(gold, usdidr);
    const spark = (pts) => {
      if (pts.length < 2) return '';
      const v = pts.map((p) => p.v); const lo = Math.min(...v); const span = Math.max(...v) - lo || 1;
      return `<svg viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><path class="line" d="${v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 100).toFixed(1)} ${(42 - ((y - lo) / span) * 40).toFixed(1)}`).join('')}"/></svg>`;
    };
    const card = (name, value, q, pts, extra) => `<a class="mini" href="#pasar">${name}<b>${value}</b>${spark(pts)}<small>${move(q.changePct)}${q.changePct == null ? '' : extra}</small><small>${q.date === today() ? 'Hari ini' : `Data ${shortDate(q.date)}`}</small></a>`;
    const none = (name) => `<div class="mini">${name}<small>Data belum tersedia</small></div>`;
    $('market-mini').innerHTML = `<div class="minis">${ihsg ? card('Saham (IHSG)', ihsg.price.toLocaleString('id-ID', { maximumFractionDigits: 1 }), ihsg, ihsg.points, '') : none('Saham (IHSG)')}${g ? card('Emas per gram', L.rp(g.price), gold, g.points, ' (dolar)') : none('Emas per gram')}</div>`;
  }

  // ---------- Pemberitahuan dan urungkan ----------
  let toastTimer;
  function snapshot() { const old = structuredClone(state); return () => { state = old; save(); render(); }; }
  function toast(text, undo) {
    const el = $('toast'); const btn = el.querySelector('button');
    el.querySelector('span').textContent = text; btn.hidden = !undo; el.hidden = false;
    btn.onclick = () => { undo(); el.hidden = true; };
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 7000);
  }
  function addTx(t) {
    const undo = snapshot(); const wasDemo = state.demo;
    // Catatan asli pertama menggantikan data contoh, supaya tidak tercampur.
    if (wasDemo) state = { txs: [], settings: freshSettings(), plan: null, demo: false };
    const tx = { id: crypto.randomUUID(), ...t };
    state.txs.push(tx);
    month = t.date.slice(0, 7); filter = null;
    save(); render();
    toast(wasDemo ? 'Data contoh dihapus, catatan pertamamu disimpan.' : `${t.note || catsOf(t.type)[t.cat].name} ${L.rp(t.amount)} disimpan.`, undo);
    if (L.isSurprise(tx, state.txs, state.settings, today(), state.plan)) openCover(tx, true);
  }

  // ---------- Lembar nominal: pilihan cepat dan tombol angka ----------
  const closeBtn = `<button type="button" class="round" data-close aria-label="Tutup">${icon('close')}</button>`;
  // o: { title, badge, chips, amount, zero, cta, date, note, cats, type, cat, instant, onSave, onDelete, onType }
  function openSheet(o) {
    const el = $('sheet');
    let amount = o.amount || 0; let date = o.date; let cat = o.cat;
    el.innerHTML = `<div class="sheet-head">${o.badge || ''}<h2 id="sheet-title">${esc(o.title)}</h2>${closeBtn}</div>
      ${o.cats ? `<div class="row-chips" data-cats></div>` : ''}
      ${date ? `<div class="row-chips" data-dates></div>` : ''}
      ${o.chips?.length ? `${o.instant ? '<p class="hint">Ketuk nominal, langsung tersimpan.</p>' : ''}<div class="chips" data-chips></div>` : ''}
      <p class="typed" aria-live="polite"></p>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '000', 0].map((k) => `<button type="button" data-key="${k}">${k}</button>`).join('')}<button type="button" data-key="del" aria-label="Hapus angka terakhir">${icon('erase')}</button></div>
      ${o.note === undefined ? '' : `<label class="field"><span>Keterangan (boleh kosong)</span><input maxlength="80" autocomplete="off" data-note value="${esc(o.note)}"></label>`}
      <p class="error" role="alert" hidden></p>
      <button type="button" class="primary full" data-save>${o.cta || 'Simpan'}</button>
      ${o.onDelete ? '<button type="button" class="soft full danger" data-delete style="margin-top:8px">Hapus catatan</button>' : ''}`;
    const q = (s) => el.querySelector(s);
    const done = (value) => {
      if (!value && !o.zero) { q('.error').textContent = 'Pilih atau ketuk nominalnya dulu.'; q('.error').hidden = false; return; }
      const max = o.max;
      if (max !== undefined && value > max) { q('.error').textContent = `${o.maxName || 'Tabunganmu'} ${L.rp(max)}. Pilih nominal yang lebih kecil.`; q('.error').hidden = false; return; }
      el.close(); o.onSave({ amount: value, date, cat, note: q('[data-note]')?.value.trim() ?? '' });
    };
    const drawAmount = () => {
      q('.typed').textContent = L.rp(amount); q('.typed').classList.toggle('zero', !amount);
      el.querySelectorAll('[data-amt]').forEach((c) => c.setAttribute('aria-pressed', !o.instant && Number(c.dataset.amt) === amount));
      if (amount) q('.error').hidden = true;
    };
    const drawChips = () => {
      if (!q('[data-chips]')) return;
      const list = typeof o.chips === 'function' ? o.chips(cat) : o.chips;
      q('[data-chips]').innerHTML = list.map((n) => `<button type="button" class="chip" data-amt="${n}">${n ? L.short(n) : 'Tidak ada'}</button>`).join('');
      drawAmount();
    };
    const drawDates = () => {
      if (!date) return;
      const y = L.addDays(today(), -1); const other = date !== today() && date !== y;
      q('[data-dates]').innerHTML = `<button type="button" class="chip" data-d="${today()}" aria-pressed="${date === today()}">Hari ini</button><button type="button" class="chip" data-d="${y}" aria-pressed="${date === y}">Kemarin</button>
        <label class="chip date-pick" ${other ? 'style="background:var(--sun);color:var(--sun-ink)"' : ''}>${other ? L.longDate(date) : 'Tanggal lain'}<input type="date" aria-label="Tanggal lain" max="${today()}" value="${date}"></label>`;
      const input = q('[type=date]');
      input.onclick = () => { try { input.showPicker(); } catch { /* browser lama membuka sendiri */ } };
      input.onchange = () => { if (input.value && input.value <= today()) date = input.value; drawDates(); };
    };
    const drawCats = () => {
      if (o.cats) q('[data-cats]').innerHTML = o.cats.map((c) => `<button type="button" class="chip" data-c="${c}" aria-pressed="${c === cat}">${esc(o.type === 'in' ? L.IN[c].name : TILE[c])}</button>`).join('');
    };
    drawCats(); drawDates(); drawChips(); drawAmount();
    const key = (k) => {
      const next = k === 'del' ? Math.floor(amount / 10) : k === '000' ? amount * 1000 : amount * 10 + Number(k);
      if (next <= 9999999999) amount = next;
      drawAmount();
    };
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) { if (e.target === el) el.close(); return; }
      const d = b.dataset;
      if (d.key) key(d.key);
      else if (d.amt !== undefined) { if (o.instant) done(Number(d.amt)); else { amount = Number(d.amt); drawAmount(); } }
      else if (d.d) { date = d.d; drawDates(); q(`[data-d="${date}"]`).focus(); }
      else if (d.c) { cat = d.c; drawCats(); if (typeof o.chips === 'function') drawChips(); q(`[data-c="${cat}"]`).focus(); }
      else if ('save' in d) done(amount);
      else if ('delete' in d) { el.close(); o.onDelete(); }
      else if ('close' in d) el.close();
    };
    // Papan ketik tetap bisa dipakai di laptop.
    el.onkeydown = (e) => {
      if (e.target.matches('input') || e.ctrlKey || e.metaKey) return;
      if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del');
      else if (e.key === 'Enter' && amount && !e.target.closest('button:not([data-key])')) { e.preventDefault(); done(amount); }
    };
    if (!el.open) el.showModal();
    el.scrollTop = 0;
  }

  // ---------- Kategori buatan sendiri ----------
  const CAT_IDEAS = ['Laundry', 'Skincare', 'Game', 'Donasi', 'Hadiah', 'Organisasi', 'Olahraga', 'Peliharaan'];
  const nameField = (value = '') => `<label class="field"><span>Nama kategori</span><input data-name maxlength="20" autocomplete="off" value="${esc(value)}"></label><p class="error" role="alert"></p>`;
  const sameName = (name) => Object.keys(TILE).find((c) => TILE[c].toLowerCase() === name.toLowerCase());
  function newCat(then) {
    const el = openPanel('Kategori baru', `<p class="fine">Ketuk salah satu, atau tulis namanya sendiri.</p><div class="row-chips">${CAT_IDEAS.filter((n) => !sameName(n)).map((n) => `<button type="button" class="chip" data-idea="${n}">${n}</button>`).join('')}</div>
      ${nameField()}<button type="button" class="primary full" data-add-cat>Tambah kategori</button>`);
    const create = (raw) => {
      const name = L.catName(raw);
      if (!name) { el.querySelector('.error').textContent = 'Tulis namanya dulu.'; return; }
      let id = sameName(name);
      if (!id) {
        const own = state.settings.cats || [];
        if (own.length >= 40) { el.querySelector('.error').textContent = 'Sudah ada 40 kategori. Hapus yang tidak dipakai lewat Pengaturan.'; return; }
        id = `x${Date.now().toString(36)}`; state.settings.cats = [...own, { id, name }]; save(); render();
      }
      then(id);
    };
    el.querySelectorAll('[data-idea]').forEach((b) => { b.onclick = () => create(b.dataset.idea); });
    el.querySelector('[data-add-cat]').onclick = () => create(el.querySelector('[data-name]').value);
    el.querySelector('[data-name]').onkeydown = (e) => { if (e.key === 'Enter') create(e.target.value); };
  }
  function manageCats() {
    const own = state.settings.cats || [];
    const el = openPanel('Kategori buatanmu', `${own.length ? `<div class="options">${own.map((c) => `<button type="button" class="option" data-own="${c.id}"><span>${esc(c.name)}</span><b>Ubah</b></button>`).join('')}</div>` : '<p class="fine">Belum ada. Kategori yang kamu buat muncul di Beranda bersama yang lain.</p>'}<button type="button" class="primary full" data-new-cat style="margin-top:14px">Tambah kategori</button>`);
    el.querySelector('[data-new-cat]').onclick = () => newCat(manageCats);
    el.querySelectorAll('[data-own]').forEach((b) => { b.onclick = () => editCat(b.dataset.own); });
  }
  function editCat(id) {
    const own = state.settings.cats; const old = own.find((c) => c.id === id);
    const el = openPanel('Ubah kategori', `${nameField(old.name)}<button type="button" class="primary full" data-rename>Simpan nama</button><button type="button" class="soft full danger" data-remove style="margin-top:8px">Hapus kategori</button><p class="fine" style="margin-top:12px">Kalau dihapus, catatannya tetap ada dan pindah ke Lainnya.</p>`);
    el.querySelector('[data-rename]').onclick = () => {
      const name = L.catName(el.querySelector('[data-name]').value); const same = name && sameName(name);
      if (!name || (same && same !== id)) { el.querySelector('.error').textContent = name ? 'Nama itu sudah dipakai.' : 'Tulis namanya dulu.'; return; }
      const undo = snapshot(); state.settings.cats = own.map((c) => (c.id === id ? { id, name } : c)); save(); render(); manageCats(); toast('Nama kategori diubah.', undo);
    };
    el.querySelector('[data-remove]').onclick = () => {
      const undo = snapshot(); filter = null;
      state.txs = state.txs.map((t) => (t.cat === id ? { ...t, cat: 'lain', note: t.note || old.name } : t));
      state.settings.cats = own.filter((c) => c.id !== id); el.close(); save(); render(); toast(`Kategori ${old.name} dihapus.`, undo);
    };
  }

  const surpriseBtn = `<button type="button" class="surprise" data-surprise>${icon('kejutan')}<span>Pengeluaran tak terduga<small>Lihat dampaknya, lalu sesuaikan rencana</small></span>${icon('next')}</button>`;
  function openAdd(cat) {
    const el = $('sheet');
    if (cat === 'baru') { newCat(openAdd); return; }
    if (!cat) {
      el.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Catat apa?</h2>${closeBtn}</div><div class="tiles">${outTiles()}${inTile}</div>${surpriseBtn}`;
      el.onkeydown = null;
      el.onclick = (e) => { const b = e.target.closest('button'); if (e.target === el || (b && 'close' in b.dataset)) el.close(); else if (b && 'surprise' in b.dataset) openSurprise(); else if (b) openAdd(b.dataset.add); };
      if (!el.open) el.showModal();
      return;
    }
    // Selama data contoh tampil, pilihan nominal jangan mengikuti data contoh.
    const src = state.demo ? { txs: [], plan: null } : state;
    if (cat === 'in') {
      openSheet({ title: 'Uang masuk', badge: `<span class="badge small k-in">${icon('masuk')}</span>`, type: 'in', cats: Object.keys(L.IN), cat: 'ortu', chips: (c) => L.amountsFor(c, src.txs, src.plan), date: today(), note: '', instant: true, onSave: (v) => addTx({ type: 'in', ...v }) });
    } else {
      openSheet({ title: L.OUT[cat].name, badge: badge(cat, 'out', true), cat, chips: L.amountsFor(cat, src.txs, src.plan), date: today(), note: '', instant: true, onSave: (v) => addTx({ type: 'out', ...v }) });
    }
  }
  function openEdit(id) {
    const t = state.txs.find((x) => x.id === id);
    openSheet({
      title: 'Ubah catatan', type: t.type, cats: Object.keys(catsOf(t.type)), cat: t.cat, amount: t.amount, date: t.date, note: t.note, cta: 'Simpan perubahan',
      onSave: (v) => {
        const next = { ...t, ...v }; const active = L.isActive(state.plan, today()) && next.date >= state.plan.start;
        if (t.extra && v.cat === 'tabungan') { delete next.extra; delete next.cover; delete next.reset; } else if (t.extra && !t.reset && active && (v.amount !== t.amount || t.date < state.plan.start)) { openCover(next); return; } else if (t.extra) next.cover = L.trimCover(t.cover, v.amount);
        const undo = snapshot(); state.txs = state.txs.map((x) => (x.id === id ? next : x)); month = v.date.slice(0, 7); save(); render(); toast('Perubahan disimpan.', undo); },
      onDelete: () => { const undo = snapshot(); state.txs = state.txs.filter((x) => x.id !== id); save(); render(); toast('Catatan dihapus.', undo); },
    });
  }
  $('tiles').onclick = (e) => { const b = e.target.closest('[data-add]'); if (b) openAdd(b.dataset.add); };
  $('add').onclick = () => openAdd();
  $('history').onclick = (e) => { const b = e.target.closest('[data-edit]'); if (b) openEdit(b.dataset.edit); };
  $('clear-filter').onclick = () => { filter = null; renderHistory(); };

  // ---------- Tabungan ----------
  function renderSavings() {
    const s = L.summary(state.txs, state.settings, today(), state.plan);
    const env = s.active ? L.envelopes(state.txs, state.plan, today()).find((e) => e.key === 'tabungan') : null;
    const left = s.savingLeft; const quick = left > 0 && s.balance >= left;
    const target = env && env.budget > 0;
    const taken = s.active ? state.txs.filter((t) => t.date >= state.plan.start && t.date <= today()).reduce((n, t) => n + (t.cat === 'ambil' ? t.amount : t.cover?.simpanan || 0), 0) : 0;
    $('savings').innerHTML = `<div class="head"><h2 id="savings-title">Tabungan</h2>${state.txs.some(isSaving) ? '<button type="button" class="plain" data-history>Riwayat</button>' : ''}</div>
      <p class="saved">${L.rp(s.saved)}</p><p class="sub">Terpisah dari Sisa uang, tidak ikut dihitung sebagai jatah harian.</p>
      ${target ? `<div class="meter" style="margin-top:14px"><i style="width:${Math.min(100, (env.spent / env.budget) * 100)}%"></i></div><p class="sub">Ditabung ${L.rp(env.spent)} dari target ${L.rp(env.budget)} sampai ${L.longDate(s.until)}${taken ? `, diambil ${L.rp(taken)}` : ''}</p>` : ''}
      <div class="pair" style="margin-top:14px"><button type="button" class="soft" data-put>${quick ? `Nabung ${L.short(left)}` : 'Nabung'}</button><button type="button" class="soft" data-take ${s.saved > 0 ? '' : 'disabled'}>Ambil</button></div>
      ${s.saved === 0 && !state.settings.savedStart ? '<button type="button" class="plain" data-start>Sudah punya tabungan? Isi jumlahnya</button>' : ''}`;
    const on = (sel, fn) => { const b = $('savings').querySelector(sel); if (b) b.onclick = fn; };
    on('[data-put]', () => (quick ? addTx({ type: 'out', cat: 'tabungan', amount: left, note: '', date: today() }) : openAdd('tabungan')));
    on('[data-take]', () => openSheet({
      title: 'Ambil dari tabungan', badge: badge('ambil', 'out', true), chips: [...new Set([...k(20, 50, 100, 200, 500).filter((n) => n < s.saved), s.saved])], date: today(), max: s.saved, cta: 'Pindahkan ke Sisa uang',
      onSave: (v) => addTx({ type: 'in', cat: 'ambil', ...v, note: '' }),
    }));
    on('[data-start]', editSavedStart);
    on('[data-history]', () => { filter = 'tabungan'; renderHistory(); location.hash = 'riwayat'; });
  }
  const isSaving = (t) => t.cat === 'tabungan' || t.cat === 'ambil' || !!t.cover?.simpanan;
  const editSavedStart = () => openSheet({ title: 'Tabungan yang sudah ada', chips: k(0, 100, 250, 500, 1000, 2000), amount: state.settings.savedStart, zero: true, onSave: (v) => { const undo = snapshot(); state.settings.savedStart = v.amount; save(); render(); drawSettings(); toast('Tabungan disimpan.', undo); } });

  // ---------- Pengeluaran tak terduga ----------
  const SURPRISE = [['Parfum', 'belanja'], ['Sepatu', 'belanja'], ['Baju', 'belanja'], ['HP atau laptop', 'belanja'], ['Servis motor', 'transport'], ['Berobat', 'sehat'], ['Hadiah atau acara', 'hiburan'], ['Lainnya', 'lain']];
  const SOURCE = {
    cadangan: ['Cadangan', 'Memang disiapkan untuk ini'], senang: ['Jatah jajan & hiburan', 'Jajan lebih sedikit sampai rencana selesai'],
    tabungan: ['Target nabung rencana ini', 'Yang belum sempat ditabung'], simpanan: ['Tabungan yang sudah ada', 'Mengurangi jumlah tabunganmu'], makan: ['Makan lebih hemat', 'Paling banyak 30% dari jatah makan'],
  };
  function openSurprise() {
    const el = $('sheet');
    el.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Pengeluaran tak terduga</h2>${closeBtn}</div><p class="hint">Pilih untuk apa. Kamu bisa melihat dampaknya dulu sebelum mencatat.</p>
      <div class="chips two">${SURPRISE.map(([n, c], i) => `<button type="button" class="chip with-badge" data-i="${i}">${badge(c, 'out', true)}<span>${n}</span></button>`).join('')}</div>`;
    el.onkeydown = null;
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (e.target === el || (b && 'close' in b.dataset)) { el.close(); return; }
      if (!b) return;
      const [name, cat] = SURPRISE[b.dataset.i];
      openSheet({ title: name === 'Lainnya' ? 'Pengeluaran tak terduga' : name, badge: badge(cat, 'out', true), chips: k(100, 250, 500, 750, 1000, 1500), date: today(), note: name === 'Lainnya' ? '' : name, cta: 'Lihat dampaknya', onSave: (v) => openCover({ id: crypto.randomUUID(), type: 'out', ...v, cat }) });
    };
    if (!el.open) el.showModal();
  }
  // Memperlihatkan dari mana uangnya diambil dan rencana sesudahnya. t boleh baru atau sudah tercatat.
  function openCover(t, known) {
    const el = $('planner'); const plan = state.plan; const T = today();
    const rest = state.txs.filter((x) => x.id !== t.id);
    const before = L.summary(rest, state.settings, T, plan);
    const inPlan = before.active && t.date >= plan.start;
    const have = inPlan ? L.coverSources(rest, state.settings, T, plan) : { ...L.coverSources(rest, state.settings, T, null) };
    const usable = Object.keys(SOURCE).filter((key) => have[key] > 0);
    let on = Object.keys(L.allocate(t.amount, have).cover);
    if (!inPlan) on = [];
    const make = () => { const { id, type, cat, amount, note, date } = t; const { cover, short } = L.allocate(amount, have, on); return { tx: { id, type, cat, amount, note, date, extra: true, cover }, cover, short }; };
    const draw = () => {
      const { tx, cover, short } = make(); const next = [...rest, tx];
      const after = L.summary(next, state.settings, T, plan);
      const floor = (n) => L.rp(Math.floor(n / 1000) * 1000);
      const rows = [['Sisa uang', L.rp(before.balance), L.rp(after.balance)]];
      if (before.active) rows.push(['Jatah per hari', floor(before.safeDaily), floor(after.safeDaily)]);
      rows.push(['Tabungan', L.rp(before.saved), L.rp(after.saved)]);
      if (inPlan) {
        const a = L.adjustedPlan(plan, rest); const b = L.adjustedPlan(plan, next);
        [['tabungan', 'Target nabung'], ['senang', 'Jatah jajan'], ['makan', 'Jatah makan']].forEach(([key, name]) => { if (a.budgets[key] !== b.budgets[key]) rows.push([name, L.rp(a.budgets[key]), L.rp(b.budgets[key])]); });
      }
      // Kalau tidak tertutup, hitung sampai kapan uangnya cukup untuk makan, transportasi, dan kebutuhan lain.
      let warn = '';
      if (after.balance < 0) warn = `Uangmu tidak cukup. Sisa uang akan minus ${L.rp(-after.balance)}.`;
      else if (inPlan && short > 0) {
        const need = L.envelopes(next, plan, T).filter((e) => ['makan', 'transport', 'kebutuhan'].includes(e.key)).reduce((n, e) => n + Math.max(0, e.budget - e.spent), 0) / after.daysLeft;
        const days = need ? Math.floor(Math.max(0, after.avail) / need) : after.daysLeft;
        warn = `Masih kurang ${L.rp(short)}. ${days < after.daysLeft ? (days < 1 ? `${after.billsLeft ? 'Setelah kos dan kuota disisihkan, uangnya' : 'Uangnya'} tidak cukup untuk makan dan kebutuhan harianmu.` : `Dengan biaya harianmu sekarang, uangnya cukup sampai ${L.longDate(L.addDays(T, days - 1))}, bukan ${L.longDate(plan.until)}.`) : 'Jatah harianmu ikut turun.'} ${usable.some((x) => !on.includes(x)) ? 'Nyalakan sumber lain, atau tunda dulu kalau bisa.' : 'Kalau bisa, tunda dulu atau cari yang lebih murah.'}`;
      }
      const y = el.scrollTop;
      el.innerHTML = `<div class="sheet-head"><h2 id="planner-title" tabindex="-1">${esc(t.note || TILE[t.cat])} ${L.rp(t.amount)}</h2>${closeBtn}</div>
        <div class="body"><p class="lead">${known ? 'Belanja ini di luar rencanamu. ' : ''}${usable.length ? 'Pilih dari mana uangnya diambil. Rencanamu langsung menyesuaikan.' : 'Tidak ada pos yang bisa dikurangi, jadi uangnya diambil dari Sisa uang.'}</p>
        ${usable.map((key) => `<button type="button" class="toggle" role="switch" aria-checked="${on.includes(key)}" data-src="${key}"><span><strong>${SOURCE[key][0]}</strong><br><small>${on.includes(key) && cover[key] ? `Dipakai ${L.rp(cover[key])} dari ${L.rp(have[key])}` : `${SOURCE[key][1]}. Ada ${L.rp(have[key])}`}</small></span><i></i></button>`).join('')}
        ${warn ? `<div class="tip">${ICON.warn}<div><h3>${short > 0 && inPlan ? 'Belum tertutup semua' : 'Perlu diperhatikan'}</h3><p>${warn}</p></div></div>` : inPlan ? `<div class="tip">${ICON.good}<div><h3>Rencana tetap cukup sampai ${L.longDate(plan.until)}</h3><p>Hanya pos yang kamu nyalakan yang berkurang.</p></div></div>` : ''}
        <table class="effect"><tr><th scope="col">Dampaknya</th><th scope="col">Sebelum</th><th scope="col">Sesudah</th></tr>${rows.map(([n, a, b]) => `<tr><th scope="row">${n}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</table></div>
        <button type="button" class="primary full" data-ok>${inPlan ? 'Catat dan sesuaikan rencana' : 'Catat pengeluaran'}</button>`;
      el.scrollTop = y;
    };
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if ('close' in d) el.close();
      else if (d.src) { on = on.includes(d.src) ? on.filter((x) => x !== d.src) : [...on, d.src]; draw(); el.querySelector(`[data-src="${d.src}"]`).focus({ preventScroll: true }); } else if ('ok' in d) {
        const undo = snapshot(); const { tx } = make();
        const at = state.txs.findIndex((x) => x.id === tx.id);
        if (at < 0) state.txs.push(tx); else state.txs[at] = tx;
        month = tx.date.slice(0, 7); filter = null; save(); render(); el.close(); toast(inPlan ? 'Dicatat. Rencanamu sudah disesuaikan.' : 'Pengeluaran dicatat.', undo);
      }
    };
    draw(); if (!el.open) el.showModal(); el.scrollTop = 0; $('planner-title').focus();
  }

  // ---------- Perencana: satu pertanyaan per layar ----------
  const k = (...n) => n.map((x) => x * 1000);
  const MEAL = k(0, 8, 10, 12, 15, 20, 25);
  const NONE = 'Tidak ada';
  // Tanggal akhir bila dana dipakai selama n bulan penuh mulai hari ini.
  const monthsAhead = (from, n) => { const d = L.parse(from); const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate(); return L.addDays(L.iso(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last))), -1); };
  const monthEnd = (m) => L.addDays(`${shiftMonth(m, 1)}-01`, -1);
  const MAX_DAYS = 366;

  const STEPS = [
    { title: 'Berapa dana yang kamu punya?', short: 'Dana', lead: () => 'Semua uang yang boleh dipakai untuk rencana ini.', ask: () => [{ key: 'fund', chips: k(300, 500, 1000, 1500, 2000, 3000), step: 50000 }] },
    { title: 'Harus cukup sampai kapan?', short: 'Tanggal', lead: () => 'Pilih tanggal berapa saja. Tanggal itu ikut dihitung.', ask: () => [{ key: 'until', calendar: true }] },
    { title: 'Kos dan kuota yang kamu bayar sendiri', short: 'Kos & kuota', lead: () => 'Pilih Tidak ada kalau dibayari atau tinggal di rumah.', ask: (a) => [
      { key: 'kos', name: 'Kos sekali bayar', chips: k(0, 500, 750, 1000, 1500), step: 50000 },
      ...(a.kos ? [{ key: 'kosTimes', name: `Berapa kali bayar kos sampai ${L.longDate(a.until)}?`, options: Array.from({ length: Math.min(13, L.guessKosTimes(L.planDays(a)) + 2) + 1 }, (_, i) => [i, i ? `${i} kali` : 'Sudah lunas']) }] : []),
      { key: 'kuota', name: 'Paket kuota sekali beli', chips: k(0, 25, 50, 75, 100), step: 5000 },
      ...(a.kuota ? [{ key: 'kuotaTimes', name: `Berapa kali beli kuota sampai ${L.longDate(a.until)}?`, options: Array.from({ length: Math.min(13, L.guessKuotaTimes(L.planDays(a)) + 2) + 1 }, (_, i) => [i, i ? `${i} kali` : 'Masih ada']) }] : [])] },
    { title: 'Harga makan di sekitarmu', short: 'Makan', lead: () => 'Harga sekali makan yang biasa kamu pilih, termasuk minum.', ask: () => [['pagi', 'Pagi'], ['siang', 'Siang'], ['malam', 'Malam']].map(([key, name]) => ({ key, name, chips: MEAL, none: 'Tidak beli', step: 1000 })) },
    { title: 'Sehari-hari naik apa?', short: 'Transportasi', lead: () => 'Pilih yang paling sering.', ask: (a) => [{ key: 'mode', modes: { motor: 'Motor sendiri', umum: 'Ojek atau angkot', jalan: 'Jalan kaki' } }, ...({
      motor: [{ key: 'ride', name: 'Sekali isi bensin', chips: k(15, 20, 25, 30, 40, 50), step: 5000 }, { key: 'every', name: 'Biasanya tahan berapa hari?', options: [2, 3, 4, 5, 7, 10, 14].map((n) => [n, `${n} hari`]), days: true }],
      umum: [{ key: 'ride', name: 'Ongkos pulang pergi sehari', chips: k(6, 10, 15, 20, 30, 40), step: 1000 }, { key: 'every', name: 'Seberapa sering?', options: [[1, 'Setiap hari'], [0, 'Senin sampai Jumat'], [2, '2 hari sekali'], [3, '3 hari sekali'], [5, '5 hari sekali']] }],
    }[a.mode] || [])] },
    { title: 'Kebutuhan lain', short: 'Lainnya', lead: (a) => `Sabun, laundry, fotokopi, obat. Isi totalnya untuk ${L.planDays(a)} hari, sampai ${L.longDate(a.until)}.`, ask: (a) => [{ key: 'lain', chips: (L.planDays(a) < 15 ? k(0, 10, 20, 30, 50, 100) : k(0, 50, 100, 150, 200, 300)).map((n) => n * Math.max(1, Math.round(L.planDays(a) / 30))), step: 10000 }] },
  ];

  // edit: mengubah rencana yang berjalan. Selain itu mulai rencana baru hari ini dengan harga lama sebagai isian awal.
  function openPlanner(edit) {
    const el = $('planner'); const old = state.demo ? null : state.plan;
    // seen: hasilnya sudah pernah tampil, jadi tiap bagian bisa diubah sendiri lalu langsung kembali ke hasil.
    let seen = !!(edit && old); let step = seen ? STEPS.length : 0;
    const a = old ? { ...old } : {};
    const balance = state.demo ? 0 : L.summary(state.txs, state.settings, today()).balance;
    if (!edit || !old) { a.start = today(); delete a.ended; delete a.nabung; delete a.jajan; delete a.until; delete a.kosTimes; delete a.kuotaTimes; delete a.lain; if (balance > 0) a.fund = balance; else delete a.fund; }
    // Selisih dana dengan yang sudah tercatat, supaya Sisa uang di Beranda sama dengan dana di rencana.
    const missingMoney = () => a.fund - (edit && old ? old.fund : balance);
    // Rencana baru dimulai dari uang yang tersisa, jadi penyesuaian lama tidak dibawa.
    const planTxs = () => (edit && old ? L.recover(state.txs, state.settings, today(), a) : []);
    let record = true;
    let shown = (a.until || today()).slice(0, 7);
    const asks = () => STEPS[step].ask(a);

    const calendar = () => {
      const first = L.parse(`${shown}-01`); const max = L.addDays(today(), MAX_DAYS - 1);
      const quick = [['Akhir bulan ini', monthEnd(today().slice(0, 7))], ['1 bulan', monthsAhead(today(), 1)], ['3 bulan', monthsAhead(today(), 3)], ['6 bulan', monthsAhead(today(), 6)]];
      const cells = Array.from({ length: Number(monthEnd(shown).slice(8)) }, (_, i) => {
        const d = `${shown}-${String(i + 1).padStart(2, '0')}`;
        return `<button type="button" class="chip ${a.until && d >= today() && d < a.until ? 'within' : ''}" data-until="${d}" aria-label="${L.longDate(d)}" aria-pressed="${a.until === d}" ${d < today() || d > max ? 'disabled' : ''}>${i + 1}</button>`;
      }).join('');
      return `<div class="row-chips">${quick.map(([n, d]) => `<button type="button" class="chip" data-until="${d}" data-quick aria-pressed="${a.until === d}">${n}</button>`).join('')}</div>
        <div class="cal-head"><button type="button" class="round" data-cal="-1" aria-label="Bulan sebelumnya" ${shown <= today().slice(0, 7) ? 'disabled' : ''}>${icon('back')}</button><b>${monthName(shown)}</b><button type="button" class="round" data-cal="1" aria-label="Bulan berikutnya" ${shown >= max.slice(0, 7) ? 'disabled' : ''}>${icon('next')}</button></div>
        <div class="days names" aria-hidden="true">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((n) => `<span>${n}</span>`).join('')}</div>
        <div class="days"><i style="grid-column:span ${(first.getDay() + 6) % 7 || 7};${(first.getDay() + 6) % 7 ? '' : 'display:none'}"></i>${cells}</div>
        <p class="picked" aria-live="polite">${a.until ? range(a) : 'Ketuk tanggal terakhir danamu dipakai.'}</p>`;
    };
    const block = (q) => {
      const v = a[q.key];
      if (q.calendar) return calendar();
      if (q.modes) return `<div class="chips modes question">${Object.entries(q.modes).map(([m, n]) => `<button type="button" class="chip" data-set="mode" data-v="${m}" aria-pressed="${v === m}">${icon(m)}${n}</button>`).join('')}</div>`;
      const stepper = (by, text, unit) => `<div class="stepper"><button type="button" data-by="${-by}" data-key="${q.key}" aria-label="Kurangi ${unit}">−</button><b aria-live="polite">${text}</b><button type="button" data-by="${by}" data-key="${q.key}" aria-label="Tambah ${unit}">+</button></div>`;
      if (q.options) return `<div class="question"><h3>${q.name}</h3><div class="row-chips">${q.options.map(([n, name]) => `<button type="button" class="chip" data-set="${q.key}" data-v="${n}" aria-pressed="${v === n}">${name}</button>`).join('')}</div>${q.days && v ? stepper(1, `${v} hari`, '1 hari') : ''}</div>`;
      const chips = q.key === 'fund' && balance > 0 && !edit ? [...new Set([balance, ...q.chips])].slice(0, 6).sort((x, y) => x - y) : q.chips;
      return `<div class="question">${q.name ? `<h3>${q.name}</h3>` : ''}<div class="${q.name ? 'row-chips' : 'chips'}">${chips.map((n) => `<button type="button" class="chip" data-set="${q.key}" data-v="${n}" aria-pressed="${v === n}">${n ? L.short(n) : q.none || NONE}</button>`).join('')}<button type="button" class="chip" data-other="${q.key}">Lainnya</button></div>
        ${v ? stepper(q.step, L.rp(v), L.short(q.step)) : ''}${q.key === 'fund' && balance > 0 && !edit ? `<p class="hint" style="margin-top:14px">Sisa uang di catatanmu ${L.rp(balance)}.</p>` : ''}</div>`;
    };
    // Sisa dana setelah biaya: pengguna bebas menentukan berapa ditabung dan berapa untuk jajan.
    const splits = () => { const p = L.makePlan(a); return { nabung: { name: 'Nabung', v: p.budgets.tabungan, max: p.left }, jajan: { name: 'Jajan & hiburan', v: p.budgets.senang, max: p.left - p.budgets.tabungan } }; };
    const splitter = () => {
      const p = L.makePlan(a); if (p.left <= 0) return '';
      const by = p.left >= 1000000 ? 50000 : p.left >= 200000 ? 10000 : 5000;
      return `<h3>Atur pembagian sisanya</h3>${Object.entries(splits()).map(([key, s]) => `<div class="question part"><h3>${s.name}</h3><div class="stepper"><button type="button" data-part="${key}" data-by="${-by}" aria-label="Kurangi ${s.name}" ${s.v <= 0 ? 'disabled' : ''}>−</button><button type="button" class="amount" data-type="${key}" aria-label="Ketik jumlah ${s.name}, sekarang ${L.rp(s.v)}">${L.rp(s.v)}</button><button type="button" data-part="${key}" data-by="${by}" aria-label="Tambah ${s.name}" ${s.v >= s.max ? 'disabled' : ''}>+</button></div></div>`).join('')}
        <p class="hint">Sisanya, ${L.rp(p.cadangan)}, jadi cadangan. Ketuk angkanya untuk mengetik sendiri.</p>${a.nabung !== undefined || a.jajan !== undefined ? '<button type="button" class="plain" data-auto>Kembalikan ke pembagian otomatis</button>' : ''}`;
    };
    const jumps = () => `<h3>Ada yang mau diubah?</h3><div class="row-chips">${STEPS.map((s, i) => `<button type="button" class="chip" data-jump="${i}">${s.short}</button>`).join('')}</div>`;
    const moneyNote = () => {
      const more = missingMoney();
      if (more > 0) return `<button type="button" class="toggle" role="switch" aria-checked="${record}" data-record><span>Catat ${L.rp(more)} sebagai uang masuk<br><small>Supaya Sisa uang di Beranda sesuai dengan danamu</small></span><i></i></button>`;
      if (more < 0 && !edit) return `<p class="hint" style="margin:16px 0">Catatanmu menunjukkan sisa ${L.rp(balance)}, lebih banyak dari dana ini. Jatah harian di Beranda dihitung dari sisa itu.</p>`;
      return '<div style="height:16px"></div>';
    };
    const draw = (moved) => {
      const s = STEPS[step];
      el.innerHTML = `<div class="sheet-head">${step && !(seen && !s) ? `<button type="button" class="round" data-back aria-label="Kembali">${icon('back')}</button>` : ''}<div class="steps" role="progressbar" aria-label="Langkah" aria-valuemin="0" aria-valuemax="${STEPS.length}" aria-valuenow="${step}"><i style="width:${((step + 0.4) / (STEPS.length + 0.4)) * 100}%"></i></div>${closeBtn}</div>`
        + (s ? `<div class="body"><h2 id="planner-title" tabindex="-1">${s.title}</h2><p class="lead">${s.lead(a)}</p>${asks().map(block).join('')}</div>
             <p class="error" role="alert"></p>${step > 1 ? '<p class="fine" style="text-align:center">Boleh dilewati. Yang kosong dianggap Rp 0.</p>' : ''}${seen ? '<button type="button" class="primary full" data-result>Lihat hasilnya</button>' : `<button type="button" class="primary full" data-next>${step === STEPS.length - 1 ? 'Hitung sekarang' : 'Lanjut'}</button>${step > 0 && step < STEPS.length - 1 ? '<button type="button" class="soft full" data-result style="margin-top:8px">Langsung hitung</button>' : ''}`}`
          : `<div class="body"><h2 id="planner-title" tabindex="-1">Ini pembagian danamu</h2>${planDetail(a, planTxs())}${jumps()}${splitter()}<h3>Saran untukmu</h3>${tipList(L.planTips(a, planTxs()))}${moneyNote()}</div>
             <button type="button" class="primary full" data-use>${edit && old ? 'Simpan perubahan' : 'Pakai rencana ini'}</button>`);
      if (moved) { el.scrollTop = 0; $('planner-title').focus({ preventScroll: true }); }
    };
    // Menggambar ulang tanpa kehilangan fokus dan posisi gulir.
    const redraw = (sel) => { const y = el.scrollTop; draw(); el.scrollTop = y; el.querySelector(sel)?.focus({ preventScroll: true }); };
    // Perkiraan kos mengikuti jangka waktu; begitu kos diisi, jumlah bayarnya langsung terpilih.
    const setValue = (key, value) => {
      if (key === 'mode' && a.mode !== value) { delete a.ride; delete a.every; }
      if ((key === 'until' && a.until !== value) || (key === 'kos' && !a.kos)) delete a.kosTimes;
      if ((key === 'until' && a.until !== value) || (key === 'kuota' && !a.kuota)) delete a.kuotaTimes;
      if (key === 'until' && a.until !== value && !seen) delete a.lain;
      a[key] = value;
      if (a.kos && a.until && a.kosTimes === undefined) a.kosTimes = L.guessKosTimes(L.planDays(a));
      if (a.kuota && a.until && a.kuotaTimes === undefined) a.kuotaTimes = L.guessKuotaTimes(L.planDays(a));
    };
    // Hanya dana dan tanggal yang wajib. Langkah lain boleh dilewati.
    const complain = () => {
      const bad = !a.fund ? 0 : !a.until ? 1 : -1; if (bad < 0 || bad > step) return false;
      if (bad !== step) { step = bad; draw(true); }
      el.querySelector('.error').textContent = bad ? 'Pilih tanggalnya dulu.' : 'Isi danamu dulu.'; return true;
    };
    const result = () => {
      if (complain()) return;
      for (const key of ['kos', 'kuota', 'pagi', 'siang', 'malam', 'lain']) a[key] ??= 0;
      a.mode ??= 'jalan'; if (a.mode === 'jalan') { a.ride = 0; a.every = 1; } a.ride ??= 0; a.every ??= 1;
      if (!a.kos) a.kosTimes = 0; if (!a.kuota) a.kuotaTimes = 0;
      a.kosTimes ??= L.guessKosTimes(L.planDays(a)); a.kuotaTimes ??= L.guessKuotaTimes(L.planDays(a));
      seen = true; step = STEPS.length; draw(true);
    };
    const next = () => { if (step === STEPS.length - 1) { result(); return; } if (complain()) return; step += 1; draw(true); };
    const use = () => {
      const undo = snapshot(); const more = missingMoney(); const first = edit || balance <= 0;
      if (state.demo) state = { txs: [], settings: freshSettings(), plan: null, demo: false };
      state.plan = cleanPlan(a);
      if (edit) state.txs = L.recover(state.txs, state.settings, today(), state.plan);
      else state.txs = state.txs.map((t) => (t.extra && t.date >= a.start ? { ...t, reset: true, cover: t.cover?.simpanan ? { simpanan: t.cover.simpanan } : {} } : t));
      if (more > 0 && record) state.txs.push({ id: crypto.randomUUID(), type: 'in', cat: 'lainin', amount: more, note: first && !edit ? 'Dana awal' : 'Tambahan dana', date: today() });
      month = today().slice(0, 7);
      save(); render(); el.close(); location.hash = 'beranda'; scrollTo(0, 0); toast('Rencana dipakai. Jatahmu sudah dihitung.', undo);
    };
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if ('close' in d) el.close();
      else if (d.part) { const s = splits()[d.part]; a[d.part] = Math.max(0, Math.min(s.max, s.v + Number(d.by))); redraw(`[data-part="${d.part}"][data-by="${d.by}"]`); }
      else if (d.type) { const s = splits()[d.type]; openSheet({ title: s.name, amount: s.v, zero: true, max: s.max, maxName: 'Sisa danamu', cta: 'Pakai nominal ini', onSave: (v) => { a[d.type] = v.amount; redraw(`[data-type="${d.type}"]`); } }); }
      else if ('auto' in d) { delete a.nabung; delete a.jajan; redraw('[data-part]'); }
      else if ('back' in d) { if (seen) result(); else { step -= 1; draw(true); } } else if ('result' in d) result(); else if (d.jump) { step = Number(d.jump); draw(true); } else if ('next' in d) next();
      else if (d.until) { setValue('until', d.until); shown = d.until.slice(0, 7); redraw(`[data-until="${d.until}"]${'quick' in d ? '[data-quick]' : ':not([data-quick])'}`); } else if (d.cal) { shown = shiftMonth(shown, Number(d.cal)); redraw(`[data-cal="${d.cal}"]`); } else if (d.set) { setValue(d.set, d.set === 'mode' ? d.v : Number(d.v)); redraw(`[data-set="${d.set}"][data-v="${d.v}"]`); } else if (d.by) { setValue(d.key, Math.max(d.key === 'every' ? 1 : 0, a[d.key] + Number(d.by))); redraw(`[data-key="${d.key}"][data-by="${d.by}"]`); } else if (d.other) {
        const q = asks().find((x) => x.key === d.other);
        openSheet({ title: q.name || STEPS[step].title, amount: a[q.key], zero: q.key !== 'fund' && q.key !== 'ride', cta: 'Pakai nominal ini', onSave: (v) => { setValue(q.key, v.amount); redraw(`[data-other="${q.key}"]`); } });
      } else if ('record' in d) { record = !record; redraw('[data-record]'); } else if ('use' in d) use();
    };
    draw(); el.showModal(); $('planner-title').focus();
  }
  $('start-plan').onclick = () => openPlanner(false);

  // ---------- Pengaturan dan cadangan ----------
  function drawSettings() {
    const active = L.isActive(state.plan, today());
    const rows = [['plan', active ? `Rencana sampai ${L.longDate(state.plan.until)}` : 'Rencana dana', active ? 'Ubah' : 'Buat'], ['savedStart', 'Tabungan yang sudah ada', L.rp(state.settings.savedStart)], ['cats', 'Kategori buatanmu', state.settings.cats?.length || 'Tambah'], ['guide', 'Cara pakai', 'Buka']];
    if (hasCloud()) rows.unshift(['account', 'Akun', sync ? esc(sync.email) : 'Masuk']);
    const about = $('backup-note'); if (about) about.textContent = sync ? 'Salinan catatanmu juga ada di akunmu. File cadangan tetap berguna kalau akunnya bermasalah.' : 'Catatan hanya tersimpan di perangkat ini. Unduh cadangan sesekali, terutama sebelum membersihkan data browser.';
    if (Vault.supported) rows.push(['pin', 'Kunci PIN', lock ? 'Aktif' : 'Atur']);
    if (!installed()) rows.push(['install', 'Pasang sebagai aplikasi', 'Lihat']);
    $('settings-list').innerHTML = rows.map(([key, name, v]) => `<button type="button" class="option" data-s="${key}"><span>${name}</span><b>${v}</b></button>`).join('');
  }
  $('open-settings').onclick = () => { drawSettings(); $('import-check').innerHTML = ''; $('settings').showModal(); };
  $('settings').onclick = (e) => { if (e.target === $('settings') || e.target.closest('[data-close]')) $('settings').close(); };
  $('settings-list').onclick = (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'plan') { $('settings').close(); openPlanner(L.isActive(state.plan, today())); return; }
    if (b.dataset.s === 'account') { $('settings').close(); openAccount(); return; }
    if (b.dataset.s === 'cats') { $('settings').close(); manageCats(); return; }
    if (b.dataset.s === 'guide' || b.dataset.s === 'install') { $('settings').close(); openGuide(b.dataset.s === 'guide' ? -1 : GUIDE.findIndex((p) => p.id === 'pasang')); return; }
    if (b.dataset.s === 'pin') { $('settings').close(); if (lock) managePin(); else newPin(); return; }
    editSavedStart();
  };
  function openPanel(title, body) {
    const el = $('sheet');
    el.innerHTML = `<div class="sheet-head"><h2 id="sheet-title" tabindex="-1">${title}</h2>${closeBtn}</div>${body}`;
    el.onkeydown = null;
    el.onclick = (e) => { if (e.target === el || e.target.closest('[data-close]')) el.close(); };
    if (!el.open) el.showModal();
    $('sheet-title').focus({ preventScroll: true });
    return el;
  }
  function newPin(error) {
    const el = openPanel('Buat PIN 6 angka', '<p class="fine">Catatanmu dienkripsi dengan PIN ini. <b>PIN yang lupa tidak bisa dipulihkan</b>, jadi simpan juga cadangannya.</p><div data-pad></div>');
    pinPad(el.querySelector('[data-pad]'), (pin) => {
      if (Vault.weakPin(pin)) return 'PIN itu terlalu mudah ditebak. Pilih yang lain.';
      openPanel('Ulangi PIN-nya', '<p class="fine">Ketik sekali lagi supaya tidak salah.</p><div data-pad></div>');
      pinPad(el.querySelector('[data-pad]'), async (again) => {
        if (again !== pin) { newPin('PIN-nya tidak sama. Mulai lagi.'); return ''; }
        const before = lock;
        try {
          lock = await Vault.create(pin); save(); await writing;
          // Pastikan bisa dibuka lagi sebelum dianggap berhasil.
          const env = Vault.envelope(localStorage.getItem(KEY));
          if (env?.salt !== lock.salt) throw new Error('belum tersimpan');
          clean(JSON.parse(await Vault.openWith(env, lock)));
          const broken = localStorage.getItem(`${KEY}-rusak`);
          if (broken && !Vault.envelope(broken)) localStorage.setItem(`${KEY}-rusak`, await Vault.seal(broken, lock));
        } catch { lock = before; save(); return 'PIN gagal dipasang. Catatanmu tidak berubah.'; }
        el.close(); toast('Kunci PIN aktif.'); return '';
      });
      return '';
    }, error);
  }
  function managePin() {
    const el = openPanel('Masukkan PIN sekarang', '<div data-pad></div>');
    pinPad(el.querySelector('[data-pad]'), async (pin) => {
      const r = await tryPin(pin); if (r.error) return r.error;
      openPanel('Kunci PIN', '<p class="fine">Sisaku meminta PIN saat dibuka, dan setelah ditinggalkan lebih dari satu menit.</p><button type="button" class="primary full" data-change>Ganti PIN</button><button type="button" class="soft full danger" data-off style="margin-top:8px">Matikan PIN</button>');
      el.querySelector('[data-change]').onclick = () => newPin();
      el.querySelector('[data-off]').onclick = async () => { await writing; lock = null; save(); el.close(); toast('Kunci PIN dimatikan. Catatan tidak lagi dienkripsi.'); };
      return '';
    });
  }
  $('export').onclick = () => {
    const text = JSON.stringify({ app: 'sisaku', txs: state.txs, settings: state.settings, plan: state.plan }, null, 1);
    if (!Vault.supported) { download(text); return; }
    $('settings').close();
    const el = openPanel('Unduh cadangan', `<p class="fine">Kunci filenya dengan kata sandi supaya tidak bisa dibaca orang lain. <b>Kata sandi yang lupa tidak bisa dipulihkan.</b></p>
      <label class="field"><span>Kata sandi, minimal 8 huruf atau angka</span><input data-pass maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false"></label><p class="error" role="alert"></p>
      <button type="button" class="primary full" data-sealed>Unduh terkunci</button><button type="button" class="soft full" data-open style="margin-top:8px">Unduh tanpa kata sandi</button>`);
    el.querySelector('[data-open]').onclick = () => { download(text); el.close(); toast('Cadangan diunduh tanpa kata sandi.'); };
    el.querySelector('[data-sealed]').onclick = async (e) => {
      const pass = el.querySelector('[data-pass]').value;
      if (pass.trim().length < 8) { el.querySelector('.error').textContent = 'Isi minimal 8 huruf atau angka.'; return; }
      e.target.disabled = true; e.target.textContent = 'Mengunci…';
      download(await Vault.seal(text, await Vault.create(pass))); el.close(); toast('Cadangan terkunci diunduh.');
    };
  };
  function download(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));

    const a = Object.assign(document.createElement('a'), { href: url, download: `sisaku-${today()}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('import').onclick = () => $('import-file').click();
  $('import-file').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const text = await file.text(); const env = Vault.envelope(text);
    if (!env) { offerImport(text); return; }
    const box = $('import-check');
    box.innerHTML = '<label class="field" style="margin-top:14px"><span>Kata sandi cadangan ini</span><input data-pass maxlength="100" autocomplete="off" autocapitalize="off" spellcheck="false"></label><p class="error" role="alert"></p><button type="button" class="primary full">Buka cadangan</button>';
    box.querySelector('button').onclick = async (ev) => {
      ev.target.disabled = true;
      try { offerImport((await Vault.open(env, box.querySelector('[data-pass]').value)).text); } catch { ev.target.disabled = false; box.querySelector('.error').textContent = 'Kata sandinya salah, atau filenya rusak.'; }
    };
  };
  function offerImport(text) {
    const box = $('import-check');
    let data;
    try { data = clean(JSON.parse(text)); } catch { box.innerHTML = '<p class="error">File ini bukan cadangan Sisaku. Pilih file sisaku-….json.</p>'; return; }
    box.innerHTML = `<p style="margin:14px 0">File berisi ${data.txs.length} catatan${data.dropped ? ` (${data.dropped} tidak terbaca dan dilewati)` : ''}. Isinya akan menggantikan ${state.txs.length} catatan yang ada sekarang.</p><button type="button" class="primary full">Ganti catatan</button>`;
    box.querySelector('button').onclick = () => {
      const undo = snapshot();
      state = { txs: data.txs, settings: data.settings, plan: data.plan, demo: false };
      problem(''); save(); render(); $('settings').close(); toast('Cadangan dipulihkan.', undo);
    };
  }

  // ---------- Akun dan penyamaan catatan ----------
  const payload = () => ({ txs: state.txs, settings: state.settings, plan: state.plan });
  function syncSoon(ms = 2500) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), ms); }
  // pull: ambil dulu versi server. Tanpa itu langsung dikirim, dan server menolak kalau ada perubahan dari perangkat lain.
  async function syncNow(pull = true) {
    if (!sync || !hasCloud() || state.demo) return;
    if (syncing) { syncAgain = true; return; }
    syncing = true; clearTimeout(syncTimer); const mine = sync;
    try {
      for (let i = 0; i < 4; i++) {
        if (pull || !mine.time) {
          const remote = await Cloud.read(mine); if (sync !== mine || state.demo) return;
          if (remote && remote.time !== mine.time) {
            const theirs = clean(JSON.parse(remote.text)); const before = JSON.stringify(L.baseOf(state));
            state = clean(L.merge(mine.base, state, theirs)); mine.base = L.baseOf(theirs); mine.time = remote.time;
            // Urungkan yang masih tampil dibuat sebelum catatan baru datang, jadi tidak boleh dipakai lagi.
            if (before !== JSON.stringify(L.baseOf(state))) { $('toast').hidden = true; render(); }
            save(true);
          } else if (!remote) {
            // Salinannya hilang: mungkin akunnya dihapus dari perangkat lain. Izin masuk diminta ulang, supaya akun yang sudah dihapus tidak terisi lagi.
            if (mine.time) Cloud.forget(); mine.time = null;
          }
        }
        const now = L.baseOf(state);
        if (mine.time && JSON.stringify(now) === JSON.stringify(mine.base)) break;
        try { const time = await Cloud.write(mine, JSON.stringify(payload()), mine.time); if (sync !== mine) return; mine.time = time; mine.base = now; save(true); break; } catch (e) { if (!e.conflict) throw e; pull = true; if (i === 3) throw e; }
      }
      syncNote = ''; syncedAt = new Date();
    } catch (e) {
      if (sync === mine) { syncNote = e.ended ? 'Sesi akunmu berakhir. Keluar, lalu masuk lagi.' : e.message; if (e.ended) toast('Masuk lagi ke akunmu untuk menyamakan catatan.'); }
    } finally {
      syncing = false; if (syncAgain) { syncAgain = false; syncSoon(300); }
      if ($('settings').open) drawSettings(); const s = document.querySelector('[data-sync-status]'); if (s) s.textContent = syncStatus();
    }
  }
  const syncStatus = () => syncNote || (syncing ? 'Sedang menyamakan…' : syncedAt ? `Terakhir disamakan pukul ${syncedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}.` : 'Belum disamakan sejak dibuka.');
  const accountFields = (fresh) => `<label class="field"><span>Email</span><input type="email" data-email maxlength="200" autocomplete="username" autocapitalize="off" spellcheck="false"></label>
    <label class="field"><span>Kata sandi${fresh ? ', minimal 8 huruf atau angka' : ''}</span><input type="password" data-pass maxlength="100" autocomplete="${fresh ? 'new-password' : 'current-password'}"></label><p class="error" role="alert"></p>`;
  // Menjalankan pekerjaan ke server dengan tombol yang menunggu, dan menampilkan kesalahannya di lembar yang sama.
  function busyButton(el, sel, text, job) {
    const b = el.querySelector(sel); const label = b.textContent; const err = el.querySelector('.error');
    const run = async () => {
      if (b.disabled) return; err.textContent = ''; b.disabled = true; b.textContent = text;
      try { await job(); } catch (e) { err.textContent = e.message; } finally { b.disabled = false; b.textContent = label; }
    };
    b.onclick = run; el.querySelectorAll('.field input').forEach((i) => { i.onkeydown = (e) => { if (e.key === 'Enter') run(); }; });
  }
  const typed = (el, min) => {
    const email = el.querySelector('[data-email]').value.trim(); const pass = el.querySelector('[data-pass]').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Tulisan emailnya belum benar.'); if (pass.length < min) throw new Error(min > 1 ? 'Kata sandinya minimal 8 huruf atau angka.' : 'Isi kata sandinya dulu.');
    return [email, pass];
  };
  function openAccount() {
    if (sync) { accountPanel(); return; }
    const el = openPanel('Masuk ke akunmu', `<p class="fine">Catatanmu akan sama di semua perangkat yang memakai akun ini.</p>${accountFields(false)}<button type="button" class="primary full" data-enter>Masuk</button>
      <button type="button" class="soft full" data-new-account style="margin-top:8px">Buat akun baru</button><button type="button" class="plain" data-forgot-pass style="margin-top:14px">Lupa kata sandi?</button>`);
    busyButton(el, '[data-enter]', 'Memeriksa…', async () => linkAccount(await Cloud.signIn(...typed(el, 1))));
    el.querySelector('[data-new-account]').onclick = newAccount; el.querySelector('[data-forgot-pass]').onclick = forgotPass;
  }
  function newAccount() {
    let agree = false;
    const el = openPanel('Buat akun', `${accountFields(true)}<div class="proof" style="margin:0 0 4px"><h4 style="margin:0 0 4px">Yang disimpan di server</h4><p>Email dan salinan catatan keuanganmu disimpan di server Google (Firebase). <b>Pengelola Sisaku dan Google bisa membacanya.</b> Kalau tidak mau, pakai Sisaku tanpa akun: catatanmu tetap di perangkat ini saja.</p></div>
      <button type="button" class="toggle" role="switch" aria-checked="false" data-agree><span>Saya mengerti dan setuju</span><i></i></button><button type="button" class="primary full" data-create>Buat akun</button><button type="button" class="soft full" data-have style="margin-top:8px">Sudah punya akun</button>`);
    el.querySelector('[data-agree]').onclick = (e) => { agree = !agree; e.currentTarget.setAttribute('aria-checked', agree); };
    el.querySelector('[data-have]').onclick = openAccount;
    busyButton(el, '[data-create]', 'Membuat akun…', async () => {
      const [email, pass] = typed(el, 8); if (!agree) throw new Error('Nyalakan persetujuannya dulu.');
      const s = await Cloud.signUp(email, pass); Cloud.confirmEmail(s).catch(() => { /* bisa dipakai tanpa konfirmasi */ });
      await linkAccount(s, 'Akun dibuat. Cek emailmu untuk konfirmasi.');
    });
  }
  function forgotPass() {
    const el = openPanel('Lupa kata sandi', '<p class="fine">Tautan untuk membuat kata sandi baru dikirim ke emailmu. Catatanmu tidak hilang.</p><label class="field"><span>Email</span><input type="email" data-email maxlength="200" autocomplete="username" autocapitalize="off" spellcheck="false"></label><p class="error" role="alert"></p><button type="button" class="primary full" data-send>Kirim tautan</button>');
    busyButton(el, '[data-send]', 'Mengirim…', async () => {
      const email = el.querySelector('[data-email]').value.trim(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Tulisan emailnya belum benar.');
      await Cloud.reset(email); const p = openPanel('Cek emailmu', '<p>Kalau email itu punya akun Sisaku, tautannya segera masuk. Periksa juga folder spam.</p><button type="button" class="primary full" data-ok style="margin-top:14px">Kembali ke Masuk</button>'); p.querySelector('[data-ok]').onclick = openAccount;
    });
  }
  // Menyambungkan perangkat ini. Kalau dua-duanya sudah berisi, pengguna yang memilih.
  async function linkAccount(session, message = 'Akun tersambung.') {
    const remote = await Cloud.read(session); const theirs = remote ? clean(JSON.parse(remote.text)) : null; const el = $('sheet');
    if (state.demo) state = { txs: [], settings: { ...DEFAULTS }, plan: null, demo: false };
    const mineFull = state.txs.length || state.plan || state.settings.savedStart; const theirsFull = theirs && (theirs.txs.length || theirs.plan || theirs.settings.savedStart);
    const connect = (mode) => {
      sync = { ...session, time: remote?.time || null, base: theirs ? L.baseOf(theirs) : null };
      if (theirs) state = mode === 'akun' ? { txs: theirs.txs, settings: theirs.settings, plan: theirs.plan, demo: false } : clean(L.merge(null, state, theirs));
      syncNote = ''; filter = null; save(true); render(); el.close(); toast(message); syncNow(false);
    };
    if (!mineFull || !theirsFull) { connect(mineFull ? 'gabung' : theirs ? 'akun' : 'gabung'); return; }
    openPanel('Dua-duanya sudah berisi', `<p>Perangkat ini punya ${state.txs.length} catatan, dan akunmu punya ${theirs.txs.length} catatan.</p><button type="button" class="primary full" data-join style="margin-top:14px">Gabungkan semuanya</button><button type="button" class="soft full danger" data-theirs style="margin-top:8px">Pakai catatan dari akun saja</button><p class="fine" style="margin-top:12px">Pilihan kedua menghapus ${state.txs.length} catatan di perangkat ini. Pilihan pertama memakai rencana dari akun, kalau ada.</p>`);
    el.querySelector('[data-join]').onclick = () => connect('gabung'); el.querySelector('[data-theirs]').onclick = () => connect('akun');
  }
  function accountPanel() {
    const el = openPanel('Akunmu', `<p><b>${esc(sync.email)}</b></p><p class="fine" data-sync-status role="status">${esc(syncStatus())}</p><button type="button" class="primary full" data-sync-now>Samakan sekarang</button><button type="button" class="soft full" data-leave style="margin-top:8px">Keluar</button><button type="button" class="soft full danger" data-erase style="margin-top:8px">Hapus akun</button>
      <p class="fine" style="margin-top:14px">Salinan catatanmu ada di server Google (Firebase). Pengelola Sisaku dan Google bisa membacanya.${lock ? ' PIN hanya mengunci catatan di perangkat ini.' : ''}</p>`);
    el.querySelector('[data-sync-now]').onclick = () => { syncNow(true); el.querySelector('[data-sync-status]').textContent = syncStatus(); };
    el.querySelector('[data-leave]').onclick = async (e) => {
      e.currentTarget.disabled = true; await syncNow(true); if (!sync || !el.open) return;
      const unsaved = JSON.stringify(L.baseOf(state)) !== JSON.stringify(sync.base);
      const p = openPanel('Keluar dari akun', `<p>${unsaved ? `<b>Perubahan terakhir belum tersimpan di akun.</b> ${esc(syncNote)}` : 'Semua catatanmu sudah tersimpan di akun.'}</p><button type="button" class="primary full" data-keep style="margin-top:14px">Keluar, simpan catatan di sini</button><button type="button" class="soft full danger" data-clear style="margin-top:8px">Keluar dan hapus dari perangkat ini</button>`);
      const out = (wipe) => { sync = null; syncedAt = null; Cloud.forget(); if (wipe) { state = { txs: [], settings: { ...DEFAULTS }, plan: null, demo: false }; filter = null; } save(true); render(); p.close(); toast('Kamu sudah keluar dari akun.'); };
      p.querySelector('[data-keep]').onclick = () => out(false); p.querySelector('[data-clear]').onclick = () => out(true);
    };
    el.querySelector('[data-erase]').onclick = () => {
      const p = openPanel('Hapus akun', '<p>Akun dan salinan catatan di server dihapus selamanya. Catatan di perangkat ini tetap ada.</p><label class="field" style="margin-top:14px"><span>Kata sandi</span><input type="password" data-pass maxlength="100" autocomplete="current-password"></label><p class="error" role="alert"></p><button type="button" class="primary full" data-erase-now>Hapus akun selamanya</button>');
      busyButton(p, '[data-erase-now]', 'Menghapus…', async () => {
        const pass = p.querySelector('[data-pass]').value; if (!pass) throw new Error('Isi kata sandinya dulu.');
        const s = await Cloud.signIn(sync.email, pass); sync = null; save(true);
        try { await Cloud.remove(s); } catch (e) { sync = { ...s, time: null, base: null }; save(true); throw e; }
        syncedAt = null; render(); p.close(); toast('Akunmu sudah dihapus.');
      });
    };
  }

  // ---------- Data contoh ----------
  $('load-demo').onclick = () => {
    const T = today(); const first = `${shiftMonth(T.slice(0, 7), -1)}-01`; const txs = [];
    const add = (date, type, cat, amount, note) => { if (date <= T) txs.push({ id: crypto.randomUUID(), type, cat, amount, note, date }); };
    const plan = { fund: 2300000, start: `${T.slice(0, 7)}-01`, until: monthEnd(T.slice(0, 7)), kos: 750000, kosTimes: 1, kuota: 50000, kuotaTimes: 1, pagi: 0, siang: 13000, malam: 12000, mode: 'umum', ride: 9000, every: 0, lain: 150000 };
    const p = L.makePlan(plan);
    for (let i = 0, d = first; d <= T; i++, d = L.addDays(d, 1)) {
      const day = Number(d.slice(8)); const dow = L.parse(d).getDay(); const weekend = dow === 0 || dow === 6; const recent = d.slice(0, 7) === T.slice(0, 7);
      if (day === 1) { add(d, 'in', 'ortu', plan.fund, "Kiriman orang tua"); add(d, 'out', 'tabungan', p.budgets.tabungan, ''); }
      if (day === 2) add(d, 'out', 'kos', 750000, 'Bayar kos');
      if (day === 3) add(d, 'out', 'kos', 50000, 'Kuota');
      if (day === 9) add(d, 'out', 'kuliah', 48000, 'Fotokopi modul');
      add(d, 'out', 'makan', 13000, i % 3 ? 'Warteg' : 'Ayam geprek'); add(d, 'out', 'makan', [12000, 10000, 14000][i % 3], '');
      if (!weekend) add(d, 'out', 'transport', 9000, 'Ojek ke kampus');
      if (recent ? i % 4 === 0 : i % 6 === 1) add(d, 'out', 'jajan', i % 8 ? 18000 : 15000, i % 8 ? 'Es kopi susu' : 'Martabak mini');
      if (dow === 6 && i % 2) add(d, 'out', 'hiburan', 35000, 'Nonton bareng');
      if (day === 20) add(d, 'out', 'belanja', 65000, 'Sabun dan sampo');
    }
    state = { txs, plan, settings: { ...freshSettings(), savedStart: 600000 }, demo: true };
    month = T.slice(0, 7); filter = null; save(); render(); scrollTo(0, 0); $('toast').hidden = true;
  };
  $('clear-demo').onclick = () => { const undo = snapshot(); state = { txs: [], settings: freshSettings(), plan: null, demo: false }; filter = null; save(); render(); toast('Data contoh dihapus.', undo); };
  $('refresh-market').onclick = loadMarket;

  // ---------- Panduan dan pemasangan ----------
  let installPrompt = null;
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // at: nomor langkah, atau -1 untuk daftar isi. tour: dibuka otomatis untuk pengguna baru, tanpa langkah pemasangan yang panjang.
  function openGuide(at, tour) {
    const el = $('guide'); const pages = tour ? GUIDE.slice(0, 6) : GUIDE;
    const draw = () => {
      const p = pages[at];
      if (!p) {
        el.innerHTML = `<div class="sheet-head"><h2 id="guide-title" tabindex="-1">Cara pakai</h2>${closeBtn}</div><div class="body">${pages.map((x, i) => `<button type="button" class="item topic" data-at="${i}"><span class="badge small k-topic">${icon(x.icon)}</span><span><b>${x.name}</b></span>${icon('next')}</button>`).join('')}</div>`;
      } else {
        const last = at === pages.length - 1;
        const cta = p.install && installPrompt ? '<button type="button" class="primary full" data-install>Pasang sekarang</button>'
          : tour && last ? '<button type="button" class="primary full" data-plan-now>Buat rencana pertamaku</button><button type="button" class="soft full" data-demo style="margin-top:8px">Lihat contoh dulu</button>'
          : last ? '<button type="button" class="primary full" data-close>Selesai</button>' : '<button type="button" class="primary full" data-at="' + (at + 1) + '">Lanjut</button>';
        el.innerHTML = `<div class="sheet-head">${at || !tour ? `<button type="button" class="round" data-at="${tour ? at - 1 : -1}" aria-label="${tour ? 'Kembali' : 'Daftar panduan'}">${icon('back')}</button>` : ''}<div class="steps" role="progressbar" aria-label="Langkah panduan" aria-valuemin="1" aria-valuemax="${pages.length}" aria-valuenow="${at + 1}"><i style="width:${((at + 1) / pages.length) * 100}%"></i></div>${tour ? '<button type="button" class="plain" data-close>Lewati</button>' : closeBtn}</div>
          <div class="body"><div class="art" aria-hidden="true">${p.art}</div><h2 id="guide-title" tabindex="-1">${p.title}</h2>${p.text.map((t) => `<p>${t}</p>`).join('')}
          ${p.install && installed() ? '<p class="note">Sisaku sudah terpasang di perangkat ini.</p>' : p.install && isLocal ? '<p class="note">Alamat yang sedang kamu buka hanya berlaku di komputer ini. Di HP, buka Sisaku lewat alamat internetnya.</p>' : ''}</div>${cta}`;
      }
      el.scrollTop = 0; $('guide-title').focus({ preventScroll: true });
    };
    el.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) { if (e.target === el) el.close(); return; }
      const d = b.dataset;
      if ('close' in d) el.close(); else if (d.at) { at = Number(d.at); draw(); } else if ('planNow' in d) { el.close(); openPlanner(false); } else if ('demo' in d) { el.close(); $('load-demo').click(); } else if ('install' in d) {
        const p = installPrompt; installPrompt = null; p.prompt();
        const { outcome } = await p.userChoice;
        if (outcome === 'accepted') el.close(); else draw();
      }
    };
    if (!el.open) el.showModal();
    draw();
  }
  $('open-guide').onclick = () => openGuide(-1);
  $('install-now').onclick = () => openGuide(GUIDE.findIndex((p) => p.id === 'pasang'));
  $('install-later').onclick = () => { localStorage.setItem(`${KEY}-pasang`, 'nanti'); $('install-bar').hidden = true; };
  const offerInstall = (e) => { installPrompt = e; $('install-bar').hidden = !!localStorage.getItem(`${KEY}-pasang`); };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offerInstall(e); });
  if (earlyInstall) offerInstall(earlyInstall);
  addEventListener('appinstalled', () => { installPrompt = null; $('install-bar').hidden = true; navigator.storage?.persist?.(); toast('Sisaku sudah terpasang.'); });
  // iPhone tidak punya tombol pasang otomatis, jadi tawarkan petunjuknya.
  if (/iPhone|iPad/.test(navigator.userAgent) && !installed() && !localStorage.getItem(`${KEY}-pasang`)) $('install-bar').hidden = false;
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { /* aplikasi tetap jalan, hanya tidak bisa offline */ });

  // ---------- Mulai ----------
  let resizeTimer;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 120); });
  addEventListener('hashchange', route);
  // Tab yang dibiarkan terbuka melewati tengah malam ikut berganti hari.
  let shownDay = today();
  addEventListener('visibilitychange', () => { if (!document.hidden && today() !== shownDay) { shownDay = today(); month = shownDay.slice(0, 7); render(); loadMarket(); } });
  // Kalau aplikasi dibuka di dua tab, jangan sampai tab lama menimpa catatan baru.
  addEventListener('storage', async (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const env = Vault.envelope(e.newValue);
    // PIN dipasang, diganti, atau dimatikan di tab lain: mulai lagi dari layar kunci.
    if (!!env !== !!lock || (env && env.salt !== lock.salt)) { location.reload(); return; }
    try { const raw = JSON.parse(env ? await Vault.openWith(env, lock) : e.newValue); state = clean(raw); sync = cleanSync(raw.sync); render(); } catch { /* biarkan tampilan lama */ }
  });
  // Dengan PIN: isi layar disembunyikan saat aplikasi ditinggalkan, dan dikunci lagi setelah satu menit.
  let leftAt = 0; let relocking = false;
  addEventListener('visibilitychange', async () => {
    if (!lock) return;
    if (document.hidden) { leftAt = Date.now(); document.documentElement.classList.add('cover'); return; }
    if (!relocking && Date.now() - leftAt > 60000) {
      relocking = true; const opened = lockScreen();
      document.documentElement.classList.remove('cover'); await opened; relocking = false;
    } else document.documentElement.classList.remove('cover');
  });
  render(); route(true); loadMarket();
  // Samakan saat dibuka, saat kembali ke aplikasi, saat internet tersambung, dan tiap 2 menit selama terbuka.
  syncNow(true);
  addEventListener('visibilitychange', () => syncNow(!document.hidden));
  addEventListener('online', () => syncNow(true));
  setInterval(() => { if (!document.hidden) syncNow(true); }, 120000);
  // Pengguna baru disambut panduan singkat, sekali saja.
  if (!stored && !localStorage.getItem(`${KEY}-panduan`)) openGuide(0, true);
  localStorage.setItem(`${KEY}-panduan`, 'ya');
})();
