#!/usr/bin/env node
// eKinerja CLI — baca/isi/verifikasi Penilaian SKP lewat agent-browser.
// Jalankan: node ekinerja.mjs <perintah> [opsi]   (lihat: node ekinerja.mjs help)
import fs from 'node:fs';
import { ab, evj, sleep, BIN, SESSION, STATE, BASE } from './ab.mjs';

const J = (x) => JSON.stringify(x);
const MAX_TARGET = 45;     // batas server untuk field Target Rencana Aksi
const MAX_REALISASI = 60;  // batas server untuk isi Realisasi (form 45)
// Backslash di argumen eval agent-browser hilang (regex \s tidak berjalan).
// Semua JS halaman memakai WSR yang dibentuk tanpa backslash.
const WS_SETUP = "const CH=String.fromCharCode, WSR=new RegExp('['+CH(9)+CH(10)+CH(13)+CH(32)+']+','g');";

// ---------- util argumen ----------
function parseArgs(argv) {
  const a = { _: [], tw: [] };
  const bool = new Set(['json', 'dry', 'help', 'h', 'profil', 'atasan']);
  for (let i = 0; i < argv.length; i++) {
    const s = argv[i];
    if (!s.startsWith('--')) { a._.push(s); continue; }
    const k = s.slice(2);
    if (k === 'tw') { a.tw.push(String(argv[++i])); continue; }
    if (bool.has(k)) { a[k] = true; continue; }
    a[k] = argv[++i];
  }
  return a;
}

function die(msg, code = 1) { console.error(msg); process.exit(code); }

// Tunggu sampai SSO redirect selesai dan sesi eKinerja benar-benar aktif.
// eKinerja melempar /login sesaat tiap navigasi penuh; membuka URL lain sebelum
// redirect selesai bisa menimpa cookie sesi (logout). Maka: satu navigasi, tunggu stabil.
const SESSION_PROBE = `(() => { const t=(document.body?document.body.innerText:'')||''; return { url:location.href, hi:t.indexOf('Hi,')>=0, login:location.pathname.indexOf('/login')>=0 || location.pathname.indexOf('/masuk')>=0, portal:location.hostname.indexOf('asndigital')>=0 || location.hostname.indexOf('sso-siasn')>=0 || location.hostname.indexOf('sso')===0 }; })()`;

async function openPage(url, waitMs = 4500) {
  const deadlineTotal = Date.now() + 60000;
  for (let attempt = 0; attempt < 3 && Date.now() < deadlineTotal; attempt++) {
    ab('open', url);
    const deadline = Date.now() + Math.max(waitMs, 30000);
    while (Date.now() < deadline) {
      await sleep(1200);
      const r = await evj(SESSION_PROBE);
      if (isWedged(r)) break;
      if (r && r.hi && !r.login && !r.portal) return;
    }
    // Sesi belum pulih: coba bangun ulang lewat /skp sebelum mengulang navigasi.
    ab('open', `${BASE}/skp`);
    await sleep(6000);
  }
  die('Gagal memuat halaman dengan sesi aktif: ' + url);
}

// ---------- SKP & periode ----------
async function detectSkpIds() {
  await openPage(`${BASE}/skp`, 5000);
  const ids = await evj(`(() => { const out=[]; document.querySelectorAll('a[href*="/skp/"]').forEach(a=>{ const h=a.getAttribute('href')||''; const part=h.split('/skp/')[1]||''; const id=part.slice(0,32); if(/^[0-9a-f]{32}$/.test(id) && out.indexOf(id)<0) out.push(id); }); return out; })()`);
  return Array.isArray(ids) ? ids : [];
}

async function getPeriods(skpId) {
  await openPage(`${BASE}/skp/${skpId}/penilaian`);
  const READ = `(() => { ${WS_SETUP} const out={}; document.querySelectorAll('a[href*="/penilaian/"]').forEach(a=>{ const href=a.getAttribute('href')||''; const parts=href.split('/penilaian/'); if(parts.length<2) return; const id=parts[1].split('/')[0]; if(!id||out[id]) return; let raw=''; let p=a.closest('tr'); for(let k=0;k<6&&p&&!raw;k++){ const t=p.innerText.replace(WSR,' ').trim(); if(/^(Triwulan|Tahunan|Bulanan|Final)/i.test(t)) raw=t.slice(0,200); p=p.previousElementSibling; } out[id]={ id, raw }; }); return Object.values(out); })()`;
  let raw = [];
  for (let i = 0; i < 15; i++) {
    raw = await evj(READ);
    if (Array.isArray(raw) && raw.length) break;
    await sleep(1000);
  }
  if (!Array.isArray(raw)) return [];
  return raw.map(r => ({ id: r.id, raw: r.raw, name: periodName(r.raw), key: periodKey(r.raw) }));
}

function periodName(raw) {
  const s = String(raw || '');
  const m = s.match(/Triwulan\s+(IV|III|II|I)\b/i);
  if (m) return 'Triwulan ' + m[1].toUpperCase();
  if (/\bfinal\b/i.test(s)) return 'Final';
  if (/tahunan/i.test(s)) return 'Tahunan';
  if (/bulanan/i.test(s)) return 'Bulanan';
  return (s.split(/\s{2,}/)[0] || s || 'Periode').slice(0, 40);
}

function periodKey(raw) {
  const s = String(raw || '');
  const m = s.match(/Triwulan\s+(IV|III|II|I)\b/i);
  if (m) return { IV: '4', III: '3', II: '2', I: '1' }[m[1].toUpperCase()];
  if (/\bfinal\b/i.test(s) || /tahunan/i.test(s)) return 'final';
  return '';
}

function normalizeTw(tw) {
  const t = String(tw || '').trim().toLowerCase();
  if (['1', 'i', 'tw1', 'triwulan1', 'triwulan i'].includes(t)) return '1';
  if (['2', 'ii', 'tw2', 'triwulan2'].includes(t)) return '2';
  if (['3', 'iii', 'tw3', 'triwulan3'].includes(t)) return '3';
  if (['4', 'iv', 'tw4', 'triwulan4'].includes(t)) return '4';
  if (['final', 'tahunan', 'f'].includes(t)) return 'final';
  return t;
}

async function resolveSkp(args) {
  if (args.skp) return String(args.skp);
  if (process.env.EKINERJA_SKP) return process.env.EKINERJA_SKP;
  const ids = await detectSkpIds();
  if (!ids.length) die('Tidak menemukan SKP di halaman /skp. Pastikan sudah login: node ekinerja.mjs login');
  if (ids.length === 1) { console.log('SKP terdeteksi:', ids[0]); return ids[0]; }
  // pilih SKP pertama yang memiliki periode penilaian
  for (const id of ids.slice(0, 5)) {
    const ps = await getPeriods(id);
    if (ps.length) {
      console.log(`SKP terdeteksi: ${id} (dari ${ids.length} kandidat; pakai --skp <id> untuk memilih lain)`);
      return id;
    }
  }
  console.log(`SKP terdeteksi: ${ids[0]} (dari ${ids.length} kandidat; pakai --skp <id> untuk memilih lain)`);
  return ids[0];
}

async function resolvePeriod(skpId, args) {
  const periods = await getPeriods(skpId);
  if (!periods.length) die('SKP ini belum punya periode penilaian. Tambah lewat menu Penilaian > TAMBAH PERIODE PENILAIAN.');
  if (args.period) {
    const p = periods.find(x => x.id === args.period);
    if (!p) die('periodId tidak ditemukan. Tersedia:\n' + periods.map(x => `  ${x.name} -> ${x.id}`).join('\n'));
    return p;
  }
  const tw = normalizeTw(args.tw && args.tw[0]);
  if (!tw) die('Sebutkan periode: --tw 3 (atau 1|2|3|4|final) atau --period <periodId>. Tersedia:\n' + periods.map(x => `  ${x.name} -> ${x.id}`).join('\n'));
  const p = periods.find(x => x.key === tw);
  if (!p) die(`Periode ${tw} tidak ditemukan. Tersedia:\n` + periods.map(x => `  ${x.name} -> ${x.id}`).join('\n'));
  return p;
}

