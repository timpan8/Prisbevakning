// Poäng 0–100 för en nyårsresa: samma kriterier som vi letar efter. Används av fliken (nyar/sida.js) och när resorna väljs ut.
// nyPoang(stad, resa, hotell) ger { tot, delar: [{ namn, p, max, varfor }] }. Ändra vikterna här om något ska väga tyngre.
const nyMellan = (x, l) => { // rät linje mellan punkterna [värde, poäng]
  if (x <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (x <= l[i][0]) { const [a, b] = l[i - 1], [c, d] = l[i]; return b + (d - b) * (x - a) / (c - a); }
  return l[l.length - 1][1];
};
// Flygplatser långt från staden: avdrag och förklaring
const NY_LANGT = { BVA: [2, 'lång buss från flygplatsen (Beauvais)'], BGY: [1, 'buss från Bergamo'], MXP: [1, 'tåg från Malpensa'], STN: [1, 'tåg från Stansted'], WMI: [1, 'buss från Modlin'], MMX: [3, 'tåg mellan Malmö och Köpenhamn'], NYO: [1, 'buss till Skavsta'], VST: [1, 'buss eller tåg till Västerås'] };
// Pris per person med ett visst boende: paketets eget pris, annars flygen (och en eventuell anslutningsbuss, x.anslut) + rummet delat på två (h.pers = 4: på fyra)
// x.pris4: per person när fyra delar en hytt på båten, räknas när boendet också är för fyra
const nyResans = (r, pers) => [r.u, r.h].reduce((n, x) => n + (pers === 4 && x.pris4 || x.pris) + (x.anslut?.pris || 0), 0);
// r.tillagg: något som behövs på plats, till exempel tåget över bron när man bor i Malmö
const nyPris = (r, h) => (h.pp ?? Math.round(nyResans(r, h.pers) + h.pris / (h.pers || 2))) + (r.tillagg?.pris || 0);
function nyPoang(s, r, h) {
  const kr = n => Math.round(n).toLocaleString('sv-SE') + ' kr', tal = n => String(n).replace('.', ','), delar = [];
  const lagg = (namn, max, p, varfor) => delar.push({ namn, max, p: Math.round(Math.max(0, Math.min(max, p)) * 10) / 10, varfor });
  const pris = nyPris(r, h);
  lagg('Pris', 35, nyMellan(pris, [[1500, 35], [3000, 24], [4500, 13], [6500, 4], [8000, 0]]), kr(pris) + ' per person');
  lagg('Nyårsfirande', 17, nyMellan(s.betyg, [[1, 2], [5, 17]]), `${s.betyg} av 5`);
  // Boende: gästbetyg (9) + stjärnor (5). Saknas betyg eller stjärnor ges poäng som för ett enkelt hotell.
  lagg('Boende', 14, (h.betyg ? nyMellan(h.betyg, [[7, 0], [8, 3.5], [9, 7.5], [9.5, 9]]) : 3) + (h.st ? nyMellan(h.st, [[2, 0], [3, 1.5], [4, 3.5], [5, 5]]) : 1.5),
    `${h.st ? tal(h.st) + (h.st === 1 ? ' stjärna' : ' stjärnor') : 'inga stjärnor angivna'}, ${h.betyg ? `betyg ${tal(h.betyg.toFixed(1))}` : 'betyg saknas'}`);
  // Läge: till centrum (7) + till platsen där nyår firas (6)
  lagg('Läge', 13, nyMellan(h.km ?? 3, [[0.3, 7], [1, 5.5], [2, 3.5], [3.5, 1.5], [5, 0]]) + nyMellan(h.kmf ?? h.km ?? 3, [[0.5, 6], [1.5, 4.5], [3, 2.5], [6, 0]]),
    `${h.km == null ? 'avstånd till centrum okänt' : tal(h.km) + ' km till centrum'}${h.kmf != null && s.fest ? `, ${tal(h.kmf)} km till ${s.fest}` : ''}`);
  let f = 9; const minus = [], av = (p, t) => { f -= p; minus.push(t); }, kl = t => t.slice(11);
  const byten = r.u.byten + r.h.byten;
  if (byten) av(byten * 2.5, byten === 1 ? 'ett byte' : `${byten} byten`);
  if (r.natt) av(4, 'natt på flygplats');
  for (const [x, t] of [[r.u, 'ut'], [r.h, 'hem']]) if (x.anslut) av(x.anslut.avg.slice(11) < '04:30' && t === 'hem' ? 3 : 1.5, `buss ${x.anslut.avg.slice(11) < '04:30' && t === 'hem' ? 'mitt i natten ' : ''}till ${t === 'ut' ? 'staden' : 'flygplatsen'}`);
  if (kl(r.u.avg) < '07:00') av(1.5, 'tidig utresa');
  if (kl(r.u.ank) < '05:00') av(2.5, 'framme mitt i natten');
  else if (r.u.ank.slice(0, 10) === '2026-12-31') { if (kl(r.u.ank) > '12:00') av(2.5, 'framme på eftermiddagen på nyårsafton'); else if (!r.natt) av(1.5, 'framme först på nyårsafton'); }
  else if (kl(r.u.ank) > '22:00') av(1, 'framme sent på kvällen');
  if (kl(r.h.avg) < '09:00') av(2, 'tidig hemresa');
  if (!r.h.satt && r.h.ank.slice(0, 10) > r.h.avg.slice(0, 10)) av(1, 'hemma efter midnatt');
  // Tåg, buss och båt: avdrag för lång restid. Båten har egen hytt och räknas som en del av resan.
  for (const [x, t] of [[r.u, 'ut'], [r.h, 'hem']]) if (x.satt) { const h = (new Date(x.ank) - new Date(x.avg)) / 36e5; if (x.satt === 'båt') av(1, `natt på båten ${t}`); else av(nyMellan(h, [[4, 0.5], [7, 1.5], [10, 3], [16, 4.5]]) + (x.ank.slice(0, 10) > x.avg.slice(0, 10) ? 1 : 0), `${Math.round(h)} timmar ${x.satt} ${t}`); }
  for (const x of new Set([r.u.fran, r.u.till, r.h.fran, r.h.till])) if (NY_LANGT[x] && !(x === 'MMX' && r.etikett)) av(...NY_LANGT[x]);
  if (r.etikett === 'Bo i Malmö') av(3, 'tåg mellan Malmö och Köpenhamn');
  lagg('Restider', 9, f, minus.length ? minus.join(', ') : 'direkt och bra tider');
  // Antal nätter (6) och hemresedag (6): vi vill helst hem den 2 eller 3 januari
  const forsta = r.hem === '2027-01-01';
  lagg('Dagar', 12, ({ 1: 2, 2: 4 }[r.natter] ?? 6) + (forsta ? 0 : 6), `${r.natter} ${r.natter === 1 ? 'natt' : 'nätter'} på hotell, hemresa ${+r.hem.slice(8)} januari`);
  return { tot: Math.round(delar.reduce((n, d) => n + d.p, 0)), delar };
}
// Mest för pengarna: hotellet som ger mest standard och läge för priset. Varje extra hundralapp per person måste ge minst 0,7 poäng.
const nyVarde = k => k.po.delar.filter(d => d.namn === 'Boende' || d.namn === 'Läge').reduce((n, d) => n + d.p, 0) - k.pris / 100 * 0.7;
