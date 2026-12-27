# Sisaku

Aplikasi pencatat uang untuk mahasiswa. Isi dana dan tanggal akhirnya, lalu lihat jatah harian, tabungan, dan dampak pengeluaran tak terduga.

- Catatan hanya tersimpan di perangkat pengguna. Tidak ada akun dan tidak ada server penyimpanan.
- Data saham dan emas berasal dari sumber luar dan bersifat edukasi, bukan ajakan membeli atau menjual.

## Menjalankan di Windows

Klik dua kali `Buka Sisaku.cmd`. Tidak perlu memasang apa pun.

## Penerbitan

Setiap perubahan di cabang `main` diterbitkan ke GitHub Pages lewat `.github/workflows/terbit.yml`, yang juga memperbarui data pasar secara berkala. Seminggu sekali robotnya menyimpan salinan ke `data/pasar.json`, jadi jalankan `git pull` sebelum mengunggah perubahan.

Tes hitungan: buka `/tes.html`.