// ---------- pembaca halaman ----------
const READ_RENCANA = `(() => { ${WS_SETUP} const rows=[...document.querySelectorAll('table tbody tr')].filter(tr=>{ const td=tr.querySelector('td[data-label="Rencana Aksi"]'); return td && [...td.querySelectorAll('button')].some(b=>/Tambah|Edit|Hapus/i.test(b.textContent)); }); return rows.map((tr,i)=>{ const td=tr.querySelector('td[data-label="Rencana Aksi"]'); const indTd=tr.querySelector('td[data-label="Indikator Kinerja Individu"]') || tr.querySelectorAll('td')[1]; return { rhk:i+1, indikator:(indTd?indTd.innerText:'').replace(WSR,' ').trim().slice(0,160), aksi:[...td.querySelectorAll('ol > li')].map(li=>li.innerText.replace(WSR,' ').replace(/ ?EditHapus$/,'').replace(/ ?Hapus$/,'').trim()) }; }); })()`;

const READ_EVIDEN = `(() => { ${WS_SETUP} const t=document.querySelectorAll('table')[1]; if(!t) return []; const rows=[...t.querySelectorAll('tbody tr')]; return rows.map((tr,i)=>{ const ind=tr.querySelector('td[data-label="Indikator Kinerja Individu"]'); const indTxt=ind?ind.innerText.replace(WSR,' ').trim():''; if(!indTxt) return null; const g=(l)=>{ const td=tr.querySelector('td[data-label="'+l+'"]'); return td?td.innerText.replace(WSR,' ').trim():''; }; let rv=g('Realisasi'); if(rv.indexOf('Edit')===0) rv=rv.slice(4).trim(); let real=rv, sumber=''; const k=rv.indexOf(' berdasarkan '); if(k>=0){ real=rv.slice(0,k).trim(); sumber=rv.slice(k+12).trim(); } return { row:i, ind:indTxt, target:g('Target Tahunan'), bukti:g('Bukti Dukung'), real, sumber, realFull:rv, feedback:g('Feedback') }; }).filter(Boolean); })()`;

async function openEviden(url) {
  await openPage(url, 5000);
  for (let i = 0; i < 25; i++) {
    const v = await evj(READ_EVIDEN);
    if (Array.isArray(v) && v.length) return v;
    await sleep(1500);
  }
  return await evj(READ_EVIDEN);
}

const isWedged = (v) => {
  if (!v) return true;
  if (typeof v === 'string') return /^ERR:|page_wedged|stopped responding/.test(v);
  if (v.__raw) return /page_wedged|stopped responding/i.test(String(v.__raw));
  if (v.__err) return true;
  return false;
};

async function readSafe(url, js) {
  for (let i = 0; i < 4; i++) {
    const v = await evj(js);
    if (!isWedged(v)) return v;
    if (i === 1) {
      console.log('  catatan: halaman sibuk/tidak merespons, buka ulang untuk verifikasi...');
      await openPage(url, 5000);
    } else await sleep(2500);
  }
  return await evj(js);
}

async function dumpPeriod(skpId, p) {
  const base = `${BASE}/skp/${skpId}/penilaian/${p.id}`;
  await openPage(`${base}/rencana_aksi`);
  let rencana = [];
  for (let i = 0; i < 20; i++) {
    rencana = await evj(READ_RENCANA);
    if (Array.isArray(rencana) && rencana.length) break;
    await sleep(1000);
  }
  if (isWedged(rencana)) rencana = await readSafe(`${base}/rencana_aksi`, READ_RENCANA);
  const eviden = await openEviden(`${base}/eviden`);
  return {
    tw: p.key, name: p.name, periodId: p.id, raw: p.raw,
    rencana: Array.isArray(rencana) ? rencana : [],
    eviden: Array.isArray(eviden) ? eviden : [],
  };
}

// ---------- perintah ----------
async function cmdDoctor(args) {
  console.log('Node        :', process.version);
  console.log('agent-browser:', BIN, fs.existsSync(BIN) ? '(ada)' : '(tidak ada di path — pasang: npx --yes agent-browser)');
  console.log('Sesi        :', SESSION);
  console.log('State login :', STATE ? (fs.existsSync(STATE) ? STATE : STATE + ' (file tidak ada)') : '(tidak dipakai; login lewat sesi browser)');
  console.log('Base URL    :', BASE);
  await openPage(`${BASE}/skp`, 5000);
  const r = await evj(`(() => { const nl=String.fromCharCode(10); const t=(document.body?document.body.innerText:'') || (document.documentElement?document.documentElement.innerText||'':'') || ''; const i=t.indexOf('Hi,'); let hi=''; if(i>=0){ const rest=t.slice(i+3); const j=rest.indexOf(nl); hi=(j>=0?rest.slice(0,j):rest).trim(); } const host=location.hostname; return { url: location.href, title: document.title, hi, portal: host.indexOf('asndigital') >= 0 || !!document.getElementById('login-form') || !!document.querySelector('input[name="otp"]'), login: location.href.indexOf('/login') >= 0 || location.href.indexOf('/masuk') >= 0, error: /Terjadi Kesalahan pada Aplikasi/i.test(t) }; })()`);
  console.log('Halaman     :', J(r));
  if (r && r.hi) console.log('\nSIAP. Login sebagai:', r.hi);
  else if (r && (r.login || r.portal)) console.log('\nBELUM LOGIN (diarahkan ke portal ASN Digital / SSO). Jalankan: node ekinerja.mjs login');
  else if (r && r.error) console.log('\nHalaman /skp sedang error sementara — coba lagi sebentar.');
  else if (!r || r.error === undefined) console.log('\nHalaman tidak terbaca (mungkin masih memuat). Coba lagi: node ekinerja.mjs doctor');
  else console.log('\nStatus login tidak terbaca; periksa manual. Jalankan: node ekinerja.mjs login');
}

