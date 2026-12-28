# Evaluasi Skill `ekinerja-penilaian`

Tanggal evaluasi: 27–28 Desember 2026 (pembaruan v1.2.0). Diuji pada tiga akun berbeda (akun pimpinan unit kerja dengan 8 RHK/12 indikator, akun pegawai Pengadministrasi Perkantoran dengan 3 RHK/9 indikator, dan akun pegawai JAJF dengan 3 RHK/9 indikator).

## 0. Status kesiapan produksi

| Aspek | Status |
|---|---|
| CLI `doctor`, `periods`, `add-period`, `dump`, `check` | siap (teruji langsung di akun nyata; `add-period` teruji menambah Triwulan IV dan idempoten) |
| CLI `add-rencana`, `edit-rencana`, `set-realisasi` | siap (teruji simpan + verifikasi) |
| CLI `sync` (profil & atasan) | siap (teruji langsung: Sinkro SIASN + Muat Ulang Pejabat Penilai Kinerja) |
| CLI `add-eviden` | siap — simpan + verifikasi link teruji 18/18 baris (v1.2.0) |
| CLI `fill-batch` | siap — pengisian batch idempoten TW III & TW IV (54 operasi, diverifikasi `dump` + `check`) |
| CLI `login` | siap — alur otomatis penuh teruji: portal → SSO SIASN → berhenti di OTP → setelah OTP diketik user, masuk ke eKinerja (tiga kali berhasil) |
| Deteksi binary agent-browser | siap lintas OS (Windows cache/`where`, Linux/macOS `~/.npm/_npx` & `which`) |
| Stabilitas sesi SSO (v1.2.0) | siap — tunggu "Hi, <NAMA>" sebelum navigasi berikutnya; tidak lagi logout saat navigasi berturut-turut |
| Dokumentasi (SKILL.md + 4 referensi + template) | siap |
| Kebersihan data pribadi | bersih (tanpa NIP/nama/ID SKP/unit kerja/kredensial) |
| Salinan terpasang di `~/.minicode/skills` | identik dengan sumber (diverifikasi) |
| Paket distribusi | arsip zip siap di `dist/ekinerja-penilaian-v1.2.0.zip` |

Kesimpulan: **layak produksi untuk seluruh alur pengisian** (baca, periode, Rencana Aksi, Bukti Dukung, Realisasi & Sumber Data, sinkron profil/atasan, analisis mutu), termasuk pengisian batch multi-periode.

## 1. Ringkasan hasil uji

| Perintah | Diuji | Hasil | Catatan |
|---|---|---|---|
| `help` | ya | OK | jalan juga dari salinan terpasang di `~/.minicode/skills` |
| `doctor` | ya | OK | mendeteksi Node, binary agent-browser, sesi, dan nama pengguna |
| `periods` | ya | OK | auto-deteksi SKP ID dan label periode (Triwulan III/IV) |
| `add-period` | ya | OK | menambahkan Triwulan IV pada SKP yang awalnya hanya punya Triwulan III; verifikasi idempoten |
| `check --period <id>` | ya | OK | perbaikan: kini menghormati `--period` (sebelumnya selalu jatuh ke TW3) |
| `sync` | ya | OK | `--profil` (Sinkro SIASN) + `--atasan` (Muat Ulang Pejabat Penilai Kinerja) teruji langsung; `--dry` menampilkan perbandingan tanpa menyimpan |
| `dump` | ya | OK | 3 RHK / 9 aksi + 9 indikator; setelah perbaikan parsing, `real` dan `sumber` terpisah |
| `check` | ya | OK | 0 temuan mutu; mendeteksi realisasi kosong & target panjang |
| `add-rencana` | ya | OK | 9/9 aksi tersimpan dan terverifikasi pada akun pegawai (3 RHK × 3 aksi) |
| `edit-rencana` | dry-run | OK | jalur ubah target benar; belum diuji simpan pada akun kedua (sudah teruji pada akun pertama di sesi sebelumnya) |
| `set-realisasi` | ya | OK | 9/9 realisasi + sumber data tersimpan, terverifikasi setelah reload |
| `add-eviden` | ya | OK | 18/18 Bukti Dukung tersimpan (link Google Drive terverifikasi lewat modal Edit) |
| `login` | ya | OK | alur otomatis end-to-end: portal → SSO → OTP (diketik user) → eKinerja; dua kali berhasil |

