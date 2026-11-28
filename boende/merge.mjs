// Slår ihop AI-rutinens bostadsfynd (inbox/boende-*.json, från collector/hemnet.js) med data/boende.enc.json.
// Körs av inkorgsjobbet (local/run.mjs). Lägger in restid och annonstext från boende/berika.mjs cacher, bedömer, arkiverar
// sålda och skriver ut notiser (rader som börjar med NOTIS; inkorgsjobbet skickar dem via Homey). Hämtar inget själv:
// saknas restid eller text startas berika.mjs i bakgrunden, som lägger en tom boende-berika-*.json i inkorgen när den är klar.
//
//   PRIS_KOD=... node boende/merge.mjs fil.json [--no-notify] [--no-berika] [--sl=N] [--text=N] [--no-sl] [--no-text]
//   PRIS_KOD=... node boende/merge.mjs --plan [hemnet|booli]   vad rutinen ska hämta i Chrome (JSON till hnKor/bKor)
//   PRIS_KOD=... node boende/merge.mjs --dump        databasen och valen (för granskning)
//
// Filen:
// { "annonser": [ { kalla: "hemnet", kod (annonsens id), url, adress, omrade, kommun, lat, lon, rum, kvm, biarea, vaning,
//     hiss, avgift (kr/mån), drift, byggar, brf, bilder: [..], beskrivning, balkong, uteplats, takterrass, vattenutsikt,
//     vattenMeter, grill, unikt, unikText, publicerad (ÅÅÅÅ-MM-DD), visningar: [ISO], utrop, budgivning, hogstaBud } ],
//   "borta": [ { kalla, kod, status: "sald" | "borttagen", slutpris, datum } ],
//   "kallorLasta": [ { kalla, djupTill: sista sidan som lästes i den stegvisa genomsökningen, svept: true när sökningen tog slut } ],
//   "nyaKallor": [ { id, namn, url, hamtning: "webblasare", aktiv, not } ] }
import { readFile } from 'node:fs/promises';
import { loadSalda, saveSalda, sparaRa, lasGranskning, lasTaggar, dubblett, slaIhop } from './lib.mjs';
import path from 'node:path';
import { PATHS, loadAll, saveDb, writeJson, mergeAnnons, arkivera, bedomAlla, pickNotices, today, uteslutet, norm } from './lib.mjs';
import { meter } from './sl.mjs';
import { tillampa, saknas, startaBerika } from './berika.mjs';

const pass = process.env.PRIS_KOD;
if (!pass) { console.error('PRIS_KOD saknas'); process.exit(2); }
const { db, val, inst, kallor } = await loadAll(pass);
const arg = process.argv[2];

if (arg === '--dump') { console.log(JSON.stringify({ ...db, val }, null, 1)); process.exit(0); }

// Plan för mäklarläsaren (node boende/maklare.mjs --sok --plan fil): kända mäklarannonser, även arkiverade och sammanslagna
if (arg === '--plan' && process.argv[3] === 'maklare') {
  const ids = [...Object.keys(db.annonser), ...Object.keys(db.arkiv || {}), ...Object.keys(db.alias || {})].filter(id => !/^(hemnet|booli)-/.test(id));
  console.log(JSON.stringify({ kanda: [...new Set(ids)] }));
  process.exit(0);
}
// Plan för slutprisskriptet: kända id:n senaste 60 dagarna och hur långt bak förra körningen kom
if (arg === '--plan' && process.argv[3] === 'slutpriser') {
  const S = await loadSalda(pass), g = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  console.log(JSON.stringify({ kanda: Object.entries(S.rader).filter(([, r]) => r[6] >= g).map(([id]) => id.replace(/^booli-/, '')), aldsta: S.svept ? null : S.aldsta }));
  process.exit(0);
}
if (arg === '--plan') {
  const kalla = process.argv[3] || 'hemnet', P = kalla + '-';
  const now = Date.now(), gamla = d => !d || now - Date.parse(d) > 2 * 864e5;
  const aktiva = Object.values(db.annonser);
  // 2 = saknar detaljer och är trea eller stor tvåa, 1 = saknar detaljer, 0 = har detaljer
  const viktig = a => a.detaljHamtad || a.kategori === 'ovriga' ? 0 : a.kategori === 'huvud' || a.bonus?.includes('stor2a') ? 2 : 1;
  const kolla = aktiva.filter(a => a.kalla === kalla).filter(a => val[a.id]?.val === 'gilla' || (!a.detaljHamtad && a.kategori !== 'ovriga' && val[a.id]?.val !== 'ogilla') || (a.kategori !== 'ovriga' && val[a.id]?.val !== 'ogilla' && gamla(a.kollad))
    || (a.kategori === 'ovriga' && now - Date.parse(a.kollad) > 7 * 864e5))
    // Ordning: gillade, sedan bostäder utan detaljer (treor och stora tvåor först, högst poäng först), sist omkollningar (äldst först)
    .sort((a, b) => (val[b.id]?.val === 'gilla') - (val[a.id]?.val === 'gilla') || viktig(b) - viktig(a) || (!a.detaljHamtad && !b.detaljHamtad ? (b.poang || 0) - (a.poang || 0) : 0)
      || Date.parse(a.kollad) - Date.parse(b.kollad)).slice(0, 70);
  const U = inst.uteslutnaOmraden || {};
  console.log(JSON.stringify({
    // Nyaste sidorna varje gång; äldre annonser stegvis (20 sidor per körning) tills hela sökningen lästs, sedan om var 14:e dag
    sok: kallor.kallor.filter(k => k.aktiv && k.id === kalla).flatMap(k => {
      const s = db.svept?.[k.id], fran = s?.till ? s.till + 1 : 4, klar = s?.klar && Date.parse(today()) - Date.parse(s.klar) < 14 * 864e5;
      return [{ kalla: k.id, url: k.url, fran: 1, till: 3 }, ...(klar ? [] : [{ kalla: k.id, url: k.url, fran: s?.klar ? 4 : fran, till: (s?.klar ? 4 : fran) + 19, djup: true }])];
    }),
    kanda: [...[...aktiva, ...Object.values(db.arkiv || {})].map(a => a.id), ...Object.keys(db.alias || {})].filter(id => id.startsWith(P)).map(id => id.slice(P.length)),
    kolla: kolla.map(a => ({ kod: a.kod, url: a.url })),
    filter: { maxUtrop: inst.maxUtrop, minRum: inst.minRumTvaor || 2, maxKm: inst.forfilterKm || 22, mal: [inst.mal.lat, inst.mal.lon],
      uteslutna: [...(U.sarskiltUtsatta || []), ...(U.utsatta || []), ...(U.egna || [])] },
  }));
  process.exit(0);
}

