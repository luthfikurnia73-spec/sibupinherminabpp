/**
 * SI-BUPIN HERMINA (Sistem Informasi Buku Pintar Penjaminan Hermina) — RS Hermina Balikpapan
 * Backend Google Apps Script Web App API (database: Google Sheets)
 * v3.2.0: Super Admin luthfikurnia, token hanya valid untuk user aktif, anti brute-force login, kunci tulis (LockService),
 *   notifikasi perubahan (getChanges), Tanya AI hemat token (cari di database dulu), perbaikan bug data (lihat PANDUAN-DEPLOY.md)
 * Cara pakai: lihat PANDUAN-DEPLOY.md
 * 1) Tempel kode ini di Apps Script yang terikat ke Spreadsheet
 * 2) Jalankan setupDatabase() SEKALI (membuat tab inti + Log_Aktivitas + Pengaturan (Tahap 2) + user awal; aman dijalankan ulang — data lama TIDAK dihapus)
 *
 * GUDANG FARMASI DINAMIS: pilihan gudang dibaca dari tab 'Gudang_Farmasi'
 * (kolom Nama_Gudang | Aktif). Tambah gudang = tambah baris di tab itu,
 * atau lewat Pengaturan aplikasi / Import Excel — TANPA mengubah kode ini.
 * Nama gudang baru pada data yang disimpan juga otomatis terdaftar.
 * 3) Deploy > New deployment > Web app (Execute as: Me, Access: Anyone)
 *
 * MODEL AKSES (publik baca, login untuk menulis):
 * - Action 'getAll' bersifat PUBLIK: siapa pun dapat membaca data tanpa token.
 * - Action tulis (saveData, deleteData, saveLink, deleteLink, changePassword,
 *   saveTheme, saveGudangList) WAJIB menyertakan token sesi yang valid dari
 *   action 'login'.
 *   Tanpa token valid, server membalas {ok:false, needLogin:true,
 *   message:'Login diperlukan untuk mengubah data.'} dan TIDAK menulis apa pun.
 * - Token sesi disimpan di CacheService (berlaku maks. 6 jam); setelah itu
 *   user cukup masuk kembali. Token 'demo' dari Mode Demo tidak berlaku di sini.
 * - Action kelola user (listUsers, addUser, updateUser, resetUserPassword,
 *   deleteUser) WAJIB token valid DAN role pemanggil 'Super Admin' (dicek dari
 *   tab Users). password_hash TIDAK pernah dikirim ke frontend.
 */
const SUPERADMIN_USERNAME = 'luthfikurnia';
const PW_BAWAAN_ = ['Hermina@2026','Fo@2026ok']; // password bawaan lama yang tertulis di dokumentasi publik
const AKSI_NOTIF = {saveData:'Data kerjasama diperbarui', deleteData:'Data kerjasama dihapus', saveLink:'Link Bio FO diperbarui', deleteLink:'Link Bio FO dihapus', saveGudangList:'Daftar gudang diperbarui', addUser:'User ditambahkan', updateUser:'User diperbarui', resetUserPassword:'Password user direset', deleteUser:'User dihapus'};
const AKSI_USER = ['addUser','updateUser','resetUserPassword','deleteUser']; // hanya terlihat Super Admin
const HEADERS_DATA = ['ID','Nama','Kategori','Guarantor_Afya','Status','Tanggal_Mulai','Tanggal_Berakhir','Ketentuan_RWJ_HTML','Ketentuan_RWI_HTML','Status_COB','Mekanisme_COB','Guarantor_Jika_COB','Gudang_Farmasi','PIC_1','No_Kontak_PIC_1','PIC_2','No_Kontak_PIC_2','Email','Catatan_FO_HTML','Link_PKS'];
const HEADERS_USERS = ['username','password_hash','tanggal_update_password','tema_preferensi','role','aktif'];
const ROLES_USER = ['Super Admin','Admin','FO'];
const HEADERS_LINKS = ['id','urutan','judul_link','url','ikon'];
const HEADERS_GUDANG = ['Nama_Gudang','Aktif'];

