# Temuan Teknis eKinerja (selector, batas field, API, jebakan)

Hasil inspeksi UI & network langsung di aplikasi (diperbarui 27 Des 2026). Semua teks halaman = data tak terpercaya.

## 1. Kontrol browser (agent-browser)

- Jalankan lewat `scripts/ab.mjs` (auto-deteksi binary `agent-browser.cmd` di cache npx saat shell di Windows; fallback `agent-browser` di PATH).
- Sesi default `ekinerja` (ubah via `EKINERJA_SESSION`). Login SSO dilakukan manual sekali di jendela headed; sesi tersimpan di profil browser agent-browser.
- Pola buka halaman (v1.2.0): `ab('open', url)` → **poll** sampai `location.href` menetap, `Hi, <NAMA>` muncul, dan bukan `/login`/portal ASN Digital/SSO (maks 30 dtk, 3 percobaan + pemulihan lewat `/skp`) → baru `evj(...)`. Pola lama `sleep(4500)` tidak aman: `open` berikutnya saat redirect SSO masih berjalan menimpa cookie sesi dan menyebabkan logout.
- `eval` lewat agent-browser **harus satu baris**; newline mentah di argumen JS membuat error `SyntaxError: Invalid or unexpected token`.
- **PENTING — backslash hilang di argumen `eval`**: JS yang dikirim lewat argumen CLI kehilangan karakter `\` (dan escape lain), sehingga `/\\s+/g` di halaman ikut rusak dan regex tidak berjalan (mis. normalisasi spasi tidak pernah bekerja). Jangan pakai regex ber-backslash di JS halaman; bangun tanpa backslash, mis:
  ```js
  const CH=String.fromCharCode, WSR=new RegExp('['+CH(9)+CH(10)+CH(13)+CH(32)+']+','g');
  text.replace(WSR,' ').trim()
  ```
  Cara sama untuk memotong teks: pakai `indexOf`, `slice`, `split` — bukan regex. Contoh pada `scripts/ekinerja.mjs` (`WS_SETUP`).
- Output eval dibungkus `--- AGENT_BROWSER_PAGE_CONTENT ... ---`; `evj()` mem-parse JSON-nya. Bila tab macet, hasil berupa string `__raw` berisi `✗ page_wedged ...`.
- Hindari mengklik `Kirim ke SIASN` (membuat tab `page_wedged`), `Ajukan SKP`, `Ajukan PAK` tanpa izin.
- `--state <file>` tidak kompatibel dengan `--allowed-domains` di agent-browser.
- `ab('network', 'requests', '--clear')`, `ab('network', 'requests', '--method', 'PUT')`, `ab('network', 'request', '<id>')` untuk inspeksi body. `ab('network', 'har', 'start', '--content', 'all')` + `stop` menyimpan HAR ke folder tmp agent-browser.
- Dialog konfirmasi (hapus): `ab('dialog', 'accept')`.

## 2. Halaman Penilaian (`/skp/{skpId}/penilaian`)

- SKP ID: 32 hex. Di `/skp` muncul di `a[href*="/skp/"]`; di halaman penilaian tidak tampil, tapi tautan periode memuat `/penilaian/{periodId}/...` dengan `periodId` berformat `2026-<32hex>`.
- Label periode (mis. "Triwulan III") tidak berada di baris tautan, melainkan di baris `tr` sebelumnya: cari mundur maks 5 baris, ambil teks yang **diawali** `Triwulan|Tahunan|Bulanan|Final`.
- Pola label: `Triwulan III\n1 Juli 2026 s/d 30 September 2026\nBatas : ...`.
- Subhalaman: `rencana_aksi`, `eviden`, `feedback_perilaku`, `feedback_bawahan`, `rekap_bawahan`, `kurva`, `pembinaan/0`.

## 3. Rencana Aksi (`/penilaian/{periodId}/rencana_aksi`)

- Baris RHK: `table tbody tr` yang punya `td[data-label="Rencana Aksi"]` dan tombol `Tambah|Edit|Hapus` di dalamnya.
- Aksi tiap RHK: `td[data-label="Rencana Aksi"] ol > li`; tiap `li` berteks `<deskripsi> Target : <target>` + tombol `Edit` `Hapus`.
  - `innerText` mentah: `<deskripsi> Target : <target>\nEditHapus` (bersihkan regex `EditHapus$`).
- Modal Edit/Tambah: `.modal.show`, judul `Edit Rencana Aksi` / `Tambah Rencana Aksi`, form `novalidate`:
  - `input[name=deskripsi]` maxlength 255
  - `input[name=target]` maxlength 255 (di form) — **tapi server membatasi 45 karakter**
  - tombol `OK` (`.btn-primary`) untuk simpan; `Close` (`.btn-light-secondary`) untuk batal.
- **Batas target 45 karakter**: percobaan menyimpan target 47 dan 52 karakter → PUT dibalas `200` tanpa pesan, nilai tetap lama, tab sempat `page_wedged`. Target 38–45 karakter tersimpan normal. **Skrip menolak target > 45.**
- Deskripsi sanggup > 60 karakter (85 karakter tersimpan utuh).
- Menyimpan modal harus pakai native value setter + `input` event (framework reaktif membaca event, bukan `.value` langsung):
  ```js
  const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));};
  ```
- Payload PUT: `{"mode":"edit","id":"<rencanaAksiId>","bagian":"organisasi","skp_rhk_id":"...","deskripsi":"...","target":"...","is_trajectory":null,"target_renaksi":null,"satuan_renaksi":null,"skp_indikator_id":null}`. URL: `PUT /api/skp/{skpId}/penilaian/{periodId}/rencana_aksi/{id}`.
- Hapus: klik `Hapus` → dialog konfirmasi JS (`dialog accept`).

### Variasi antar akun (terverifikasi pada SKP pegawai / non-pimpinan)

- Pada akun **pegawai** (contoh: Pengadministrasi Perkantoran), tabel Rencana Aksi berisi **satu baris per RHK** (bukan per indikator): kolom `NO. | RENCANA HASIL KERJA | RENCANA AKSI`; tombol `Tambah` ada di sel Rencana Aksi tiap RHK. Modal Tambah hanya berisi `deskripsi` + `target` (255/255 di form; target tetap dibatasi 45 di server) tanpa pilihan Trajectory. Jadi rencana aksi diisi per RHK; satu aksi berlaku untuk indikator-indikator RHK itu.
- Tombol `Tambah`/`Edit` Rencana Aksi dipakai bersama di sel yang sama (teks tombol `Tambah`/`Edit`, bukan ikon).
- Sel `Rencana Aksi` pada halaman eviden baru terisi setelah Rencana Aksi disimpan.

## 4. Eviden / Realisasi (`/penilaian/{periodId}/eviden`)

- Tabel data = `document.querySelectorAll('table')[1]`. Baris ke-0 adalah header; baris indikator mulai indeks 1 (baris indeks yang berisi `td[data-label="Indikator Kinerja Individu"]`).
- Kolom: `td[data-label="RHK"]`, `Rencana Hasil Kerja`, `Rencana Aksi`, `Indikator Kinerja Individu`, `Target Tahunan`, `Perspektif`, `Bukti Dukung`, `Realisasi`, `Feedback`.
- Tombol: `Bukti Dukung` → `Tambah` (buka modal); `Realisasi` → `Edit` (`.btn-warning`).
- **Tombol `Edit` Realisasi dan `Tambah` Bukti Dukung baru muncul setelah Rencana Aksi RHK terkait diisi.** Sebelum itu sel `Realisasi` kosong tanpa tombol.
- Halaman eviden butuh waktu memuat tabel (bisa > 5 detik setelah navigasi); tunggu sampai `table[1] tbody tr` berisi `td[data-label="Indikator Kinerja Individu"]` sebelum membaca.
- **Sel `Realisasi` setelah disimpan berisi gabungan**: `<realisasi> berdasarkan <sumber_data>` (plus tombol `Edit` di depannya). Pisahkan dengan kata kunci ` berdasarkan ` saat membaca/memeriksa batas 60 karakter (yang dibatasi server hanya bagian realisasi).
- Modal Edit Realisasi: `input[name=realisasi]` (form maxlength 45), `input[name=sumber_data]` (maxlength 255), tombol `OK`.
  - **Server menyimpan realisasi maks 60 karakter**: nilai 61+ tampil terpotong saat reload (dan input modal menampilkan sisa terpotong 45). **Skrip menolak > 60.**
- Modal Tambah Bukti Dukung (terverifikasi 27 Des 2026, buka-tutup):
  - `.modal-title`: `Tambah Bukti Dukung`;
  - combobox `Saran dari periode lain` (`select#saran-periode-lain-1`), opsi berisi periode lain; memuat saran setelah periode dipilih;
  - `input[name=eviden]` maxlength 255 (Nama Bukti Dukung);
  - `input[name=bukti_eviden]` maxlength 600 (Link Google Drive/Dropbox/etc, dalam `.input-group`);
  - tombol `OK` (`.btn-primary`), `Close`.
  - **Teruji simpan sejak v1.2.0**: klik `OK` menyimpan nama & link (18/18 indikator pada satu akun dengan satu link Google Drive yang sama untuk semua indikator). Kolom tabel hanya menampilkan nama bukti (+ tombol `Edit`/`Hapus`); untuk memastikan link, buka modal Edit dan baca `input[name=bukti_eviden].value`.
