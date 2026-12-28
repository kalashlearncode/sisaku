// Buka http://localhost:8787/tes.html untuk menjalankan.
const L = Logic;
const results = [];
const test = (name, fn) => { try { fn(); results.push(`LULUS  ${name}`); } catch (e) { results.push(`GAGAL  ${name}: ${e.message}`); } };
const eq = (a, b) => { const x = JSON.stringify(a).replaceAll('\u00a0', ' '); const y = JSON.stringify(b); if (x !== y) throw new Error(`dapat ${x}, harusnya ${y}`); };
const near = (a, b) => { if (Math.abs(a - b) > 0.01) throw new Error(`dapat ${a}, harusnya ${b}`); };
const T = '2026-12-27';
const tx = (type, cat, amount, date) => ({ id: String(Math.random()), type, cat, amount, date, note: '' });
const set = { savedStart: 0 };
// Rencana kosong: hanya memberi jangka waktu, tanpa biaya.
const Z = { fund: 0, start: '2026-12-01', until: '2026-12-31', kos: 0, kosTimes: 0, kuota: 0, kuotaTimes: 0, pagi: 0, siang: 0, malam: 0, mode: 'jalan', ride: 0, every: 1, lain: 0 };

test('siklus melewati tahun', () => eq(L.cycle(T, 1), { start: '2026-12-01', next: '2027-01-01' }));
test('siklus tanggal 31 di Februari', () => eq(L.cycle('2027-02-10', 31), { start: '2027-01-31', next: '2027-02-28' }));
test('siklus pada hari uang masuk', () => eq(L.cycle('2026-12-25', 25), { start: '2026-12-25', next: '2027-01-25' }));
test('sisa uang dan jatah harian', () => {
  const s = L.summary([tx('in', 'ortu', 1000000, '2026-12-01'), tx('out', 'makan', 500000, '2026-12-20')], set, T, Z);
  eq([s.balance, s.daysLeft, s.safeDaily], [500000, 5, 100000]);
});
test('transaksi masa depan tidak dihitung', () => eq(L.summary([tx('in', 'ortu', 1000, '2026-12-28')], set, T, Z).balance, 0));
test('tagihan yang belum dibayar disisihkan', () => {
  const s = L.summary([tx('in', 'ortu', 1000000, '2026-12-01'), tx('out', 'kos', 200000, '2026-12-02')], set, T, { ...Z, kos: 500000, kosTimes: 1 });
  eq([s.billsLeft, s.free], [300000, 500000]);
});
test('tabungan: masuk, ambil, bukan belanja', () => {
  const txs = [tx('in', 'ortu', 1000, T), tx('out', 'tabungan', 400, T), tx('in', 'ambil', 100, T)];
  const s = L.summary(txs, { ...set, savedStart: 50 }, T, Z);
  eq([s.balance, s.saved, L.byCategory(txs, '2026-12').total], [700, 350, 0]);
});
const spend = (perDay, days, cat = 'jajan', offset = 0) => Array.from({ length: days }, (_, i) => tx('out', cat, perDay, L.addDays(T, -i - offset)));
test('saran: uang tidak cukup', () => {
  const a = L.advise([tx('in', 'ortu', 1150000, '2026-12-08'), ...spend(50000, 20)], set, T, Z)[0];
  eq([a.tone, a.title], ['warn', 'Batasi belanja harian ke Rp 40.000']);
});
test('saran: ada sisa untuk ditabung', () => {
  const a = L.advise([tx('in', 'ortu', 2000000, '2026-12-08'), ...spend(50000, 20)], set, T, Z);
  eq(a.filter((x) => x.tone === 'good').map((x) => x.title), ['Kamu bisa menyisihkan Rp 400.000']);
});
test('saran: kategori melonjak', () => {
  const a = L.advise([tx('in', 'ortu', 9000000, '2026-10-29'), ...spend(20000, 30), ...spend(10000, 30, 'jajan', 30)], set, T, Z);
  eq(a.some((x) => L.rp(300000) && x.title === `Jajan & kopi naik ${L.rp(300000)}`), true);
});
test('saran: saldo minus', () => eq(L.advise(spend(1000, 1), set, T, Z)[0].tone, 'warn'));
test('saran: kosong tanpa catatan', () => eq(L.advise([], set, T, Z), []));
test('tidak pernah menyuruh beli/jual', () => {
  const cases = [[], spend(50000, 20), [tx('in', 'ortu', 9e7, '2026-12-01'), ...spend(50000, 20)]];
  for (const c of cases) {
    for (const savedStart of [0, 9e7]) for (const plan of [Z, null]) {
      const text = JSON.stringify([L.advise(c, { ...set, savedStart }, T, plan), L.readiness(c, { ...set, savedStart }, T, plan)]);
      if (/\b(beli|jual|belilah|juallah|borong)\b/i.test(text)) throw new Error(text);
    }
  }
});
test('emas ke rupiah per gram', () => near(L.goldInRupiah({ price: 3110.34768, date: 'x', points: [] }, { price: 18000, points: [] }).price, 1800000));
test('emas: hari tanpa kurs memakai kurs terakhir', () => {
  const g = L.goldInRupiah({ price: 1, date: '2026-12-26', points: [{ d: '2026-12-25', v: 31.1034768 }] }, { price: 1, points: [{ d: '2026-12-24', v: 100 }] });
  near(g.points[0].v, 100);
});

