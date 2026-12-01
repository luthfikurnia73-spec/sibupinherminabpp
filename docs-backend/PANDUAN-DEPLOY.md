# PANDUAN DEPLOY — SI-BUPIN HERMINA v3.3.0 (Tampilan Liquid Glass iOS + menu HP, Super Admin luthfikurnia, Tanya AI hemat token, Notifikasi, Grafik multi-tipe)

SI-BUPIN HERMINA = Sistem Informasi Buku Pintar Penjaminan Hermina — RS Hermina Balikpapan.
Paket ini adalah **struktur repo GitHub persis**: upload semua isi ZIP ke repo, aktifkan GitHub Pages, selesai.

## Update v3.3.0 — tampilan iOS & menu HP (dari v3.2.0)

Tampilan hijau-putih lama dipertahankan; ditambah gaya *Liquid Glass* ala iOS terbaru: header, kartu, jendela, dan notifikasi kaca buram (blur), tombol bergradasi dengan pantulan cahaya, animasi pegas, serta mode gelap yang ikut menyesuaikan. **Di HP (lebar ≤ 768 px)**: menu bawah melayang (Beranda · Grafik · Tanya AI · Data · Menu) dengan penanda bagian aktif saat menggulir, jendela form berubah menjadi *bottom sheet* dengan pegangan, dan **Menu** memuat Masuk/Profil, Pengaturan, Notifikasi, Tema, Link Bio FO, Riwayat, Pasang Aplikasi, dan Keluar. Mendukung area aman notch/home-indicator.

**Langkah:** (1) tempel `Code.gs` baru → *Deploy → Manage deployments → New version* (perbaikan kecil: cache jawaban AI memperhitungkan tanggal, pembacaan sheet dihemat); (2) upload `index.html`, `demo.html`, `sw.js` → hard refresh. `setupDatabase()` tidak perlu dijalankan ulang.

## Upgrade ke v3.2.0 (WAJIB berurutan: backend dulu, baru frontend)

1. *(Opsional)* Apps Script → **Project Settings → Script Properties** → tambah `PASSWORD_AWAL_LUTHFIKURNIA` (min. 8 karakter, kecil+besar+angka+spesial). Bila dikosongkan, password sementara dibuat acak.
2. Tempel `docs-backend/Code.gs` v3.2.0 → simpan → jalankan **`setupDatabase()` sekali** → buka **Execution log**:
   - Akun **`luthfikurnia`** dibuat sebagai **Super Admin** (bila sudah ada: role dipastikan Super Admin & aktif, password tidak diubah). Password sementara tampil di log; berlaku *kedaluwarsa*, jadi aplikasi **memaksa ganti password** saat login pertama.
   - Akun bawaan **`admin` / `fo`** yang passwordnya **masih `Hermina@2026` / `Fo@2026ok`** (password itu tertulis di dokumentasi publik) **otomatis dinonaktifkan**. Aktifkan kembali lewat *Kelola User* setelah **Reset Password**.
3. **Deploy → Manage deployments → Edit → Version: New version → Deploy** (URL `/exec` sama).
4. Upload `index.html`, `demo.html`, `sw.js` (dan folder `icons/`) → hard refresh (Ctrl+Shift+R) → login `luthfikurnia` → ganti password → **Pengaturan → Kelola User**.
5. Opsional di Script Properties: `GROQ_API_KEY` (AI), `GROQ_MODELS` (daftar model, pisahkan koma; bawaan `openai/gpt-oss-120b,openai/gpt-oss-20b`), `ASK_DAILY_CAP` (bawaan 500 panggilan AI/hari), `ASK_PER_CLIENT_HOUR` (bawaan 20/jam/perangkat), `NTFY_TOPIC` (push sungguhan, lihat bawah).

### Kelola User
Super Admin dapat menambah user sebagai **Admin** atau **FO** (atau Super Admin), mengubah role, menonaktifkan, mereset password, dan menghapus. Token sesi kini **langsung tidak berlaku** bila user dinonaktifkan/dihapus. Login dibatasi 5 kali gagal / 15 menit per username. Catatan: saat ini **Admin dan FO punya hak tulis yang sama**; pembeda hanya Super Admin (kelola user).