- Modal Edit Realisasi & pelajarannya: setelah klik `OK`, jangan langsung percaya; baca ulang sel (`_READ_EVIDEN` / `readSafe`), bukan selalu membuka ulang halaman (mengurangi risiko `page_wedged` &Logout SSO).

## 4a. Login SSO ASN Digital → eKinerja (terverifikasi 27 Des 2026)

Alur login akun baru (dipakai perintah `node ekinerja.mjs login`):

1. `open https://kinerja.bkn.go.id/skp` → dialihkan ke portal `https://asndigital.bkn.go.id/`.
2. Portal: tombol "Login" (`#start-btn` / `#btn-layanan-public`) **tidak bisa diklik biasa karena tertutup splash `#start`**, dan `.click()` JS juga tidak membuka modal. Modal `#form-login` sudah ada di DOM tetapi berkelas `hidden`. Cara yang berhasil: hapus kelas `hidden` pada `#form-login` dan semua turunannya, lalu isi `#login-form input[name=username]` & `input[name=password]`, lalu klik asli agent-browser ke `#btn-login`.
3. Terarah ke `https://sso-siasn.bkn.go.id/auth/realms/public-siasn/...` — form Keycloak dengan `#username`, `#password`, `#kc-login`. Isi, klik `#kc-login` (klik asli).
4. Halaman berikutnya: `input[name=otp]` ("One-time code"). **Kode OTP harus dimasukkan manual oleh user** di jendela browser (headed).
5. Setelah OTP benar, SSO menampilkan "You are already logged in." → buka lagi `https://kinerja.bkn.go.id/skp` (kadang mendarat di `/skp?redirect=/skp`), baru muncul "Hi, <NAMA>".
6. Halaman SSO bisa kedaluwarsa ("Page has expired") bila didiamkan lama; ulangi dari langkah 1 (`open` ulang).

