# Peta Menu, URL, Form & Alur Pengisian eKinerja

Base URL: `https://kinerja.bkn.go.id`

## 1. Peta menu & URL

| Menu | Path | Fungsi |
|---|---|---|
| Profil | `/profil` | Data pribadi, atasan (Pejabat Penilai Kinerja), rekan & bawahan, Klaim Pimpinan Unit Kerja, Sinkro SIASN |
| SKP | `/skp` | Daftar SKP tahunan, Tambah Periode SKP, Edit/Hapus, pintu ke sub-halaman |
| Detil SKP | `/skp/{skpId}` | RHK, indikator, target, lampiran, Ajukan SKP, Cetak |
| Matriks Peran Hasil | `/skp/{skpId}/tim_kerja` | Pembagian RHK ke bawahan, Generate SKP Organisasi, atur ketua tim |
| SKP Bawahan | `/skp/{skpId}/skp_bawahan` | Tinjau & setujui SKP bawahan |
| Penilaian | `/skp/{skpId}/penilaian` | Daftar periode penilaian, Tambah/Hapus Periode, Cetak, Kirim ke SIASN |
| Rencana Aksi | `/skp/{skpId}/penilaian/{periodId}/rencana_aksi` | Tambah/Edit/Hapus Rencana Aksi per indikator |
| Bukti Dukung & Hasil | `/skp/{skpId}/penilaian/{periodId}/eviden` | Tambah Bukti Dukung, Edit Realisasi & Sumber Data, lihat Feedback & Rating |
| Feedback Perilaku | `/skp/{skpId}/penilaian/{periodId}/feedback_perilaku` | Cari rekan 1 unit kerja, beri feedback perilaku |
| Penilaian Bawahan | `/skp/{skpId}/penilaian/{periodId}/feedback_bawahan` | Pilih bawahan, nilai indikator & perilaku, Hitung Predikat |
| Rekap Penilaian Bawahan | `/skp/{skpId}/penilaian/{periodId}/rekap_bawahan` | Rekap rating/predikat + Download Excel |
| Lihat Kurva | `/skp/{skpId}/penilaian/{periodId}/kurva` | Kurva ideal vs realisasi per capaian organisasi |
| Pembinaan Bawahan | `/skp/{skpId}/penilaian/{periodId}/pembinaan/0` | Mentoring/Coaching/Konseling |
| Tim Kerja | `/tim_kerja` | Daftar tim kerja (ketua & anggota diatur per tahun dari MPH) |
| Angka Kredit | `/angka_kredit` | Riwayat AK, Sinkro AK SIASN, Tambah/Ajukan PAK |
| Persetujuan PAK | `/ak_bawahan` | Tinjau pengajuan PAK bawahan |
| Rekap Keberatan | `/keberatan` | Respons keberatan (7 hari kerja) |

Buku Panduan: tombol "Buku Panduan" → `https://support-siasn.bkn.go.id/knowledge/13/BukuPanduanPenggunaanAplikasiKinerja%C2%A0Pegawai%C2%A0ASN` → iframe Nextcloud 46 halaman.

## 2. Struktur halaman Penilaian per periode

Tab **Pelaksanaan Kinerja** (penilaian diri):
- Tabel 1: `Hasil Kerja | Perilaku Kerja | Nilai SKP | Capaian Organisasi | Aksi` — satu baris per periode (Triwulan/Bulanan/Tahunan FINAL). Tiap baris punya tautan `Rencana Aksi`, `Pengisian Bukti Dukung dan Lihat Hasil`, `Feedback Perilaku`, dan tombol `Cetak Form Penilaian`, `Cetak Dokumen Evaluasi Kinerja`, `Kirim ke SIASN`.
- Tabel 2: `Periode Penilaian | Aksi` untuk `Penilaian Bawahan`, `Rekap Penilaian Bawahan`, `Lihat Kurva`, `Pembinaan Bawahan`.
- Tabel 3: `Nilai | Hasil Kerja | Perilaku Kerja | Hasil Akhir` (Sebelum Keberatan / Permintaan Pegawai / Sesudah Keberatan).
- Tabel 4: `No. | Periode | Hasil Kerja | Perilaku Kerja | Predikat SKP | Nilai`.

Tab **Pemantauan dan Evaluasi** (untuk atasan): Penilaian Bawahan, Rekap Penilaian Bawahan, Lihat Kurva, Pembinaan Bawahan, Progress Harian Bawahan.

## 3. Field modal penting

| Modal | Field / selector | Catatan |
|---|---|---|
| Tambah/Edit Rencana Aksi | `input[name=deskripsi]` (maks 255), pilih jenis target (`Trajectory` / `Non-Trajectory`), `input[name=target]` | Target server maks **45 karakter** (lihat `temuan-teknis.md`) |
| Tambah Bukti Dukung | combobox `Saran dari periode lain` (`#saran-periode-lain-1`), `input[name=eviden]` (nama, maks 255), `input[name=bukti_eviden]` (link, maks 600) | Link harus bisa dibuka atasan (atur izin berbagi) |
| Edit Realisasi | `input[name=realisasi]` (form maxlength 45, server simpan maks 60), `input[name=sumber_data]` (maks 255) | |
| Tambah Periode Penilaian | pilihan `Triwulan I/II/III/IV`, `Tahunan (FINAL)` | |
| Cetak Penilaian SKP | tanggal, `name=lokasi` (**wajib**), `name=anchor_pegawai`, `name=anchor_atasan` | anchor hanya untuk tanda tangan digital; kosongkan untuk TTD basah |

