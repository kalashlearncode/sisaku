// Semua hitungan dan aturan saran. Tidak menyentuh tampilan, supaya bisa dites (tes.html).
// Transaksi: { id, type: 'in'|'out', amount, cat, note, date: 'yyyy-mm-dd' }
// Pengeluaran tak terduga: extra = true, cover = { cadangan, senang, tabungan, simpanan, makan } (dari mana ditutup).
const Logic = (() => {
  // flex: pengeluaran harian yang bisa diatur; dipakai untuk menghitung laju belanja.
  const OUT = {
    makan: { name: 'Makan & minum', flex: true },
    jajan: { name: 'Jajan & kopi', flex: true },
    transport: { name: 'Transportasi', flex: true },
    kos: { name: 'Kos & tagihan' },
    kuliah: { name: 'Kuliah' },
    hiburan: { name: 'Hiburan & langganan', flex: true },
    belanja: { name: 'Belanja', flex: true },
    sehat: { name: 'Kesehatan' },
    lain: { name: 'Lainnya', flex: true },
    tabungan: { name: 'Ditabung' },
  };
  const IN = {
    ortu: { name: 'Kiriman orang tua' },
    kerja: { name: 'Gaji & kerja sampingan' },
    beasiswa: { name: 'Beasiswa' },
    lainin: { name: 'Pemasukan lain' },
    ambil: { name: 'Ambil dari tabungan' },
  };
  // Kategori buatan pengguna: { id: 'x…', name }. Dihitung sebagai kebutuhan lain di rencana.
  const NEEDS = ['belanja', 'kuliah', 'sehat', 'lain'];
  function setCustom(list) {
    for (const k of Object.keys(OUT)) if (OUT[k].custom) delete OUT[k];
    for (const c of list) OUT[c.id] = { name: c.name, flex: true, custom: true };
    GROUPS.kebutuhan.cats = [...NEEDS, ...list.map((c) => c.id)];
  }
  // Nama dibersihkan dari tanda yang berarti bagi HTML, karena bisa datang dari file cadangan.
  const catName = (s) => String(s ?? '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  function cleanCats(raw) {
    const seen = new Set();
    return (Array.isArray(raw) ? raw : []).map((c) => ({ id: String(c?.id ?? ''), name: catName(c?.name) }))
      .filter((c) => /^x[a-z0-9]{1,12}$/.test(c.id) && c.name && !seen.has(c.id) && seen.add(c.id)).slice(0, 40);
  }
  const DAY = 86400000;

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  const sum = (list) => list.reduce((t, x) => t + x.amount, 0);
  const rp = (n) => (Math.round(n) < 0 ? '-' : '') + 'Rp\u00a0' + Math.round(Math.abs(n)).toLocaleString('id-ID');
  const pct = (n, digits = 2) => Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + '%';
  const longDate = (s) => parse(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
  // Saran memakai angka bulat ke bawah per Rp 1.000 supaya gampang diingat.
  const round = (n) => Math.floor(n / 1000) * 1000;

  // Rata-rata dan perkiraan dibulatkan, supaya tidak terkesan lebih pasti dari kenyataannya.
  const about = (n) => rp(Math.round(n / 1000) * 1000);

  const isSpend = (t) => t.type === 'out' && t.cat !== 'tabungan';
  const isFlex = (t) => t.type === "out" && !t.extra && !!(OUT[t.cat] || OUT.lain).flex;


  // Hanya untuk mengubah rencana versi lama (per tanggal uang masuk) menjadi rentang tanggal.
  function cycle(today, payday) {
    const t = parse(today);
    const at = (offset) => {
      const last = new Date(t.getFullYear(), t.getMonth() + offset + 1, 0).getDate();
      return iso(new Date(t.getFullYear(), t.getMonth() + offset, Math.min(payday, last)));
    };
    const thisMonth = at(0);
    return today < thisMonth ? { start: at(-1), next: thisMonth } : { start: thisMonth, next: at(1) };
  }

  // Rencana berlaku dari plan.start sampai plan.until, kedua tanggal itu ikut dihitung.
  // plan.ended: tanggal rencana ditutup lebih awal.
  const isActive = (plan, today) => !!plan && !plan.ended && plan.start <= today && today <= plan.until;

  // Sisa uang yang ditabung saat rencana ditutup bukan bagian dari target nabung rencana mana pun.
  const isClosing = (t) => t.akhir === true && t.cat === 'tabungan';

  // Semua catatan milik sebuah rencana: dari tanggal mulai sampai berakhir, ditambah sisa uang yang ditabung setelahnya.
  const inPlanRange = (t, plan) => t.date >= plan.start && (t.date <= (plan.ended || plan.until) || isClosing(t));

  // Tanpa rencana yang berlaku, daysLeft dan safeDaily bernilai null: aplikasi tidak menebak jangka waktunya.
  function summary(txs, settings, today, plan) {
    const past = txs.filter((t) => t.date <= today);
    // Bagian yang dibayar langsung dari tabungan tidak mengurangi uang harian.
    const fromSaved = past.reduce((n, t) => n + (t.cover?.simpanan || 0), 0);
    const balance = sum(past.filter((t) => t.type === "in")) - sum(past.filter((t) => t.type === "out")) + fromSaved;
    const saved = (settings.savedStart || 0) + sum(past.filter((t) => t.cat === 'tabungan')) - sum(past.filter((t) => t.cat === 'ambil')) - fromSaved;
    const active = isActive(plan, today);
    const budgets = active ? adjustedPlan(plan, past).budgets : null;
    const inPlan = active ? past.filter((t) => t.date >= plan.start) : [];
    const daysLeft = active ? diffDays(today, plan.until) + 1 : null;
    const billsLeft = active ? Math.max(0, budgets.tagihan - sum(inPlan.filter((t) => t.cat === 'kos' && !t.extra))) : 0;
    const savingLeft = active ? Math.max(0, budgets.tabungan - sum(inPlan.filter((t) => t.cat === 'tabungan' && !isClosing(t)))) : 0;
    const free = balance - billsLeft - savingLeft;
    // Belanja harian hari ini dikembalikan dulu, supaya jatah hari ini tidak menyusut tiap kali mencatat.
    const todaySpent = sum(past.filter((t) => t.date === today && isFlex(t)));
    const avail = free + todaySpent;
    const safeDaily = active ? Math.max(0, avail) / daysLeft : null;

    const last30 = past.filter((t) => t.date >= addDays(today, -29));
    const first = past.reduce((m, t) => (t.date < m ? t.date : m), today);
    const span = Math.min(30, diffDays(first, today) + 1);
    const flex = last30.filter(isFlex);
    const enough = span >= 3 && flex.length >= 3;
    const pace = enough ? sum(flex) / span : null;
    const fixed30 = Math.max(active ? plan.kos + plan.kuota : 0, sum(last30.filter((t) => isSpend(t) && !isFlex(t) && !t.extra)));
    const monthlyNeed = enough ? pace * 30 + fixed30 : null;
    return { balance, saved, active, until: active ? plan.until : null, daysLeft, billsLeft, savingLeft, free, avail, todaySpent, safeDaily, pace, span, last30, monthlyNeed };
  }

  function byCategory(txs, month) {
    const list = txs.filter((t) => isSpend(t) && t.date.startsWith(month));
    const total = sum(list);
    const map = {};
    for (const t of list) {
      const key = OUT[t.cat] ? t.cat : 'lain';
      const c = (map[key] ||= { cat: key, name: OUT[key].name, amount: 0, count: 0 });
      c.amount += t.amount;
      c.count += 1;
    }
    const rows = Object.values(map).sort((a, b) => b.amount - a.amount);
    rows.forEach((r) => { r.share = r.amount / total; });
    return { total, rows };
  }

  // Saran belanja, yang paling mendesak dulu. Maksimal 4.
  function advise(txs, settings, today, plan) {
    if (!txs.length) return [];
    const s = summary(txs, settings, today, plan);
    const out = [];
    const add = (rank, tone, title, body) => out.push({ rank, tone, title, body });
    const nextDate = s.active ? longDate(s.until) : "";

    if (s.balance < 0) {
      add(0, 'warn', `Catatanmu minus ${rp(-s.balance)}`, 'Cek dulu, mungkin ada pemasukan yang belum dicatat. Kalau memang minus, tahan belanja yang tidak wajib dan bicarakan dengan keluarga atau kampus sebelum melirik pinjaman online.');
    } else if (s.active && s.free < 0) {
      add(0, 'warn', `Kurang ${rp(-s.free)} untuk tagihan dan target`, `Sisa uangmu belum menutup tagihan ${rp(s.billsLeft)} dan target tabungan ${rp(s.savingLeft)} sampai ${nextDate}. Dahulukan tagihan. Target tabungan boleh diturunkan.`);
    } else if (s.active && s.pace !== null) {
      const need = s.pace * s.daysLeft;
      if (need > s.avail) {
        const lasts = Math.floor(s.avail / s.pace);
        add(1, 'warn', `Batasi belanja harian ke ${rp(round(s.safeDaily))}`, `Rata-ratamu sekarang sekitar ${about(s.pace)} per hari. Dengan laju itu uang bebasmu habis dalam ${lasts < 1 ? 'kurang dari sehari' : lasts + ' hari'}, padahal harus cukup sampai ${nextDate} (${s.daysLeft} hari lagi).`);
      } else {
        const spare = round((s.avail - need) / 2);
        if (spare >= 10000) add(4, 'good', `Kamu bisa menyisihkan ${rp(spare)}`, `Kalau lajumu tetap sekitar ${about(s.pace)} per hari, akan ada sisa sekitar ${about(s.avail - need)} pada ${nextDate}. Setengahnya bisa dipindah ke tabungan sekarang, setengahnya jadi cadangan.`);
      }
    }

    // Jatah dari rencana yang terlewati atau terpakai terlalu cepat.
    if (s.active) {
      const env = envelopes(txs, plan, today).filter((e) => e.key !== "tabungan" && e.key !== "tagihan" && e.budget > 0);
      const over = env.filter((e) => e.spent > e.budget).sort((a, b) => (b.spent - b.budget) - (a.spent - a.budget))[0];
      const fast = env.filter((e) => e.spent <= e.budget && e.spent / e.budget > e.elapsed + 0.2).sort((a, b) => b.spent / b.budget - a.spent / a.budget)[0];
      if (over) add(0.5, "warn", `Jatah ${over.name.toLowerCase()} lewat ${rp(over.spent - over.budget)}`, `Rencananya ${rp(over.budget)} sampai ${nextDate}, sudah terpakai ${rp(over.spent)}. Tahan dulu di sini, atau naikkan jatahnya di Rencana kalau angkanya memang kurang realistis.`);
      else if (fast) add(0.6, "info", `Jatah ${fast.name.toLowerCase()} cepat habis`, `Sudah terpakai ${pct((fast.spent / fast.budget) * 100, 0)}, padahal masih ${s.daysLeft} hari lagi. Sisanya ${rp(fast.budget - fast.spent)}, atau sekitar ${about((fast.budget - fast.spent) / s.daysLeft)} per hari.`);
    }

    // Kebiasaan paling besar di antara pengeluaran yang masih bisa diatur.
    const flex = s.last30.filter(isFlex);
    const trimmable = ['jajan', 'hiburan', 'belanja', 'makan', 'transport']
      .map((cat) => ({ cat, list: flex.filter((t) => t.cat === cat) }))
      .map((x) => ({ ...x, amount: sum(x.list) }))
      .filter((x) => x.list.length >= 3 && x.amount >= 50000);
    // Makan dan transportasi adalah kebutuhan, jadi baru disorot kalau tidak ada yang lain.
    const wants = trimmable.filter((x) => !['makan', 'transport'].includes(x.cat));
    const top = (wants.length ? wants : trimmable).sort((a, b) => b.amount - a.amount)[0];
    if (top) {
      const avg = top.amount / top.list.length;
      const cut = Math.max(1, Math.round(top.list.length / 4));
      add(2, 'info', `Kurangi ${cut} dari ${top.list.length} kali ${OUT[top.cat].name.toLowerCase()}`, `Dalam ${s.span} hari terakhir kamu mengeluarkan ${rp(top.amount)} di sini, rata-rata ${about(avg)} sekali. Mengurangi ${cut} kali menghemat sekitar ${about(cut * avg)}, dan ${top.list.length - cut} kali lainnya tetap jalan.`);
    }

    // Kategori yang melonjak: 30 hari terakhir dibanding 30 hari sebelumnya.
    // Baru dibandingkan kalau catatannya memang sudah mencakup 60 hari itu.
    const prevFrom = addDays(today, -59);
    const prevTo = addDays(today, -30);
    if (txs.some((t) => t.date <= prevFrom)) {
      const prev = txs.filter((t) => t.date >= prevFrom && t.date <= prevTo && isFlex(t));
      const jump = Object.keys(OUT)
        .map((cat) => ({ cat, now: sum(flex.filter((t) => t.cat === cat)), old: sum(prev.filter((t) => t.cat === cat)) }))
        .filter((x) => x.old > 0 && x.now >= x.old * 1.25 && x.now - x.old >= 50000)
        .sort((a, b) => (b.now - b.old) - (a.now - a.old))[0];
      if (jump) add(3, 'info', `${OUT[jump.cat].name} naik ${rp(jump.now - jump.old)}`, `Dari ${rp(jump.old)} menjadi ${rp(jump.now)} dibanding 30 hari sebelumnya. Buka rinciannya dan lihat apakah ini sekali saja atau mulai jadi kebiasaan.`);
    }

    // Akhir pekan jauh lebih boros?
    if (s.span >= 14) {
      let we = 0; let wd = 0;
      for (let i = 0; i < s.span; i++) { const g = parse(addDays(today, -i)).getDay(); if (g === 0 || g === 6) we++; else wd++; }
      const isWe = (t) => [0, 6].includes(parse(t.date).getDay());
      const weAvg = sum(flex.filter(isWe)) / we;
      const wdAvg = sum(flex.filter((t) => !isWe(t))) / wd;
      if (wdAvg > 0 && weAvg >= wdAvg * 1.6 && weAvg - wdAvg >= 15000) add(3.5, 'info', `Siapkan jatah akhir pekan ${rp(round((weAvg + wdAvg) / 2))} per hari`, `Sabtu dan Minggu kamu biasanya mengeluarkan sekitar ${about(weAvg)} per hari, sedangkan hari kerja ${about(wdAvg)}. Tentukan jatahnya sebelum keluar supaya selisihnya mengecil.`);
    }

    if (s.pace === null && s.balance >= 0) add(5, 'info', 'Catat minimal 3 hari dulu', 'Setelah ada beberapa pengeluaran harian, saran di sini akan mengikuti kebiasaanmu, bukan angka umum.');
    return out.sort((a, b) => a.rank - b.rank).slice(0, 4);
  }

  // Kesiapan sebelum berinvestasi. Hanya tahapan umum, tidak pernah menyuruh beli/jual.
  function readiness(txs, settings, today, plan) {
    const s = summary(txs, settings, today, plan);
    const known = s.monthlyNeed !== null;
    const cash = known && s.active && s.avail >= s.pace * s.daysLeft;
    const target = known ? Math.ceil((s.monthlyNeed * 3) / 100000) * 100000 : null;
    const fund = known && s.saved >= target;
    return {
      steps: [
        { ok: cash, title: 'Uang cukup sampai akhir rencana', body: !s.active ? 'Buat rencana dulu supaya jangka waktunya jelas.' : known ? (cash ? `Lajumu aman sampai ${longDate(s.until)}.` : `Dengan laju sekarang, uangmu belum cukup sampai ${longDate(s.until)}.`) : 'Belum cukup catatan untuk menilai.' },
        { ok: fund, title: 'Dana darurat 3 bulan', body: known ? `Terkumpul ${rp(s.saved)} dari sekitar ${rp(target)}, yaitu 3 kali perkiraan kebutuhan bulananmu.` : `Terkumpul ${rp(s.saved)}. Targetnya dihitung setelah ada catatan beberapa hari.` },
        { ok: null, title: 'Uang yang tidak dipakai bertahun-tahun', body: 'Hanya kamu yang tahu. Uang untuk semester depan sebaiknya tidak ikut naik turun bersama pasar.' },
      ],
      message: !known ? 'Mulai dari mencatat. Keputusan investasi lebih mudah setelah kamu tahu pola uangmu.'
        : !s.active ? 'Tentukan dulu danamu harus cukup sampai kapan. Setelah itu baru kelihatan apakah ada uang yang benar-benar menganggur.'
        : !cash ? 'Fokus ke arus kas dulu. Naik turunnya pasar belum perlu kamu pikirkan sekarang.'
        : !fund ? 'Arus kasmu sehat. Langkah berikutnya biasanya mengisi dana darurat di tempat yang gampang dicairkan, sambil belajar cara kerja saham dan emas.'
        : 'Dua dasar sudah terpenuhi. Kalau ingin lanjut, pelajari dulu risiko, biaya, dan jangka waktu tiap pilihan, lalu putuskan sendiri dengan tenang.',
    };
  }

  // Emas dunia (USD per troy ounce) menjadi rupiah per gram, memakai kurs tanggal yang sama.
  function goldInRupiah(gold, fx) {
    if (!gold || !fx) return null;
    const G = 31.1034768;
    const rateAt = (d) => { let r = null; for (const p of fx.points) if (p.d <= d) r = p.v; return r; };
    const points = gold.points.map((p) => ({ d: p.d, r: rateAt(p.d), v: p.v })).filter((p) => p.r).map((p) => ({ d: p.d, v: (p.v * p.r) / G }));
    const price = (gold.price * fx.price) / G;
    // Titik terakhir disamakan dengan harga besar yang ditampilkan.
    if (points.length && points[points.length - 1].d === gold.date) points[points.length - 1].v = price;
    return { price, points };
  }

  // Membaca gerakan pasar secara netral: seberapa besar dibanding biasanya.
  function describeMove(points, changePct) {
    if (points.length < 6 || changePct == null) return '';
    const moves = points.slice(1).map((p, i) => Math.abs(p.v / points[i].v - 1) * 100);
    const avg = moves.reduce((a, b) => a + b, 0) / moves.length;
    const size = Math.abs(changePct);
    const word = size < avg * 0.5 ? 'lebih kecil dari' : size > avg * 1.5 ? 'lebih besar dari' : 'mirip dengan';
    return `Gerakan ini ${word} rata-rata hariannya sebulan terakhir (${pct(avg)}).`;
  }

  // Riwayat setahun ditulis ringkas di data pasar: 'yyyy-mm-dd:harga,...'
  const readLong = (s) => String(s || '').split(',').map((x) => { const [d, v] = x.split(':'); return { d, v: Number(v) }; }).filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.d) && p.v > 0);

  // Ukuran analisis teknikal dan risiko dari harga penutupan harian. Perlu minimal 200 hari.
  function analyze(points) {
    const v = points.map((p) => p.v); const n = v.length;
    if (n < 200) return null;
    const avg = (k) => v.slice(-k).reduce((a, b) => a + b, 0) / k;
    const price = v[n - 1]; const ma50 = avg(50); const ma200 = avg(200);
    // RSI 14 hari menurut Wilder.
    let up = 0; let dn = 0;
    for (let i = 1; i < n; i++) { const d = v[i] - v[i - 1]; const k = i <= 14 ? 1 / 14 : 1; const keep = i <= 14 ? 1 : 13 / 14; up = up * keep + (Math.max(d, 0) * k) / (i <= 14 ? 1 : 14); dn = dn * keep + (Math.max(-d, 0) * k) / (i <= 14 ? 1 : 14); }
    const rsi = up + dn === 0 ? 50 : (100 * up) / (up + dn);
    const hi = Math.max(...v); const lo = Math.min(...v);
    let worst = 0; for (let i = 21; i < n; i++) worst = Math.min(worst, v[i] / v[i - 21] - 1);
    const r = v.slice(1).map((x, i) => Math.log(x / v[i])); const mean = r.reduce((a, b) => a + b, 0) / r.length;
    const vol = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1)) * Math.sqrt(252);
    const trend = price > ma200 && ma50 > ma200 ? 'naik' : price < ma200 && ma50 < ma200 ? 'turun' : 'campuran';
    return { price, ma50, ma200, rsi, hi, lo, worst, vol, trend };
  }

  // Menjelaskan hasil analyze dengan teori yang umum. Berlaku untuk pasar, bukan nasihat untuk orang tertentu.
  function marketView(m, fmt) {
    const p0 = (x) => pct(x * 100, 0); const hot = m.rsi > 70; const cold = m.rsi < 30;
    const head = {
      naik: ['good', 'Tren sedang naik', `Teori tren menganggap ini kondisi untuk membeli bertahap atau tetap memegang.${hot ? ' Kenaikannya sudah cepat, jadi sebagian orang menunggu harga lebih tenang.' : ''}`],
      turun: ['warn', 'Tren sedang turun', `Teori tren menganggap ini kondisi untuk menunggu atau mengurangi.${cold ? ' Penurunannya sudah tajam, dan investor jangka panjang kadang mulai membeli sedikit demi sedikit di titik seperti ini.' : ''}`],
      campuran: ['info', 'Arahnya belum jelas', 'Tanda-tandanya saling bertentangan. Teori tren menyarankan menunggu sampai arahnya lebih jelas.'],
    }[m.trend];
    const above = m.price > m.ma200;
    return {
      tone: head[0], title: head[1], body: head[2],
      reads: [
        ['Tren (teori Dow)', `Harga ${fmt(m.price)}. Rata-rata 50 hari ${fmt(m.ma50)}, dan rata-rata 200 hari ${fmt(m.ma200)}.`],
        ['Kecepatan (RSI Wilder)', `Nilainya ${Math.round(m.rsi)} dari 100. ${hot ? 'Di atas 70 disebut jenuh beli: naiknya sudah cepat.' : cold ? 'Di bawah 30 disebut jenuh jual: turunnya sudah tajam.' : 'Antara 30 dan 70 dianggap wajar.'}`],
        ['Posisi setahun terakhir', `${p0(1 - m.price / m.hi)} di bawah harga tertinggi ${fmt(m.hi)}, dan ${p0(m.price / m.lo - 1)} di atas harga terendah ${fmt(m.lo)}.`],
        ['Risiko (teori portofolio Markowitz)', `Naik turunnya sekitar ${p0(m.vol)} setahun. Penurunan sebulan terburuk dalam setahun ini ${p0(m.worst)}. Risiko berkurang kalau uang tidak ditaruh di satu tempat saja.`],
      ],
      buy: [
        above ? `Tren masih dianggap baik selama harga di atas ${fmt(m.ma200)}.${m.ma50 < m.price ? ` Sebagian orang menunggu harga turun mendekati ${fmt(m.ma50)}.` : ''}` : `Tren dianggap pulih kalau harga naik dan bertahan di atas ${fmt(m.ma200)}.`,
        'Tanpa menebak waktu: beli dengan jumlah kecil yang sama tiap bulan (dollar-cost averaging).',
        'Pakai uang yang tidak akan dibutuhkan bertahun-tahun, setelah dana darurat terkumpul.',
      ],
      sell: [
        'Uangnya akan segera dipakai, atau tujuannya sudah tercapai. Alasan ini berlaku apa pun kondisi pasarnya.',
        above ? `Tren dianggap melemah kalau harga turun ke bawah ${fmt(m.ma200)}.` : `Harga sudah di bawah ${fmt(m.ma200)}. Pengikut tren biasanya mengurangi, sedangkan investor jangka panjang umumnya tetap memegang selama tujuannya tidak berubah.`,
        'Porsinya sudah jauh lebih besar dari rencana awal, sehingga perlu diseimbangkan lagi (rebalancing).',
      ],
    };
  }

  // ---------- Menyamakan catatan antarperangkat ----------
  const stable = (x) => (Array.isArray(x) ? `[${x.map(stable)}]` : x && typeof x === 'object' ? `{${Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => `${k}:${stable(x[k])}`)}}` : JSON.stringify(x));
  function mark(x) { // sidik pendek untuk mengenali perubahan (cyrb53)
    const s = stable(x ?? null); let a = 0xdeadbeef; let b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const marksOf = (list) => Object.fromEntries(list.map((x) => [x.id, mark(x)]));
  // Keadaan yang terakhir sama di perangkat dan server.
  const baseOf = (s) => ({ txs: marksOf(s.txs), cats: marksOf(s.settings.cats || []), plan: mark(s.plan), saved: s.settings.savedStart });
  function mergeList(base, mine, theirs) {
    const other = new Map(theirs.map((x) => [x.id, x])); const own = new Set(mine.map((x) => x.id)); const was = (id) => (Object.hasOwn(base, id) ? base[id] : undefined);
    const kept = mine.flatMap((x) => {
      const y = other.get(x.id); const changed = mark(x) !== was(x.id);
      if (y) return [changed ? x : y]; // diubah di dua tempat: perangkat ini yang dipakai
      return was(x.id) === undefined || changed ? [x] : []; // sudah dihapus di perangkat lain
    });
    return [...kept, ...theirs.filter((y) => !own.has(y.id) && (was(y.id) === undefined || mark(y) !== was(y.id)))];
  }
  // base kosong berarti perangkat ini baru pertama kali disambungkan.
  function merge(base, mine, theirs) {
    const b = base || { txs: {}, cats: {} };
    const cats = mergeList(b.cats, mine.settings.cats || [], theirs.settings.cats || []);
    const plan = base ? (mark(mine.plan) !== b.plan ? mine.plan : theirs.plan) : theirs.plan || mine.plan;
    const savedStart = base ? (mine.settings.savedStart !== b.saved ? mine.settings.savedStart : theirs.settings.savedStart) : theirs.settings.savedStart || mine.settings.savedStart;
    return { txs: mergeList(b.txs, mine.txs, theirs.txs), settings: { ...theirs.settings, savedStart, ...(cats.length ? { cats } : { cats: undefined }) }, plan, demo: false };
  }

  // ---------- Penilaian saham ----------
  const STOCKS = {
    AMRT: ['Alfamart', 'Minimarket'], ANTM: ['Aneka Tambang', 'Tambang emas dan nikel'], ASII: ['Astra', 'Otomotif dan lainnya'], BBCA: ['Bank BCA', 'Bank', true], BBNI: ['Bank BNI', 'Bank', true],
    BBRI: ['Bank BRI', 'Bank', true], BMRI: ['Bank Mandiri', 'Bank', true], GOTO: ['GoTo', 'Teknologi'], ICBP: ['Indofood CBP', 'Makanan'], INDF: ['Indofood', 'Makanan'],
    KLBF: ['Kalbe Farma', 'Obat'], PTBA: ['Bukit Asam', 'Tambang batu bara'], TLKM: ['Telkom', 'Telekomunikasi'], UNTR: ['United Tractors', 'Alat berat'], UNVR: ['Unilever Indonesia', 'Kebutuhan rumah'],
  };
  // Asumsi yang sama untuk semua saham, supaya bisa dibandingkan. NEED = hasil setahun yang diminta investor.
  const NEED = 0.12; const FOREVER = 0.03; const MAX_GROWTH = 0.05; const SAFETY = 0.25;
  const meanOf = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  function valuate(s, usdidr) {
    const [name, sector, bank = false] = STOCKS[s.code] || [s.code, ''];
    const out = { code: s.code, name, sector, bank, price: s.price, models: [], checks: [], status: 'kosong' };
    const f = s.fin; const fx = f?.ccy === 'IDR' ? 1 : f?.ccy === 'USD' ? usdidr : 0;
    if (!f || !fx || !(f.sh > 0) || !(s.price > 0)) return out;
    const eps = (f.ttm * fx) / f.sh; const book = (f.eq * fx) / f.sh;
    const ni = f.ni || []; const eqs = f.eqs || []; const fcf = f.fcf || [];
    const roes = ni.length === eqs.length ? ni.map((x, i) => (eqs[i] > 0 ? x / eqs[i] : 0)) : [];
    const roe = roes.length ? meanOf(roes) : f.eq > 0 ? f.ttm / f.eq : 0;
    const growth = ni.length > 1 && ni[0] > 0 && ni[ni.length - 1] > 0 ? (ni[ni.length - 1] / ni[0]) ** (1 / (ni.length - 1)) - 1 : null;
    const pe = eps > 0 ? s.price / eps : null; const pbv = book > 0 ? s.price / book : null; const yieldPct = (f.div * fx) / f.sh / s.price;
    Object.assign(out, { eps, book, roe, growth, pe, pbv, yieldPct, date: f.date });
    // Rumusnya menganggap laba akan berlanjut, jadi tidak dipakai kalau perusahaannya pernah rugi.
    const steady = eps > 0 && ni.every((x) => x > 0);
    out.falling = steady && ni.length > 1 && ni[ni.length - 1] < ni[0];
    const add = (key, value) => { if (steady && Number.isFinite(value) && value > 0) out.models.push({ key, value }); };
    if (eps > 0 && book > 0) add('graham', Math.sqrt(22.5 * eps * book));
    if (bank) {
      if (book > 0 && eps > 0) add('bank', (book * (roe - MAX_GROWTH)) / (NEED - MAX_GROWTH));
    } else if (fcf.length && eps > 0) {
      const cash = (meanOf(fcf) * fx) / f.sh; const g = Math.max(0, Math.min(MAX_GROWTH, growth ?? 0));
      let v = 0; for (let y = 1; y <= 10; y++) v += (cash * (1 + g) ** y) / (1 + NEED) ** y;
      v += (cash * (1 + g) ** 10 * (1 + FOREVER)) / (NEED - FOREVER) / (1 + NEED) ** 10;
      add('buffett', v);
    }
    const check = (ok, key, value) => out.checks.push({ ok, key, value });
    check(roe >= 0.15, 'roe', roe);
    if (ni.length > 1) check(ni.every((x) => x > 0) && ni[ni.length - 1] > ni[0], 'laba', growth);
    if (!bank && f.debt != null && f.eq > 0) check(f.debt / f.eq <= 0.5, 'utang', f.debt / f.eq);
    if (!bank && fcf.length) check(fcf.every((x) => x > 0), 'kas', [fcf.filter((x) => x > 0).length, fcf.length]);
    check(pe !== null && pe <= 15, 'pe', pe);
    check(growth !== null && growth > 0 && pe !== null && pe / (growth * 100) <= 1, 'peg', growth > 0 && pe ? pe / (growth * 100) : null);
    if (out.models.length) {
      const v = out.models.map((m) => m.value); const lo = Math.min(...v); const hi = Math.max(...v);
      out.safe = lo * (1 - SAFETY); out.low = lo; out.high = hi;
      out.status = s.price <= out.safe ? 'murah' : s.price < lo ? 'bawah' : s.price > hi ? 'atas' : 'antara';
    }
    return out;
  }

  // ---------- Rencana dana ----------
  // Jawaban: { fund, start, until, kos, kosTimes, kuota, kuotaTimes, pagi, siang, malam, mode, ride, every, lain }
  // kos dan kuota = harga sekali bayar, dikali kosTimes dan kuotaTimes. Tidak pernah dipotong per hari.
  // lain = total sampai tanggal akhir.
  // mode: 'motor' (ride = sekali isi bensin), 'umum' (ride = ongkos sehari), 'jalan' (gratis).
  // every = setiap berapa hari biaya itu keluar; 0 berarti Senin sampai Jumat.
  const GROUPS = {
    makan: { name: 'Makan', cats: ['makan'] },
    transport: { name: 'Transportasi', cats: ['transport'] },
    tagihan: { name: 'Kos & kuota', cats: ['kos'] },
    kebutuhan: { name: 'Kebutuhan lain', cats: NEEDS },
    senang: { name: 'Jajan & hiburan', cats: ['jajan', 'hiburan'] },
    tabungan: { name: 'Nabung', cats: ['tabungan'] },
  };
  const MEALS = { pagi: 'sarapan', siang: 'makan siang', malam: 'makan malam' };
  const down = (n, step) => Math.floor(n / step) * step;
  const planDays = (a) => diffDays(a.start, a.until) + 1;
  // Perkiraan jumlah pembayaran kos; pengguna bisa mengubahnya.
  const guessKosTimes = (days) => Math.round(days / 30);
  // Paket kuota dibeli utuh, jadi rencana pendek pun dihitung satu paket kecuali pengguna memilih "Masih ada".
  const guessKuotaTimes = (days) => Math.max(1, Math.round(days / 30));

  function rideCount(a, days) {
    if (a.mode === 'jalan') return 0;
    if (a.every > 0) return Math.ceil(days / a.every);
    let n = 0;
    for (let i = 0; i < days; i++) { const g = parse(addDays(a.start, i)).getDay(); if (g > 0 && g < 6) n++; }
    return n;
  }
  function costs(a, days) {
    return { makan: (a.pagi + a.siang + a.malam) * days, transport: a.ride * rideCount(a, days), tagihan: a.kos * a.kosTimes + a.kuota * a.kuotaTimes, kebutuhan: a.lain };
  }
  const totalOf = (c) => c.makan + c.transport + c.tagihan + c.kebutuhan;

  function makePlan(a) {
    const days = planDays(a);
    const c = costs(a, days);
    const needs = totalOf(c);
    const left = a.fund - needs;
    // Sisa dibagi: separuh ditabung (paling banyak 20% dana), 60% dari sisanya untuk jajan, selebihnya cadangan.
    // a.nabung dan a.jajan: angka pilihan pengguna, menggantikan pembagian otomatis.
    const tabungan = left > 0 ? Math.min(left, a.nabung ?? down(Math.min(left / 2, a.fund * 0.2), 5000)) : 0;
    const senang = left > 0 ? Math.min(left - tabungan, a.jajan ?? down((left - tabungan) * 0.6, 5000)) : 0;
    const cadangan = left > 0 ? left - tabungan - senang : 0;
    return { days, rides: rideCount(a, days), needs, left, cadangan, budgets: { ...c, senang, tabungan } };
  }
  // Kalau dana kurang: hari terakhir yang masih tertutup, dengan kos tetap dibayar.
  function lastsUntil(a) {
    let last = null;
    for (let d = 1; d <= planDays(a); d++) { if (totalOf(costs(a, d)) > a.fund) break; last = addDays(a.start, d - 1); }
    return last;
  }

  function planTips(a, txs = []) {
    const p = adjustedPlan(a, txs);
    const tips = [];
    const add = (tone, title, body) => tips.push({ tone, title, body });
    const b = p.budgets;
    const end = longDate(a.until);
    const meals = Object.keys(MEALS).filter((k) => a[k] > 0).sort((x, y) => a[y] - a[x]);
    if (p.over > 0) add('warn', `Pengeluaran tak terduga masih kurang ${rp(p.over)}`, `Ketuk Ubah rencana, lalu tambah dana, majukan tanggalnya, atau kecilkan biayanya. Pos lain dihitung ulang otomatis.`);
    if (p.left < 0) {
      const last = lastsUntil(a);
      if (last) add('warn', `Danamu hanya cukup sampai ${longDate(last)}`, `Untuk sampai ${end}, masih kurang ${rp(-p.left)}. Pilih salah satu: tambah dana, majukan tanggalnya, atau kecilkan biaya di bawah ini.`);
      const other = p.needs - makePlan(a).budgets.makan;
      const room = a.fund - other;
      const perDay = down(room / p.days, 500);
      if (perDay <= 0) add('warn', 'Selain makan saja sudah melebihi danamu', `Kos, transportasi, dan kebutuhan lain butuh ${rp(other)}, sedangkan danamu ${rp(a.fund)}. Menghemat makan tidak akan cukup. Bicarakan dengan keluarga, cari kos yang lebih murah, atau tambah pemasukan.`);
      else add('warn', `Turunkan biaya makan ke ${rp(perDay)} per hari`, `Sekarang ${rp(a.pagi + a.siang + a.malam)} per hari. Dengan angka itu danamu cukup sampai ${end}, tetapi belum ada sisa untuk ditabung.`);
    } else if (p.over > 0) {
      // Kekurangannya sudah dijelaskan di atas.
    } else if (b.tabungan > 0) {
      add('good', `Pisahkan ${rp(b.tabungan)} untuk tabungan`, `Kalau menunggu sampai ${end}, biasanya sudah terpakai. Simpan di tempat yang berbeda dari uang harian.`);
      if (b.senang / p.days >= 1000) add('info', `Jajan dan hiburan ${rp(down(b.senang / p.days, 500))} per hari`, `Totalnya ${rp(b.senang)} sampai ${end}. Boleh dikumpulkan dulu untuk sekali jalan, asal berhenti saat jatahnya habis.`);
    } else if (a.nabung === undefined) {
      add('warn', 'Danamu pas, tanpa cadangan', 'Satu pengeluaran mendadak bisa membuatmu kekurangan. Coba cari satu pos yang bisa dikecilkan.');
    }
    if (meals.length) {
      const m = meals[0];
      const cut = Math.max(1000, down(a[m] * 0.2, 1000));
      if (a[m] > cut) add('info', `Cari ${MEALS[m]} ${rp(a[m] - cut)}`, `Ini makanmu yang paling mahal. Lebih murah ${rp(cut)} saja sudah menghemat ${rp(cut * p.days)} sampai ${end}.`);
    }
    if (a.mode === 'motor' && a.ride > 0) {
      const longer = a.every + Math.max(1, Math.round(a.every / 3));
      const saved = (p.rides - Math.ceil(p.days / longer)) * a.ride;
      if (saved > 0) add('info', `Buat sekali isi bensin tahan ${longer} hari`, `Gabungkan perjalanan atau nebeng teman. Hematnya ${rp(saved)} sampai ${end}.`);
    }
    if (a.mode === 'umum' && p.rides >= 4 && a.ride > 0) {
      const n = Math.max(1, Math.round(p.rides / 4));
      add('info', `Jalan kaki atau nebeng ${n} dari ${p.rides} hari`, `Hematnya ${rp(n * a.ride)} sampai ${end}.`);
    }
    if (a.kos * a.kosTimes > a.fund * 0.4) add('info', `Kos memakai ${pct(((a.kos * a.kosTimes) / a.fund) * 100, 0)} danamu`, 'Itu porsi yang besar dan sulit dihemat harian. Pertimbangkan berbagi kamar atau pindah saat masa sewa habis.');
    return tips.slice(0, 4);
  }

  // Jatah tiap kelompok dibanding yang sudah terpakai sejak rencana dimulai.
  function envelopes(txs, plan, today) {
    const list = txs.filter((t) => t.type === 'out' && !t.extra && !isClosing(t) && t.date >= plan.start && t.date <= today && t.date <= plan.until);
    const { budgets, days } = adjustedPlan(plan, txs);
    const elapsed = Math.min(1, (diffDays(plan.start, today) + 1) / days);
    return Object.entries(GROUPS).map(([key, g]) => ({
      key, name: g.name, budget: budgets[key], elapsed, daysLeft: Math.max(0, diffDays(today, plan.until) + 1),
      spent: sum(list.filter((t) => g.cats.includes(OUT[t.cat] ? t.cat : 'lain'))),
    })).filter((e) => e.budget > 0 || e.spent > 0);
  }

  // ---------- Pengeluaran tak terduga ----------
  // Rencana asli tidak diubah. Penyesuaiannya menempel di transaksinya, jadi kalau transaksi dihapus rencananya kembali.
  const COVER = ['cadangan', 'senang', 'tabungan', 'simpanan', 'makan'];
  function adjustedPlan(plan, txs) {
    const p = makePlan(plan);
    const extras = txs.filter((t) => t.extra && t.type === 'out' && t.date >= plan.start && t.date <= plan.until);
    const cut = Object.fromEntries(COVER.map((k) => [k, extras.reduce((n, t) => n + (t.cover?.[k] || 0), 0)]));
    const budgets = { ...p.budgets };
    for (const k of ['senang', 'tabungan', 'makan']) budgets[k] = Math.max(0, budgets[k] - cut[k]);
    const cadangan = Math.max(0, p.cadangan - cut.cadangan);
    const shock = extras.filter((t) => !t.reset).reduce((n, t) => n + t.amount - (t.cover?.simpanan || 0), 0);
    // over: bagian pengeluaran tak terduga yang belum tertutup pos mana pun.
    const freed = p.cadangan - cadangan + ['senang', 'tabungan', 'makan'].reduce((n, k) => n + p.budgets[k] - budgets[k], 0);
    return { ...p, budgets, cadangan, cut, shock, over: Math.max(0, shock - freed) };
  }
  // Berapa yang masih bisa dipakai dari tiap sumber, urut dari yang paling tidak mengganggu.
  function coverSources(txs, settings, today, plan) {
    const s = summary(txs, settings, today, plan);
    const have = { cadangan: 0, senang: 0, tabungan: 0, simpanan: Math.max(0, s.saved), makan: 0 };
    if (!s.active) return have;
    const p = adjustedPlan(plan, txs);
    const env = envelopes(txs, plan, today);
    const left = (key) => { const e = env.find((x) => x.key === key); return e ? Math.max(0, e.budget - e.spent) : 0; };
    // Jatah yang sudah lewat diam-diam memakan cadangan.
    const over = env.filter((e) => e.key !== 'tabungan').reduce((n, e) => n + Math.max(0, e.spent - e.budget), 0);
    have.cadangan = Math.max(0, p.cadangan - over);
    have.senang = left('senang');
    have.tabungan = s.savingLeft;
    // Makan hanya boleh dihemat sampai 30%, supaya tetap makan cukup.
    const most = makePlan(plan).budgets.makan * 0.3 - p.cut.makan;
    have.makan = Math.max(0, down(Math.min(left('makan') * 0.3, (plan.pagi + plan.siang + plan.malam) * s.daysLeft * 0.3, most), 1000));
    return have;
  }
  // on: sumber yang dipilih. Tanpa pilihan, dipakai berurutan sampai tertutup.
  function allocate(amount, have, on = COVER) {
    let short = amount; const cover = {};
    for (const k of COVER) if (on.includes(k) && have[k] > 0 && short > 0) { cover[k] = Math.min(short, have[k]); short -= cover[k]; }
    return { cover, short };
  }
  // Setelah rencana diubah (misalnya dana ditambah), pengeluaran tak terduga ditutup ulang dari pos yang baru.
  function recover(txs, settings, today, plan) {
    const mine = (t) => t.extra && !t.reset && t.date >= plan.start && t.date <= plan.until;
    let list = txs.map((t) => (mine(t) ? { ...t, cover: Object.fromEntries(Object.entries(t.cover || {}).filter(([k]) => k === 'simpanan' || k === 'makan')) } : t));
    for (const t of list.filter(mine)) {
      const { cover } = allocate(t.amount - Object.values(t.cover).reduce((a, b) => a + b, 0), coverSources(list, settings, today, plan), ['cadangan', 'senang', 'tabungan']);
      list = list.map((x) => (x.id === t.id ? { ...x, cover: { ...x.cover, ...cover } } : x));
    }
    return list;
  }
  function trimCover(cover, amount) { return allocate(amount, { cadangan: 0, senang: 0, tabungan: 0, simpanan: 0, makan: 0, ...cover }).cover; }
  // Belanja besar yang membuat jatahnya lewat. Jajan kecil yang lewat cukup jadi saran biasa.
  function isSurprise(t, txs, settings, today, plan) {
    if (!isActive(plan, today) || t.type !== 'out' || t.extra || t.cat === 'tabungan' || t.date < plan.start || t.date > today) return false;
    const before = summary(txs.filter((x) => x.id !== t.id), settings, today, plan);
    const key = Object.keys(GROUPS).find((g) => GROUPS[g].cats.includes(t.cat));
    const e = envelopes(txs, plan, today).find((x) => x.key === key);
    return !!e && e.spent > e.budget && t.amount > Math.max(50000, before.safeDaily);
  }

  // ---------- Pilihan sekali ketuk ----------
  const DEFAULT_AMOUNTS = {
    makan: [10, 12, 15, 20, 25, 30], jajan: [5, 10, 15, 20, 25, 50], transport: [5, 10, 15, 20, 30, 50],
    kos: [50, 100, 500, 750, 1000, 1500], kuliah: [5, 10, 25, 50, 100, 250], hiburan: [25, 35, 50, 75, 100, 150],
    belanja: [10, 25, 50, 75, 100, 200], sehat: [10, 25, 50, 75, 100, 200], lain: [5, 10, 20, 50, 100, 200],
    tabungan: [20, 50, 100, 200, 300, 500], ortu: [500, 1000, 1500, 2000, 2500, 3000], kerja: [50, 100, 250, 500, 1000, 2000],
    beasiswa: [500, 750, 1000, 1500, 2000, 4000], lainin: [10, 20, 50, 100, 250, 500], ambil: [20, 50, 100, 200, 300, 500],
  };
  // Yang paling sering dipakai lebih dulu, lalu harga dari rencana, lalu pilihan umum. Selalu 6 dan urut dari kecil.
  function amountsFor(cat, txs, plan) {
    const counts = {};
    txs.filter((t) => t.cat === cat && !t.extra).slice(-60).forEach((t) => { counts[t.amount] = (counts[t.amount] || 0) + 1; });
    const used = Object.keys(counts).map(Number).sort((a, b) => counts[b] - counts[a]).slice(0, 4);
    const fromPlan = !plan ? [] : { makan: [plan.pagi, plan.siang, plan.malam], transport: plan.mode === 'jalan' ? [] : [plan.ride], kos: [plan.kos, plan.kuota], tabungan: [makePlan(plan).budgets.tabungan] }[cat] || [];
    return [...new Set([...used, ...fromPlan, ...(DEFAULT_AMOUNTS[cat] || DEFAULT_AMOUNTS.lain).map((n) => n * 1000)])].filter((n) => n > 0).slice(0, 6).sort((a, b) => a - b);
  }
  // Pengeluaran yang berulang (kategori, nominal, dan keterangan sama) untuk dicatat ulang sekali ketuk.
  function favorites(txs, today) {
    const from = addDays(today, -44);
    const map = {};
    txs.filter((t) => isFlex(t) && t.date >= from).forEach((t) => {
      const k = `${t.cat}|${t.amount}|${t.note}`;
      (map[k] ||= { cat: t.cat, amount: t.amount, note: t.note, n: 0 }).n += 1;
    });
    return Object.values(map).filter((f) => f.n >= 2).sort((a, b) => b.n - a.n).slice(0, 4);
  }
  const short = (n) => {
    const f = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 2 });
    return n >= 1e6 ? `${f(n / 1e6)}\u00a0jt` : n >= 1000 ? `${f(n / 1000)}rb` : f(n);
  };

  return { OUT, IN, GROUPS, setCustom, cleanCats, catName, iso, parse, addDays, diffDays, sum, rp, pct, short, longDate, isSpend, cycle, isActive, inPlanRange, planDays, guessKosTimes, guessKuotaTimes, lastsUntil, adjustedPlan, coverSources, allocate, recover, isSurprise, trimCover, summary, byCategory, advise, readiness, makePlan, planTips, envelopes, amountsFor, favorites, goldInRupiah, describeMove, readLong, analyze, marketView, STOCKS, valuate, baseOf, merge };
})();
