# SI-BUPIN HERMINA

**SI-BUPIN HERMINA** = **Sistem Informasi Buku Pintar Penjaminan Hermina** — RS Hermina Balikpapan.

Aplikasi web (PWA) untuk petugas Front Office: data kerjasama Asuransi & Perusahaan (ketentuan RWJ/RWI, COB, PIC, masa berlaku PKS), Link Bio FO, pengingat masa berlaku, dashboard analitik, jejak audit, dan tanya-jawab AI dari data tersimpan. Isi dapat **dilihat publik tanpa login**; menambah/mengubah data **wajib login**.

## Cara Pasang di GitHub Pages (tinggal upload)

Struktur ZIP ini **sudah sama persis dengan struktur repo** — tidak perlu mengatur ulang folder.

1. Buat repo baru di GitHub (mis. `si-bupin-hermina`), boleh Public.
2. Upload **semua isi ZIP ini** ke repo (tombol *uploading an existing file*, atau `git push`). Pastikan `index.html`, `manifest.webmanifest`, `sw.js`, `icons/`, dan `.nojekyll` berada di **root repo**.
3. Buka **Settings → Pages** → *Build and deployment* → Source: **Deploy from a branch** → Branch: `main` / folder `/ (root)` → Save.
4. Tunggu ±1 menit. Alamat aplikasi menjadi `https://<username>.github.io/<nama-repo>/` — semua path di aplikasi ini relatif, jadi PWA tetap jalan di subpath tersebut.
5. Buka alamat itu dari HP/laptop: kartu **Install** akan muncul (butuh HTTPS — GitHub Pages sudah HTTPS). Pesan di kartu: *“Jangan Khawatir ini hanya web App dan tidak akan membebani Hp mu!!!”*

> File `demo.html` adalah salinan demo yang identik dengan `index.html` (Mode Demo, data contoh lokal). File backend (Apps Script + spreadsheet + panduan lengkap) ada di folder `docs-backend/` agar root repo bersih — file-file itu **tidak** ikut dijalankan GitHub Pages.

> **Rilis v3.3.0:** tampilan *Liquid Glass* ala iOS (tema hijau-putih tetap) + menu bawah khusus HP & bottom sheet. Update dari v3.2.0: ganti `Code.gs` (New version) lalu `index.html`, `demo.html`, `sw.js`.
>
> **Rilis v3.2.0:** Super Admin `luthfikurnia`; Tanya AI hemat token (cari di database dulu); notifikasi native (ikon lonceng); grafik dapat diganti tipe (batang/kolom/donat/pie/garis); perbaikan bug keamanan & data. **Langkah upgrade lengkap: `docs-backend/PANDUAN-DEPLOY.md` → "Upgrade ke v3.2.0"** (backend dulu, baru frontend).

## Menghubungkan Database (Google Sheets + Apps Script)

> **Rilis v3.1.0 — Kelola User khusus Super Admin:** akun dengan role **Super Admin** kini dapat menambah user, mengubah role, mengaktifkan/menonaktifkan, mereset password, dan menghapus user langsung dari **Pengaturan → Kelola User** (section ini hanya tampil untuk Super Admin). URL API produksi SI-BUPIN HERMINA tetap **tertanam sebagai bawaan** di dalam `index.html`/`demo.html` — aplikasi langsung terhubung ke backend saat dibuka, **tanpa perlu mengisi Pengaturan**. Migrasi satu kali otomatis mengganti nilai URL lama/kosong yang tersimpan di browser dari versi sebelumnya; URL yang disimpan manual setelah versi ini tetap dihormati.

1. Upload `docs-backend/Database-SI-BUPIN.xlsx` ke Google Drive → buka sebagai Google Sheets.
2. Di Sheets: **Extensions → Apps Script**, tempel isi `docs-backend/Code.gs`.
3. Jalankan fungsi `setupDatabase()` **sekali** (membuat tab `Log_Aktivitas` & `Pengaturan` bila belum ada — **data lama tidak dihapus**), lalu **Deploy → New deployment → Web app** (Execute as: Me, Access: Anyone). Untuk deployment yang sudah ada: tempel Code.gs baru → `setupDatabase()` sekali → **Deploy → Manage deployments → Edit → Version: New version**.
4. *(Hanya bila backend di-deploy dengan URL `/exec` baru)* ganti URL baku di baris `window.APP_CONFIG` pada `index.html`/`demo.html`, atau isi lewat **Masuk → Pengaturan → URL Web App** → Simpan.
5. Detail lengkap (trigger pengingat, GROQ_API_KEY, keamanan): baca `docs-backend/PANDUAN-DEPLOY.md`.