async function cmdLogin(args) {
  // Kredensial opsional: --user/--pass atau env EK_USER/EK_PASS. Tanpa itu, login manual di jendela browser.
  const user = args.user || process.env.EK_USER || '';
  const pass = args.pass || process.env.EK_PASS || '';
  const auto = !!(user && pass);
  console.log(`Membuka jendela browser (sesi "${SESSION}") ke ${BASE}/skp ...`);
  if (auto) console.log('Kredensial dibaca dari env/argumen; kode OTP tetap diisi manual oleh Anda di jendela browser.');
  else console.log('Isi NIP & password + OTP manual di jendela browser (atau pakai EK_USER/EK_PASS). Skrip menunggu sampai login terdeteksi (maks 8 menit).');
  ab('close');
  await sleep(1500);
  const prev = process.env.EKINERJA_HEADED;
  process.env.EKINERJA_HEADED = '1';
  ab('open', `${BASE}/skp`);
  if (prev === undefined) delete process.env.EKINERJA_HEADED; else process.env.EKINERJA_HEADED = prev;

  const SET = (sel, val) => `(() => { const el=document.querySelector(${J(sel)}); if(!el) return {err:'no el'}; const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el, ${J(val)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return {ok:1, len: el.value.length}; })()`;
  const PROBE = `(() => { const vis=e=>!!(e && e.offsetParent); const CH=String.fromCharCode; const de=document.documentElement; const raw=(document.body?document.body.innerText:'') || (de?de.innerText||de.textContent||'':''); const i=raw.indexOf('Hi,'); let hi=''; if(i>=0){ const rest=raw.slice(i+3); const j=rest.indexOf(CH(10)); hi=(j>=0?rest.slice(0,j):rest).trim(); } const u=document.querySelector('input[name="username"]'), p=document.querySelector('input[name="password"]'), o=document.querySelector('input[name="otp"]'); const loginEl=[...document.querySelectorAll('span,button,a')].find(e=>vis(e) && /^Login$/i.test((e.textContent||'').trim())); const btnLogin=document.getElementById('btn-login'); return { ready: document.readyState, url: location.href, title: document.title, hi, userVis: vis(u), passVis: vis(p), otpVis: vis(o), loginLink: !!loginEl, btnLoginVis: vis(btnLogin), sso: location.hostname.indexOf('sso-siasn') >= 0 || location.hostname.indexOf('sso') === 0, expired: /Page has expired/i.test(String(raw)), hasLoginForm: !!(document.getElementById('login-form')) }; })()`;
  let otpNotice = 0;
  let otpDone = false;
  let otpReopen = 0;
  for (let i = 0; i < 320; i++) {
    await sleep(1500);
    const r = await evj(PROBE);
    if (!r || isWedged(r)) continue;
    const state = r.hi ? 'done' : r.otpVis ? 'otp' : (r.userVis && r.passVis) ? 'form' : (r.loginLink || r.btnLoginVis || r.hasLoginForm) ? 'portal' : r.expired ? 'expired' : 'wait';
    if (state !== lastState) { console.log(`  [${i}] ${state} :: ${r.url}`); lastState = state; }
    if (state === 'done') { console.log('LOGIN BERHASIL sebagai:', r.hi); return; }
    if (state === 'expired') {
      console.log('  halaman SSO kedaluwarsa, mulai ulang dari halaman eKinerja...');
      ab('open', `${BASE}/skp`);
      await sleep(5000);
      lastState = '';
      continue;
    }
    if (state === 'otp') {
      otpDone = true;
      if (otpNotice++ === 0) console.log('=== HALAMAN OTP === Masukkan kode autentikator di jendela browser yang terbuka. Skrip menunggu...');
      continue;
    }
    if (state === 'form') {
      if (otpDone) { otpDone = false; otpReopen = 0; }
      if (!auto) continue;
      otpReopen = 0;
      const a = await evj(SET('input[name="username"]', user));
      const b = await evj(SET('input[name="password"]', pass));
      const k = r.sso
        ? await evj(`(() => { const b=document.querySelector('#kc-login, button[type="submit"], input[type="submit"]'); if(!b) return {err:'no submit'}; b.click(); return {ok:1}; })()`)
        : await evj(`(() => { const u=document.querySelector('input[name="username"]'); const form=u.closest('form')||document; const b=[...form.querySelectorAll('button')].find(x=>/Masuk/i.test(x.textContent||'')) || [...form.querySelectorAll('button')].find(x=>/Masuk/i.test(x.textContent||'')); if(!b) return {err:'no Masuk'}; b.click(); return {ok:1}; })()`);
      console.log(`  kirim form (${r.sso ? 'sso' : 'asndigital'}):`, J({ user: a, pass: b, klik: k }));
      await sleep(3000);
      continue;
    }
    if (state === 'portal') {
      if (otpDone) {
        // OTP sudah lewat. Buka eKinerja sekali-dua kali untuk menyelesaikan sesi; jangan berputar terus.
        if (otpReopen < 2) {
          otpReopen++;
          console.log(`  OTP lewat — membuka eKinerja untuk menyelesaikan sesi (percobaan ${otpReopen}/2)...`);
          ab('open', `${BASE}/skp`);
          await sleep(6000);
          lastState = '';
          continue;
        }
        console.log('  Portal kembali tampil setelah OTP. Menunggu Anda menyelesaikan login di jendela browser...');
        continue;
      }
      // Portal ASN Digital: modal login ada di DOM tapi tersembunyi (kelas hidden) di balik splash.
      if (r.hasLoginForm) {
        const rev = await evj(`(() => { const fl=document.getElementById('form-login'); if(!fl) return {err:'no modal'}; fl.classList.remove('hidden'); fl.querySelectorAll('.hidden').forEach(e=>e.classList.remove('hidden')); const u=fl.querySelector('input[name=username]'), p=fl.querySelector('input[name=password]'); return { ok:1, uVis: !!(u&&u.offsetParent), pVis: !!(p&&p.offsetParent) }; })()`);
        if (rev && rev.ok && auto) {
          await evj(SET('#login-form input[name="username"]', user));
          await evj(SET('#login-form input[name="password"]', pass));
          console.log('  modal portal ditampilkan, kredensial diisi, klik Masuk');
          ab('click', '#btn-login');
        } else if (rev && rev.ok) {
          console.log('  modal portal ditampilkan — isi NIP/password manual lalu klik Masuk');
        }
      }
      else if (await evj(`(() => !!document.getElementById('start-btn'))()`)) { ab('click', '#start-btn'); }
      else { await evj(`(() => { const s=[...document.querySelectorAll('span,button,a')].filter(e=>e.offsetParent && /^Login$/i.test((e.textContent||'').trim())).map(e=>e.closest('.z-10.group')||e).find(Boolean); if(!s) return 0; s.click(); return 1; })()`); }
      await sleep(3500);
      continue;
    }
    if (state === 'wait' && /\/login/.test(r.url) && r.url.indexOf('kinerja.bkn.go.id') >= 0) {
      const k = await evj(`(() => { const a=[...document.querySelectorAll('a,button')].find(e=>e.offsetParent && /ASN Digital/i.test(e.textContent||'')); if(!a) return 0; a.click(); return 1; })()`);
      if (k) { console.log('  klik "ke ASN Digital" di halaman login eKinerja'); await sleep(3000); }
    }
  }
  console.log('Belum terdeteksi login. Cek jendela browser, lalu ulangi: node ekinerja.mjs doctor');
}

async function cmdPeriods(args) {
  const skpId = await resolveSkp(args);
  const periods = await getPeriods(skpId);
  if (args.json) { console.log(JSON.stringify({ skpId, periods }, null, 1)); return; }
  console.log('SKP:', skpId);
  if (!periods.length) { console.log('(belum ada periode penilaian)'); return; }
  for (const p of periods) console.log(`- ${p.name.padEnd(14)} ${p.id}   ${p.raw.replace(/\s+/g, ' ').slice(0, 110)}`);
}

async function cmdDump(args) {
  const skpId = await resolveSkp(args);
  let targets = [];
  if (args.period) targets = [args.period];
  else if (args.tw.length) targets = args.tw.map(normalizeTw);
  else die('Sebutkan periode: --tw 3 --tw 4 atau --period <periodId>');
  const periods = await getPeriods(skpId);
  const out = { fetchedAt: new Date().toISOString(), skpId, periods: [] };
  for (const t of targets) {
    const p = periods.find(x => x.id === t || x.key === t);
    if (!p) { console.error('periode tidak ditemukan:', t); continue; }
    console.log(`Mengambil ${p.name} (${p.id}) ...`);
    const d = await dumpPeriod(skpId, p);
    out.periods.push(d);
    console.log(`  rencana: ${d.rencana.length} RHK / ${d.rencana.reduce((a, r) => a + r.aksi.length, 0)} aksi | eviden: ${d.eviden.length} indikator`);
  }
  if (args.out) { fs.writeFileSync(args.out, JSON.stringify(out, null, 1)); console.log('tersimpan ke', args.out); }
  else console.log(JSON.stringify(out, null, 1));
}

function checkQuality(d) {
  const teks = [];
  d.rencana.forEach(r => r.aksi.forEach(a => teks.push({ jenis: 'rencana', teks: a })));
  d.eviden.forEach(e => teks.push({ jenis: 'realisasi', teks: e.real }));
  const pola = [
    ['spasi ganda', /\s{2,}/],
    ['entitas &amp;', /&amp;|&lt;|&gt;/],
    ['tanda tanya', /\?/],
    ['typo berrekomendasi', /berrekomendasi/i],
    ['singkatan mak/hr', /\bmak\b|\bhr\b/],
    ['Bimtek/Monev', /\bBimtek\b|\bMonev\b/],
    ['berdasarkan >1', /(berdasarkan.*){2,}/i],
    ['dan dan', /\bdan dan\b/i],
  ];
  const hasil = { total: teks.length, temuan: {}, targetPanjang: [], realPanjang: [], realKosong: 0, buktiKosong: 0 };
  for (const [nama, re] of pola) {
    const hit = teks.filter(x => re.test(x.teks));
    hasil.temuan[nama] = { n: hit.length, contoh: hit.slice(0, 3).map(h => `${h.jenis}: ${h.teks.slice(0, 70)}`) };
  }
  d.rencana.forEach(r => r.aksi.forEach(a => {
    const i = a.indexOf('Target : ');
    if (i >= 0) { const t = a.slice(i + 9); if (t.length > MAX_TARGET) hasil.targetPanjang.push(`RHK ${r.rhk}: (${t.length}) ${t}`); }
  }));
  d.eviden.forEach(e => {
    if (!e.real) hasil.realKosong++;
    else if (e.real.length > MAX_REALISASI) hasil.realPanjang.push(`(${e.real.length}) ${e.ind.slice(0, 40)}`);
    if (!e.bukti || /^Tambah$/.test(e.bukti)) hasil.buktiKosong++;
  });
  return hasil;
}