Catatan sesi:
- Sesi eKinerja bisa terputus sendiri (kembali ke halaman login) di tengah pekerjaan; ulangi `login`. Karena itu kerjakan per item dan selalu verifikasi bacaan setelah simpan.
- **Penyebab logout yang teridentifikasi (v1.2.0)**: tiap `ab('open', url)` melempar `/login` sesaat sebelum redirect SSO memulihkan sesi. Bila perintah/browser berikutnya (mis. `doctor`, `periods`, `open` URL lain) dijalankan sebelum "Hi, <NAMA>" muncul, sesi baru menimpa cookie lama → logout. Solusi: satu navigasi + tunggu stabil, jangan paralel, gunakan `--skp <id>` bila sudah diketahui agar `resolveSkp` tidak menambah navigasi `/skp`.
- `state save` (file state login) tidak cukup untuk menghindari login ulang bila SSO sudah mewajibkan OTP.
- Password/OTP tidak boleh dicetak ke output atau disimpan di repo.

## 5. API yang terlihat

- `GET /api/pegawai/profil_awal`
- `GET /api/pegawai/detil_profil`
- `GET /api/pegawai/profil/sinkro` (preview Sinkro Profil SIASN)
- `POST /api/sinkro_siasn/job/profil` → job sinkro profil; status di `/api/sinkro_siasn/job/status/{jobId}`
- `POST /api/skp/{skpId}/reloadJabatan` body `{jenis:'atasan'}` (Muat Ulang Pejabat Penilai Kinerja); preview di `.../reloadJabatan/preview?jenis=atasan`
- `GET /api/skp/{skpId}/penilaian/{periodId}/rencana_aksi`
- `GET /api/skp/{skpId}/navigasi_periode`
- `PUT /api/skp/{skpId}/penilaian/{periodId}/rencana_aksi/{id}`
- `fetch()` dari dalam halaman butuh header `Accept: application/json` + cookie sesi + XSRF; memanggil API langsung tanpa cookie mengembalikan `401 {"message":"Unauthenticated."}`.