### Memperbarui situs yang sudah ter-deploy ke v3.1.0 (WAJIB urut — backend dulu, baru frontend)

> ⚠️ **Menyimpan Code.gs saja TIDAK memperbarui aplikasi live.** Backend baru hanya berlaku setelah **Deploy → Manage deployments → New version**.

1. **Paste Code.gs baru:** buka Spreadsheet → Extensions → Apps Script → tempel seluruh isi `docs-backend/Code.gs` v3.1.0 → simpan.
2. **Jalankan `setupDatabase()` sekali:** menambahkan kolom `aktif` pada tab `Users` (data lama aman — baris lama tanpa nilai `aktif` dianggap aktif) dan mempromosikan user `admin` dari role `Admin` menjadi `Super Admin`. Data kerjasama/link/gudang/log tidak diubah.
3. **Deploy versi baru:** Deploy → Manage deployments → Edit deployment aktif → Version: **New version** → Deploy. URL `/exec` tetap sama.
4. **Upload frontend baru:** upload `index.html`, `demo.html`, `sw.js` ke Netlify/GitHub (versi cache service worker naik ke `sibupin-cache-v3.1.0`, cache lama dibersihkan otomatis) → hard refresh (Ctrl+Shift+R) → **login ulang** (sesi lama tidak membawa role, jadi Kelola User baru tampil setelah login ulang).
5. **Uji:** login sebagai `admin` → **Pengaturan** harus menampilkan section **Kelola User** → tambah 1 user tes → periksa tab `Users` di Spreadsheet (user baru muncul, kolom `aktif` = `Ya`).

## Kelola User — Super Admin (v3.1.0)

- Role user: **Super Admin**, **Admin**, **FO**. Hanya Super Admin yang melihat & memakai section **Kelola User** di Pengaturan; tampilan Admin/FO dan pengunjung publik tidak berubah sama sekali.
- Aksi: **listUsers** (daftar user — `password_hash` tidak pernah dikirim), **addUser** (username unik huruf kecil tanpa spasi; password wajib lolos kebijakan: min. 8 karakter, huruf kecil + besar + angka + karakter spesial), **updateUser** (ubah role dan/atau status aktif), **resetUserPassword**, **deleteUser**. Semua aksi diverifikasi ulang di server (token sesi + role Super Admin dari tab `Users`) dan tercatat di `Log_Aktivitas`.
- Pengaman: akun sendiri tidak dapat dihapus/dinonaktifkan/diturunkan role-nya; **Super Admin terakhir** tidak dapat dihapus/dinonaktifkan/diturunkan; user nonaktif tidak dapat login (pesan jelas di dialog login).
- Di **Mode Demo**, Kelola User beroperasi pada user lokal browser dengan aturan pengaman yang sama.

## Fitur Tahap 2

- **Pengingat otomatis H-90/H-60/H-30**: fungsi `cekPengingat()` + trigger harian via `buatTriggerPengingat()`; rekap dikirim lewat email (MailApp) berisi draf tautan WhatsApp (wa.me) per PIC. WA otomatis penuh memerlukan gateway (token di Script Properties).
- **Log_Aktivitas**: semua aksi tulis & login tercatat di Spreadsheet; tampil di section **Riwayat Aktivitas** (setelah login).
- **Dashboard Analitik**: grafik per Kategori/Status/Gudang/COB + timeline berakhir 12 bulan.
- **Tanya SI-BUPIN**: tanya-jawab AI (Groq, rotasi model) berbasis data tersimpan saja + sumber; fallback pencarian kata kunci lokal bila server/kunci tidak tersedia.

## Keamanan

Login demo bawaan (`admin` / `fo`) hanya untuk Mode Demo lokal. Pada deployment server, **ganti password bawaan segera setelah login pertama** (menu Profil) — terutama bila pernah men-deploy versi lama.

*Dirancang oleh Luthfi Kurnia, SKM — RS Hermina Balikpapan*