## 2. Temuan yang sudah ditutup

1. **Backslash hilang di argumen `eval` agent-browser** — regex `/\s+/g` tidak pernah berjalan di halaman; akibatnya normalisasi spasi & pembersihan tombol `Edit` gagal. Ditutup dengan `WS_SETUP` (`String.fromCharCode`) dan pemotongan string tanpa regex.
2. **Modal login portal ASN Digital tersembunyi** (kelas `hidden`, tertutup splash `#start`) — klik biasa maupun klik JS tidak berhasil. Ditutup: lepas kelas `hidden` pada `#form-login`, isi kredensial, klik asli `#btn-login`.
3. **Halaman eviden lambat siap** — tabel baru terisi beberapa detik setelah navigasi. Ditutup dengan `openEviden()` yang menunggu sampai ada baris indikator.
4. **Tombol Realisasi/Bukti Dukung tidak muncul sebelum Rencana Aksi diisi** — didokumentasikan; CLI menyarankan isi Rencana Aksi dulu.
5. **Sel Realisasi berisi gabungan `realisasi berdasarkan sumber_data`** — batas 60 karakter hanya berlaku untuk bagian realisasi. Ditutup: `check` kini memisahkan keduanya.
6. **Perbedaan akun pimpinan vs pegawai** — pada akun pegawai tabel Rencana Aksi satu baris per RHK. Ditutup: `add-rencana` dan `edit-rencana` membaca baris per RHK.
7. **Batas server Target 45 karakter** — skrip menolak sebelum kirim; diuji (47+ gagal, 45 ke bawah berhasil).
8. **Batas server Realisasi 60 karakter** — skrip menolak > 60.
9. **Sesi eKinerja bisa terputus sendiri** — didokumentasikan; kerja per item + verifikasi ulang.
10. **Loop `login` setelah OTP mengulang portal** — setelah OTP benar, browser mendarat di portal ASN Digital lagi (state `portal` terdeteksi lagi), sehingga loop mengisi kredensial ulang. Ditutup: ada penanda `otpDone`; setelah OTP lewat, `login` membuka `https://kinerja.bkn.go.id/skp` untuk menyelesaikan sesi. Alur manual tetap bisa dipakai bila perlu.
11. **`doctor` tidak mengenali halaman portal** — kini melaporkan "BELUM LOGIN (diarahkan ke portal ASN Digital / SSO)" bila mendarat di asndigital/SSO.
12. **Pengecekan data pribadi** — paket skill bersih dari NIP, nama pegawai, ID SKP, nama unit kerja, atau kredensial (dicek dengan grep).
13. **Deteksi binary agent-browser hanya Windows** — `ab.mjs` kini mencari cache npx Windows (`LOCALAPPDATA`, `APPDATA`) dan Linux/macOS (`~/.npm/_npx`, `XDG_CACHE_HOME`), lalu `where`/`which`, lalu fallback nama `agent-browser`; nama file menyesuaikan (`agent-browser.cmd` di Windows).
14. **Periode Triwulan IV belum ada di SKP** — ditutup dengan perintah `add-period` (modal `TAMBAH PERIODE PENILAIAN`, idempoten). Juga `check` kini menghormati `--period`.
15. **Tombol sinkron data BKN** — `Sinkro SIASN` ada di `/profil` (bukan di tab Data Atasan), sedangkan tombol update atasan berupa badge `Muat Ulang` di header `PEJABAT PENILAI KINERJA` halaman `/skp/{id}`. Ditutup dengan perintah `sync` (`--profil`, `--atasan`, `--dry`).
16. **Logout sesi akibat navigasi cepat (v1.2.0)** — `ab('open', url)` menampilkan `/login` sesaat saat redirect SSO; membuka URL berikutnya sebelum "Hi, <NAMA>" muncul menimpa cookie sesi. Ditutup: `openPage()` menunggu sesi stabil, me-retry lewat `/skp`, dan gagal dengan pesan jelas bila tidak pulih.
17. **`page_wedged` sesaat setelah simpan berhasil (v1.2.0)** — data bisa tersimpan walau verifikasi berikutnya melempar `page_wedged`. Ditutup: `readSafe`/`waitModalClosed` retry, `fill-batch` retry + cek idempoten; `add-period` poll sampai 20 dtk sebelum melapor gagal.
18. **Simpan Bukti Dukung (v1.2.0)** — `input[name=eviden]` + `input[name=bukti_eviden]` tersimpan normal lewat tombol OK; 18/18 baris terverifikasi. Kolom tabel hanya menampilkan nama, jadi cek link lewat modal Edit.

