#!/usr/bin/env node
// Pengisian batch Rencana Aksi + Bukti Dukung + Realisasi/Sumber Data.
// Jalankan: node scripts/fill-batch.mjs --data "path/ke/data.json"
// File data (disimpan di luar paket skill, mengandung data user):
// {
//   "skpId": "<32 hex>",
//   "linkBukti": "https://drive.google.com/...",   // opsional, dipakai semua baris bila ada
//   "periode": {
//     "3": {
//       "periodId": "<periodId>",
//       "rencana": { "1": [{"deskripsi":"...","target":"..."}], "2": [...], "3": [...] },
//       "realisasi": [
//         {"row":1, "realisasi":"...", "sumber":"...", "buktiNama":"...", "linkBukti":"..."}
//       ]
//     }
//   }
// }
// Catatan: `row` = kolom `row` pada `dump` (1-based, sesuai indeks tr pada tabel[1]).
// Aman diulang (idempoten): yang sudah cocok dilewati; tiap operasi diretry bila page_wedged.
import fs from 'node:fs';
import { ab, evj, sleep } from './ab.mjs';

const J = JSON.stringify;
const WS_SETUP = "const CH=String.fromCharCode, WSR=new RegExp('['+CH(9)+CH(10)+CH(13)+CH(32)+']+','g');";
const ROW_FILTER = `[...document.querySelectorAll('table tbody tr')].filter(tr=>{ const td=tr.querySelector('td[data-label="Rencana Aksi"]'); return td && [...td.querySelectorAll('button')].some(b=>/Tambah|Edit|Hapus/i.test(b.textContent)); })`;
const READ_EVIDEN = `(() => { ${WS_SETUP} const t=document.querySelectorAll('table')[1]; if(!t) return []; return [...t.querySelectorAll('tbody tr')].map((tr,i)=>{ const ind=tr.querySelector('td[data-label="Indikator Kinerja Individu"]'); if(!ind) return null; const g=l=>{ const td=tr.querySelector('td[data-label="'+l+'"]'); return td?td.innerText.replace(WSR,' ').trim():''; }; return { row:i, ind:ind.innerText.replace(WSR,' ').trim(), bukti:g('Bukti Dukung'), real:g('Realisasi') }; }).filter(Boolean); })()`;

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--data') a.data = argv[++i];
  return a;
}
const args = parseArgs(process.argv.slice(2));
if (!args.data || !fs.existsSync(args.data)) {
  console.error('Wajib: --data <file.json> (file data user, di luar paket skill)');
  process.exit(1);
}
const D = JSON.parse(fs.readFileSync(args.data, 'utf8'));
if (!/^[0-9a-f]{32}$/i.test(String(D.skpId || ''))) { console.error('skpId tidak valid'); process.exit(1); }
const SKP = D.skpId;
const BASE = (process.env.EKINERJA_BASE || 'https://kinerja.bkn.go.id').replace(/\/+$/, '');
const MAX_TARGET = 45, MAX_REALISASI = 60;