async function cmdCheck(args) {
  const skpId = await resolveSkp(args);
  const targets = args.period ? [args.period] : (args.tw.length ? args.tw : ['3']).map(normalizeTw);
  const periods = await getPeriods(skpId);
  for (const t of targets) {
    const p = periods.find(x => x.id === t || x.key === t);
    if (!p) { console.error('periode tidak ditemukan:', t); continue; }
    const d = await dumpPeriod(skpId, p);
    const q = checkQuality(d);
    console.log(`\n===== ${p.name} (${p.id}) =====`);
    console.log(`Rencana aksi: ${d.rencana.length} RHK / ${d.rencana.reduce((a, r) => a + r.aksi.length, 0)} aksi`);
    console.log(`Eviden: ${d.eviden.length} indikator | realisasi kosong: ${q.realKosong} | bukti dukung kosong: ${q.buktiKosong}`);
    console.log(`Target > ${MAX_TARGET} karakter: ${q.targetPanjang.length}${q.targetPanjang.length ? '\n  - ' + q.targetPanjang.join('\n  - ') : ''}`);
    console.log(`Realisasi > ${MAX_REALISASI} karakter: ${q.realPanjang.length}${q.realPanjang.length ? '\n  - ' + q.realPanjang.join('\n  - ') : ''}`);
    for (const [nama, v] of Object.entries(q.temuan)) console.log(`  ${nama}: ${v.n}${v.n ? ' -> ' + v.contoh.join(' | ') : ''}`);
    console.log('Total teks diperiksa:', q.total);
  }
}