## 3. Keterbatasan yang masih ada

- **Bukti Dukung butuh link file nyata** (Google Drive/Dropbox) yang bisa dibuka atasan; jangan mengisi link karangan.
- **Sesi SSO tetap bisa kedaluwarsa** bila didiamkan lama atau saat jendela pemeliharaan BKN. `login` ulang lewat jendela browser; OTP tetap manual.
- **Feedback Perilaku dan Penilaian Bawahan** belum dibuat perintahnya (baru terdokumentasi di referensi; perlu pemetaan form tambah feedback).
- **Hapus Rencana Aksi / Hapus Bukti Dukung** belum dijadikan perintah CLI.
- **`--periode-lain` pada `add-eviden`** hanya memilih opsi combobox; memilih item saran masih perlu dipetakan.
- **Progress Harian** (jika instansi mengaktifkan) belum dicakup.
- Nilai/capaian tidak bisa diambil otomatis untuk dilaporkan: CLI hanya membaca/menulis field yang bisa dikontrol.

## 4. Rekomendasi pemakaian oleh ASN lain

0. Hasil pada akun kedua (akun pegawai, SKP 3 RHK): 9/9 Rencana Aksi + 9/9 Realisasi & Sumber Data tersimpan, `check` 0 temuan mutu, Bukti Dukung dikosongkan atas permintaan user. Hasil akun ketiga (JAJF, 3 RHK/9 indikator): TW III & TW IV lengkap lewat `fill-batch` — 18 Rencana Aksi, 18 Bukti Dukung (1 link Drive), 18 Realisasi + Sumber Data; `check` 0 temuan.
1. `npx --yes agent-browser --session ekinerja --headed open https://kinerja.bkn.go.id/skp` (atau `node scripts/ekinerja.mjs login`) untuk login sekali; selesaikan OTP manual.
2. `node scripts/ekinerja.mjs doctor` → pastikan "SIAP. Login sebagai: <nama>".
3. `node scripts/ekinerja.mjs periods` → cek SKP & periode (`add-period --tw 4` bila periode belum ada).
4. `node scripts/ekinerja.mjs sync --dry` lalu `sync` bila data profil/atasan mungkin berubah.
5. `dump` lalu `check` → lihat kondisi awal.
6. Isi bertahap: `add-rencana` per RHK → `add-eviden` → `set-realisasi`, atau sekali jalan dengan `fill-batch --data <file.json>` (file data user di luar paket skill). Jalankan satu perintah browser pada satu waktu.
7. Selalu `dump`/`check` lagi setelah selesai untuk verifikasi, dan cek link Bukti Dukung lewat modal Edit bila diperlukan.

## 5. Usulan pengembangan berikutnya (urutan prioritas)

1. ~~Uji simpan `add-eviden` pada satu indikator dengan link nyata~~ — selesai di v1.2.0. Berikutnya: dukungan `--periode-lain` klik saran & hapus bukti.
2. Perintah `feedback-perilaku` (tambah feedback rekan kerja) dan `nilai-bawahan` (Penilaian Bawahan).
3. Perintah `del-rencana` dan `del-eviden`.
4. `login`: uji end-to-end setelah perbaikan; tambahkan penanganan halaman OTP yang bisa diisi sendiri lewat argumen (opsional, tetap atas izin user).
5. Selalu ambil ulang daftar RHK/indikator dari halaman sebelum mengisi agar aman terhadap perubahan data.