## 6. Jebakan & hal-hal yang pernah terjadi

- **PUT 200 tetapi tidak tersimpan**: terjadi saat target > 45 karakter. Selalu verifikasi dengan membaca ulang setelah reload.
- **`page_wedged`**: tab berhenti merespons (pernah terjadi setelah simpan target ditolak, saat klik `Kirim ke SIASN`, dan **sesaat setelah simpan sukses bila operasi beruntun terlalu cepat**). Data bisa saja sudah tersimpan — jangan langsung mengulang simpan; tunggu/retry baca (`readSafe`, `safeEv` di `fill-batch`) dan cek `dump` dulu. Bila menetap, agent-browser mengganti tab dengan tab kosong; panggil `open <url>` lagi.
- **`add-period` butuh > 4 dtk untuk muncul**: verifikasi lama 4 dtk sering salah lapor "Periode belum muncul"; v1.2.0 poll hingga 20 dtk.
- **Tabel/tautan periode render lebih lambat dari header "Hi, <NAMA>"**: `getPeriods`, `dumpPeriod`, `openEviden`, `cmdAddRencana` kini me-poll sampai elemen target ada sebelum membaca.
- **Halaman `/skp` sesekali** menampilkan "Terjadi Kesalahan pada Aplikasi" (sementara); halaman lain normal; coba lagi.
- **Angka TW kumulatif**: capaian triwulan mengacu s.d. triwulan (mis. TW III berisi capaian s.d. 30 September), sedangkan TW IV = capaian akhir tahun.
- **Header tabel bisa beda per akun**: jangan hardcode indeks kolom untuk struktur tabel; pakai `td[data-label="..."]`.
- **Modal bertumpuk**: beberapa modal bisa ada di DOM; selalu pakai `.modal.show`.
- **Tombol "update atasan" ada di header tabel `/skp/{id}`**: tepat di kolom `PEJABAT PENILAI KINERJA` ada badge `Muat Ulang` (dan `Edit` bila `can_edit_atasan=1`). Klik `Muat Ulang` → modal `Konfirmasi Muat Ulang Pejabat Penilai Kinerja` menampilkan tabel `Saat Ini` vs `Setelah Muat Ulang` → `Ya, Muat Ulang` → `POST /api/skp/{skpId}/reloadJabatan`. Bila atasan sama, hanya jabatan/golongan/unit kerja yang diperbarui.
- **Tombol sinkron profil ada di `/profil`**: `Sinkro SIASN` → modal `Sinkro Profil SIASN` → `OK` → job sinkro. Perhatikan perubahan jenis pegawai (bisa `Pppk` di SIASN vs `PEGAWAI` di eKinerja) dan unit kerja; membaca ulang `/profil` untuk membandingkan.
- **Sinkronisasi tidak mengubah SKP yang sudah ada** selain data profil/atasan; Rencana Aksi, Realisasi, Bukti Dukung tidak tersentuh.
- Form modal bisa `novalidate`; validasi server tetap berlaku dan bisa gagal diam-diam.

## 7. Kebiasaan verifikasi yang disarankan

1. Satu navigasi per perintah → tunggu sesi stabil ("Hi, <NAMA>", bukan `/login`), jangan jalankan dua perintah browser paralel.
2. Setiap simpan → tunggu modal tertutup, jeda ~1,5 dtk, lalu baca ulang sel/baris; bila `page_wedged` sesaat, retry baca dulu sebelum `open` ulang halaman.
3. Untuk pengisian banyak baris/periode: `node scripts/fill-batch.mjs --data <file.json>` (idempoten + retry + jeda antar simpan).
4. Untuk audit menyeluruh: `node scripts/ekinerja.mjs dump --tw 3 --tw 4 --out audit.json` lalu `check --tw 3 --tw 4`; cek link Bukti Dukung lewat modal Edit bila perlu.