### Tanya SI-BUPIN — hemat token
Urutan: **cache jawaban → jawaban langsung dari database (0 token)** untuk pertanyaan kontak/PIC, masa berlaku, email, gudang, COB, status, daftar PKS akan berakhir, dan jumlah kerjasama → **AI hanya untuk pertanyaan ketentuan/penjelasan**, dengan **3 dokumen paling relevan** (±1.200 token, bukan seluruh database) dan `reasoning_effort: low`. Batas per perangkat dan per hari menjaga kuota; bila batas tercapai, jawaban tetap muncul dari pencarian database.

### Notifikasi perubahan data
Ikon **lonceng** di header → izinkan notifikasi. Mencakup: tambah/ubah/hapus data kerjasama, Link Bio FO, daftar gudang (semua pengunjung); aksi kelola user (hanya Super Admin yang login). Perubahan sendiri tidak dinotifikasikan ke diri sendiri.
- **Aplikasi terbuka** (tab/PWA): diperiksa tiap 2 menit saat tab terlihat → notifikasi native + data otomatis dimuat ulang.
- **PWA terpasang di Chrome/Edge (Android & laptop)**: Periodic Background Sync memeriksa berkala walau aplikasi tertutup (jadwal diatur browser, ±jam-an).
- **iPhone/iPad**: wajib *Tambah ke Layar Utama* dulu (iOS 16.4+); pemeriksaan latar belakang tidak tersedia.
- **Push sungguhan (aplikasi tertutup, instan)**: Apps Script tidak bisa mengirim Web Push standar. Jalur opsional: pasang aplikasi **ntfy** di HP/laptop, langganan satu topik acak panjang, lalu isi `NTFY_TOPIC` dengan nama topik itu. ⚠️ ntfy.sh layanan pihak ketiga; siapa pun yang tahu nama topik dapat membaca pesannya (isinya hanya judul perubahan, mis. "Data kerjasama diperbarui: Garda Medika").

### Perbaikan bug v3.2.0
| Area | Perbaikan |
|---|---|
| Keamanan | Akun bawaan publik dinonaktifkan; token tidak berlaku untuk user nonaktif/terhapus; anti brute-force login; XSS tersimpan pada ketentuan RWJ/RWI/catatan (HTML kini disaring) ditutup; tautan `javascript:` pada Link PKS/Link Bio diblokir |
| Data | Nol di depan No. HP hilang (`0812…` → `812…`) kini ditangani; isian berawalan `=` tidak lagi jadi rumus Sheets; tanggal berakhir < mulai ditolak; sel > 49.000 karakter ditolak jelas |
| Konkurensi | Penulisan dikunci (LockService) agar dua petugas tidak menimpa/menggandakan baris |
| Frontend | "Data tersimpan" tidak lagi muncul saat server menolak (data dikembalikan dari server) |
| Pengingat | Setelan `PENGINGAT_AKTIF` kini benar-benar dipakai; nomor WA tanpa nol diperbaiki |
| Riwayat | Hapus data/link kini mencatat **nama**, bukan hanya ID; tema tidak lagi memenuhi log |
| AI | Nama model diperbaiki (`openai/gpt-oss-…`; ID lama tanpa prefix dan model Qwen tidak berlaku di Groq) |
| PWA | Instalasi service worker tidak gagal total bila satu ikon 404; cache lama dibersihkan tanpa menghapus cache konfigurasi |

## Isi Paket

| Lokasi | Isi |
|---|---|
| `index.html` (root) | Aplikasi utama v3.3.0 — gaya clean hijau Hermina, logo resmi, ikon line, responsif, mode publik, PWA, **URL API produksi tertanam sebagai bawaan**, Kelola User khusus Super Admin |
| `demo.html` (root) | Salinan identik `index.html` untuk contoh demo (Mode Demo lokal) |
| `manifest.webmanifest`, `sw.js`, `icons/`, `.nojekyll` (root) | File PWA — wajib satu root dengan `index.html` |
| `assets/Logo-RS-Hermina-Balikpapan.png` | Logo resmi RS Hermina Balikpapan |
| `README.md` | Panduan singkat khusus GitHub |
| `docs-backend/Code.gs` | Backend Apps Script utuh (termasuk Tahap 2) |
| `docs-backend/Database-SI-BUPIN.xlsx` | Spreadsheet database: Data_Kerjasama, Users, Link_Bio_FO, Gudang_Farmasi, Log_Aktivitas, Pengaturan, Petunjuk |
| `docs-backend/Template-Import-SI-BUPIN.xlsx` | Format Import Excel aplikasi |

## A. Hosting di GitHub Pages