async function cmdAddPeriod(args) {
  const skpId = await resolveSkp(args);
  const namaMap = { '1': 'Triwulan I', '2': 'Triwulan II', '3': 'Triwulan III', '4': 'Triwulan IV', 'final': 'Tahunan (FINAL)' };
  const target = args.period ? String(args.period) : (args.tw.length ? namaMap[normalizeTw(args.tw[0])] : '');
  if (!target) die('Wajib: --tw <1|2|3|4|final> atau --period <nama/ID periode>');

  const sebelum = await getPeriods(skpId);
  const norm = (s) => String(s || '').split(' ').filter(Boolean).join(' ').toLowerCase();
  const ada = sebelum.find(p => norm(p.name) === norm(target) || p.id === target || p.id.endsWith('-' + target));
  if (ada) { console.log(`Periode sudah ada: ${ada.name} (${ada.id})`); return; }

  await openPage(`${BASE}/skp/${skpId}/penilaian`, 6000);
  const klik = await evj(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/TAMBAH PERIODE PENILAIAN/i.test(x.innerText||'')); if(!b) return {err:'tombol Tambah Periode Penilaian tidak ada'}; b.click(); return {ok:1}; })()`);
  if (!klik || klik.err) die('Gagal membuka modal: ' + J(klik));
  await sleep(1500);

  const pilih = await evj(`(() => { const m=document.querySelector('.modal.show'); if(!m) return {err:'modal tidak muncul'}; const s=m.querySelector('select'); if(!s) return {err:'combobox periode tidak ada'}; const t=${J(target)}; const norm=v=>String(v||'').split(' ').filter(Boolean).join(' ').toLowerCase(); const o=[...s.options].find(x=>x.value===t || norm(x.textContent)===norm(t)); if(!o) return {err:'opsi tidak ditemukan', tersedia:[...s.options].map(x=>x.textContent.trim())}; const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; setter.call(s,o.value); s.dispatchEvent(new Event('change',{bubbles:true})); return {ok:1, nilai:o.value, teks:o.textContent.trim()}; })()`);
  if (!pilih || pilih.err) die('Gagal memilih periode: ' + J(pilih));
  console.log('Memilih:', pilih.teks, '(' + pilih.nilai + ')');
  if (args.dry) { console.log('[dry] tidak klik OK'); return; }

  const konfirmasi = await evj(`(() => { const m=document.querySelector('.modal.show'); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'tombol OK tidak ada'}; b.click(); return {ok:1}; })()`);
  if (!konfirmasi || konfirmasi.err) die('Gagal konfirmasi: ' + J(konfirmasi));
  let sesudah = [], baru = null;
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    sesudah = await getPeriods(skpId);
    baru = sesudah.find(p => norm(p.name) === norm(pilih.teks));
    if (baru) break;
  }
  if (!baru) die('Periode belum muncul setelah simpan; cek manual di halaman Penilaian.');
  console.log('Periode ditambahkan:', baru.name, '(' + baru.id + ')');
}

// ---------- sinkron data (Profil / Atasan) ----------
const READ_PROFIL = `(() => { ${WS_SETUP} const p=document.querySelector('#dataPribadi')||document.querySelector('.tab-pane.active'); if(!p) return {err:'pane profil tidak ada'}; const o={}; [...p.querySelectorAll('.form-group')].forEach(g=>{ const lab=g.querySelector('label'), val=g.querySelector('.form-control-static'); if(!lab||!val) return; const l=lab.innerText.replace(WSR,' ').trim().toUpperCase(); const v=val.innerText.replace(WSR,' ').trim(); if(l && !(l in o)) o[l]=v; }); return o; })()`;

const READ_SINKRO_MODAL = `(() => { ${WS_SETUP} const m=[...document.querySelectorAll('.modal.show')].find(x=>/Sinkro Profil SIASN/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return {err:'modal Sinkro Profil SIASN tidak muncul'}; const o={}; [...m.querySelectorAll('.form-group')].forEach(g=>{ const lab=g.querySelector('label'), val=g.querySelector('.form-control-static'); if(!lab||!val) return; const l=lab.innerText.replace(WSR,' ').trim().toUpperCase(); o[l]=val.innerText.replace(WSR,' ').trim(); }); return o; })()`;

const READ_ATASAN = `(() => { ${WS_SETUP} const th=[...document.querySelectorAll('th')].find(x=>/PEJABAT PENILAI KINERJA/i.test(x.innerText||'')); if(!th) return {err:'header PEJABAT PENILAI KINERJA tidak ada'}; const tbl=th.closest('table'); const o={}; [...tbl.querySelectorAll('tr')].forEach(tr=>{ const td=[...tr.querySelectorAll('td')]; if(td.length<6) return; const lab=td[4].innerText.replace(WSR,' ').trim().toUpperCase(); const val=td[5].innerText.replace(WSR,' ').trim(); if(lab && !(lab in o)) o[lab]=val; }); return o; })()`;

const READ_MUAT_MODAL = `(() => { ${WS_SETUP} const m=[...document.querySelectorAll('.modal.show')].find(x=>/Konfirmasi Muat Ulang/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return {err:'modal Konfirmasi Muat Ulang tidak muncul'}; const rows=[...m.querySelectorAll('table tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(td=>td.innerText.replace(WSR,' ').trim())); const btns=[...m.querySelectorAll('button')].map(b=>b.innerText.trim()); return { title:(m.querySelector('.modal-title')?.textContent||'').trim(), rows, btns }; })()`;

function modalPairs(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  return rows.slice(1).filter(r => r.length >= 3 && r[0]).map(r => ({ label: r[0], now: r[1], after: r[2] }));
}

async function closeMuatModal() {
  await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>/Konfirmasi Muat Ulang/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return 0; const b=[...m.querySelectorAll('button')].find(x=>/^Batal$/i.test(x.innerText.trim())); if(b){ b.click(); return 1; } const c=m.querySelector('[data-bs-dismiss]'); if(c){ c.click(); return 1; } return 0; })()`);
}

async function cmdSync(args) {
  const doProfil = args.profil === true || args.atasan !== true;
  const doAtasan = args.atasan === true || args.profil !== true;

  if (doProfil) {
    await openPage(`${BASE}/profil`, 6000);
    const before = await evj(READ_PROFIL);
    if (!before || before.err) die('Gagal membaca data profil: ' + J(before).slice(0, 200));
    const klik = await evj(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Sinkro SIASN/i.test(x.innerText||'')); if(!b) return {err:'tombol Sinkro SIASN tidak ada'}; b.click(); return {ok:1}; })()`);
    if (!klik || klik.err) die('Gagal klik Sinkro SIASN: ' + J(klik));
    let m = null;
    for (let i = 0; i < 40; i++) { await sleep(400); m = await evj(READ_SINKRO_MODAL); if (m && !m.err) break; }
    if (!m || m.err) die('Modal Sinkro Profil SIASN tidak terbuka: ' + J(m).slice(0, 200));
    console.log('\n=== SINKRON PROFIL (Sinkro SIASN) ===');
    console.log('Data dari SIASN:');
    Object.entries(m).forEach(([k, v]) => console.log(`  ${k}: ${v}`));
    console.log('Data eKinerja sebelum sinkro:');
    ['JENIS PEGAWAI', 'JABATAN / JENJANG', 'PANGKAT / GOLONGAN RUANG', 'TMT GOLONGAN', 'UNIT KERJA PNS', 'UNIT KERJA ATASAN'].forEach(k => {
      if (before[k] !== undefined) console.log(`  ${k}: ${before[k]}`);
    });
    if (args.dry) {
      await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>/Sinkro Profil SIASN/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return 0; const b=[...m.querySelectorAll('button')].find(x=>/^Close$/i.test(x.innerText.trim())); if(b){ b.click(); return 1; } return 0; })()`);
      console.log('[dry] modal ditutup tanpa sinkro.');
    } else {
      const ok = await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>/Sinkro Profil SIASN/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return {err:'modal tidak ada'}; const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'tombol OK tidak ada'}; b.click(); return {ok:1}; })()`);
      if (!ok || ok.err) die('Gagal klik OK sinkro: ' + J(ok));
      let closed = false;
      for (let i = 0; i < 180; i++) {
        await sleep(500);
        const s = await evj(`(() => ![...document.querySelectorAll('.modal.show')].some(x=>/Sinkro Profil SIASN/i.test(x.querySelector('.modal-title')?.textContent||'')))()`);
        if (s === true) { closed = true; break; }
      }
      if (!closed) console.log('  catatan: modal belum tertutup setelah 90 dtk (job sinkro mungkin masih berjalan).');
      await sleep(1500);
      await openPage(`${BASE}/profil`, 6000);
      const after = await evj(READ_PROFIL);
      if (!after || after.err) die('Gagal membaca ulang profil: ' + J(after).slice(0, 200));
      console.log('[profil] Sesudah sinkro:');
      const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => before[k] !== after[k]);
      if (!keys.length) console.log('  (tidak ada perubahan data profil)');
      keys.forEach(k => console.log(`  ${k}: ${J(before[k])} -> ${J(after[k])}`));
      console.log('HASIL: semua field profil terbaca kembali (' + Object.keys(after).length + ' field)');
    }
  }

  if (doAtasan) {
    const skpId = await resolveSkp(args);
    const url = `${BASE}/skp/${skpId}`;
    await openPage(url, 7000);
    const before = await evj(READ_ATASAN);
    if (!before || before.err) die('Gagal membaca data atasan: ' + J(before).slice(0, 200));
    const klik = await evj(`(() => { const th=[...document.querySelectorAll('th')].find(x=>/PEJABAT PENILAI KINERJA/i.test(x.innerText||'')); if(!th) return {err:'header PEJABAT PENILAI KINERJA tidak ada'}; const b=[...th.querySelectorAll('a,button')].find(x=>/Muat Ulang/i.test(x.innerText||'')); if(!b) return {err:'tombol Muat Ulang atasan tidak ada'}; b.click(); return {ok:1}; })()`);
    if (!klik || klik.err) die('Gagal klik Muat Ulang atasan: ' + J(klik));
    let m = null;
    for (let i = 0; i < 40; i++) { await sleep(400); m = await evj(READ_MUAT_MODAL); if (m && !m.err) break; }
    if (!m || m.err) die('Modal Konfirmasi Muat Ulang tidak terbuka: ' + J(m).slice(0, 200));
    const pairs = modalPairs(m.rows);
    console.log('\n=== MUAT ULANG ATASAN (' + m.title + ') ===');
    console.log('Data atasan saat ini di SKP:');
    Object.entries(before).forEach(([k, v]) => console.log(`  ${k}: ${v}`));
    if (pairs.length) {
      console.log('Perbandingan (Saat Ini -> Setelah Muat Ulang):');
      pairs.forEach(p => console.log(`  ${p.label}: ${p.now}  ->  ${p.after}`));
    }
    if (args.dry) {
      await closeMuatModal();
      console.log('[dry] batal tanpa muat ulang.');
    } else {
      const ok = await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>/Konfirmasi Muat Ulang/i.test(x.querySelector('.modal-title')?.textContent||'')); if(!m) return {err:'modal tidak ada'}; const b=[...m.querySelectorAll('button')].find(x=>/^Ya, Muat Ulang$/i.test(x.innerText.trim())); if(!b) return {err:'tombol Ya, Muat Ulang tidak ada'}; b.click(); return {ok:1}; })()`);
      if (!ok || ok.err) die('Gagal klik Ya, Muat Ulang: ' + J(ok));
      let closed = false;
      for (let i = 0; i < 60; i++) {
        await sleep(500);
        const s = await evj(`(() => ![...document.querySelectorAll('.modal.show')].some(x=>/Konfirmasi Muat Ulang/i.test(x.querySelector('.modal-title')?.textContent||'')))()`);
        if (s === true) { closed = true; break; }
      }
      await sleep(1500);
      await openPage(url, 6000);
      const after = await evj(READ_ATASAN);
      if (!after || after.err) die('Gagal membaca ulang data atasan: ' + J(after).slice(0, 200));
      console.log('[atasan] Sesudah muat ulang:');
      Object.entries(after).forEach(([k, v]) => console.log(`  ${k}: ${v}`));
      const map = { 'Nama': 'NAMA', 'NIP': 'NIP', 'Jabatan': 'JABATAN', 'Gol. Ruang': 'PANGKAT / GOL. RUANG', 'Unit Kerja': 'UNIT KERJA', 'ID Unit Kerja': 'UNIT KERJA' };
      let cocok = 0, beda = 0;
      pairs.forEach(p => {
        const key = map[p.label];
        if (!key) return;
        const exp = p.after.trim();
        const got = after[key] || '';
        const okv = got === exp || got.indexOf(exp) >= 0;
        if (okv) cocok++; else { beda++; console.log(`  BELUM COCOK ${p.label}: diharapkan ${J(exp)}, didapat ${J(got)}`); }
      });
      console.log(cocok || !pairs.length ? `HASIL: OK (${cocok} field cocok dengan 'Setelah Muat Ulang')` : 'HASIL: BELUM COCOK');
      if (cocok && beda) process.exit(1);
    }
  }
}

async function cmdEditRencana(args) {
  const skpId = await resolveSkp(args);
  const p = await resolvePeriod(skpId, args);
  const rhk = Number(args.rhk), aksi = Number(args.aksi);
  if (!rhk || !aksi) die('Wajib: --rhk <no 1-based> --aksi <no 1-based>');
  if (args.deskripsi === undefined && args.target === undefined) die('Wajib minimal satu: --deskripsi "..." atau --target "..."');
  const url = `${BASE}/skp/${skpId}/penilaian/${p.id}/rencana_aksi`;
  await openPage(url);

  const ROW_FILTER = `[...document.querySelectorAll('table tbody tr')].filter(tr=>{ const td=tr.querySelector('td[data-label="Rencana Aksi"]'); return td && [...td.querySelectorAll('button')].some(b=>/Tambah|Edit|Hapus/i.test(b.textContent)); })`;
  const readRow = `(() => { ${WS_SETUP} const rows=${ROW_FILTER}; const li=rows[${rhk - 1}]?.querySelectorAll('td[data-label="Rencana Aksi"] ol > li')[${aksi - 1}]; return li ? li.innerText.replace(WSR,' ').trim() : 'BARIS TIDAK ADA'; })()`;

  const before = await evj(readRow);
  if (isWedged(before) || before === 'BARIS TIDAK ADA') die('Baris tidak ditemukan: RHK ' + rhk + ' aksi ' + aksi + ' -> ' + J(before).slice(0, 200));
  console.log(`[${p.name}] RHK ${rhk} aksi ${aksi}: ${before.replace(/EditHapus$/, '')}`);

  const clicked = await evj(`(() => { const rows=${ROW_FILTER}; const li=rows[${rhk - 1}].querySelectorAll('td[data-label="Rencana Aksi"] ol > li')[${aksi - 1}]; const b=[...li.querySelectorAll('button')].find(x=>/Edit/i.test(x.textContent)); if(!b) return {err:'tombol Edit tidak ada'}; b.click(); return {ok:1}; })()`);
  if (clicked.err) die('Gagal klik Edit: ' + clicked.err);

  let m = null;
  for (let t = 0; t < 30; t++) {
    m = await evj(`(() => { const m=document.querySelector('.modal.show'); if(!m) return {st:'no-modal'}; const d=m.querySelector('input[name="deskripsi"]'), g=m.querySelector('input[name="target"]'); if(!d||!g) return {st:'no-inputs'}; return {st:'ok', d:d.value, g:g.value}; })()`);
    if (m && m.st === 'ok') break;
    await sleep(300);
  }
  if (!m || m.st !== 'ok') die('Modal Edit Rencana Aksi tidak muncul: ' + J(m));

  const newD = args.deskripsi !== undefined ? String(args.deskripsi) : m.d;
  const newG = args.target !== undefined ? String(args.target) : m.g;
  if (newD.length > 255) die(`Deskripsi ${newD.length} karakter > 255`);
  if (!newG.trim()) die('Target tidak boleh kosong');
  if (newG.length > MAX_TARGET) die(`Target ${newG.length} karakter > batas server ${MAX_TARGET}. Persingkat dulu (server menolak diam-diam bila > ${MAX_TARGET}).`);
  if (/[\r\n]/.test(newD + newG)) die('Teks tidak boleh mengandung baris baru');
  console.log('  lama  d:', J(m.d), '| g:', J(m.g));
  console.log('  baru  d:', J(newD), `| g:`, J(newG), `(${newG.length}/${MAX_TARGET})`);
  if (newD === m.d && newG === m.g) { console.log('  (tidak ada perubahan)'); await closeModal(); return; }

  if (args.dry) { console.log('  [dry-run] modal ditutup tanpa menyimpan.'); await closeModal(); return; }

  const filled = await evj(`(() => { const m=document.querySelector('.modal.show'); const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set(m.querySelector('input[name="deskripsi"]'), ${J(newD)}); set(m.querySelector('input[name="target"]'), ${J(newG)}); return {d:m.querySelector('input[name="deskripsi"]').value, g:m.querySelector('input[name="target"]').value}; })()`);
  if (!filled || filled.d !== newD || filled.g !== newG) die('Isi form tidak cocok: ' + J(filled));

  const ok = await evj(`(() => { const m=document.querySelector('.modal.show'); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'no OK'}; b.click(); return {ok:1}; })()`);
  if (ok.err) die('Gagal klik OK');
  await waitModalClosed();
  await sleep(700);

  const after = await readSafe(url, readRow);
  if (isWedged(after) || typeof after !== 'string') die('Gagal membaca ulang hasil: ' + J(after).slice(0, 200));
  const tampil = after.replace(/EditHapus$/, '').trim();
  console.log('  tersimpan:', J(tampil));
  const cocok = tampil.includes(newD) && tampil.includes(newG);
  console.log(cocok ? '  HASIL: OK' : '  HASIL: BELUM COCOK');
  if (!cocok) process.exit(1);
}

async function cmdAddRencana(args) {
  const skpId = await resolveSkp(args);
  const p = await resolvePeriod(skpId, args);
  const rhk = Number(args.rhk);
  if (!rhk) die('Wajib: --rhk <no RHK 1-based>');
  if (args.deskripsi === undefined) die('Wajib: --deskripsi "..."');
  if (args.target === undefined) die('Wajib: --target "..."');
  const d = String(args.deskripsi), g = String(args.target);
  if (!d.trim()) die('Deskripsi tidak boleh kosong');
  if (!g.trim()) die('Target tidak boleh kosong');
  if (d.length > 255) die(`Deskripsi ${d.length} karakter > 255`);
  if (g.length > MAX_TARGET) die(`Target ${g.length} karakter > batas server ${MAX_TARGET}. Persingkat dulu (server menolak diam-diam bila > ${MAX_TARGET}).`);
  if (/[\r\n]/.test(d + g)) die('Teks tidak boleh mengandung baris baru');

  const url = `${BASE}/skp/${skpId}/penilaian/${p.id}/rencana_aksi`;
  await openPage(url);
  const ROW_FILTER = `[...document.querySelectorAll('table tbody tr')].filter(tr=>{ const td=tr.querySelector('td[data-label="Rencana Aksi"]'); return td && [...td.querySelectorAll('button')].some(b=>/Tambah|Edit|Hapus/i.test(b.textContent)); })`;
  const readRhk = `(() => { ${WS_SETUP} const rows=${ROW_FILTER}; const td=rows[${rhk - 1}]?.querySelector('td[data-label="Rencana Aksi"]'); if(!td) return 'RHK TIDAK ADA'; return [...td.querySelectorAll('ol > li')].map(li=>li.innerText.replace(WSR,' ').replace(/ ?EditHapus$/,'').replace(/ ?Hapus$/,'').trim()); })()`;

  let before = null;
  for (let i = 0; i < 20; i++) {
    before = await evj(readRhk);
    if (Array.isArray(before)) break;
    await sleep(1000);
  }
  if (isWedged(before) || before === 'RHK TIDAK ADA' || !Array.isArray(before)) die('RHK ' + rhk + ' tidak ditemukan: ' + J(before).slice(0, 200));
  console.log(`[${p.name}] RHK ${rhk} | aksi sebelum: ${Array.isArray(before) ? before.length : '?'}`);
  if (Array.isArray(before) && before.some(t => t.includes(d) && t.includes(g))) { console.log('  aksi ini sudah ada, lewati.'); return; }
  console.log('  tambah d:', J(d), '| g:', J(g), `(${g.length}/${MAX_TARGET})`);

  const clicked = await evj(`(() => { const rows=${ROW_FILTER}; const td=rows[${rhk - 1}]?.querySelector('td[data-label="Rencana Aksi"]'); if(!td) return {err:'no td'}; const b=[...td.querySelectorAll('button')].find(x=>/Tambah/i.test(x.textContent)); if(!b) return {err:'tombol Tambah tidak ada'}; b.click(); return {ok:1}; })()`);
  if (clicked.err) die('Gagal klik Tambah: ' + clicked.err);

  let m = null;
  for (let t = 0; t < 30; t++) {
    m = await evj(`(() => { const all=[...document.querySelectorAll('.modal.show')]; const m=all.find(x=>x.querySelector('input[name="deskripsi"]') && x.querySelector('input[name="target"]')); if(!m) return {st:'no-modal'}; const dd=m.querySelector('input[name="deskripsi"]'), gg=m.querySelector('input[name="target"]'); return {st:'ok', title:(m.querySelector('.modal-title')?.textContent||'').trim(), d:dd.value, g:gg.value}; })()`);
    if (m && m.st === 'ok') break;
    await sleep(300);
  }
  if (!m || m.st !== 'ok') die('Modal Tambah Rencana Aksi tidak muncul: ' + J(m));
  if (args.dry) { console.log('  [dry-run] modal ditutup tanpa menyimpan.'); await closeModal(); return; }

  const filled = await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>x.querySelector('input[name="deskripsi"]') && x.querySelector('input[name="target"]')); const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set(m.querySelector('input[name="deskripsi"]'), ${J(d)}); set(m.querySelector('input[name="target"]'), ${J(g)}); return {d:m.querySelector('input[name="deskripsi"]').value, g:m.querySelector('input[name="target"]').value}; })()`);
  if (!filled || filled.d !== d || filled.g !== g) die('Isi form tidak cocok: ' + J(filled));

  const ok = await evj(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>x.querySelector('input[name="deskripsi"]') && x.querySelector('input[name="target"]')); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'no OK'}; b.click(); return {ok:1}; })()`);
  if (ok.err) die('Gagal klik OK: ' + ok.err);
  await waitModalClosed();
  await sleep(800);

  const after = await readSafe(url, readRhk);
  if (!Array.isArray(after)) die('Gagal membaca ulang: ' + J(after).slice(0, 200));
  console.log('  aksi sesudah:', after.length);
  after.forEach((t, i) => console.log(`    ${i + 1}. ${t}`));
  const cocok = after.some(t => t.includes(d) && t.includes(g));
  console.log(cocok ? '  HASIL: OK' : '  HASIL: BELUM COCOK');
  if (!cocok) process.exit(1);
}

async function cmdSetRealisasi(args) {
  const skpId = await resolveSkp(args);
  const p = await resolvePeriod(skpId, args);
  if (args.realisasi === undefined) die('Wajib: --realisasi "..."');
  const real = String(args.realisasi);
  if (!real.trim()) die('Realisasi tidak boleh kosong');
  if (real.length > MAX_REALISASI) die(`Realisasi ${real.length} karakter > batas server ${MAX_REALISASI}. Persingkat dulu.`);
  if (/[\r\n]/.test(real)) die('Realisasi tidak boleh mengandung baris baru');
  const url = `${BASE}/skp/${skpId}/penilaian/${p.id}/eviden`;
  const rows = await openEviden(url);
  if (!Array.isArray(rows)) die('Tabel eviden tidak terbaca: ' + J(rows).slice(0, 200));
  const { row, idx } = findRow(rows, args);
  console.log(`[${p.name}] baris ${idx} | ${row.ind}`);
  console.log('  bukti dukung:', J(row.bukti), '| realisasi lama:', J(row.real));

  const k = await evj(`(() => { const tr=document.querySelectorAll('table')[1].querySelectorAll('tbody tr')[${idx}]; const td=tr.querySelector('td[data-label="Realisasi"]'); const b=td?td.querySelector('button.btn-warning')||[...td.querySelectorAll('button')].find(x=>/Edit/i.test(x.textContent)):null; if(!b) return {err:'tombol Edit Realisasi tidak ada'}; b.click(); return {ok:1}; })()`);
  if (k.err) die('Gagal klik Edit Realisasi: ' + k.err);

  let m = null;
  for (let t = 0; t < 30; t++) {
    m = await evj(`(() => { const m=document.querySelector('.modal.show'); if(!m) return {st:'no-modal'}; const r=m.querySelector('input[name="realisasi"]'), s=m.querySelector('input[name="sumber_data"]'); if(!r||!s) return {st:'no-inputs', title:(m.querySelector('.modal-title')?.textContent||'').trim()}; return {st:'ok', r:r.value, s:s.value}; })()`);
    if (m && m.st === 'ok') break;
    await sleep(300);
  }
  if (!m || m.st !== 'ok') die('Modal Edit Realisasi tidak muncul: ' + J(m));

  const newR = real;
  const newS = args.sumber !== undefined ? String(args.sumber) : m.s;
  if (newS.length > 255) die(`Sumber Data ${newS.length} karakter > 255`);
  if (/[\r\n]/.test(newS)) die('Sumber Data tidak boleh mengandung baris baru');
  console.log('  sumber lama:', J(m.s));
  console.log('  sumber baru:', J(newS));
  if (newR === m.r && newS === m.s) { console.log('  (tidak ada perubahan)'); await closeModal(); return; }
  if (args.dry) { console.log('  [dry-run] modal ditutup tanpa menyimpan.'); await closeModal(); return; }

  const filled = await evj(`(() => { const m=document.querySelector('.modal.show'); const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set(m.querySelector('input[name="realisasi"]'), ${J(newR)}); set(m.querySelector('input[name="sumber_data"]'), ${J(newS)}); return {r:m.querySelector('input[name="realisasi"]').value, s:m.querySelector('input[name="sumber_data"]').value}; })()`);
  if (!filled || filled.r !== newR || filled.s !== newS) die('Isi form tidak cocok: ' + J(filled));

  const ok = await evj(`(() => { const m=document.querySelector('.modal.show'); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'no OK'}; b.click(); return {ok:1}; })()`);
  if (ok.err) die('Gagal klik OK');
  await waitModalClosed();
  await sleep(800);

  const after = await readSafe(url, READ_EVIDEN);
  if (!Array.isArray(after)) die('Gagal membaca ulang eviden: ' + J(after).slice(0, 200));
  const now = after.find(x => x.row === idx) || after[idx];
  console.log('  sesudah:', J(now ? now.real : null));
  const cocok = now && now.real === newR ? true : (now && now.real.includes(newR));
  console.log(cocok ? '  HASIL: OK' : '  HASIL: BELUM COCOK');
  if (!cocok) process.exit(1);
}

async function cmdAddEviden(args) {
  const skpId = await resolveSkp(args);
  const p = await resolvePeriod(skpId, args);
  const nama = args.nama !== undefined ? String(args.nama) : '';
  const link = args.link !== undefined ? String(args.link) : '';
  if (!nama.trim()) die('Wajib: --nama "Nama Bukti Dukung"');
  if (!link.trim()) die('Wajib: --link "https://..."');
  if (nama.length > 255) die(`Nama bukti ${nama.length} > 255`);
  if (link.length > 600) die(`Link ${link.length} > 600`);
  if (/[\r\n]/.test(nama + link)) die('Teks tidak boleh mengandung baris baru');
  if (!/^https?:\/\//i.test(link)) die('Link harus diawali http:// atau https://');
  const url = `${BASE}/skp/${skpId}/penilaian/${p.id}/eviden`;
  const rows = await openEviden(url);
  if (!Array.isArray(rows)) die('Tabel eviden tidak terbaca: ' + J(rows).slice(0, 200));
  const { row, idx } = findRow(rows, args);
  console.log(`[${p.name}] baris ${idx} | ${row.ind}`);
  console.log('  bukti dukung sekarang:', J(row.bukti));
  console.log('  tambah:', J(nama), '| link:', J(link));

  const k = await evj(`(() => { const tr=document.querySelectorAll('table')[1].querySelectorAll('tbody tr')[${idx}]; const td=tr.querySelector('td[data-label="Bukti Dukung"]'); const b=td?[...td.querySelectorAll('button')].find(x=>/Tambah/i.test(x.textContent))||td.querySelector('button'):null; if(!b) return {err:'tombol Tambah Bukti Dukung tidak ada'}; b.click(); return {ok:1}; })()`);
  if (k.err) die('Gagal klik Tambah Bukti Dukung: ' + k.err);
  await sleep(1000);

  let m = null;
  for (let t = 0; t < 25; t++) {
    m = await evj(`(() => { const all=[...document.querySelectorAll('.modal.show')]; const m=all.find(x=>x.querySelector('input[name="eviden"]')) || all[all.length-1]; if(!m) return {st:'no-modal'}; const ev=m.querySelector('input[name="eviden"]'), lk=m.querySelector('input[name="bukti_eviden"]'); const sel=m.querySelector('select'); if(!ev||!lk) return {st:'no-inputs', title:(m.querySelector('.modal-title')?.textContent||'').trim()}; return {st:'ok', title:(m.querySelector('.modal-title')?.textContent||'').trim(), ev:ev.value, lk:lk.value, hasSaran: !!sel}; })()`);
    if (m && m.st === 'ok') break;
    await sleep(300);
  }
  if (!m || m.st !== 'ok') die('Modal Tambah Bukti Dukung tidak muncul: ' + J(m));
  console.log('  modal:', m.title || '(tanpa judul)', '| isi lama ev:', J(m.ev), 'lk:', J(m.lk));

  if (args['periode-lain']) {
    const sel = await evj(`(() => { const m=document.querySelector('.modal.show'); const s=m.querySelector('select'); if(!s) return {err:'tidak ada combobox saran periode lain'}; const v=${J(String(args['periode-lain']))}; const o=[...s.options].find(x=>x.value===v); if(!o) return {err:'opsi tidak ada', opts:[...s.options].map(x=>({v:x.value,t:x.textContent.trim()}))}; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,v); s.dispatchEvent(new Event('change',{bubbles:true})); return {ok:1, teks:o.textContent.trim()}; })()`);
    console.log('  saran periode lain:', J(sel));
    await sleep(1500);
    const saran = await evj(`(() => { ${WS_SETUP} const m=document.querySelector('.modal.show'); return [...m.querySelectorAll('button, [role=button], .saran-periode-item, li')].map(x=>(x.innerText||'').replace(WSR,' ').trim()).filter(Boolean).slice(0, 12); })()`);
    console.log('  elemen saran (bila ada, klik manual/lewati):', J(saran));
  }

  if (args.dry) { console.log('  [dry-run] modal ditutup tanpa menyimpan.'); await closeModal(); return; }

  const filled = await evj(`(() => { const m=document.querySelector('.modal.show'); const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set(m.querySelector('input[name="eviden"]'), ${J(nama)}); set(m.querySelector('input[name="bukti_eviden"]'), ${J(link)}); return {ev:m.querySelector('input[name="eviden"]').value, lk:m.querySelector('input[name="bukti_eviden"]').value}; })()`);
  if (!filled || filled.ev !== nama || filled.lk !== link) die('Isi form tidak cocok: ' + J(filled));

  const ok = await evj(`(() => { const m=document.querySelector('.modal.show'); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'no OK'}; b.click(); return {ok:1}; })()`);
  if (ok.err) die('Gagal klik OK');
  await waitModalClosed();
  await sleep(800);

  const after = await readSafe(url, READ_EVIDEN);
  if (!Array.isArray(after)) die('Gagal membaca ulang eviden: ' + J(after).slice(0, 200));
  const now = after.find(x => x.row === idx) || after[idx];
  console.log('  bukti sesudah:', J(now ? now.bukti : null).slice(0, 400));
  const cocok = !!now && now.bukti.includes(nama);
  console.log(cocok ? '  HASIL: OK' : '  HASIL: BELUM COCOK');
  if (!cocok) process.exit(1);
}

// ---------- util aksi ----------
function findRow(rows, args) {
  if (args.row !== undefined) {
    const idx = Number(args.row);
    const row = rows.find(x => x.row === idx);
    if (!row) die(`Baris indeks ${idx} tidak ada. Baris tersedia: ${rows.map(x => x.row).join(', ')}`);
    return { row, idx };
  }
  if (!args.indikator) die('Wajib: --indikator "<potongan teks indikator>" atau --row <indeks>');
  const q = String(args.indikator).toLowerCase();
  const hit = rows.filter(x => x.ind.toLowerCase().includes(q));
  if (!hit.length) die('Indikator tidak ditemukan: ' + args.indikator + '\nTersedia:\n' + rows.map(x => `  [${x.row}] ${x.ind}`).join('\n'));
  if (hit.length > 1) die('Indikator cocok lebih dari satu, persempit atau pakai --row:\n' + hit.map(x => `  [${x.row}] ${x.ind}`).join('\n'));
  return { row: hit[0], idx: hit[0].row };
}

async function closeModal() {
  await evj(`(() => { document.querySelectorAll('.modal.show').forEach(m => { const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='Close') || m.querySelector('button[aria-label="Close"], .btn-close'); if(b) b.click(); }); return 1; })()`);
  await sleep(700);
  const still = await evj(`(() => document.querySelectorAll('.modal.show').length)()`);
  if (still) { await evj(`(() => { document.querySelectorAll('.modal.show').forEach(m => { m.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); }); return 1; })()`); await sleep(400); }
}

async function waitModalClosed() {
  for (let t = 0; t < 35; t++) {
    const v = await evj(`(() => !document.querySelector('.modal.show'))()`);
    if (v === true) return true;
    if (!isWedged(v)) await sleep(300);
    else await sleep(1000); // page_wedged sesaat setelah simpan sering pulih sendiri
  }
  return false;
}

const HELP = `eKinerja CLI — baca/isi/verifikasi Penilaian SKP (agent-browser)