const A = { fund: 2000000, start: '2026-12-27', until: '2027-01-25', kos: 600000, kosTimes: 1, kuota: 50000, kuotaTimes: 1, pagi: 0, siang: 13000, malam: 12000, mode: 'motor', ride: 30000, every: 7, lain: 100000 };
const total = (p) => Object.values(p.budgets).reduce((x, y) => x + y, 0) + p.cadangan;
test('rencana 30 hari: dana dibagi habis', () => {
  const p = L.makePlan(A);
  eq([p.days, p.rides, p.needs, p.left], [30, 5, 1650000, 350000]);
  eq(p.budgets, { makan: 750000, transport: 150000, tagihan: 650000, kebutuhan: 100000, senang: 105000, tabungan: 175000 });
  eq(total(p), 2000000);
});
test('rencana 10 hari: biaya ikut menyesuaikan', () => {
  const p = L.makePlan({ ...A, fund: 500000, until: '2027-01-05', kosTimes: 0 });
  eq([p.days, p.budgets.makan, p.budgets.transport, p.budgets.tagihan, p.budgets.kebutuhan], [10, 250000, 60000, 50000, 100000]);
  eq(total(p), 500000);
});
test('rencana satu hari', () => eq(L.makePlan({ ...A, until: A.start, kosTimes: 0 }).budgets.makan, 25000));
test('rencana 6 bulan lewat Februari', () => eq(L.planDays({ start: '2026-12-27', until: '2027-06-26' }), 182));
test('transportasi Senin sampai Jumat', () => eq(L.makePlan({ ...A, mode: 'umum', every: 0, until: '2027-01-09' }).rides, 10));
test('rencana: tabungan paling banyak 20%', () => eq(L.makePlan({ ...A, fund: 10000000 }).budgets.tabungan, 2000000));
test('dana kurang: tanggal habis tepat', () => {
  const a = { ...A, fund: 1200000 };
  const last = L.lastsUntil(a);
  eq([L.makePlan({ ...a, until: last }).left >= 0, L.makePlan({ ...a, until: L.addDays(last, 1) }).left < 0], [true, true]);
  eq(L.planTips(a)[0].title.startsWith('Danamu hanya cukup sampai'), true);
});
test('dana kurang: batas makan benar-benar cukup', () => {
  const a = { ...A, fund: 1500000 };
  eq(L.planTips(a)[1].title, 'Turunkan biaya makan ke Rp 20.000 per hari');
  eq(L.makePlan({ ...a, siang: 20000, malam: 0 }).left >= 0, true);
});
test('dana kurang: bukan soal makan', () => eq(L.planTips({ ...A, fund: 500000 })[0].title, 'Selain makan saja sudah melebihi danamu'));
test('jatah: hanya sejak rencana dimulai', () => {
  const e = L.envelopes([tx('out', 'jajan', 40000, T), tx('out', 'jajan', 99000, '2026-12-26')], A, T).find((x) => x.key === 'senang');
  eq([e.spent, e.budget, e.daysLeft], [40000, 105000, 30]);
});
test('saran: jatah terlewati muncul', () => eq(L.advise([tx('in', 'ortu', 2000000, T), tx('out', 'jajan', 150000, T)], set, T, A)[0].title, 'Jatah jajan & hiburan lewat Rp 45.000'));
test('hari terakhir rencana', () => eq(L.summary([tx('in', 'ortu', 50000, T)], set, T, { ...Z, until: T }).safeDaily, 50000));
test('tanpa rencana atau sudah lewat: jangka waktu tidak ditebak', () => {
  for (const p of [null, { ...Z, until: '2026-12-26' }]) eq([L.summary([tx('in', 'ortu', 50000, T)], set, T, p).daysLeft, L.isActive(p, T)], [null, false]);
});
test('jatah harian tidak menyusut setelah mencatat', () => {
  const base = [tx('in', 'ortu', 500000, '2026-12-01')];
  eq(L.summary([...base, tx('out', 'jajan', 20000, T)], set, T, Z).safeDaily, L.summary(base, set, T, Z).safeDaily);
});
test('pilihan nominal: harga sendiri didahulukan', () => {
  const list = L.amountsFor('makan', [tx('out', 'makan', 17000, T)], A);
  eq([list.length, list.includes(17000), list.includes(13000), list.includes(12000)], [6, true, true, true]);
});
test('favorit: hanya yang berulang', () => eq(L.favorites([tx('out', 'jajan', 18000, T), tx('out', 'jajan', 18000, T), tx('out', 'makan', 9000, T)], T).map((f) => [f.cat, f.n]), [['jajan', 2]]));
test('rencana tidak menyuruh beli/jual', () => { for (const fund of [5e5, 1.2e6, 2e6, 9e6]) if (/\b(beli|jual)\b/i.test(JSON.stringify(L.planTips({ ...A, fund })))) throw new Error('ada'); });
test('kuota tidak dipotong: rencana 3 hari tetap satu paket', () => {
  const p = L.makePlan({ ...A, until: '2026-12-29', kosTimes: 0 });
  eq([p.days, p.budgets.tagihan, L.guessKuotaTimes(3), L.guessKuotaTimes(90)], [3, 50000, 1, 3]);
  eq(L.makePlan({ ...A, until: '2026-12-29', kosTimes: 0, kuotaTimes: 0 }).budgets.tagihan, 0);
});
const base = [tx('in', 'ortu', 2000000, T)];
const buy = (amount, opt = {}) => { const have = L.coverSources(base, opt.set || set, T, A); const r = L.allocate(amount, have, opt.on); return { have, ...r, txs: [...base, { ...tx('out', 'belanja', amount, T), extra: true, cover: r.cover }] }; };
test('tak terduga kecil: cukup dari cadangan', () => {
  const r = buy(50000);
  eq([r.cover, r.short], [{ cadangan: 50000 }, 0]);
  eq(L.adjustedPlan(A, r.txs).budgets, L.makePlan(A).budgets);
});
test('tak terduga besar: rencana menyesuaikan dan jumlahnya tetap sama dengan dana', () => {
  const r = buy(300000); const p = L.adjustedPlan(A, r.txs);
  eq([r.cover, r.short], [{ cadangan: 70000, senang: 105000, tabungan: 125000 }, 0]);
  eq(p.budgets.tabungan, 50000); eq(total(p) + p.shock, 2000000);
  eq(L.advise(r.txs, set, T, A).some((x) => x.title.startsWith('Jatah')), false);
});
test('tak terduga: memakai tabungan lama tidak mengurangi sisa uang', () => {
  const s0 = { savedStart: 500000 }; const r = buy(400000, { set: s0, on: ['simpanan'] }); const s = L.summary(r.txs, s0, T, A);
  eq([s.balance, s.saved, L.adjustedPlan(A, r.txs).shock], [2000000, 100000, 0]);
});
test('tak terduga terlalu besar: kekurangannya dilaporkan', () => { const r = buy(1500000); eq(r.short, 1500000 - Object.values(r.have).reduce((x, y) => x + y, 0)); });
test('tak terduga dihapus: rencana kembali', () => eq(L.adjustedPlan(A, base).budgets, L.makePlan(A).budgets));
test('belanja besar dikenali, jajan kecil tidak', () => {
  const hit = (cat, n) => { const t = tx('out', cat, n, T); return L.isSurprise(t, [...base, t], set, T, A); };
  eq([hit('belanja', 800000), hit('jajan', 15000), hit('belanja', 90000), hit('tabungan', 900000), hit('kos', 600000)], [true, false, false, false, false]);
});
test('kekurangan tertutup setelah dana ditambah', () => {
  const r = buy(1500000); eq(L.adjustedPlan(A, r.txs).over, r.short);
  const B = { ...A, fund: A.fund + 2 * r.short }; const p = L.adjustedPlan(B, L.recover(r.txs, set, T, B));
  eq(p.over, 0); eq(total(p) + p.shock, B.fund);
});
test('hemat makan tidak lewat 30% walau berkali-kali', () => {
  const r = buy(1500000); const have = L.coverSources(r.txs, set, T, A); eq(have.makan, 0);
});

