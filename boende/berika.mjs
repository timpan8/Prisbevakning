// Berikar bostäderna med det som kräver långsamma hämtningar – restid med SL och annonstext från mäklarens sida – i en
// egen process, utanför sammanslagningen. Resultaten sparas löpande i två cacher i Automation\state, så att ett avbrott
// bara tappar det som pågick och merge.mjs (som bara läser cacharna) blir klar på några sekunder:
//   boende-sl-cache.json    restid per läge, avrundat till 3 decimaler (≈ 100 m): grannhus och samma bostad på Hemnet och
//                           Booli frågar SL en gång. Tunnelbaneavståndet räknas ändå exakt per bostad. Nollställs när mål,
//                           ankomsttid eller restidskrav ändras i inställningarna.
//   boende-text-cache.json  annonstext per mäklar-URL, även misslyckade försök (de provas inte om; en sajt som hänger
//                           sparas inte och provas igen nästa gång)
// SL och annonstexterna hämtas samtidigt (de är olika sajter; den snälla hämtningen håller takten per sajt). När något
// nytt hämtats läggs en tom inbox/boende-berika-*.json, så att inkorgsjobbet kör merge.mjs (lägger in, bedömer, publicerar).
//
//   PRIS_KOD=... node boende/berika.mjs [--sl=N] [--text=N] [--no-sl] [--no-text] [--ingen-inkorg]
//   merge.mjs startar den själv i bakgrunden när något saknas; högst en körs åt gången (lås: state\boende-berika.lock).
import { readFileSync } from 'node:fs';
import { writeFile, rename, open, unlink, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { restid, narmasteTbana, meter } from './sl.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(DIR, '..');
const HOME = (process.env.AUTOMATION_HOME || 'C:/Users/TimLi/Dev/Automation').replace(/\\/g, '/');
const STATE = path.join(HOME, 'state');
export const SLFIL = path.join(STATE, 'boende-sl-cache.json'), TEXTFIL = path.join(STATE, 'boende-text-cache.json');
const LAS = path.join(STATE, 'boende-berika.lock');
const sov = ms => new Promise(r => setTimeout(r, ms));
const idag = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

const lasJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
// Skriv till en tillfällig fil och byt namn, så att merge.mjs aldrig läser en halvskriven cache
async function skrivJson(f, d) {
  const tmp = `${f}.${process.pid}.tmp`; await writeFile(tmp, JSON.stringify(d));
  for (let i = 0; ; i++) try { await rename(tmp, f); return; } catch (e) { if (i >= 5) throw e; await sov(300 * (i + 1)); }
}

export const cell = (lat, lon) => `${(+lat).toFixed(3)},${(+lon).toFixed(3)}`;
const slNyckel = inst => [inst.mal?.id, inst.centrum?.id, inst.ankomst || '08:30', inst.maxMinuter || 40].join('|');
export function lasSlCache(inst) { const c = lasJson(SLFIL); return c?.nyckel === slNyckel(inst) ? c : { nyckel: slNyckel(inst), celler: {} }; }
export function lasTextCache() { return lasJson(TEXTFIL) || { urler: {} }; }
// Bara SL:s del av restiden sparas per läge; tunnelbanan räknas per bostad
const slDel = r => Object.fromEntries(['solnaStrand', 'centrum', 'byten', 'linjer', 'hamtad'].filter(k => r[k] !== undefined).map(k => [k, r[k]]));

// Booli saknar annonstext: den hämtas från mäklarens egen annons (maklarUrl från Booli-sidan). Fastighetsbyrån förbjuder
// automatisk hämtning (robots.txt) – de länkarna hoppas över.
export const textUrl = a => a.kalla === 'booli' ? a.maklarUrl : a.kalla === 'maklarhuset' ? a.url : null;
const textKand = a => textUrl(a) && !/fastighetsbyran\.com/.test(textUrl(a)) && !a.beskrivning && !a.textForsok && a.kategori !== 'ovriga';

// För merge.mjs: lägg in det som finns i cacharna. Returnerar antal och rådata för texterna (till sparaRa).
export function tillampa(db, inst) {
  const sl = lasSlCache(inst), tx = lasTextCache(), ra = [];
  let restider = 0, texter = 0;
  for (const a of Object.values(db.annonser)) {
    if (!a.restid && a.lat != null) {
      const r = sl.celler[cell(a.lat, a.lon)];
      if (r) { const tb = narmasteTbana(a.lat, a.lon); a.restid = { ...r, tbanaNamn: tb?.namn, tbanaMeter: tb?.meter, pos: `${a.lat},${a.lon}` }; restider++; }
    }
    const u = textUrl(a), t = u && !a.beskrivning && !a.textForsok ? tx.urler[u] : null;
    if (!t) continue;
    if (t.fel || !t.beskrivning) { a.textForsok = t.datum; continue; }
    a.beskrivning = t.beskrivning; a.textKalla = new URL(t.slutUrl || u).host.replace(/^www\./, ''); a.textForsok = t.datum; texter++;
    ra.push({ kalla: a.kalla, kod: a.kod, maklarText: t });
    for (const f of ['balkong', 'uteplats', 'takterrass', 'vattenutsikt', 'hiss']) if (t[f] && a[f] == null) a[f] = true;
    for (const f of ['vaning', 'avgift', 'byggar', 'brf', 'energiklass']) if (t[f] != null && a[f] == null) a[f] = ['avgift', 'byggar'].includes(f) ? +t[f] : t[f];
  }
  return { restider, texter, ra };
}
// Vad som fortfarande saknas (efter bedömningen, så att kategorin finns)
export function saknas(db, inst) {
  const sl = lasSlCache(inst), tx = lasTextCache(), A = Object.values(db.annonser);
  return {
    sl: new Set(A.filter(a => !a.restid && a.lat != null && !sl.celler[cell(a.lat, a.lon)]).map(a => cell(a.lat, a.lon))).size,
    text: A.filter(a => textKand(a) && !tx.urler[textUrl(a)]).length,
  };
}
// Startar berika i bakgrunden (merge.mjs väntar inte); låset ser till att bara en körs
export function startaBerika(args = []) {
  spawn(process.execPath, [path.join(DIR, 'berika.mjs'), ...args], { cwd: ROOT, env: process.env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

async function taLas() {
  await mkdir(STATE, { recursive: true });
  for (let i = 0; i < 2; i++) {
    try { const h = await open(LAS, 'wx'); await h.writeFile(JSON.stringify({ pid: process.pid, start: new Date().toISOString() })); await h.close(); return true; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const l = lasJson(LAS); let lever = false;
      try { if (l?.pid) { process.kill(l.pid, 0); lever = true; } } catch {}
      if (lever) return false;
      await unlink(LAS).catch(() => {}); // kvar efter en process som dött
    }
  }
  return false;
}

async function kor() {
  const argv = process.argv.slice(2), tal = (n, d) => { const x = argv.find(a => a.startsWith(`--${n}=`)); return x ? +x.split('=')[1] : d; };
  const pass = process.env.PRIS_KOD;
  if (!pass) { console.error('PRIS_KOD saknas'); process.exit(2); }
  if (!(await taLas())) { console.log('berika körs redan'); return; }
  const { jobb } = await import('../local/jobbstatus.mjs');
  try {
    const { loadAll } = await import('./lib.mjs');
    const { db, inst } = await loadAll(pass);
    const A = Object.values(db.annonser);
    const sl = lasSlCache(inst), tx = lasTextCache();
    // Restider som redan finns i databasen fyller cachen (grannar och dubbletter på andra sajter slipper fråga SL)
    for (const a of A) if (a.restid && a.lat != null && a.restid.pos === `${a.lat},${a.lon}` && !sl.celler[cell(a.lat, a.lon)]) sl.celler[cell(a.lat, a.lon)] = slDel(a.restid);

    // Läsen som saknas, närmast målet först (en fråga per läge)
    const avst = a => meter([a.lat, a.lon], [inst.mal.lat, inst.mal.lon]);
    const celler = new Map();
    for (const a of A.filter(a => !a.restid && a.lat != null).sort((x, y) => avst(x) - avst(y))) { const c = cell(a.lat, a.lon); if (!sl.celler[c] && !celler.has(c)) celler.set(c, a); }
    const slLista = argv.includes('--no-sl') ? [] : [...celler.values()].slice(0, tal('sl', 300));
    const textLista = argv.includes('--no-text') ? [] : [...new Map(A.filter(a => textKand(a) && !tx.urler[textUrl(a)])
      .sort((x, y) => (y.kategori === 'huvud') - (x.kategori === 'huvud') || (y.poang || 0) - (x.poang || 0)).map(a => [textUrl(a), a])).values()].slice(0, tal('text', 200));

    // Cacharna sparas löpande (högst var 15:e sekund) och alltid i slutet
    let smutsig = { sl: true, text: false }, senast = 0;
    const spara = async (alltid) => {
      if (!alltid && Date.now() - senast < 15000) return; senast = Date.now();
      if (smutsig.sl) { smutsig.sl = false; await skrivJson(SLFIL, sl); }
      if (smutsig.text) { smutsig.text = false; await skrivJson(TEXTFIL, tx); }
    };
    let nyaSl = 0, slFel = 0, nyaText = 0, medText = 0;

    const slSteg = async () => {
      if (!slLista.length) return;
      const HOMEURL = 'file:///' + HOME + '/lib/fetch.mjs', { getJson } = await import(HOMEURL);
      const j = jobb('boende-sl', 'Boende: restider från SL', slLista.length);
      for (const a of slLista) {
        j.steg(1, a.adress || a.omrade || '');
        try { sl.celler[cell(a.lat, a.lon)] = slDel(await restid(a.lat, a.lon, inst, { getJson })); nyaSl++; smutsig.sl = true; await spara(); }
        catch (e) { slFel++; if (slFel >= 3) { console.error(`SL avbruten: ${e.message}`); break; } }
      }
      j.klar(`${nyaSl} lägen${slFel ? `, ${slFel} fel` : ''}`);
    };
    const textSteg = async () => {
      if (!textLista.length) return;
      const { lasText } = await import('./maklare.mjs');
      const j = jobb('boende-text', 'Boende: annonstext från mäklarna', textLista.length);
      // En kö per mäklarsajt som körs samtidigt; inom en sajt en annons i taget
      const perVard = {};
      for (const a of textLista) (perVard[new URL(textUrl(a)).host.replace(/^connect-resolve\./, '')] ||= []).push(a);
      const enAnnons = async a => {
        // Högst 45 s per annons: en sajt som hänger hoppas över och sparas inte (provas igen nästa gång)
        const u = textUrl(a), t = await Promise.race([lasText(u), sov(45000).then(() => ({ fel: 'tog för lång tid' }))]).catch(e => ({ fel: e.message }));
        j.steg(1, a.adress || '');
        if (t.fel === 'tog för lång tid') return;
        tx.urler[u] = { ...t, datum: idag() }; nyaText++; if (!t.fel && t.beskrivning) medText++; smutsig.text = true; await spara();
      };
      await Promise.all(Object.values(perVard).map(async lista => { for (const a of lista) await enAnnons(a); }));
      j.klar(`${medText} med text`);
    };
    await Promise.all([slSteg(), textSteg()]);
    await spara(true);
    console.log(`berika: ${nyaSl} nya lägen med restid${slFel ? ` (${slFel} fel)` : ''}, ${nyaText} annonstexter provade (${medText} med text)`);
    // Ny data: låt inkorgsjobbet lägga in den och publicera
    if ((nyaSl || nyaText) && !argv.includes('--ingen-inkorg')) {
      const inbox = process.env.PRIS_INBOX || path.join(ROOT, 'inbox'), ts = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' }).replace(/[-: ]/g, '').slice(0, 12).replace(/^(\d{8})/, '$1-');
      await mkdir(inbox, { recursive: true }); await writeFile(path.join(inbox, `boende-berika-${ts}.json`), '{}\n');
    }
  } finally { await unlink(LAS).catch(() => {}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await kor();
  setTimeout(() => process.exit(0), 500); // en hämtning som hoppades över kan fortfarande hänga
}
