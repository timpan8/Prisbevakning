// Listan med hus som ska kontrolleras i annonsen (abKontroll på Airbnb, bkKontroll på Booking).
// Ordning: gillade (👍) först, sedan hus som klarar kraven och aldrig kontrollerats eller saknar utvalda bilder,
// sedan de äldst kontrollerade, sist hus utanför kraven (som visas under Annat vi hittat) så att även de får bilder. Hus som kontrollerats de senaste `--dagar` dagarna hoppas över (gillade: 7 dagar).
//
//   node stugor/kontrollista.mjs                 { airbnb: [kod, ...], booking: [{ kod, url }, ...] } högst 60 per sajt
//   node stugor/kontrollista.mjs --max 400 --dagar 0   allt som visas på sidan, oavsett när det kontrollerades
//   node stugor/kontrollista.mjs --gillade       bara de gillade
import { readFileSync, existsSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? +process.argv[i + 1] : d; };
const max = arg('--max', 60), dagar = arg('--dagar', 30), bara = process.argv.includes('--gillade');
const db = JSON.parse(readFileSync(new URL('../data/stugor.json', import.meta.url), 'utf8'));
const rf = new URL('../data/stugor-roster.json', import.meta.url);
const sparat = existsSync(rf) ? JSON.parse(readFileSync(rf, 'utf8')) : {};
const roster = [...(sparat.roster || [])];
// Röster som ännu inte sparats i stugor-roster.json ligger kvar i ntfy (samma som sidan läser)
const ntfy = JSON.parse(readFileSync(new URL('./installningar.json', import.meta.url), 'utf8')).roster?.ntfy;
if (ntfy) try {
  const txt = await fetch(ntfy + '/json?poll=1&since=' + (sparat.senast || '12h')).then(r => r.ok ? r.text() : '');
  for (const rad of txt.split('\n')) { try { const m = JSON.parse(rad); if (m.event !== 'message') continue; const v = JSON.parse(m.message);
    if (v.hus && v.namn && [-1, 0, 1].includes(v.rost)) roster.push({ t: m.time, hus: v.hus, namn: v.namn, rost: v.rost }); } catch (e) {} }
} catch (e) {}
const rost = {};
for (const v of roster.slice().sort((a, b) => a.t - b.t)) (rost[v.hus] ||= {})[v.namn] = v.rost;
const gillad = id => Object.values(rost[id] || {}).includes(1);

const idag = new Date().toISOString().slice(0, 10);
const alder = d => d ? Math.round((Date.parse(idag) - Date.parse(d)) / 864e5) : 1e9;
const aktiva = new Set(db.erbjudanden.filter(o => !o.borta).map(o => o.hus));
const prio = h => gillad(h.id) ? 0 : !h.kravOk ? 3 : !h.bubbelpoolKollad || !h.bilderValda ? 1 : 2;
const lista = Object.values(db.hus)
  .filter(h => ['airbnb', 'booking'].includes(h.kalla) && h.kod)
  .filter(h => bara ? gillad(h.id) : gillad(h.id) || aktiva.has(h.id))
  .filter(h => alder(h.bubbelpoolKollad) > (gillad(h.id) ? Math.min(dagar, 7) : dagar) || (!h.bilderValda && alder(h.bubbelpoolKollad) > 7))  // annonser med färre än 3 bilder: inte varje dag
  .sort((a, b) => prio(a) - prio(b) || alder(b.bubbelpoolKollad) - alder(a.bubbelpoolKollad));

const out = { airbnb: [], booking: [] };
for (const h of lista) {
  if (h.kalla === 'airbnb' && out.airbnb.length < max) out.airbnb.push(String(h.kod));
  if (h.kalla === 'booking' && out.booking.length < max && h.url) out.booking.push({ kod: String(h.kod), url: h.url });
}
console.log(JSON.stringify(out));