const closing = (amount) => ({ ...tx('out', 'tabungan', amount, T), akhir: true });
test('rencana yang ditutup tidak lagi berlaku', () => { eq([L.isActive(A, T), L.isActive({ ...A, ended: T }, T)], [true, false]); });
test('sisa rencana pindah dari sisa uang ke tabungan', () => {
  const s = L.summary([tx('in', 'ortu', 500000, T), closing(500000)], { savedStart: 100000 }, T, { ...A, ended: T }); eq([s.balance, s.saved, s.active], [0, 600000, false]);
});
test('sisa rencana lama tidak dihitung sebagai target nabung rencana baru', () => {
  const B = { ...A, start: T, until: L.addDays(T, 30) }; const list = [tx('in', 'ortu', B.fund, T)];
  const a = L.summary(list, set, T, B); const b = L.summary([...list, closing(300000)], set, T, B);
  if (!(a.savingLeft > 0)) throw new Error('rencana uji harus punya target nabung');
  eq(b.savingLeft, a.savingLeft); eq(L.envelopes([...list, closing(300000)], B, T).find((e) => e.key === 'tabungan').spent, 0);
});

test('isi rencana mencakup semua catatan dalam jangka waktunya', () => {
  const P = { ...A, start: '2026-12-10', until: '2026-12-20' }; const at = (d) => L.inPlanRange(tx('in', 'ortu', 1, d), P);
  eq([at('2026-12-09'), at('2026-12-10'), at('2026-12-20'), at('2026-12-21'), L.inPlanRange(closing(1), P)], [false, true, true, false, true]);
  eq(L.inPlanRange(tx('out', 'makan', 1, '2026-12-18'), { ...P, ended: '2026-12-15' }), false);
});