if (!arg) { console.error('Ange en fil'); process.exit(2); }
const inp = JSON.parse(await readFile(arg, 'utf8'));
// Rådata först, oförkortad, innan något filtreras eller slås ihop (data/boende-ra/<kalla>.json)
await sparaRa([...(inp.annonser || []), ...(inp.borta || []).map(b => ({ ...b, borta: true }))]);
// Taggdefinitioner och granskade rättelser används av bedom()
inst._taggar = await lasTaggar(); inst._granskning = await lasGranskning();
const out = [];
for (const v of inp.varningar || []) { out.push(v); console.error(v); }
// Granskade rättelser från agenter (inbox/boende-granskning-*.json, se boende/GRANSKNING.md)
if (inp.granskning) { const { laggInGranskning } = await import('./granska.mjs'); out.push(`granskning: ${await laggInGranskning(inp.granskning)} bostäder`); inst._granskning = await lasGranskning(); }
// Slutpriser (boende-slutpriser-*.json): sparas kompakt i data/boende-salda.enc.json, senaste ~13 månaderna
if (inp.salda) {
  const S = await loadSalda(pass), grans = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10); let ny = 0;
  for (const s of inp.salda) {
    if (!s?.kod || !s.slutpris || !s.kvm || s.lat == null || !s.datum || s.datum < grans) continue;
    const id = `${s.kalla || 'booli'}-${s.kod}`; if (!S.rader[id]) ny++;
    S.rader[id] = [+(+s.lat).toFixed(5), +(+s.lon).toFixed(5), +s.kvm, s.rum != null ? +s.rum : null, +s.slutpris, s.utrop ? +s.utrop : null, s.datum, s.sistaBud ? 1 : 0];
  }
  for (const [id, r] of Object.entries(S.rader)) if (r[6] < grans) delete S.rader[id];
  // aldsta = hur långt bak i tiden insamlingen kommit; svept = hela året läst (börjar då om från i dag)
  if (inp.aldsta) S.aldsta = inp.aldsta; S.svept = !!inp.svept; S.senast = new Date().toISOString();
  await saveSalda(S, pass);
  out.push(`slutpriser: ${ny} nya (${Object.keys(S.rader).length} sparade, bak till ${S.aldsta || '?'}${S.svept ? ', hela året läst' : ''})`);
}
let kallorAndrat = false;
for (const s of inp.nyaKallor || []) {
  if (!s?.id || !s.url || kallor.kallor.some(x => x.id === s.id)) continue;
  kallor.kallor.push({ aktiv: true, hamtning: 'webblasare', ...s }); kallorAndrat = true; out.push(`ny källa: ${s.namn || s.id}`);
}