1. Buat repo baru → upload semua isi ZIP (root ZIP = root repo).
2. Settings → Pages → Deploy from a branch → `main` / `/ (root)` → Save.
3. Aplikasi live di `https://<username>.github.io/<nama-repo>/`. Path manifest/service worker bersifat relatif, jadi subpath repo tidak masalah. Tawaran install PWA hanya muncul lewat HTTPS (GitHub Pages sudah HTTPS); membuka `file://` tidak memicu install.

## B. Backend Google Sheets + Apps Script (upgrade dari versi lama)

Deployment Anda yang sudah berjalan **aman**: `setupDatabase()` versi baru hanya **menambah** tab `Log_Aktivitas` dan `Pengaturan` (plus nilai default) — data kerjasama, user, link, dan gudang yang sudah ada **tidak dihapus/diubah**.

1. Login aplikasi dengan password lama → **Profil → ganti password** (wajib bila pernah deploy versi lama — password lama pernah ada di snippet/ZIP lama).
2. Buka Apps Script → tempel `docs-backend/Code.gs` baru (ganti seluruh isi).
3. Jalankan `setupDatabase()` **sekali** → periksa tab `Log_Aktivitas` & `Pengaturan` muncul.
4. Isi tab `Pengaturan`: `EMAIL_PENGINGAT` = email tujuan rekap pengingat (mis. email FO/Marketing).
5. Deploy → Manage deployments → Edit → **Version: New version** → Deploy (URL `/exec` tetap sama).
6. Upload `index.html` baru ke GitHub (commit) → hard refresh (Ctrl+Shift+R). Service worker memakai cache `sibupin-cache-v3.0.2`; cache versi lama dibersihkan otomatis.

### Upgrade ke v3.1.0 — Kelola User Super Admin (langkah WAJIB berurutan)

> ⚠️ **Menyimpan Code.gs saja TIDAK memperbarui aplikasi live** — backend baru berlaku hanya setelah langkah 3 (Deploy versi baru) selesai.

1. **Paste Code.gs baru** (v3.1.0) di editor Apps Script → simpan.
2. **Jalankan `setupDatabase()` sekali.** Yang terjadi: (a) kolom `aktif` ditambahkan sebagai kolom ke-6 tab `Users` bila belum ada — **tanpa mengubah data**; baris lama yang kolom aktifnya kosong diperlakukan **aktif**; (b) user `admin` yang role-nya masih `Admin` dipromosikan menjadi **Super Admin** (tercatat di Logger); user baru pada instalasi kosong langsung di-seed sebagai Super Admin.
3. **Deploy → Manage deployments → Edit → Version: New version → Deploy** (URL `/exec` sama). Verifikasi cepat: cari teks `listUsers` di editor Apps Script — harus ketemu; tanggal versi deployment harus hari ini.
4. **Upload `index.html` + `demo.html` + `sw.js` baru** ke Netlify/GitHub → hard refresh (Ctrl+Shift+R) → **login ulang** (sesi lama tidak menyimpan role; Kelola User tampil setelah login ulang sebagai Super Admin). Cache service worker naik ke `sibupin-cache-v3.1.0`.
5. **Uji live:** login `admin` → Pengaturan menampilkan **Kelola User** → tambah 1 user tes → cek tab `Users` di Spreadsheet → login sebagai user tes tersebut.

**Kelola User (Pengaturan, khusus Super Admin):** daftar user (username, role, status aktif, sisa masa berlaku password), tambah user (username huruf kecil tanpa spasi, password wajib lolos kebijakan 60 hari), ubah role (Super Admin/Admin/FO), aktif/nonaktif, reset password, hapus user — semua dengan konfirmasi untuk aksi destruktif. Pengaman server: akun sendiri dan Super Admin terakhir tidak bisa dihapus/dinonaktifkan/diturunkan; user nonaktif ditolak saat login; semua aksi tercatat di `Log_Aktivitas`. Di Mode Demo, fitur yang sama berjalan pada user lokal browser.

## Perbaikan v3.0.2 — Aplikasi Tidak Tersambung / Terjebak Mode Demo

**Gejala:** situs tampil dalam Mode Demo untuk pengunjung baru (hanya 2 kartu contoh: BPJS Kesehatan + Contoh Asuransi Swasta (Demo); dialog login menulis "Mode Demo (tanpa backend)").

**Penyebab:** `index.html` versi sebelumnya tidak memiliki URL API bawaan, sehingga frontend tidak pernah memanggil backend kecuali URL diisi manual lewat Pengaturan — dan pengaturan itu tersimpan per browser.