test('pembagian sisa bisa ditentukan sendiri', () => {
  const auto = L.makePlan(A); const at = (x) => { const p = L.makePlan({ ...A, ...x }); return [p.budgets.tabungan, p.budgets.senang, p.cadangan]; };
  eq(at({ nabung: 0, jajan: 0 }), [0, 0, auto.left]);
  eq(at({ nabung: auto.left, jajan: 50000 }), [auto.left, 0, 0]);
  eq(at({ nabung: auto.left * 9 })[0], auto.left);
  eq(at({ fund: 1, nabung: 5000, jajan: 5000 }), [0, 0, 0]);
});
test('rencana hanya dana dan tanggal: semua dana jadi sisa', () => eq(L.makePlan({ ...Z, fund: 500000 }).left, 500000));
test('kategori buatan sendiri dibersihkan', () => eq(L.cleanCats([{ id: 'x1', name: ' <b>Lau"ndry ' }, { id: 'x1', name: 'Kembar' }, { id: 'makan', name: 'Palsu' }, { id: 'x2', name: '' }, null]), [{ id: 'x1', name: 'bLaundry' }]));
test('kategori buatan sendiri masuk kebutuhan lain', () => {
  L.setCustom([{ id: 'x1', name: 'Laundry' }]);
  const e = L.envelopes([tx('out', 'x1', 7000, A.start)], A, A.start).find((x) => x.key === 'kebutuhan');
  const row = L.byCategory([tx('out', 'x1', 7000, A.start)], A.start.slice(0, 7)).rows[0]; const chips = L.amountsFor('x1', [], null).length;
  L.setCustom([]); eq([e.spent, row.name, chips, 'x1' in L.OUT], [7000, 'Laundry', 6, false]);
});