Pemakaian:
  node ekinerja.mjs <perintah> [opsi]

Perintah:
  doctor                 cek Node, agent-browser, dan status login
  login                  buka jendela headed untuk login SSO manual (sekali)
  periods                daftar SKP & periode penilaian
  add-period             tambah periode penilaian yang belum ada (--tw 4)
  sync                   sinkro data profil ke SIASN (--profil) & muat ulang data atasan (--atasan)
  dump                   tarik Rencana Aksi + Eviden ke JSON
  check                  periksa mutu teks & field kosong
  edit-rencana           ubah satu Rencana Aksi (--rhk --aksi [--deskripsi] [--target])
  add-rencana            tambah Rencana Aksi pada RHK (--rhk --deskripsi --target)
  set-realisasi          isi Realisasi & Sumber Data (--indikator|--row --realisasi [--sumber])
  add-eviden             tambah Bukti Dukung (--indikator|--row --nama --link [--periode-lain])

Opsi umum:
  --skp <id>             paksa SKP ID (default: deteksi dari /skp)
  --tw <1|2|3|4|final>   pilih periode triwulanan/final (bisa diulang untuk dump/check)
  --period <periodId>    pilih periode langsung dengan ID
  --row <no>             baris eviden 1-based (sesuai kolom "row" pada dump)
  --dry                  tampilkan perubahan tanpa klik OK (untuk edit-rencana/set-realisasi/add-eviden)
  --json                 keluaran JSON (periods)
  --profil / --atasan    pilih bagian sinkron untuk perintah sync (tanpa keduanya = keduanya)