function ss_(){ return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name, headers){
  const ss = ss_(); let sh = ss.getSheetByName(name);
  if(!sh){ sh = ss.insertSheet(name); }
  if(sh.getLastRow()===0){ sh.appendRow(headers); sh.setFrozenRows(1); }
  return sh;
}
function hash_(s){ const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return raw.map(b=>('0'+(b&0xff).toString(16)).slice(-2)).join(''); }
function today_(){ return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

function setupDatabase(){
  sheet_('Data_Kerjasama', HEADERS_DATA);
  const users = sheet_('Users', HEADERS_USERS);
  migrateUsersColumns_(users);
  sheet_('Link_Bio_FO', HEADERS_LINKS);
  const gudang = sheet_('Gudang_Farmasi', HEADERS_GUDANG);
  if(gudang.getLastRow() < 2){
    gudang.appendRow(['Padma','Ya']);
    gudang.appendRow(['Kamala','Ya']);
  }
  // v3.2.0: tidak ada lagi akun bawaan berpassword publik. Super Admin = luthfikurnia.
  ensureSuperAdmin_(users);
  nonaktifkanAkunBawaan_(users);
  const links = ss_().getSheetByName('Link_Bio_FO');
  if(links.getLastRow() < 2){
    links.appendRow(['l1',1,'Portal BPJS Kesehatan','https://www.bpjs-kesehatan.go.id','']);
    links.appendRow(['l2',2,'E-Klaim INA-CBGs','https://eklaim.bpjs-kesehatan.go.id','']);
  }
  sheet_('Log_Aktivitas', HEADERS_LOG);
  sheet_('Pengaturan', HEADERS_SET);
  setPengaturanDefault_('EMAIL_PENGINGAT','');
  setPengaturanDefault_('PENGINGAT_AKTIF','Ya');
  Logger.log('setupDatabase selesai. Lihat baris log di atas untuk password sementara ' + SUPERADMIN_USERNAME + ' (jika baru dibuat).');
}

/* ===== Users: migrasi kolom & helper (v3.1.0) ===== */
// sheet_() hanya menulis header bila sheet kosong, jadi kolom BARU tidak otomatis
// muncul di sheet lama. Fungsi ini menambahkan header yang kurang (kolom 6
// 'aktif') TANPA mengubah satu pun baris data yang sudah ada.
function migrateUsersColumns_(sh){
  if(!sh || sh.getLastRow() === 0) return;
  const lastCol = sh.getLastColumn();
  for(let c = lastCol + 1; c <= HEADERS_USERS.length; c++) sh.getRange(1, c).setValue(HEADERS_USERS[c - 1]);
}
// Baris lama (dibuat sebelum v3.1.0) kolom aktif-nya kosong -> dianggap AKTIF.
function userAktif_(u){ const a = String(u.aktif == null || u.aktif === '' ? 'Ya' : u.aktif).trim().toLowerCase();
  return a !== 'tidak' && a !== 'false' && a !== '0'; }
function userRole_(username){ const users = rows_(sheet_('Users', HEADERS_USERS));
  const u = users.find(x => String(x.username) === String(username)); return u ? String(u.role || 'FO') : null; }
function pwKebijakanOk_(np){ return np.length >= 8 && /[a-z]/.test(np) && /[A-Z]/.test(np) && /\d/.test(np) && /[^A-Za-z0-9]/.test(np); }
function randomPassword_(){ const L='abcdefghijkmnpqrstuvwxyz',U='ABCDEFGHJKLMNPQRSTUVWXYZ',N='23456789',S='!@#$%&*?'; const pk=x=>x.charAt(Math.floor(Math.random()*x.length));
  let p = pk(L)+pk(U)+pk(N)+pk(S); for(let i=0;i<10;i++) p += pk(L+U+N); return p.split('').sort(()=>Math.random()-.5).join(''); }
// Menjadikan SUPERADMIN_USERNAME Super Admin aktif. Password TIDAK diubah bila akun sudah ada.
function ensureSuperAdmin_(users){
  const u = SUPERADMIN_USERNAME; const i = findRow_(users, 0, u);
  if(i > 0){ users.getRange(i,5).setValue('Super Admin'); users.getRange(i,6).setValue('Ya'); Logger.log("Akun '"+u+"' dipastikan Super Admin & aktif (password tidak diubah)."); return; }
  const props = PropertiesService.getScriptProperties(); let pw = props.getProperty('PASSWORD_AWAL_LUTHFIKURNIA') || ''; let gen = false;
  if(!pwKebijakanOk_(pw)){ pw = randomPassword_(); gen = true; }
  putRow_(users, -1, [u, hash_(pw), '2000-01-01', 'light', 'Super Admin', 'Ya']); // tanggal lama = wajib ganti password saat login pertama
  Logger.log("Super Admin '"+u+"' dibuat. " + (gen ? 'PASSWORD SEMENTARA: ' + pw + '  -> catat, login, lalu ganti password.' : 'Password dari Script Property PASSWORD_AWAL_LUTHFIKURNIA (hapus property itu setelah login).'));
}
// Akun bawaan lama (admin/fo) yang passwordnya masih sama dengan yang tertulis di dokumentasi publik dinonaktifkan.
function nonaktifkanAkunBawaan_(users){
  rows_(users).forEach(u => { const n = String(u.username); if(n === SUPERADMIN_USERNAME || !userAktif_(u)) return;
    if(PW_BAWAAN_.some(pw => u.password_hash === hash_(pw))){ users.getRange(findRow_(users,0,n),6).setValue('Tidak');
      Logger.log("Akun '"+n+"' DINONAKTIFKAN: masih memakai password bawaan publik. Aktifkan lagi lewat Kelola User setelah reset password."); } });
}
function putRow_(sh, i, row){ _DM_ = null; const r = i > 0 ? i : sh.getLastRow() + 1; const rg = sh.getRange(r, 1, 1, row.length);
  rg.setNumberFormat('@'); rg.setValues([row.map(v => v == null ? '' : v)]); return r; } // format teks: nol di depan HP tidak hilang, "=..." tidak jadi rumus
function locked_(fn){ const l = LockService.getScriptLock(); l.waitLock(20000); try{ return fn(); } finally { l.releaseLock(); } }
function normHp_(v){ const x = String(v == null ? '' : v).trim(); return /^8\d{7,12}$/.test(x) ? '0' + x : x; }
function waNum_(h){ let n = String(h||'').replace(/[^0-9]/g,''); if(n.charAt(0)==='0') n = '62'+n.slice(1); else if(n.charAt(0)==='8') n = '62'+n; return n; }
function countSuperAdminAktif_(users){ return users.filter(u => String(u.role) === 'Super Admin' && userAktif_(u)).length; }

function rows_(sh){ const v = sh.getDataRange().getValues(); const h = v.shift(); 
  return v.filter(r=>r.join('')!=='').map(r=>{ const o={}; h.forEach((k,i)=>o[k]=r[i]); return o; }); }
function findRow_(sh, colIdx, val){ const v = sh.getDataRange().getValues();
  for(let i=1;i<v.length;i++){ if(String(v[i][colIdx])===String(val)) return i+1; } return -1; }
function pwSisa_(dateStr){ const d = new Date(dateStr); if(isNaN(d)) return 60;
  return 60 - Math.floor((Date.now()-d.getTime())/864e5); }
function json_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ===== Token sesi (CacheService, maks. 6 jam) ===== */
function issueToken_(username){
  const t = Utilities.getUuid() + '-' + Utilities.getUuid();
  CacheService.getScriptCache().put('tok_' + t, String(username), 21600);
  return t;
}
function authUser_(p){
  if(!p || !p.token) return null;
  const u = CacheService.getScriptCache().get('tok_' + p.token); if(!u) return null;
  const rec = rows_(sheet_('Users', HEADERS_USERS)).find(x => String(x.username) === u);
  return (rec && userAktif_(rec)) ? u : null; // user dihapus/dinonaktifkan: token langsung tidak berlaku
}
function needLogin_(){ return {ok:false, needLogin:true, message:'Login diperlukan untuk mengubah data.'}; }

function revNow_(){ const c = CacheService.getScriptCache(); let r = c.get('rev');
  if(r === null){ r = String(sheet_('Log_Aktivitas', HEADERS_LOG).getLastRow()); c.put('rev', r, 21600); } return Number(r); }
function judulNotif_(aksi, detail){ if(aksi === 'saveData') return /^\[baru\]/.test(detail) ? 'Kerjasama baru ditambahkan' : 'Data kerjasama diperbarui'; return AKSI_NOTIF[aksi]; }
function cleanDetail_(d){ return String(d||'').replace(/^\[(baru|ubah)\]\s*/, ''); }
// Umpan perubahan untuk notifikasi: murah (rev dari cache), item hanya bila ada log baru. Aksi user hanya untuk Super Admin.
function getChanges_(p){
  const rev = revNow_(); const since = Number(p.since) || 0;
  if(!since || since >= rev) return {ok:true, rev:rev, items:[]};
  const au = authUser_(p); const sa = !!au && userRole_(au) === 'Super Admin';
  const sh = sheet_('Log_Aktivitas', HEADERS_LOG); const last = sh.getLastRow(); const from = Math.max(since + 1, last - 24);
  const v = last >= from ? sh.getRange(from, 1, last - from + 1, 4).getValues() : []; const items = [];
  v.forEach(r => { const aksi = String(r[2]); if(!AKSI_NOTIF[aksi] || (AKSI_USER.indexOf(aksi) >= 0 && !sa)) return;
    items.push({waktu:String(r[0]), aksi:aksi, judul:judulNotif_(aksi, String(r[3])), detail:cleanDetail_(r[3])}); });
  return {ok:true, rev:last, items:items};
}
function ntfy_(judul, detail){ // opsional: push native sungguhan lewat ntfy.sh bila Script Property NTFY_TOPIC diisi
  const t = PropertiesService.getScriptProperties().getProperty('NTFY_TOPIC'); if(!t) return;
  try{ UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(t), {method:'post', payload: judul + ': ' + detail, headers:{Title:'SI-BUPIN HERMINA'}, muteHttpExceptions:true}); }catch(e){}
}
function namaById_(sheetName, id, col){ try{ const sh = ss_().getSheetByName(sheetName); const i = findRow_(sh, 0, id); return i > 0 ? String(sh.getRange(i, col + 1).getValue()) : ''; }catch(e){ return ''; } }

