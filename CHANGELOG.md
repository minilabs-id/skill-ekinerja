# Changelog — `ekinerja-penilaian`

Format: [Keep a Changelog](https://keepachangelog.com/); versi mengikuti `SemVer`.

## [1.2.0] — 2026-12-28

### Ditambah
- Perintah `fill-batch --data <file.json>` — pengisian batch Rencana Aksi, Bukti Dukung, Realisasi & Sumber Data untuk beberapa periode sekaligus. Idempoten (melewati isian yang sudah cocok), retry otomatis hingga 3× bila `page_wedged`, jeda 1,5 dtk antar simpan, satu navigasi stabil per halaman. File data user disimpan di luar paket skill.
- Panduan aturan turunan capaian dari user (mis. TW III = 75% target, TW IV = 100% target) di aturan emas: hitung dari target SKP yang terbaca, jangan mengarang angka.

### Diperbaiki
- **Sesi SSO tidak lagi gampang logout**: `openPage()` kini menunggu sampai redirect SSO selesai dan "Hi, <NAMA>" muncul sebelum perintah berikutnya (maks 30 dtk per navigasi, 3 percobaan + pemulihan lewat `/skp`, lalu gagal dengan pesan jelas). Sebelumnya navigasi berturut-turut menimpa cookie sesi.
- `getPeriods()`, `dumpPeriod()`, `openEviden()`, `cmdAddRencana()` kini me-poll sampai tabel/tautan periode benar-benar ter-render (tidak lagi bergantung pada `sleep` tetap).
- `add-period` verifikasi pasca-simpan kini di-poll hingga 20 dtk (sebelumnya 4 dtk → sering lapor "Periode belum muncul" padahal tersimpan).
- `readSafe()` dan `waitModalClosed()` tahan `page_wedged` sesaat (retry + jeda sebelum buka ulang halaman).
- Dokumentasi: `add-eviden` ditandai **teruji simpan**, bukan lagi "belum diuji"; troubleshooting ditambah untuk logout/redirect SSO, `page_wedged` pasca-simpan, dan `periods`/`dump` kosong sesaat.

### Terverifikasi
- Akun pegawai JAJF (3 RHK / 9 indikator): TW III & TW IV dibuat dari kosong (`add-period`), lalu diisi lewat `fill-batch`: 9+9 Rencana Aksi, 18 Bukti Dukung (satu link Google Drive yang sama untuk semua indikator), 18 Realisasi + Sumber Data.
- Angka realisasi TW III 75% target & TW IV 100% target; verifikasi akhir `dump` + `check`: 0 kosong, 0 temuan batas/teks, link tersimpan sesuai input (dicek lewat modal Edit Bukti Dukung).

## [1.1.0] — 2026-12-28

### Ditambah
- Perintah `add-period` — menambah periode penilaian (Triwulan/Tahunan FINAL) lewat modal `TAMBAH PERIODE PENILAIAN`, idempoten.
- Perintah `sync [--profil] [--atasan] [--dry]` — sinkron data BKN:
  - `--profil`: `Sinkro SIASN` di `/profil` (modal `Sinkro Profil SIASN` → `OK`, job `/api/sinkro_siasn/job/profil`) + perbandingan data sebelum/sesudah.
  - `--atasan`: badge `Muat Ulang` di header `PEJABAT PENILAI KINERJA` pada `/skp/{id}` (modal `Konfirmasi Muat Ulang Pejabat Penilai Kinerja` → `Ya, Muat Ulang`, `POST /api/skp/{id}/reloadJabatan`) + verifikasi field.
- Dokumentasi `sync`, `add-period`, API sinkron, dan bagian distribusi/pemasangan.

### Diperbaiki
- `check` kini menghormati `--period <periodId>` (sebelumnya selalu jatuh ke Triwulan III).
- Dokumentasi `--row` pada eviden diklarifikasi 1-based (sesuai kolom `row` pada `dump`).

### Terverifikasi
- `add-period`: menambah Triwulan IV pada SKP yang awalnya hanya Triwulan III.
- `sync`: dijalankan langsung (profil + atasan) dengan verifikasi pasca-reload; `--dry` menampilkan perbandingan.
- `login` otomatis end-to-end (portal → SSO → OTP manual → eKinerja), dua kali berhasil.
- `add-rencana`, `set-realisasi`: 9/9 tersimpan dan terverifikasi pada pengisian Triwulan IV.

### Batasan
- `add-eviden` (simpan Bukti Dukung) masih bertanda "belum diuji" — perlu link file nyata.

## [1.0.0] — 2026-12-27

### Ditambah
- Paket awal: `SKILL.md`, referensi (konsep/regulasi, alur menu & form, temuan teknis, Petunjuk Aplikasi, Buku Panduan BKN), template data.
- CLI `scripts/ekinerja.mjs`: `doctor`, `login`, `periods`, `dump`, `check`, `add-rencana`, `edit-rencana`, `set-realisasi`, `add-eviden` (dry-run).
- Pembungkus `scripts/ab.mjs` dengan deteksi binary agent-browser lintas OS.