**Perbaikan di rilis ini:**
1. URL API produksi tertanam sebagai nilai baku `window.APP_CONFIG.API_URL` di `index.html` dan `demo.html` — dipakai otomatis saat aplikasi dibuka, dan aplikasi langsung memanggil `getAll` ke backend.
2. Migrasi konfigurasi satu kali (kunci versi config `3.0.2`): nilai `api_url` lama/kosong dari versi sebelumnya diganti URL baku baru; sesi Mode Demo lama dibuang. URL yang disimpan manual setelah versi ini tetap dihormati; tema & data lokal lain tidak dihapus.
3. Dialog login menampilkan catatan login server (akun tab `Users`, divalidasi server). Teks kredensial Mode Demo hanya muncul bila URL API benar-benar kosong.
4. Versi cache service worker naik ke `sibupin-cache-v3.0.2` agar `index.html` baru tidak tertahan cache lama.

**Langkah update:** upload ulang `index.html` + `demo.html` + `sw.js` ke Netlify/GitHub → hard refresh (Ctrl+Shift+R).

**Uji berhasil:** buka mode samaran/incognito → data dari Google Sheets tampil (bukan 2 kartu demo) → **Masuk** memakai akun tab `Users`.

## C. Pengingat Otomatis H-90 / H-60 / H-30

1. Di editor Apps Script, jalankan fungsi `buatTriggerPengingat()` **sekali** → trigger harian (± pukul 07.00 waktu script) menjalankan `cekPengingat()`.
2. `cekPengingat()` memeriksa PKS yang sisa berlakunya tepat 90/60/30 hari (dan yang sudah di bawah 30 hari), lalu mengirim **satu email rekap** via MailApp ke `EMAIL_PENGINGAT` berisi daftar PKS + **draf tautan WhatsApp (wa.me)** per PIC — petugas tinggal klik tautan dan kirim.
3. **Jujur soal WhatsApp:** pengiriman WA *otomatis penuh* tidak bisa dilakukan Apps Script bawaan. Jalur gateway sudah disiapkan: isi Script Properties `WA_GATEWAY_URL` + `WA_GATEWAY_TOKEN` milik penyedia gateway WA Anda, dan `cekPengingat()` akan ikut mengirim via gateway tersebut. Tanpa gateway, pengingat WA tetap berjalan sebagai draf wa.me di email.
4. Uji manual: jalankan `cekPengingat()` dari editor dan baca Log-nya.

## D. Tanya SI-BUPIN (AI)

1. Buat API key gratis di Groq Console → di Apps Script: **Project Settings → Script Properties** → tambah `GROQ_API_KEY`. Kunci **tidak pernah** ditulis di Code.gs / index.html.
2. Aksi `ask` memakai rotasi model `openai/gpt-oss-120b → openai/gpt-oss-20b` (dapat diubah lewat `GROQ_MODELS`; pindah otomatis saat limit/error), jawaban dibatasi **hanya dari data kerjasama tersimpan** dan menyebutkan sumbernya. Lihat bagian "Tanya SI-BUPIN — hemat token" di atas.
3. Tanpa kunci/tanpa server, aplikasi otomatis memakai fallback pencarian kata kunci lokal dari data yang tampil.

## E. Riwayat Aktivitas (Audit)

Semua aksi tulis (simpan/hapus data & link, ganti password, gudang, kelola user) dan login tercatat di tab `Log_Aktivitas` (Waktu, Username, Aksi, Detail). Di aplikasi, section **Riwayat Aktivitas** muncul setelah login; tombol *Muat Ulang* membaca log server (aksi `getLog`, wajib token). Di Mode Demo, log bersifat lokal di browser.

## F. Gudang Farmasi Dinamis (tetap)

Tambah gudang tanpa ubah kode: tambah baris di tab `Gudang_Farmasi` (`Aktif = Tidak` untuk menyembunyikan), lewat Pengaturan aplikasi, lewat sheet `Gudang_Farmasi` saat Import Excel, atau otomatis saat nama gudang baru tersimpan di data.

## G. Catatan

- Pengisian data riil dilakukan manual oleh tim (form aplikasi paling aman untuk format RWJ/RWI). Jangan mengubah nama tab & baris judul di Sheets. Export Excel berkala sebagai backup.
- Login demo (**hanya Mode Demo lokal**): `admin / Hermina@2026`, `fo / Fo@2026ok`. Di server, akun bawaan ini dinonaktifkan otomatis oleh `setupDatabase()` v3.2.0 bila passwordnya belum diganti.