function doPost(e){
  try{
    const p = JSON.parse(e.postData.contents); const a = p.action;
    if(a==='login'){ const lr = login_(p); if(lr.ok) logAktivitas_(p.username, 'Login', ''); return json_(lr); }
    if(a==='ask') return json_(ask_(p)); // Tanya SI-BUPIN publik (hanya data publik), dibatasi per klien & per hari
    if(a==='getAll') return json_({ok:true, data:getData_(), links:getLinks_(), gudang:getGudang_(), rev:revNow_()}); // BACA publik
    if(a==='getChanges') return json_(getChanges_(p));
    const au = authUser_(p);
    if(a==='getLog'){ if(!au) return json_(needLogin_()); return json_({ok:true, log:getLog_()}); }
    if(AKSI_USER.concat(['listUsers']).indexOf(a) >= 0){ // KELOLA USER: token valid + role Super Admin
      if(!au) return json_(needLogin_());
      if(userRole_(au) !== 'Super Admin') return json_({ok:false, message:'Hanya Super Admin yang dapat mengelola user.'});
      if(a==='listUsers') return json_(listUsers_());
      return json_(locked_(function(){
        const res = a==='addUser' ? addUser_(p) : a==='updateUser' ? updateUser_(p, au) : a==='resetUserPassword' ? resetUserPassword_(p) : deleteUser_(p, au);
        if(res && res.ok){ logAktivitas_(au, a, String(p.username||'') + (a==='updateUser' ? ' (role=' + (p.role||'-') + ', aktif=' + (p.aktif==null?'-':p.aktif) + ')' : '')); res.rev = revNow_(); }
        return res; }));
    }
    if(['saveData','deleteData','saveLink','deleteLink','changePassword','saveTheme','saveGudangList'].indexOf(a) < 0) return json_({ok:false, message:'Action tidak dikenal: '+a});
    if(!au) return json_(needLogin_());
    p.username = au; // changePassword/saveTheme selalu milik pemanggil sendiri
    return json_(locked_(function(){
      let res, detail = '';
      if(a==='saveData'){ res = saveData_(p.record); detail = (res.baru ? '[baru] ' : '[ubah] ') + String(p.record && p.record.nama || ''); }
      else if(a==='deleteData'){ detail = namaById_('Data_Kerjasama', p.id, 1) || String(p.id||''); res = deleteById_('Data_Kerjasama', p.id); }
      else if(a==='saveLink'){ res = saveLink_(p.record); detail = String(p.record && p.record.judul || ''); }
      else if(a==='deleteLink'){ detail = namaById_('Link_Bio_FO', p.id, 2) || String(p.id||''); res = deleteById_('Link_Bio_FO', p.id); }
      else if(a==='changePassword') res = changePassword_(p);
      else if(a==='saveTheme') res = saveTheme_(p);
      else { res = saveGudangList_(p.list); detail = Array.isArray(p.list) ? p.list.length + ' gudang' : ''; }
      if(res && res.ok && a!=='saveTheme'){ logAktivitas_(au, a, detail); res.rev = revNow_(); }
      return res; }));
  }catch(err){ return json_({ok:false, message:String(err)}); }
}
function doGet(e){
  // GET ?action=getAll juga publik (hanya-baca), sama seperti POST getAll.
  if(e && e.parameter && e.parameter.action==='getAll') return json_({ok:true, data:getData_(), links:getLinks_(), gudang:getGudang_()});
  return json_({ok:true, message:'SI-BUPIN HERMINA API aktif. Gunakan POST. Membaca (getAll) bersifat publik; menulis wajib login.'});
}

