#!/bin/bash
# Dipakai GitHub Actions: simpan salinan data pasar ke repositori paling sering seminggu sekali.
# Salinan ini menjadi cadangan kalau sumber data gagal, dan membuat repositori tetap aktif
# sehingga GitHub tidak menghentikan jadwal pembaruan setelah 60 hari.
set -e
baru=app/market.json
simpanan=data/pasar.json
waktu() { date -d "$(grep -o '"fetchedAt": *"[^"]*"' "$1" | cut -d'"' -f4 | cut -c1-19)Z" +%s; }

[ -f "$baru" ] || { echo 'Tidak ada data pasar untuk disimpan.'; exit 0; }
if [ -f "$simpanan" ] && [ $(( $(waktu "$baru") - $(waktu "$simpanan") )) -lt 604800 ]; then
  echo 'Salinan masih baru.'; exit 0
fi
mkdir -p data
cp "$baru" "$simpanan"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add "$simpanan"
git commit -m 'Simpan data pasar mingguan'
git pull --rebase origin main
git push origin HEAD:main