// Förfilter för nya annonser: för långt bort, för få rum, för dyrt eller utsatt område sparas inte alls
let nya = 0, bortfiltrerade = 0, uppdaterade = 0, dubbletter = 0;
for (const o of inp.annonser || []) {
  if (!o?.kalla || !o.kod) { out.push('hoppar över en annons utan kalla/kod'); continue; }
  const id = `${o.kalla}-${o.kod}`, finns = !!db.annonser[id];
  if (!finns && (db.arkiv?.[id] || db.arkiv?.[db.alias?.[id]])) continue; // redan såld/borttagen (även på den andra sajten)
  // Samma bostad på en annan sajt: läggs ihop med den vi redan har (ocksa), inte som en egen annons
  const dub = !finns && (db.annonser[db.alias?.[id]] || dubblett(db, o));
  if (dub) { slaIhop(dub, o); (db.alias ||= {})[id] = dub.id; dubbletter++; continue; }
  if (!finns) {
    if (db.arkiv?.[id]) continue; // redan såld/borttagen
    const langt = o.lat != null && meter([+o.lat, +o.lon], [inst.mal.lat, inst.mal.lon]) > (inst.forfilterKm || 22) * 1000;
    if (langt || (o.rum != null && +o.rum < (inst.minRumTvaor || 2)) || (o.utrop && +o.utrop > inst.maxUtrop) || uteslutet(o, inst)) { bortfiltrerade++; continue; }
    nya++;
  } else uppdaterade++;
  const a = db.annonser[mergeAnnons(db, o)];
  if (a.restid && a.restid.pos !== `${a.lat},${a.lon}`) delete a.restid; // flyttad position: räkna om
}

for (const k of inp.kallorLasta || []) {
  const id = typeof k === 'string' ? k : k.kalla;
  db.kallstatus[id] = { senast: new Date().toISOString(), antal: (inp.annonser || []).filter(o => o.kalla === id).length };
  if (k.djupTill) { const s = (db.svept ||= {})[id] ||= {}; if (k.svept) { s.klar = today(); s.till = 0; } else { s.till = k.djupTill; if (s.klar && Date.parse(today()) - Date.parse(s.klar) >= 14 * 864e5) delete s.klar; } }
}

// Sålda och borttagna
const salda = [];
for (const b of inp.borta || []) {
  const id = `${b.kalla}-${b.kod}`;
  if (db.alias?.[id]) { const a = db.annonser[db.alias[id]]; if (a) a.ocksa = (a.ocksa || []).filter(x => !(x.kalla === b.kalla && x.kod === String(b.kod))); delete db.alias[id]; continue; }
  const s = arkivera(db, id, { status: b.status === 'borttagen' ? 'borttagen' : 'sald', slutpris: b.slutpris, datum: b.datum });
  if (s) salda.push(s);
}
// Inte sedd på 21 dagar trots att rutinen kollat sajten i dag: räknas som borttagen. Annonser som inte klarar kraven
// kollas bara ibland; de tas bort tyst efter 30 dagar utan att hamna i arkivet.
const dagarSedan = a => (Date.parse(today()) - Date.parse(a.sedd || a.hittad)) / 864e5;
for (const a of Object.values(db.annonser)) {
  if (db.kallstatus[a.kalla]?.senast?.slice(0, 10) !== today()) continue;
  if (a.kategori === 'ovriga' && val[a.id]?.val !== 'gilla') { if (dagarSedan(a) > 30) delete db.annonser[a.id]; }
  else if (dagarSedan(a) > 21) { const s = arkivera(db, a.id, { status: 'borttagen' }); if (s) salda.push(s); }
}

// Restid med SL och annonstext från mäklaren hämtas av boende/berika.mjs i en egen process och sparas i cacher;
// här läggs bara det som redan finns där in (tar några sekunder). Saknas något startas berika i bakgrunden efteråt.
const berika = tillampa(db, inst);
const slAntal = berika.restider, texter = berika.texter;
if (berika.ra.length) await sparaRa(berika.ra);
if (texter) out.push(`annonstext från mäklaren för ${texter} annonser`);

bedomAlla(db, inst, val);
const notices = process.argv.includes('--no-notify') ? [] : pickNotices(db, inst, val, { salda });
db.uppdaterad = new Date().toISOString(); db.installningar = { ...inst, _taggar: undefined, _granskning: undefined };
await saveDb(db, pass);
if (kallorAndrat) await writeJson(PATHS.kallor, kallor);
// Det som fortfarande saknas hämtas i bakgrunden (--no-berika: inte alls; --sl=N, --text=N, --no-sl, --no-text skickas vidare)
const kvar = saknas(db, inst);
if (!process.argv.includes('--no-berika') && (kvar.sl || kvar.text)) {
  startaBerika(process.argv.filter(x => /^--(sl=|text=|no-sl$|no-text$)/.test(x)));
  out.push(`hämtar i bakgrunden: ${kvar.sl} lägen med SL, ${kvar.text} annonstexter`);
}

const A = Object.values(db.annonser);
console.log(`Boende: ${nya} nya, ${uppdaterade} uppdaterade, ${dubbletter} dubbletter, ${bortfiltrerade} bortfiltrerade, ${salda.length} till arkivet, ${slAntal} restider`
  + ` · ${A.filter(a => a.kategori === 'huvud').length} treor+ och ${A.filter(a => a.kategori === 'tvaa').length} tvåor klarar kraven${out.length ? '; ' + out.join('; ') : ''}`);
for (const n of notices) console.log('NOTIS ' + n);
// Avsluta även om en hämtning som hoppades över fortfarande hänger
setTimeout(() => process.exit(0), 2000); // ge utskriften tid att nå inkorgsjobbet först