Env: EKINERJA_SESSION, EKINERJA_SKP, EKINERJA_AB, EKINERJA_STATE, EKINERJA_BASE, EKINERJA_HEADED=1

Contoh:
  node ekinerja.mjs periods
  node ekinerja.mjs add-period --tw 4
  node ekinerja.mjs sync --dry
  node ekinerja.mjs dump --tw 3 --tw 4 --out audit.json
  node ekinerja.mjs check --tw 3 --tw 4
  node ekinerja.mjs edit-rencana --tw 3 --rhk 2 --aksi 2 --deskripsi "Penyusunan dan Pemutakhiran DIP serta DIKE"
  node ekinerja.mjs set-realisasi --tw 3 --indikator "Indeks SPBE" --realisasi "Indeks SPBE 1,72, melampaui target 1,7"
  node ekinerja.mjs add-eviden --tw 3 --indikator "Indeks SPBE" --nama "Laporan Evaluasi SPBE" --link "https://drive.google.com/..."
  node fill-batch.mjs --data "data-akun/<nama>/isi.json"   (pengisian batch idempoten, lihat SKILL.md)

Batas server: Target Rencana Aksi <= ${MAX_TARGET} karakter; Realisasi <= ${MAX_REALISASI} karakter.
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h && args._[0] === undefined) { console.log(HELP); return; }
  const cmd = args._[0];
  switch (cmd) {
    case undefined: console.log(HELP); return;
    case 'doctor': await cmdDoctor(args); return;
    case 'login': await cmdLogin(args); return;
    case 'periods': await cmdPeriods(args); return;
    case 'add-period': await cmdAddPeriod(args); return;
    case 'sync': await cmdSync(args); return;
    case 'dump': await cmdDump(args); return;
    case 'check': await cmdCheck(args); return;
    case 'edit-rencana': await cmdEditRencana(args); return;
    case 'add-rencana': await cmdAddRencana(args); return;
    case 'set-realisasi': await cmdSetRealisasi(args); return;
    case 'add-eviden': await cmdAddEviden(args); return;
    case 'help': console.log(HELP); return;
    default: die('Perintah tidak dikenal: ' + cmd + '\n\n' + HELP);
  }
}

main().catch(e => { console.error('GAGAL:', e && e.message || e); process.exit(1); });
