# Sisaku

Aplikasi pencatat uang untuk mahasiswa. Isi dana dan tanggal akhirnya, lalu lihat jatah harian, tabungan, dan dampak pengeluaran tak terduga.

- Catatan tersimpan di perangkat pengguna. Akun email bersifat opsional: kalau dipakai, salinan catatan disimpan di Firebase dan bisa dibaca pengelola. Pengaturannya ada di `app/cloud.js` (`CONFIG`) dan `firestore.rules`.
- Data saham dan emas berasal dari sumber luar dan bersifat edukasi, bukan ajakan membeli atau menjual. Analisis tren memakai rata-rata 50 dan 200 hari serta RSI 14 hari dari riwayat setahun, sama untuk semua pengguna. Penilaian saham memakai Graham Number, owner earnings, model Gordon untuk bank, dan PEG. Daftar sahamnya ada di `server.ps1` (`$stockCodes`) dan `app/logic.js` (`STOCKS`).

## Menjalankan di Windows

Klik dua kali `Buka Sisaku.cmd`. Tidak perlu memasang apa pun.

## Penerbitan

Setiap perubahan di cabang `main` diterbitkan ke GitHub Pages lewat `.github/workflows/terbit.yml`, yang juga memperbarui data pasar secara berkala. Seminggu sekali robotnya menyimpan salinan ke `data/pasar.json`, jadi jalankan `git pull` sebelum mengunggah perubahan.

Tes hitungan: buka `/tes.html`.

## Keamanan

Catatan hanya tersimpan di browser pengguna. Dengan Kunci PIN, catatan dienkripsi (AES-GCM, kunci dari PBKDF2) dan PIN tidak pernah disimpan. Jangan menerbitkan situs lain yang tidak dipercaya dari akun GitHub yang sama, karena berbagi penyimpanan browser dengan Sisaku.