const seri = (f, n = 240) => Array.from({ length: n }, (_, i) => ({ d: L.addDays('2026-01-01', i), v: f(i) }));
test('analisis pasar: tren naik, turun, dan riwayat kurang', () => {
  const up = L.analyze(seri((i) => 100 + i)); const dn = L.analyze(seri((i) => 400 - i));
  eq([up.trend, up.rsi, up.ma50, up.ma200, dn.trend, dn.rsi, L.analyze(seri((i) => i + 1, 199))], ['naik', 100, 314.5, 239.5, 'turun', 0, null]);
  eq(L.analyze(seri(() => 100)).trend, 'campuran'); near(L.analyze(seri((i) => (i % 2 ? 101 : 100))).rsi, 51.85);
});
test('riwayat ringkas dibaca, isian rusak dibuang', () => eq(L.readLong('2026-01-02:10.5,<b>:3,2026-01-03:x,2026-01-04:0'), [{ d: '2026-01-02', v: 10.5 }]));
test('analisis pasar tidak memberi perintah atau janji', () => {
  for (const f of [(i) => 100 + i, (i) => 400 - i, () => 100]) { const t = JSON.stringify(L.marketView(L.analyze(seri(f)), L.rp)); if (/\b(belilah|juallah|borong|pasti|dijamin|segera beli|segera jual)\b/i.test(t) || /NaN|undefined/.test(t)) throw new Error(t); }
});

// Contoh hitungan tangan: laba 100 per saham, modal 1.000 per saham.
const saham = (x = {}, fin = {}) => ({ code: 'KLBF', price: 1000, fin: { ccy: 'IDR', ttm: 100, eq: 1000, sh: 1, debt: 100, div: 40, ni: [80, 90, 100], eqs: [800, 900, 1000], fcf: [50, 60, 70], date: '2026-09-30', ...fin }, ...x });
const nilai = (r) => Object.fromEntries(r.models.map((m) => [m.key, Math.round(m.value)]));
test('Graham Number dan rasio saham', () => { const r = L.valuate(saham()); eq([nilai(r).graham, r.pe, r.pbv, r.yieldPct], [1500, 10, 1, 0.04]); });
test('owner earnings tanpa pertumbuhan', () => {
  // Kas 60 setahun: anuitas 10 tahun 339,01 ditambah nilai akhir 60 x 1,03 / 0,09 / 1,12^10 = 221,09.
  eq(nilai(L.valuate(saham({}, { ni: [100, 90, 80] }))).buffett, 560);
});
test('bank dinilai dari ROE, bukan arus kas', () => { const r = L.valuate(saham({ code: 'BBCA' }, { ni: [190, 190], eqs: [1000, 1000] })); eq([nilai(r), r.checks.some((c) => c.key === 'utang' || c.key === 'kas')], [{ graham: 1500, bank: 2000 }, false]); });
test('perusahaan rugi tidak diberi nilai wajar', () => eq([L.valuate(saham({ code: 'GOTO' }, { ttm: -5, ni: [-9, -5], eqs: [100, 100] })).status, L.valuate({ code: 'GOTO', price: 60, fin: null }).status], ['kosong', 'kosong']));
test('pernah rugi: tanpa nilai wajar; laba menurun: ditandai', () => { const a = L.valuate(saham({}, { ni: [-50, 80, 100] })); const b = L.valuate(saham({}, { ni: [100, 90, 80] })); eq([a.status, a.falling, b.falling, L.valuate(saham()).falling], ['kosong', false, true, false]); });
test('laporan dalam dolar memakai kurs', () => eq([nilai(L.valuate(saham({}, { ccy: 'USD' }), 10)).graham, L.valuate(saham({}, { ccy: 'USD' })).status], [15000, 'kosong']));
test('status harga terhadap rumus', () => { const at = (price) => L.valuate(saham({ code: 'BBCA', price }, { ni: [190, 190], eqs: [1000, 1000] })).status; eq([1125, 1126, 1700, 2001].map(at), ['murah', 'bawah', 'antara', 'atas']); });

