# Konsep & Dasar Hukum Penilaian Kinerja ASN (eKinerja)

Disusun dari regulasi resmi, Buku Panduan Aplikasi eKinerja BKN (v17-01-2023), dan Petunjuk Halaman aplikasi.

## 1. Dasar hukum (terverifikasi)

| Sumber | Keterangan |
|---|---|
| PP No. 30 Tahun 2019 | Penilaian Kinerja Pegawai Negeri Sipil; mencabut PP 46/2011; dasar UU 5/2014. `https://peraturan.go.id/id/pp-no-30-tahun-2019` |
| PermenpanRB No. 6 Tahun 2022 | Pengelolaan Kinerja Pegawai ASN; mencabut PermenpanRB 8/2021; melaksanakan PP 30/2019 & PP 49/2018. `https://peraturan.go.id/id/permenpanrb-no-6-tahun-2022` |
| Buku Panduan Aplikasi eKinerja, BKN v17-01-2023 | 46 halaman; menu "Buku Panduan" di aplikasi → Helpdesk BKN → Nextcloud `https://loker.bkn.go.id/index.php/s/YnJifotJEZiP5yR`. Teks ekstraksi: `buku-panduan-ekinerja.txt`. |
| Petunjuk Halaman (tombol "Petunjuk" di tiap halaman) | Panduan paling mutakhir; ekstrak lengkap: `petunjuk-aplikasi.md`. Diutamakan bila berbeda dengan PDF 2023. |

## 2. Konsep inti

- **SKP (Sasaran Kinerja Pegawai)**: kesepakatan kinerja tahunan pegawai dengan Pejabat Penilai Kinerja (atasan). Di eKinerja, menu `SKP` = SKP **tahunan**; periode **bulanan/triwulanan/final** dibuat terpisah di menu `Penilaian`.
- **RHK (Rencana Hasil Kerja)**: `Organisasi` (tertaut unit/tim kerja, diwariskan ke pengganti pada tahun yang sama) atau `Individu` (tidak diwariskan). Tiap RHK punya `Indikator Kinerja Individu`, `Target Tahunan`, `Perspektif` (mis. Penguatan Internal, Penerima Layanan, Anggaran).
- **Pendekatan**: `Kuantitatif` (target angka) vs `Kualitatif` (tanpa target angka).
- **Model SKP**: `JPT` / Pimpinan Unit Kerja vs Pegawai (JF/JA). Pimpinan membagi RHK ke bawahan lewat **Matriks Peran Hasil (MPH)** dan menyetujui SKP bawahan di `SKP Bawahan`.
- **Penilaian periodik** terdiri atas:
  - **Hasil Kerja** — capaian tiap indikator (bukti dukung + realisasi + sumber data),
  - **Perilaku Kerja** — 7 aspek: Berorientasi Pelayanan, Akuntabel, Kompeten, Harmonis, Loyal, Adaptif, Kolaboratif,
  - **Capaian Organisasi** — memakai nilai Unit Kerja Induk kecuali unit kerja punya capaian sendiri (pilihan kurva: Istimewa / Baik / Butuh Perbaikan / Kurang / Sangat Kurang),
  - lalu **Rating Hasil Kerja** dan **Rating Perilaku Kerja** (`Di Bawah` / `Sesuai` / `Di Atas Ekspektasi`) → **Hitung Predikat Kinerja**.
- **Rencana Aksi**: langkah konkret per indikator pada periode tersebut.
  - `Trajectory`: target terukur harian (bilangan bulat positif + satuan), satuan otomatis dipakai di Progress Harian / realisasi.
  - `Non-Trajectory`: output berupa proses, target periodik otomatis 100% dengan satuan `Kegiatan`.
  - Tidak tersedia di periode **Final**.
- **Progress Harian**: pencatatan harian (hanya muncul bila diaktifkan instansi), memakai satuan target Rencana Aksi.
- **Bukti Dukung**: nama bukti + link file (Google Drive/Dropbox dll.) yang dapat dibuka atasan.
- **Realisasi & Sumber Data**: angka/kemajuan capaian + dokumen sumbernya.
- **Feedback Perilaku Rekan Kerja**: rekan satu unit/tim memberi masukan perilaku.
- **Penilaian Bawahan**: atasan/ketua tim memberi feedback + NILAI per indikator, menilai perilaku, menetapkan rating & predikat. Jika didelegasikan ke ketua tim, nilai ketua tim yang dipakai; jika tidak, nilai atasan.
- **Keberatan**: pegawai mengajukan keberatan setelah dinilai (Buku Panduan: maks. 14 hari kerja; Petunjuk `Rekap Keberatan`: atasan merespons paling lambat 7 hari kerja). Jika lewat batas, pegawai dapat mengklaim → nilai yang diminta jadi nilai akhir. Jika disetujui, nilai hanya bisa diubah sekali.
- **Pembinaan**: `Mentoring`, `Coaching`, `Konseling` (khusus atasan). Alur: Pengisian → Pengajuan → Disetujui → Selesai. Tombol muncul setelah periode mendapat predikat.
- **Angka Kredit / PAK** (Jabatan Fungsional): rumus aplikasi `(Jumlah Bulan Penilaian / 12) × Persentase Predikat Kinerja × Koefisien Angka Kredit Tahunan`. Alur: Draft → Pengajuan → Persetujuan.
- **Kirim ke SIASN**: sinkronisasi penilaian ke SIASN. Jangan klik tanpa izin eksplisit.

## 3. Status yang sering muncul

- Status SKP / Detil SKP / PAK: `Draft → Pengajuan → Persetujuan`.
- Status Capaian Organisasi di halaman Penilaian: bisa `Belum Final` sampai ditetapkan unit kerja induk.
- Status keberatan: `Diklaim` bila tidak direspons sampai batas waktu.

## 4. Catatan operasional aplikasi

- Pengumuman umum: eKinerja menjadwalkan pemeliharaan berkala; fitur unduh Excel/PDF dibatasi pada jam tertentu saat pemeliharaan. Cek banner pengumuman di aplikasi.
- Satu pegawai bisa punya >1 SKP dalam setahun (mis. pindah unit / cut-off di tengah tahun). Selalu pastikan memilih SKP yang periodenya mencakup triwulan yang diisi.