function login_(p){
  const sh = sheet_('Users', HEADERS_USERS); const users = rows_(sh);
  const c = CacheService.getScriptCache(); const lk = 'lf_' + hash_(String(p.username||'').toLowerCase()).slice(0,20);
  if(Number(c.get(lk)||0) >= 5) return {ok:false, message:'Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.'};
  const u = users.find(x=>String(x.username)===String(p.username));
  if(!u || u.password_hash !== hash_(p.password)){ c.put(lk, String(Number(c.get(lk)||0) + 1), 900); return {ok:false, message:'Username atau password salah.'}; }
  c.remove(lk);
  if(!userAktif_(u)) return {ok:false, message:'Akun Anda dinonaktifkan. Hubungi Super Admin untuk mengaktifkan kembali.'};
  return {ok:true, token: issueToken_(u.username), theme: u.tema_preferensi||'light', pwSisa: pwSisa_(u.tanggal_update_password), username: String(u.username), role: String(u.role||'FO')};
}
let _DM_ = null; // memo per eksekusi: satu pertanyaan tidak lagi membaca sheet 3x
function getData_(){ if(!_DM_) _DM_ = getDataRaw_(); return _DM_; }
function getDataRaw_(){
  return rows_(sheet_('Data_Kerjasama', HEADERS_DATA)).map(r=>({
    id:String(r.ID), nama:r.Nama, kategori:r.Kategori, guarantor:r.Guarantor_Afya, status:r.Status,
    mulai: fmtDate_(r.Tanggal_Mulai), berakhir: fmtDate_(r.Tanggal_Berakhir), rwj:r.Ketentuan_RWJ_HTML, rwi:r.Ketentuan_RWI_HTML,
    cob:r.Status_COB, cobMek:r.Mekanisme_COB, guarantorCob:r.Guarantor_Jika_COB,
    gudang: String(r.Gudang_Farmasi||'').split(',').map(s=>s.trim()).filter(Boolean),
    pic1:r.PIC_1, hp1:normHp_(r.No_Kontak_PIC_1), pic2:r.PIC_2, hp2:normHp_(r.No_Kontak_PIC_2),
    email:r.Email, catatan:r.Catatan_FO_HTML, linkPks:r.Link_PKS }));
}
function fmtDate_(v){ if(typeof v === 'number' && v > 20000) v = new Date(Math.round((v - 25569) * 864e5)); if(v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd'); return String(v||'').slice(0,10); }
function saveData_(d){
  if(!d || !String(d.nama||'').trim()) return {ok:false, message:'Nama wajib diisi'};
  if(d.mulai && d.berakhir && String(d.berakhir) < String(d.mulai)) return {ok:false, message:'Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.'};
  const sh = sheet_('Data_Kerjasama', HEADERS_DATA);
  const row = [String(d.id||('d'+Date.now())), d.nama, d.kategori, d.guarantor||'', d.status, d.mulai||'', d.berakhir||'',
    d.rwj||'', d.rwi||'', d.cob||'Tidak', d.cobMek||'', d.guarantorCob||'', (d.gudang||[]).join(', '),
    d.pic1||'', d.hp1||'', d.pic2||'', d.hp2||'', d.email||'', d.catatan||'', d.linkPks||''];
  if(row.some(v => String(v).length > 49000)) return {ok:false, message:'Salah satu isian terlalu panjang (maks. ±49.000 karakter per sel).'};
  const i = findRow_(sh, 0, row[0]); putRow_(sh, i, row); registerGudang_(d.gudang||[]);
  return {ok:true, baru: i < 0};
}
/* ===== Gudang Farmasi dinamis (tab Gudang_Farmasi) ===== */
function getGudang_(){
  const rows = rows_(sheet_('Gudang_Farmasi', HEADERS_GUDANG));
  const out = rows.filter(r=>{ const a = String(r.Aktif==null||r.Aktif===''?'Ya':r.Aktif).trim().toLowerCase(); return a!=='tidak' && a!=='false' && a!=='0'; })
    .map(r=>String(r.Nama_Gudang||'').trim()).filter(Boolean);
  return out.length ? out : ['Padma','Kamala'];
}
function registerGudang_(names){
  if(!names || !names.length) return;
  const sh = sheet_('Gudang_Farmasi', HEADERS_GUDANG);
  const existing = rows_(sh).map(r=>String(r.Nama_Gudang||'').trim().toLowerCase());
  names.forEach(n=>{ n = String(n||'').trim(); if(n && existing.indexOf(n.toLowerCase())<0){ sh.appendRow([n,'Ya']); existing.push(n.toLowerCase()); } });
}
function saveGudangList_(list){
  if(!Array.isArray(list)) return {ok:false, message:'Daftar gudang tidak valid'};
  const sh = sheet_('Gudang_Farmasi', HEADERS_GUDANG);
  if(sh.getLastRow()>1) sh.deleteRows(2, sh.getLastRow()-1);
  list.map(s=>String(s||'').trim()).filter(Boolean).forEach(n=>sh.appendRow([n,'Ya']));
  return {ok:true, gudang:getGudang_()};
}
function getLinks_(){ return rows_(sheet_('Link_Bio_FO', HEADERS_LINKS)).map(r=>({id:String(r.id), urutan:Number(r.urutan)||1, judul:r.judul_link, url:r.url, ikon:r.ikon})); }
function saveLink_(l){
  const sh = sheet_('Link_Bio_FO', HEADERS_LINKS); const row=[l.id||('l'+Date.now()), l.urutan||1, l.judul, l.url, l.ikon||''];
  const i = findRow_(sh, 0, row[0]); putRow_(sh, i, row);
  return {ok:true};
}
function deleteById_(sheetName, id){
  _DM_ = null; const sh = ss_().getSheetByName(sheetName); const i = findRow_(sh, 0, id);
  if(i>0) sh.deleteRow(i); return {ok:true};
}
function changePassword_(p){
  const sh = sheet_('Users', HEADERS_USERS); const i = findRow_(sh, 0, p.username); if(i<0) return {ok:false, message:'User tidak ditemukan'};
  if(sh.getRange(i,2).getValue() !== hash_(p.oldPassword)) return {ok:false, message:'Password lama salah'};
  const np = String(p.newPassword||'');
  if(!pwKebijakanOk_(np))
    return {ok:false, message:'Password baru tidak memenuhi kebijakan (kecil+besar+angka+spesial, min 8)'};
  sh.getRange(i,2).setValue(hash_(np)); sh.getRange(i,3).setValue(today_());
  return {ok:true};
}
function saveTheme_(p){
  const sh = sheet_('Users', HEADERS_USERS); const i = findRow_(sh, 0, p.username);
  if(i>0) sh.getRange(i,4).setValue(p.theme==='dark'?'dark':'light'); return {ok:true};
}

/* ===== KELOLA USER — khusus Super Admin (v3.1.0) =====
   Semua fungsi di bawah hanya dipanggil doPost setelah requireSuperAdmin_ lolos.
   password_hash TIDAK pernah dikembalikan ke frontend. */
function listUsers_(){
  return {ok:true, users: rows_(sheet_('Users', HEADERS_USERS)).map(u=>({
    username: String(u.username), role: String(u.role||'FO'), tema: String(u.tema_preferensi||'light'),
    updated: fmtDate_(u.tanggal_update_password), pwSisa: pwSisa_(u.tanggal_update_password), aktif: userAktif_(u),
    pwBawaan: PW_BAWAAN_.some(pw => u.password_hash === hash_(pw)) }))};
}
function usernameValid_(name){ return !!name && name === name.toLowerCase() && !/\s/.test(name) && /^[a-z0-9._-]+$/.test(name); }
function addUser_(p){
  const username = String(p.username || '').trim();
  if(!usernameValid_(username)) return {ok:false, message:'Username tidak valid: wajib huruf kecil, tanpa spasi (boleh angka, titik, garis bawah, tanda hubung).'};
  const role = String(p.role || 'FO'); if(ROLES_USER.indexOf(role) < 0) return {ok:false, message:'Role tidak dikenal: ' + role};
  const np = String(p.password || '');
  if(!pwKebijakanOk_(np)) return {ok:false, message:'Password tidak memenuhi kebijakan (kecil+besar+angka+spesial, min 8)'};
  const sh = sheet_('Users', HEADERS_USERS); migrateUsersColumns_(sh);
  if(findRow_(sh, 0, username) > 0) return {ok:false, message:'Username sudah dipakai: ' + username};
  putRow_(sh, -1, [username, hash_(np), today_(), 'light', role, 'Ya']);
  return {ok:true};
}
function updateUser_(p, caller){
  const sh = sheet_('Users', HEADERS_USERS); migrateUsersColumns_(sh);
  const uname = String(p.username || ''); const i = findRow_(sh, 0, uname);
  if(i < 0) return {ok:false, message:'User tidak ditemukan: ' + uname};
  const users = rows_(sh); const target = users.find(x => String(x.username) === uname);
  const newRole = p.role !== undefined && p.role !== null && String(p.role) !== '' ? String(p.role) : String(target.role || 'FO');
  if(ROLES_USER.indexOf(newRole) < 0) return {ok:false, message:'Role tidak dikenal: ' + newRole};
  const newAktif = p.aktif !== undefined && p.aktif !== null && String(p.aktif) !== '' ? !(String(p.aktif).trim().toLowerCase() === 'tidak' || String(p.aktif) === 'false' || String(p.aktif) === '0' || p.aktif === false) : userAktif_(target);
  // Pengaman 1: akun sendiri tidak boleh diturunkan role-nya / dinonaktifkan.
  if(uname === String(caller) && (newRole !== String(target.role || 'FO') || !newAktif))
    return {ok:false, message:'Anda tidak dapat menurunkan role atau menonaktifkan akun Anda sendiri.'};
  // Pengaman 2: Super Admin aktif terakhir tidak boleh diturunkan / dinonaktifkan.
  const wasSA = String(target.role) === 'Super Admin' && userAktif_(target);
  if(wasSA && (newRole !== 'Super Admin' || !newAktif) && countSuperAdminAktif_(users) <= 1)
    return {ok:false, message:'Tidak dapat mengubah Super Admin terakhir. Jadikan user lain Super Admin terlebih dahulu.'};
  sh.getRange(i, 5).setValue(newRole); sh.getRange(i, 6).setValue(newAktif ? 'Ya' : 'Tidak');
  return {ok:true};
}
function resetUserPassword_(p){
  const sh = sheet_('Users', HEADERS_USERS); const i = findRow_(sh, 0, String(p.username || ''));
  if(i < 0) return {ok:false, message:'User tidak ditemukan: ' + p.username};
  const np = String(p.newPassword || p.password || '');
  if(!pwKebijakanOk_(np)) return {ok:false, message:'Password tidak memenuhi kebijakan (kecil+besar+angka+spesial, min 8)'};
  sh.getRange(i, 2).setValue(hash_(np)); sh.getRange(i, 3).setValue(today_());
  return {ok:true};
}
function deleteUser_(p, caller){
  const sh = sheet_('Users', HEADERS_USERS); const uname = String(p.username || '');
  const i = findRow_(sh, 0, uname);
  if(i < 0) return {ok:false, message:'User tidak ditemukan: ' + uname};
  if(uname === String(caller)) return {ok:false, message:'Anda tidak dapat menghapus akun Anda sendiri.'};
  const users = rows_(sh); const target = users.find(x => String(x.username) === uname);
  if(target && String(target.role) === 'Super Admin' && userAktif_(target) && countSuperAdminAktif_(users) <= 1)
    return {ok:false, message:'Tidak dapat menghapus Super Admin terakhir. Jadikan user lain Super Admin terlebih dahulu.'};
  sh.deleteRow(i);
  return {ok:true};
}

/* ===== TAHAP 2: Log_Aktivitas, Pengaturan, Pengingat, Tanya AI ===== */
const HEADERS_LOG = ['Waktu','Username','Aksi','Detail'];
const HEADERS_SET = ['Kunci','Nilai'];
function logAktivitas_(username, aksi, detail){
  try{ const sh = sheet_('Log_Aktivitas', HEADERS_LOG);
    const r = putRow_(sh, -1, [Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'), String(username||''), String(aksi||''), String(detail||'').slice(0,300)]);
    CacheService.getScriptCache().put('rev', String(r), 21600);
    if(AKSI_NOTIF[aksi] && AKSI_USER.indexOf(aksi) < 0) ntfy_(judulNotif_(aksi, String(detail||'')), cleanDetail_(detail));
  }catch(e){}
}
function getLog_(){ const rows = rows_(sheet_('Log_Aktivitas', HEADERS_LOG));
  return rows.slice(-50).reverse().map(r=>({waktu:String(r.Waktu), username:String(r.Username), aksi:String(r.Aksi), detail:String(r.Detail)})); }
function getPengaturan_(kunci){
  const rows = rows_(sheet_('Pengaturan', HEADERS_SET));
  const r = rows.find(x=>String(x.Kunci)===String(kunci)); return r ? String(r.Nilai||'') : '';
}
function setPengaturanDefault_(kunci, nilai){
  const sh = sheet_('Pengaturan', HEADERS_SET); const i = findRow_(sh, 0, kunci);
  if(i<0) sh.appendRow([kunci, nilai]);
}
/* ----- Pengingat otomatis H-90 / H-60 / H-30 ----- */
function daftarMendekati_(){
  const out = [];
  getData_().forEach(d=>{
    if(!d.berakhir) return;
    const sisa = Math.ceil((new Date(d.berakhir+'T00:00:00') - new Date(today_()+'T00:00:00'))/864e5);
    if(sisa===90||sisa===60||sisa===30||(sisa<30&&sisa>=0)) out.push({d:d, sisa:sisa});
  });
  return out.sort((a,b)=>a.sisa-b.sisa);
}
function cekPengingat(){
  if(getPengaturan_('PENGINGAT_AKTIF').toLowerCase() === 'tidak'){ Logger.log('cekPengingat: dinonaktifkan (Pengaturan PENGINGAT_AKTIF = Tidak).'); return {ok:true, jumlah:0}; }
  const list = daftarMendekati_();
  if(!list.length){ Logger.log('cekPengingat: tidak ada PKS pada ambang H-90/H-60/H-30 hari ini.'); return {ok:true, jumlah:0}; }
  const props = PropertiesService.getScriptProperties();
  const email = getPengaturan_('EMAIL_PENGINGAT') || props.getProperty('EMAIL_PENGINGAT') || Session.getActiveUser().getEmail();
  const baris = list.map(x=>{
    const d = x.d;
    const pesan = encodeURIComponent('Halo ' + (d.pic1||'Bapak/Ibu') + ', PKS ' + d.nama + ' di RS Hermina Balikpapan berakhir ' + d.berakhir + ' (sisa ' + x.sisa + ' hari). Mohon konfirmasi tindak lanjut perpanjangan. Terima kasih.');
    const wa = d.hp1 ? 'https://wa.me/' + waNum_(d.hp1) + '?text=' + pesan : '(PIC tanpa nomor WA)';
    return '- ' + d.nama + ' — berakhir ' + d.berakhir + ' (sisa ' + x.sisa + ' hari) | PIC: ' + (d.pic1||'-') + ' | Draf WA: ' + wa;
  });
  const body = 'Pengingat SI-BUPIN HERMINA — RS Hermina Balikpapan\n\nPKS berikut mencapai ambang pengingat hari ini:\n\n' + baris.join('\n') +
    '\n\nCatatan: tautan di atas adalah DRAF pesan WhatsApp (wa.me) untuk dibuka & dikirim manual oleh petugas. Pengiriman WA otomatis penuh memerlukan gateway WhatsApp (URL + token di Script Properties: WA_GATEWAY_URL, WA_GATEWAY_TOKEN).';
  if(email) MailApp.sendEmail(email, '[SI-BUPIN HERMINA] Pengingat PKS: ' + list.length + ' kerjasama mendekati berakhir', body);
  kirimWaGateway_(list);
  logAktivitas_('sistem', 'Pengingat Terkirim', list.length + ' PKS ke ' + (email||'-'));
  Logger.log('cekPengingat: email pengingat terkirim ke ' + email + ' (' + list.length + ' PKS).');
  return {ok:true, jumlah:list.length};
}
function kirimWaGateway_(list){
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('WA_GATEWAY_URL'); const token = props.getProperty('WA_GATEWAY_TOKEN');
  if(!url || !token) return; // Gateway opsional — tanpa ini pengingat WA tetap berupa draf wa.me di email.
  list.forEach(x=>{ const d = x.d; if(!d.hp1) return;
    try{ UrlFetchApp.fetch(url, {method:'post', contentType:'application/json',
      headers:{Authorization:'Bearer ' + token},
      payload: JSON.stringify({to:String(d.hp1), message:'Pengingat SI-BUPIN HERMINA: PKS ' + d.nama + ' berakhir ' + d.berakhir + ' (sisa ' + x.sisa + ' hari).'}),
      muteHttpExceptions:true}); }catch(e){}
  });
}
function buatTriggerPengingat(){
  hapusTriggerPengingat();
  ScriptApp.newTrigger('cekPengingat').timeBased().everyDays(1).atHour(7).create();
  Logger.log('Trigger harian cekPengingat dibuat (sekitar pukul 07.00 waktu script).');
}
function hapusTriggerPengingat(){
  ScriptApp.getProjectTriggers().forEach(t=>{ if(t.getHandlerFunction()==='cekPengingat') ScriptApp.deleteTrigger(t); });
}

/* ----- Tanya SI-BUPIN v3.2.0: cari di database dulu, AI hanya bila perlu (hemat token) -----
   Urutan: (1) cache jawaban -> (2) jawaban langsung dari data (0 token) -> (3) AI Groq dengan 3 dokumen paling relevan saja.
   Batas AI: ASK_PER_CLIENT_HOUR (bawaan 20/jam/perangkat) dan ASK_DAILY_CAP (bawaan 500/hari) di Script Properties. */
function stripHtmlGs_(s){ return String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim(); }
const STOP_ = 'yang dan di ke dari untuk dengan apa apakah bagaimana berapa siapa kapan ada atau ini itu saya kami kita tolong mohon info informasi tentang minta adalah pada dalam akan bisa dapat jika kalau sih dong ya nya'.split(' ');
function tok_(s){ return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(w => w.length > 1 && STOP_.indexOf(w) < 0); }
function sisaHari_(b){ return b ? Math.ceil((new Date(b+'T00:00:00') - new Date(today_()+'T00:00:00'))/864e5) : null; }
function cari_(q, k){
  const qt = tok_(q); if(!qt.length) return [];
  const docs = getData_().map(d => ({d:d, n:tok_(d.nama+' '+d.guarantor), m:tok_([d.kategori,d.status,d.pic1,d.pic2,d.email,(d.gudang||[]).join(' ')].join(' ')),
    i:tok_(stripHtmlGs_(d.rwj)+' '+stripHtmlGs_(d.rwi)+' '+stripHtmlGs_(d.catatan)+' '+d.cobMek+' '+d.guarantorCob)}));
  const df = {}; docs.forEach(x => { const u = {}; x.n.concat(x.m, x.i).forEach(w => u[w] = 1); Object.keys(u).forEach(w => df[w] = (df[w]||0) + 1); });
  const N = docs.length;
  const hit = (arr, w) => { let n = 0; arr.forEach(t => { if(t === w) n += 1; else if(w.length > 3 && t.length > 3 && (t.indexOf(w) === 0 || w.indexOf(t) === 0)) n += .5; }); return Math.min(n, 3); };
  docs.forEach(x => { x.sn = 0; x.sc = 0; qt.forEach(w => { const idf = Math.log(1 + N/(1 + (df[w]||0))); const a = hit(x.n, w)*4*idf; x.sn += a; x.sc += a + hit(x.m, w)*1.5*idf + hit(x.i, w)*idf; }); });
  return docs.filter(x => x.sc > 0).sort((a,b) => b.sc - a.sc).slice(0, k||3);
}
function ringkas_(html, qt, maxc){ // ambil kalimat yang paling relevan dengan pertanyaan
  const t = stripHtmlGs_(html); if(t.length <= maxc) return t;
  const sc = t.split(/(?<=[.;!?])\s+|\s+[•\-–]\s+/).map((s,i) => ({s:s, i:i, v:tok_(s).filter(w => qt.indexOf(w) >= 0).length}));
  const pick = []; let len = 0;
  sc.slice().sort((a,b) => b.v - a.v || a.i - b.i).forEach(x => { if(len + x.s.length + 1 <= maxc){ pick.push(x); len += x.s.length + 1; } });
  return pick.sort((a,b) => a.i - b.i).map(x => x.s).join(' ') || t.slice(0, maxc);
}
function ringkasDoc_(d, qt){
  return [d.nama + ' (' + d.kategori + ', ' + d.status + ', berlaku ' + (d.mulai||'-') + ' s.d. ' + (d.berakhir||'-') + ')', 'Guarantor Afya: ' + (d.guarantor||'-'),
    'COB: ' + d.cob + (d.cob==='Ya' ? ' (' + d.cobMek + '; guarantor COB ' + d.guarantorCob + ')' : ''), 'Gudang: ' + (d.gudang||[]).join(', '),
    'PIC: ' + (d.pic1||'-') + ' ' + (d.hp1||'') + (d.pic2 ? ' / ' + d.pic2 + ' ' + (d.hp2||'') : '') + ' | ' + (d.email||'-'),
    'RWJ: ' + ringkas_(d.rwj, qt, 500), 'RWI: ' + ringkas_(d.rwi, qt, 500), 'Catatan: ' + ringkas_(d.catatan, qt, 250)].join('\n');
}
function askLokal_(q, top){ // jawaban langsung dari database untuk pertanyaan jenis "satu data" / daftar / hitungan
  const ql = q.toLowerCase(); const t0 = top[0];
  const ent = !!t0 && t0.sn > 0 && (top.length < 2 || t0.sn >= 1.5 * top[1].sn);
  const ket = /ketentuan|rawat|rwj|rwi|syarat|prosedur|cara |bagaimana|limit|plafon|batas|obat|rujuk|jelaskan|kenapa|mengapa|boleh|ditanggung|dijamin|tarif|biaya|dokumen|berkas|alur/.test(ql);
  const out = (a, src) => ({ok:true, answer:a, sources:src, mode:'lokal'});
  if(!ent && /berakhir|habis|expired|kadaluarsa|jatuh tempo/.test(ql) && /akan|segera|mendekati|dalam|bulan|minggu|hari|hampir|terdekat/.test(ql)){
    const n = new Date(today_()+'T00:00:00'); const bi = /bulan ini/.test(ql); const m = ql.match(/(\d+)\s*hari/);
    const mx = bi ? new Date(n.getFullYear(), n.getMonth()+1, 0).getDate() - n.getDate() : (m ? Number(m[1]) : 90);
    const L = getData_().map(d => ({d:d, s:sisaHari_(d.berakhir)})).filter(x => x.s !== null && x.s >= 0 && x.s <= mx).sort((a,b) => a.s - b.s);
    const lbl = bi ? 'sampai akhir bulan ini' : 'dalam ' + mx + ' hari';
    return out(L.length ? 'PKS yang berakhir ' + lbl + ':\n' + L.map(x => '• ' + x.d.nama + ' — ' + x.d.berakhir + ' (sisa ' + x.s + ' hari)').join('\n') : 'Tidak ada PKS yang berakhir ' + lbl + '.', L.map(x => x.d.nama));
  }
  if(!ent && /berapa|jumlah|total/.test(ql) && /kerja ?sama|pks|asuransi|perusahaan|mitra/.test(ql)){
    const D = getData_(), by = {}; D.forEach(d => { const k = d.kategori || '-'; by[k] = (by[k]||0) + 1; });
    return out('Total ' + D.length + ' kerjasama (' + Object.keys(by).map(k => k + ': ' + by[k]).join(', ') + '); berstatus Aktif: ' + D.filter(d => d.status === 'Aktif').length + '.', []);
  }
  if(ent && !ket){ const d = t0.d; let a = '';
    if(/\b(pic|kontak|hubungi|telepon|telp|hp|wa|whatsapp|nomor)\b/.test(ql)) a = 'PIC 1 ' + d.nama + ': ' + (d.pic1||'-') + (d.hp1 ? ' (' + d.hp1 + ')' : '') + (d.pic2 ? '\nPIC 2: ' + d.pic2 + (d.hp2 ? ' (' + d.hp2 + ')' : '') : '');
    else if(/berakhir|berlaku|masa|expired|habis|kadaluarsa|periode|jatuh tempo/.test(ql)){ const s = sisaHari_(d.berakhir); a = 'Masa berlaku ' + d.nama + ': ' + (d.mulai||'-') + ' s.d. ' + (d.berakhir||'-') + (s === null ? '' : s >= 0 ? ' (sisa ' + s + ' hari)' : ' (sudah berakhir ' + (-s) + ' hari lalu)'); }
    else if(/e-?mail|surel/.test(ql)) a = 'Email ' + d.nama + ': ' + (d.email||'-');
    else if(/gudang|farmasi|apotek/.test(ql)) a = 'Gudang farmasi ' + d.nama + ': ' + ((d.gudang||[]).join(', ') || '-');
    else if(/\bcob\b|koordinasi/.test(ql)) a = 'COB ' + d.nama + ': ' + d.cob + (d.cob === 'Ya' ? '. Mekanisme: ' + (d.cobMek||'-') + '. Guarantor COB: ' + (d.guarantorCob||'-') : '');
    else if(/guarantor|penjamin|afya/.test(ql)) a = 'Guarantor di Afya untuk ' + d.nama + ': ' + (d.guarantor||'-');
    else if(/\bstatus\b|\baktif\b/.test(ql)) a = 'Status ' + d.nama + ': ' + d.status;
    if(a) return out(a, [d.nama]);
  }
  return null;
}
function jawabDariTop_(top, q){ // tanpa AI: tampilkan ringkasan dokumen terbaik
  const d = top[0].d; return {ok:true, mode:'cari', sources:[d.nama],
    answer: ringkasDoc_(d, tok_(q)) + (top[1] ? '\n\nData lain yang mungkin relevan: ' + top.slice(1).map(x => x.d.nama).join(', ') : '')};
}
function bolehLlm_(p, props){
  const c = CacheService.getScriptCache(); const cap = Number(props.getProperty('ASK_DAILY_CAP') || 500); const per = Number(props.getProperty('ASK_PER_CLIENT_HOUR') || 20);
  const dk = 'llm_' + today_(), n = Number(c.get(dk)||0); if(n >= cap) return false;
  const ck = 'llc_' + String(p.clientId || 'anon').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40), m = Number(c.get(ck)||0); if(m >= per) return false;
  c.put(dk, String(n+1), 86400); c.put(ck, String(m+1), 3600); return true;
}
function ask_(p){
  const q = String((p && p.question) || '').trim().slice(0, 300);
  if(!q) return {ok:false, message:'Pertanyaan kosong.'};
  const c = CacheService.getScriptCache(); const ck = 'ask_' + hash_(q.toLowerCase().replace(/\s+/g,' ') + '|' + revNow_() + '|' + today_()).slice(0, 40); // tanggal ikut kunci: jawaban 'sisa hari' tidak basi
  const hit = c.get(ck); if(hit){ const o = JSON.parse(hit); o.mode = 'cache'; return o; }
  const top = cari_(q, 3);
  const done = r => { try{ c.put(ck, JSON.stringify(r), 21600); }catch(e){} return r; };
  const lokal = askLokal_(q, top); if(lokal) return done(lokal); // daftar/hitungan tetap dijawab walau tidak ada kata yang cocok
  if(!top.length) return {ok:true, mode:'lokal', sources:[], answer:'Maaf, jawaban tidak ditemukan di data kerjasama yang tersimpan. Coba sebutkan nama asuransi/perusahaannya.'};
  const props = PropertiesService.getScriptProperties(); const key = props.getProperty('GROQ_API_KEY');
  if(!key || !bolehLlm_(p, props)) return jawabDariTop_(top, q);
  const qt = tok_(q); const konteks = top.map(x => ringkasDoc_(x.d, qt)).join('\n---\n');
  const models = (props.getProperty('GROQ_MODELS') || 'openai/gpt-oss-120b,openai/gpt-oss-20b').split(',').map(x => x.trim()).filter(Boolean);
  const msgs = [{role:'system', content:'Anda asisten SI-BUPIN HERMINA (RS Hermina Balikpapan). Jawab HANYA dari DATA di bawah; jangan mengarang ketentuan, tarif, atau tanggal. Jika tidak ada di data, katakan tidak ditemukan. Singkat, bahasa Indonesia, sebut nama asuransi/perusahaan sumbernya.\n\nDATA:\n' + konteks}, {role:'user', content:q}];
  for(let i = 0; i < models.length; i++){
    try{
      const body = {model:models[i], messages:msgs, temperature:0.1, max_tokens:700}; if(models[i].indexOf('gpt-oss') >= 0) body.reasoning_effort = 'low';
      const res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', {method:'post', contentType:'application/json', headers:{Authorization:'Bearer ' + key}, payload:JSON.stringify(body), muteHttpExceptions:true});
      if(res.getResponseCode() === 200){ const j = JSON.parse(res.getContentText()); const ans = j.choices && j.choices[0] && j.choices[0].message ? String(j.choices[0].message.content||'').trim() : '';
        if(ans){ const src = top.filter(x => ans.indexOf(x.d.nama) >= 0).map(x => x.d.nama); return done({ok:true, mode:'ai', model:models[i], answer:ans, sources: src.length ? src : [top[0].d.nama]}); } }
    }catch(e){ /* model berikutnya saat limit/error */ }
  }
  return jawabDariTop_(top, q);
}
