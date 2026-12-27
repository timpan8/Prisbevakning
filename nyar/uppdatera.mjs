// Lägger in nya priser i data/nyar.json från filerna som collector/nyar.js laddar ner:  node nyar/uppdatera.mjs nyar-flyg-*.json nyar-hotell-*.json
// Flyg och hotell som inte längre finns i svaret tas bort. Med --prov skrivs bara vad som skulle ändras. Paketen rörs inte.
import { readFileSync, writeFileSync } from 'node:fs';
const FIL = new URL('../data/nyar.json', import.meta.url), prov = process.argv.includes('--prov');
const d = JSON.parse(readFileSync(FIL, 'utf8')), svar = process.argv.slice(2).filter(a => !a.startsWith('--')).map(f => JSON.parse(readFileSync(f, 'utf8')));
const flyg = Object.assign({}, ...svar.filter(s => s.typ === 'nyar-flyg').map(s => s.svar)), hotell = Object.assign({}, ...svar.filter(s => s.typ === 'nyar-hotell').map(s => s.svar));
if (!svar.length) { console.error('Ange minst en fil från collector/nyar.js'); process.exit(1); }
const andrat = [], bort = [], kr = n => n + ' kr'; let lika = 0;
const pris = (namn, f, nytt) => { if (f.pris === nytt) lika++; else andrat.push(`${namn}: ${kr(f.pris)} → ${kr(nytt)}`); f.pris = nytt; };
for (const s of d.stader) s.resor = s.resor.filter(r => {
  if (r.typ === 'paket') return true;
  for (const f of [r.u, r.h]) {
    const l = flyg[f.url]; if (!l) continue; // inte läst: behåll det gamla priset
    const m = l.filter(x => x[0] && x[1] === f.fran && x[2] === f.till && x[3] === f.avg && x[5] === f.byten).sort((a, b) => a[0] - b[0])[0];
    if (!m) { bort.push(`${s.namn} ${r.ut}–${r.hem}: flyget ${f.bolag} ${f.fran}–${f.till} ${f.avg} finns inte kvar`); return false; }
    pris(`${s.namn} ${f.bolag} ${f.fran}–${f.till} ${f.avg}`, f, m[0]);
  }
  r.hotell = r.hotell.filter(h => {
    const m = h.url.match(/hotel\/\w\w\/(.+?)\.sv\.html\?checkin=([\d-]+)&checkout=([\d-]+)/), l = m && hotell[[s.namn, m[2], m[3], ...(h.pers === 4 ? ['4'] : [])].join('|')]; if (!l) return true;
    const x = l[m[1]]; if (!x) { bort.push(`${s.namn} ${r.ut}–${r.hem}: ${h.namn} syns inte bland de billigaste längre`); return false; }
    pris(`${s.namn} ${h.namn} ${m[2]}–${m[3]}`, h, x[0]); if (x[1]) h.medlem = x[1]; else delete h.medlem; return true;
  }).sort((a, b) => a.pris - b.pris);
  if (!r.hotell.some(h => h.pers !== 4)) { bort.push(`${s.namn} ${r.ut}–${r.hem}: inga hotell kvar`); return false; }
  r.pris = Math.round(r.u.pris + r.h.pris + (r.u.anslut?.pris || 0) + (r.h.anslut?.pris || 0) + r.hotell.find(h => h.pers !== 4).pris / 2) + (r.tillagg?.pris || 0); return true;
});
const tomma = d.stader.filter(s => !s.resor.length).map(s => s.namn); d.stader = d.stader.filter(s => s.resor.length);
if (Object.keys(flyg).length) d.hamtat = svar.find(s => s.typ === 'nyar-flyg').hamtat;
console.log([`Oförändrade priser: ${lika}`, `Ändrade: ${andrat.length}`, ...andrat.map(x => '  ' + x), `Borttagna: ${bort.length}`, ...bort.map(x => '  ' + x), ...(tomma.length ? ['Städer utan resor: ' + tomma.join(', ')] : [])].join('\n'));
if (prov) console.log('Prov: inget sparat.'); else writeFileSync(FIL, JSON.stringify(d, null, 1) + '\n');