// Penyamaan antarperangkat
const cat = (id, amount) => ({ id, type: 'out', cat: 'makan', amount, note: '', date: T });
const isi = (txs, x = {}) => ({ txs, settings: { savedStart: 0 }, plan: null, ...x });
const ringkas = (s) => s.txs.map((t) => t.id + t.amount).join(' ');
const awal = isi([cat('a', 1), cat('b', 2), cat('c', 3)]);
const gabung = (m, t) => ringkas(L.merge(L.baseOf(awal), isi(m), isi(t)));
test('gabung: tambahan dari dua perangkat sama-sama ada', () => eq(gabung([...awal.txs, cat('x', 9)], [...awal.txs, cat('y', 8)]), 'a1 b2 c3 x9 y8'));
test('gabung: hapusan di salah satu perangkat berlaku', () => eq([gabung([cat('a', 1), cat('c', 3)], awal.txs), gabung(awal.txs, [cat('a', 1), cat('b', 2)])], ['a1 c3', 'a1 b2']));
test('gabung: yang diubah tidak kalah oleh yang dihapus', () => eq([gabung([cat('a', 5), cat('b', 2), cat('c', 3)], [cat('b', 2), cat('c', 3)]), gabung([cat('b', 2), cat('c', 3)], [cat('a', 5), cat('b', 2), cat('c', 3)])], ['a5 b2 c3', 'b2 c3 a5']));
test('gabung: ubahan dari perangkat lain diterima', () => eq([gabung(awal.txs, [cat('a', 7), cat('b', 2), cat('c', 3)]), gabung([cat('a', 6), cat('b', 2), cat('c', 3)], [cat('a', 7), cat('b', 2), cat('c', 3)])], ['a7 b2 c3', 'a6 b2 c3']));
test('gabung pertama kali: semua catatan dipertahankan', () => { const r = L.merge(null, isi([cat('a', 1)], { settings: { savedStart: 50 } }), isi([cat('b', 2)], { plan: Z })); eq([ringkas(r), r.settings.savedStart, r.plan === Z], ['a1 b2', 50, true]); });
test('gabung: rencana dan tabungan awal', () => {
  const b = L.baseOf(awal); const P = { ...Z, fund: 5 };
  eq([L.merge(b, isi([], { plan: P }), isi([])).plan?.fund, L.merge(b, isi([]), isi([], { plan: P })).plan?.fund, L.merge(b, isi([], { settings: { savedStart: 7 } }), isi([])).settings.savedStart], [5, 5, 7]);
});

// Enkripsi berjalan tidak serempak, jadi dites terpisah.
const testAsync = async (name, fn) => { try { await fn(); results.push(`LULUS  ${name}`); } catch (e) { results.push(`GAGAL  ${name}: ${e.message}`); } };
const rejects = async (p) => { let ok = false; try { await p; } catch { ok = true; } if (!ok) throw new Error('harusnya ditolak'); };
(async () => {
const secret = 'Es kopi "susu" \u2615 '.repeat(3000);
const lockA = await Vault.create('482915'); const sealed = await Vault.seal(secret, lockA); const envA = Vault.envelope(sealed);
await testAsync('catatan terkunci bisa dibuka dengan PIN yang benar', async () => { eq((await Vault.open(envA, '482915')).text === secret, true); });
await testAsync('PIN salah ditolak', () => rejects(Vault.open(envA, '482916')));
await testAsync('data yang diubah ditolak', () => rejects(Vault.open({ ...envA, data: (envA.data[0] === 'A' ? 'B' : 'A') + envA.data.slice(1) }, '482915')));
// Dicari potongan yang panjang dan berspasi: kata pendek bisa muncul kebetulan di huruf acak.
await testAsync('isi catatan tidak terbaca di data terkunci', async () => { eq(sealed.includes('Es kopi') || atob(envA.data).includes('Es kopi'), false); });
await testAsync('mengunci dua kali tidak menghasilkan data yang sama', async () => { eq((await Vault.seal(secret, lockA)) === sealed, false); });
test('catatan biasa tidak dianggap terkunci', () => { eq([Vault.envelope('{"txs":[]}'), Vault.envelope('rusak'), Vault.envelope('null'), Vault.envelope(JSON.stringify({ ...envA, iter: 1e12 }))], [null, null, null, null]); });
test('PIN mudah ditebak dikenali', () => { eq(['111111', '123456', '654321', '901234', '482915'].map(Vault.weakPin), [true, true, true, false, false]); });
test('jeda bertambah setelah lima kali salah', () => { eq([1, 4, 5, 6, 20].map(Vault.waitAfter), [0, 0, 30, 60, 3600]); });

const failed = results.filter((r) => r.startsWith('GAGAL')).length;
document.getElementById('hasil').textContent = `${results.length - failed} lulus, ${failed} gagal\n\n${results.join('\n')}`;
})();