const isWedged = (v) => !v || (typeof v === 'string' && /^ERR:|page_wedged|stopped responding/.test(v)) || (v && (v.__raw || '').indexOf('page_wedged') >= 0) || (v && v.__err);
async function safeEv(js) {
  for (let i = 0; i < 4; i++) {
    const v = await evj(js);
    if (!isWedged(v)) return v;
    await sleep(2500);
  }
  throw new Error('PAGE_WEDGED');
}
async function openStable(url) {
  for (let a = 0; a < 3; a++) {
    ab('open', url);
    const end = Date.now() + 45000;
    while (Date.now() < end) {
      await sleep(1200);
      const r = await evj(`(() => { const t=(document.body?document.body.innerText:'')||''; return {url:location.href, hi:t.indexOf('Hi,')>=0, login:location.pathname.indexOf('/login')>=0, portal:location.hostname.indexOf('asndigital')>=0 || location.hostname.indexOf('sso')===0}; })()`);
      if (isWedged(r)) break;
      if (r && r.hi && !r.login && !r.portal) return;
    }
    ab('open', `${BASE}/skp`);
    await sleep(6000);
  }
  throw new Error('Gagal memuat stabil: ' + url);
}
async function closeStuckModal() {
  try { await safeEv(`(() => { document.querySelectorAll('.modal.show').forEach(m => { const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='Close'); if(b) b.click(); }); return 1; })()`); } catch {}
  await sleep(500);
}
async function waitModalClosed() {
  for (let t = 0; t < 35; t++) {
    const v = await safeEv(`(() => !document.querySelector('.modal.show'))()`);
    if (v === true) return true;
    await sleep(400);
  }
  return false;
}
async function waitModal(selector) {
  for (let t = 0; t < 35; t++) {
    const v = await safeEv(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>${selector}); return m ? {ok:1, title:(m.querySelector('.modal-title')?.textContent||'').trim()} : null; })()`);
    if (v && v.ok) return v;
    await sleep(300);
  }
  return null;
}
async function fillAndOk(desc, fields) {
  for (const [name, val] of Object.entries(fields)) {
    if (typeof val !== 'string' || !val.trim()) throw new Error(`Field ${name} kosong`);
    if (/\r|\n/.test(val)) throw new Error(`Field ${name} mengandung baris baru`);
  }
  const sets = Object.entries(fields).map(([name, val]) => `set(m.querySelector('input[name=${name}]'), ${J(val)});`).join(' ');
  await safeEv(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>${desc}); const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));}; ${sets} return 1; })()`);
  const check = await safeEv(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>${desc}); return ${J(Object.entries(fields))}.map(p=>{ const el=m.querySelector('input[name='+p[0]+']'); return !!(el && el.value===p[1]); }); })()`);
  if (!Array.isArray(check) || check.some(x => !x)) throw new Error('Isi form tidak cocok: ' + J(check));
  const ok = await safeEv(`(() => { const m=[...document.querySelectorAll('.modal.show')].find(x=>${desc}); const b=[...m.querySelectorAll('button')].find(x=>x.textContent.trim()==='OK'); if(!b) return {err:'no OK'}; b.click(); return {ok:1}; })()`);
  if (!ok || ok.err) throw new Error('Gagal klik OK: ' + J(ok));
  if (!(await waitModalClosed())) { await closeStuckModal(); throw new Error('Modal tidak tertutup setelah OK'); }
  await sleep(1500); // jeda antar simpan mengurangi risiko page_wedged
}
async function withRetry(fn, url, label, tries = 3) {
  let err;
  for (let i = 1; i <= tries; i++) {
    try { return await fn(); }
    catch (e) {
      err = e;
      console.log(`  [retry ${i}/${tries}] ${label}: ${e.message}`);
      if (i === tries) break;
      await closeStuckModal();
      try { await openStable(url); } catch (e2) { console.log('  [retry] openStable gagal: ' + e2.message); }
      await sleep(1500);
    }
  }
  throw err;
}

const log = [];
async function addRencana(rhkNo, deskripsi, target) {
  if (deskripsi.length > 255) throw new Error('Deskripsi > 255');
  if (target.length > MAX_TARGET) throw new Error(`Target ${target.length} > ${MAX_TARGET}`);
  const read = `(() => { ${WS_SETUP} const rows=${ROW_FILTER}; const td=rows[${rhkNo - 1}]?.querySelector('td[data-label="Rencana Aksi"]'); if(!td) return null; return [...td.querySelectorAll('ol > li')].map(li=>li.innerText.replace(WSR,' ').trim()); })()`;
  let cur = null;
  for (let i = 0; i < 15; i++) { cur = await safeEv(read); if (Array.isArray(cur)) break; await sleep(800); }
  if (!Array.isArray(cur)) throw new Error(`RHK ${rhkNo} tidak terbaca`);
  if (cur.some(t => t.includes(deskripsi) && t.includes(target))) { log.push(`RHK${rhkNo} SKIP: ${deskripsi}`); return; }
  const clicked = await safeEv(`(() => { const rows=${ROW_FILTER}; const td=rows[${rhkNo - 1}]?.querySelector('td[data-label="Rencana Aksi"]'); const b=td&&[...td.querySelectorAll('button')].find(x=>/Tambah/i.test(x.textContent)); if(!b) return {err:'no Tambah'}; b.click(); return {ok:1}; })()`);
  if (!clicked || clicked.err) throw new Error(`RHK${rhkNo} klik Tambah gagal: ${J(clicked)}`);
  const desc = `x=>x.querySelector('input[name="deskripsi"]') && x.querySelector('input[name="target"]')`;
  if (!(await waitModal(desc))) throw new Error(`RHK${rhkNo} modal tidak muncul`);
  await fillAndOk(desc, { deskripsi, target });
  let after = [];
  for (let i = 0; i < 12; i++) { after = await safeEv(read); if (Array.isArray(after) && after.some(t => t.includes(deskripsi) && t.includes(target))) break; await sleep(700); }
  const ok = Array.isArray(after) && after.some(t => t.includes(deskripsi) && t.includes(target));
  log.push(`RHK${rhkNo} ${ok ? 'OK' : 'BELUM COCOK'} | ${deskripsi} | ${target}`);
  if (!ok) throw new Error(`Verifikasi gagal Rencana Aksi RHK${rhkNo}`);
}
async function addBukti(rowIdx, nama, link) {
  if (nama.length > 255 || link.length > 600 || !/^https?:\/\//i.test(link)) throw new Error('Nama/link bukti tidak valid');
  const read = `(() => { ${WS_SETUP} const tr=document.querySelectorAll('table')[1]?.querySelectorAll('tbody tr')[${rowIdx}]; const td=tr?.querySelector('td[data-label="Bukti Dukung"]'); return td ? td.innerText.replace(WSR,' ').trim() : null; })()`;
  let cur = await safeEv(read);
  if (cur && cur.includes(nama)) { log.push(`row${rowIdx} BUKTI SKIP`); return; }
  const clicked = await safeEv(`(() => { const tr=document.querySelectorAll('table')[1]?.querySelectorAll('tbody tr')[${rowIdx}]; const td=tr?.querySelector('td[data-label="Bukti Dukung"]'); const b=td&&([...td.querySelectorAll('button')].find(x=>/Tambah/i.test(x.textContent))||td.querySelector('button')); if(!b) return {err:'no Tambah Bukti'}; b.click(); return {ok:1}; })()`);
  if (!clicked || clicked.err) throw new Error(`row${rowIdx} klik Tambah Bukti gagal: ${J(clicked)}`);
  const desc = `x=>x.querySelector('input[name="eviden"]') && x.querySelector('input[name="bukti_eviden"]')`;
  if (!(await waitModal(desc))) throw new Error(`row${rowIdx} modal Bukti tidak muncul`);
  await fillAndOk(desc, { eviden: nama, bukti_eviden: link });
  let after = '';
  for (let i = 0; i < 12; i++) { after = await safeEv(read); if (after && after.includes(nama)) break; await sleep(700); }
  const ok = after && after.includes(nama);
  log.push(`row${rowIdx} BUKTI ${ok ? 'OK' : 'BELUM COCOK'} | ${nama}`);
  if (!ok) throw new Error(`Verifikasi gagal Bukti row${rowIdx}`);
}
async function setRealisasi(rowIdx, realisasi, sumber) {
  if (realisasi.length > MAX_REALISASI) throw new Error(`Realisasi ${realisasi.length} > ${MAX_REALISASI}`);
  if (sumber.length > 255) throw new Error('Sumber Data > 255');
  const read = `(() => { ${WS_SETUP} const tr=document.querySelectorAll('table')[1]?.querySelectorAll('tbody tr')[${rowIdx}]; const td=tr?.querySelector('td[data-label="Realisasi"]'); return td ? td.innerText.replace(WSR,' ').trim() : null; })()`;
  let cur = await safeEv(read);
  if (cur && cur.includes(realisasi)) { log.push(`row${rowIdx} REALISASI SKIP`); return; }
  const clicked = await safeEv(`(() => { const tr=document.querySelectorAll('table')[1]?.querySelectorAll('tbody tr')[${rowIdx}]; const td=tr?.querySelector('td[data-label="Realisasi"]'); const b=td&&(td.querySelector('button.btn-warning')||[...td.querySelectorAll('button')].find(x=>/Edit/i.test(x.textContent))); if(!b) return {err:'no Edit Realisasi'}; b.click(); return {ok:1}; })()`);
  if (!clicked || clicked.err) throw new Error(`row${rowIdx} klik Edit Realisasi gagal: ${J(clicked)}`);
  const desc = `x=>x.querySelector('input[name="realisasi"]') && x.querySelector('input[name="sumber_data"]')`;
  if (!(await waitModal(desc))) throw new Error(`row${rowIdx} modal Realisasi tidak muncul`);
  await fillAndOk(desc, { realisasi, sumber_data: sumber });
  let after = '';
  for (let i = 0; i < 12; i++) { after = await safeEv(read); if (after && after.includes(realisasi)) break; await sleep(700); }
  const ok = after && after.includes(realisasi);
  log.push(`row${rowIdx} REALISASI ${ok ? 'OK' : 'BELUM COCOK'} | ${realisasi}`);
  if (!ok) throw new Error(`Verifikasi gagal Realisasi row${rowIdx}`);
}

try {
  for (const [tw, P] of Object.entries(D.periode || {})) {
    if (!P.periodId) throw new Error(`Periode ${tw} tanpa periodId`);
    const label = tw === '3' ? 'Triwulan III' : tw === '4' ? 'Triwulan IV' : `Periode ${tw}`;
    console.log(`\n===== ${label} (${P.periodId}) =====`);
    const base = `${BASE}/skp/${SKP}/penilaian/${P.periodId}`;

    if (P.rencana) {
      console.log('-- Rencana Aksi --');
      const urlRencana = `${base}/rencana_aksi`;
      await openStable(urlRencana);
      for (const [rhk, arr] of Object.entries(P.rencana)) {
        for (const a of arr) await withRetry(() => addRencana(Number(rhk), a.deskripsi, a.target), urlRencana, `RHK${rhk} ${String(a.deskripsi).slice(0, 40)}`);
      }
    }

    if (P.realisasi) {
      console.log('-- Bukti Dukung & Realisasi --');
      const urlEviden = `${base}/eviden`;
      await openStable(urlEviden);
      let rows = [];
      for (let i = 0; i < 15; i++) { rows = await safeEv(READ_EVIDEN); if (Array.isArray(rows) && rows.length) break; await sleep(1000); }
      const indByRow = Object.fromEntries((Array.isArray(rows) ? rows : []).map(r => [r.row, r.ind]));
      for (const item of P.realisasi) {
        const link = item.linkBukti || D.linkBukti;
        const nama = item.buktiNama || `Bukti Kinerja - ${indByRow[item.row] || ('Indikator ' + item.row)} (${label} 2026)`;
        if (link) await withRetry(() => addBukti(item.row, nama, link), urlEviden, `Bukti row${item.row}`);
        if (item.realisasi) await withRetry(() => setRealisasi(item.row, item.realisasi, item.sumber || ''), urlEviden, `Realisasi row${item.row}`);
      }
    }
  }
  console.log('\n=== RINGKASAN ===\n' + log.join('\n'));
  console.log('\nSELESAI: ' + log.length + ' operasi');
} catch (e) {
  console.error('\nGAGAL:', e.message);
  console.error('--- log sejauh ini ---\n' + log.join('\n'));
  process.exit(1);
}
