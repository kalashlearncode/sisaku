// Isi panduan. Gambarnya memakai komponen aplikasi yang asli dengan angka contoh.
const GUIDE = (() => {
  const b = (cat, small) => `<span class="badge ${small ? 'small ' : ''}k-${cat}">${icon(cat)}</span>`;
  const chip = (text, on) => `<span class="chip" ${on ? 'aria-pressed="true"' : ''}>${text}</span>`;
  const env = (cat, name, left, w) => `<div class="env">${b(cat, true)}<div><div class="env-line"><b>${name}</b><span>${left}</span></div><div class="meter"><i style="width:${w}%"></i></div></div></div>`;
  return [
    { id: 'mulai', icon: 'home', name: 'Kenalan dengan Sisaku', title: 'Tahu sisa uangmu setiap hari',
      art: '<div class="hero"><h2>Sisa uang</h2><p class="hero-figure">Rp 1.250.000</p><div class="today-row"><b>Hari ini masih Rp 32.000</b></div><div class="day-bar"><i style="width:35%"></i></div></div>',
      text: ['Sisaku membagi uangmu supaya cukup sampai tanggal yang kamu pilih.', 'Hampir semuanya tinggal diketuk. Catatanmu tersimpan di perangkat ini saja, tanpa perlu daftar akun.'] },
    { id: 'rencana', icon: 'plan', name: 'Membuat rencana', title: 'Mulai dari dana dan tanggalnya',
      art: `<div class="row-chips">${chip('1 jt')}${chip('2 jt', true)}${chip('3 jt')}</div><div class="row-chips">${chip('Akhir bulan ini')}${chip('1 bulan', true)}</div>`,
      text: ['Ketuk <b>Buat rencana</b>, isi dana yang kamu punya, lalu pilih harus cukup sampai kapan.', 'Hanya dana dan tanggal yang wajib. Harga makan, transportasi, kos, dan kuota boleh dilewati dengan <b>Langsung hitung</b>.', 'Pembagiannya bebas kamu atur: ketuk + atau − di <b>Nabung</b> dan <b>Jajan & hiburan</b>.', 'Harga berubah? Buka <b>Rencana</b>, lalu <b>Ubah rencana</b>, dan pilih bagian yang mau diganti.', 'Mau berhenti lebih awal? Ketuk <b>Selesaikan rencana</b>. Sisa uangnya bisa langsung masuk tabungan. Kalau hanya coba-coba, pilih <b>Hapus rencana</b>. Semua catatan di dalamnya ikut terhapus.'] },
    { id: 'catat', icon: 'plus', name: 'Mencatat uang keluar dan masuk', title: 'Catat dengan dua ketukan',
      art: `<div class="tiles">${[['makan', 'Makan'], ['jajan', 'Jajan'], ['transport', 'Transportasi'], ['belanja', 'Belanja']].map(([c, n]) => `<span class="tile">${b(c)}${n}</span>`).join('')}</div><div class="row-chips" style="margin:16px 0 0">${chip('12rb')}${chip('15rb', true)}${chip('20rb')}</div>`,
      text: ['Ketuk kategorinya, lalu nominalnya. Langsung tersimpan.', 'Kategorinya tidak ada? Ketuk <b>Buat sendiri</b>.', 'Pengeluaran yang sering berulang muncul di <b>Ulangi dengan sekali ketuk</b>.', 'Salah catat? Ketuk <b>Urungkan</b>, atau ubah lewat <b>Riwayat</b>.'] },
    { id: 'jatah', icon: 'list', name: 'Membaca jatah', title: 'Lihat jatah sebelum belanja',
      art: env('makan', 'Makan', 'Sisa Rp 310.000', 45) + env('jajan', 'Jajan & hiburan', 'Sisa Rp 40.000', 70),
      text: ['<b>Hari ini masih</b> adalah uang yang aman dipakai hari ini. Tagihan dan target nabung sudah disisihkan.', 'Garis tiap pos menunjukkan berapa yang sudah terpakai. Merah berarti jatahnya lewat.', '<b>Saran untukmu</b> mengikuti kebiasaan belanjamu setelah beberapa hari mencatat.'] },
    { id: 'tabungan', icon: 'tabungan', name: 'Menabung', title: 'Tabungan dipisah dari uang harian',
      art: '<div class="card"><h2>Tabungan</h2><p class="saved">Rp 350.000</p><div class="meter" style="margin-top:10px"><i style="width:60%"></i></div></div>',
      text: ['Ketuk <b>Nabung</b> untuk memindahkan uang ke tabungan, dan <b>Ambil</b> untuk mengembalikannya ke Sisa uang.', 'Ini hanya catatan. Uang aslinya tetap kamu pindahkan sendiri di bank atau dompet digital.'] },
    { id: 'kejutan', icon: 'kejutan', name: 'Pengeluaran tak terduga', title: 'Ada belanja mendadak?',
      art: '<div class="toggle" aria-checked="true"><span><strong>Cadangan</strong><br><small>Dipakai Rp 80.000</small></span><i></i></div><div class="toggle" aria-checked="true"><span><strong>Jatah jajan & hiburan</strong><br><small>Dipakai Rp 70.000</small></span><i></i></div>',
      text: ['Ketuk <b>Pengeluaran tak terduga</b>, pilih barang dan harganya, lalu pilih uangnya diambil dari mana.', 'Dampaknya terlihat sebelum dicatat, jadi bisa dipakai untuk menimbang jadi beli atau tidak.'] },
    { id: 'pasar', icon: 'market', name: 'Membaca pasar', title: 'Pasar untuk belajar',
      art: '<div class="minis"><div class="mini">Saham (IHSG)<svg viewBox="0 0 100 44" preserveAspectRatio="none"><path class="line" d="M0 34L20 28L40 32L60 16L80 20L100 8"/></svg></div><div class="mini">Emas per gram<svg viewBox="0 0 100 44" preserveAspectRatio="none"><path class="line" d="M0 20L20 26L40 14L60 22L80 12L100 16"/></svg></div></div>',
      text: ['Halaman <b>Pasar</b> menampilkan pergerakan saham dan emas beserta analisis trennya.', 'Di <b>Saham perusahaan</b>, ketuk salah satu untuk melihat nilai wajarnya menurut rumus Graham dan Buffett.', 'Ada juga penjelasan kapan orang biasanya membeli dan menjual menurut teori investasi. Ini bahan belajar, dan keputusannya tetap di tanganmu.'] },
    { id: 'kunci', icon: 'kunci', name: 'Mengunci dengan PIN', title: 'Kunci catatanmu',
      art: '<div class="dots"><i class="on"></i><i class="on"></i><i class="on"></i><i></i><i></i><i></i></div>',
      text: ['Buka <b>Pengaturan</b>, lalu <b>Kunci PIN</b>. Catatanmu dienkripsi, dan Sisaku meminta PIN saat dibuka.', 'PIN yang lupa tidak bisa dipulihkan siapa pun. Unduh cadangan dulu, dan simpan kata sandinya.'] },
    { id: 'cadangan', icon: 'settings', name: 'Menjaga dan memindahkan catatan', title: 'Simpan cadangan sesekali',
      art: `<div class="row-chips" style="margin:0">${chip('Unduh cadangan', true)}${chip('Pulihkan dari file')}</div>`,
      text: ['Kalau data browser dihapus atau HP hilang, catatannya ikut hilang. Buka <b>Pengaturan</b>, lalu <b>Unduh cadangan</b>.', 'Kunci filenya dengan kata sandi kalau disimpan atau dikirim lewat internet.', 'Untuk pindah perangkat, kirim file itu ke perangkat baru dan pilih <b>Pulihkan dari file</b>.'] },
    { id: 'pasang', icon: 'install', name: 'Memasang di HP', title: 'Pasang Sisaku di layar utama', art: '<img src="icon-192.png" width="96" height="96" alt="">', install: true,
      text: ['<b>Android:</b> buka Sisaku di Chrome, ketuk menu titik tiga, lalu <b>Tambahkan ke layar utama</b> atau <b>Instal aplikasi</b>.', '<b>iPhone:</b> buka di Safari, ketuk tombol Bagikan, lalu <b>Tambah ke Layar Utama</b>.', 'Setelah terpasang, Sisaku terbuka seperti aplikasi biasa, juga tanpa internet. Hanya data pasar yang perlu internet.'] },
  ];
})();