Tombol pada modal: `OK` (simpan, `.modal-footer .btn-primary`), `Close` / `Batal` (tutup).

## 4. Alur pengisian Penilaian (penilaian diri / Pegawai & Pimpinan)

1. Pastikan `/profil` benar (unit kerja & atasan); bila data BKN berubah, jalankan `sync --profil --atasan` (Sinkro SIASN + Muat Ulang Pejabat Penilai Kinerja).
2. `/skp/{id}/penilaian`: jika periode belum ada → `TAMBAH PERIODE PENILAIAN` → pilih periode → OK.
3. Tab **Pelaksanaan Kinerja**, per periode:
   - `Rencana Aksi`: isi deskripsi, pilih `Trajectory`/`Non-Trajectory`, target bilangan bulat positif + satuan (Trajectory) atau target otomatis 100% Kegiatan (Non-Trajectory).
     Pada akun pegawai (non-pimpinan) tampilan berbeda: **satu baris per RHK**, tombol `Tambah` di tiap RHK, modal hanya `deskripsi` + `target` (tanpa pilihan Trajectory). Rencana Aksi RHK harus diisi dulu sebelum kolom Realisasi/Bukti Dukung aktif.
   - `Pengisian Bukti Dukung dan Lihat Hasil`:
     - kolom **BUKTI DUKUNG** → `Tambah` → modal `Tambah Bukti Dukung` → isi nama + link → `OK`;
     - kolom **REALISASI** → `Edit` → modal `Edit Realisasi` → `realisasi` + `sumber_data` → `OK`;
     - pantau kolom **FEEDBACK**; setelah atasan menilai tampil `RATING HASIL KINERJA`, `RATING PERILAKU KERJA`, dan `Predikat Kinerja`.
   - `Feedback Perilaku`: cari pegawai 1 unit kerja → tab `Semua`/`Belum ada feedback` → kelompok Atasan / Pegawai 1 unit kerja / Tim kerja → Tambah feedback.
4. Tab **Pemantauan dan Evaluasi** (untuk atasan): nilai bawahan, rekap, kurva, pembinaan, progress harian.
5. `Cetak Form Penilaian`: isi tanggal (default hari ini), `lokasi` (wajib), anchor (opsional untuk TTD digital) → `Pratinjau & Cetak`.
   `Cetak Dokumen Evaluasi Kinerja`: tanggal/lokasi/anchor untuk pegawai dan Pejabat Penilai Kinerja.
6. Setelah dinilai: `Ajukan Keberatan` / `Pembinaan`; `Kirim ke SIASN` hanya dengan izin eksplisit.

Alur status: SKP/Detil/PAK `Draft → Pengajuan → Persetujuan`.

## 5. Alur fitur lain (dari Petunjuk Halaman)

- **Keberatan** (`/keberatan`): saring nama/tahun/status → `Check` → Pejabat penilai mengisi penjelasan; atasan pejabat penilai mengisi keputusan, rekomendasi, status. Batas respons 7 hari kerja; lewat batas → pegawai bisa klaim (`Diklaim`) dan nilai permintaan jadi nilai akhir. Bila disetujui, nilai hanya bisa diubah sekali.
- **Angka Kredit** (`/angka_kredit`): `Tambah` → pilih tahun, SKP, periode → tersimpan sebagai Draft → `Aksi > Ajukan PAK` → Persetujuan → `Unduh PAK`. Tombol Tambah hanya untuk Jabatan Fungsional. PAK ditolak kembali ke Draft + alasan. Saat `Pengajuan` bisa ditarik lewat `Aksi > Batal Ajukan PAK`.
- **Pembinaan Bawahan** (`/skp/{id}/penilaian/{periodId}/pembinaan/0`): jenis Mentoring / Coaching / Konseling; alur `Pengisian → Pengajuan → Disetujui → Selesai`.
- **SKP tahunan**: `Tambah Periode SKP` → periode (umumnya 1 Jan–31 Des) + pendekatan → `Detil SKP` (RHK, indikator, lampiran) → `Ajukan SKP`. Pimpinan: `Matriks Peran Hasil` → `SKP Bawahan`.
- **Tim Kerja**: data tim berlaku semua tahun; ketua/anggota diatur per tahun lewat MPH; `Tambah Tim Kerja` hanya untuk pimpinan unit kerja / PLT / PLH.
- **Profil**: tab Data Pribadi (Sinkro SIASN, Edit Profil), Data Atasan, List Pegawai Satu Unit Kerja, List Pegawai Bawahan, Klaim Pimpinan Unit Kerja. Mengganti unit kerja lewat Edit Profil mengubah jenis menjadi PEGAWAI sehingga pimpinan perlu klaim ulang.
- **Sinkron data BKN**: `/profil` → `Sinkro SIASN` (modal `Sinkro Profil SIASN` → `OK` → job sinkro profil). Header `PEJABAT PENILAI KINERJA` di `/skp/{id}` → `Muat Ulang` (modal `Konfirmasi Muat Ulang Pejabat Penilai Kinerja`, tabel Saat Ini vs Setelah Muat Ulang → `Ya, Muat Ulang` → `POST /api/skp/{id}/reloadJabatan`). Bila atasan sama, hanya jabatan/golongan/unit kerja yang diperbarui. Keduanya lewat CLI: `sync --profil --atasan`.
- **Rencana Aksi**: `Tambah Rencana Aksi` per indikator; `Edit`/`Hapus`; keterangan `Label Selesai` muncul bila rencana aksi tuntas atau realisasi mencapai target.
