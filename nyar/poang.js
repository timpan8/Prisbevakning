// Poäng 0–100 för en nyårsresa: samma kriterier som vi letar efter. Används av fliken (nyar/sida.js) och när resorna väljs ut.
// nyPoang(stad, resa, hotell) ger { tot, delar: [{ namn, p, max, varfor }] }. Ändra vikterna här om något ska väga tyngre.
const nyMellan = (x, l) => { // rät linje mellan punkterna [värde, poäng]
  if (x <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (x <= l[i][0]) { const [a, b] = l[i - 1], [c, d] = l[i]; return b + (d - b) * (x - a) / (c - a); }
  return l[l.length - 1][1];
};
// Flygplatser långt från staden: avdrag och förklaring
const NY_LANGT = { BVA: [2, 'lång buss från flygplatsen (Beauvais)'], BGY: [1, 'buss från Bergamo'], MXP: [1, 'tåg från Malpensa'], STN: [1, 'tåg från Stansted'], MMX: [3, 'tåg mellan Malmö och Köpenhamn'] };
// Pris per person med ett visst hotell: paketets eget pris, annars flygen + halva rummet
const nyPris = (r, h) => h.pp ?? Math.round(r.u.pris + r.h.pris + h.pris / 2);
function nyPoang(s, r, h) {
  const kr = n => Math.round(n).toLocaleString('sv-SE') + ' kr', tal = n => String(n).replace('.', ','), delar = [];
  const lagg = (namn, max, p, varfor) => delar.push({ namn, max, p: Math.round(Math.max(0, Math.min(max, p)) * 10) / 10, varfor });
  const pris = nyPris(r, h);
  lagg('Pris', 30, nyMellan(pris, [[1500, 30], [3000, 18], [4500, 8], [6500, 0]]), kr(pris) + ' per person');
  lagg('Nyårsfirande', 20, nyMellan(s.betyg, [[1, 2], [5, 20]]), `${s.betyg} av 5`);
  // Boende: gästbetyg (10) + stjärnor (5). Saknas betyg eller stjärnor ges poäng som för ett enkelt hotell.
  lagg('Boende', 15, (h.betyg ? nyMellan(h.betyg, [[7, 0], [8, 4], [9, 8.5], [9.5, 10]]) : 3.5) + (h.st ? nyMellan(h.st, [[2, 0], [3, 1.5], [4, 3.5], [5, 5]]) : 1.5),
    `${h.st ? tal(h.st) + (h.st === 1 ? ' stjärna' : ' stjärnor') : 'inga stjärnor angivna'}, ${h.betyg ? `betyg ${tal(h.betyg.toFixed(1))}` : 'betyg saknas'}`);
  // Läge: till centrum (8) + till platsen där nyår firas (7)
  lagg('Läge', 15, nyMellan(h.km ?? 3, [[0.3, 8], [1, 6.5], [2, 4], [3.5, 1.5], [5, 0]]) + nyMellan(h.kmf ?? h.km ?? 3, [[0.5, 7], [1.5, 5.5], [3, 3], [6, 0]]),
    `${tal(h.km ?? '?')} km till centrum${h.kmf != null && s.fest ? `, ${tal(h.kmf)} km till ${s.fest}` : ''}`);
  let f = 12; const minus = [], av = (p, t) => { f -= p; minus.push(t); }, kl = t => t.slice(11);
  const byten = r.u.byten + r.h.byten;
  if (byten) av(byten * 2.5, byten === 1 ? 'ett byte' : `${byten} byten`);
  if (r.natt) av(4, 'natt på flygplats');
  if (kl(r.u.avg) < '07:00') av(1.5, 'tidig utresa');
  if (kl(r.u.ank) < '05:00') av(2.5, 'framme mitt i natten');
  else if (r.u.ank.slice(0, 10) === '2026-12-31') { if (kl(r.u.ank) > '12:00') av(2.5, 'framme på eftermiddagen på nyårsafton'); else if (!r.natt) av(1.5, 'framme först på nyårsafton'); }
  else if (kl(r.u.ank) > '22:00') av(1, 'framme sent på kvällen');
  if (kl(r.h.avg) < '09:00') av(2, 'tidig hemresa');
  if (r.h.ank.slice(0, 10) > r.h.avg.slice(0, 10)) av(1, 'hemma efter midnatt');
  for (const x of new Set([r.u.till, r.h.fran])) if (NY_LANGT[x]) av(...NY_LANGT[x]);
  lagg('Flygtider', 12, f, minus.length ? minus.join(', ') : 'direkt och bra tider');
  lagg('Antal dagar', 8, { 1: 3, 2: 6, 3: 8, 4: 8 }[r.natter] ?? 7, `${r.natter} ${r.natter === 1 ? 'natt' : 'nätter'} på hotell`);
  return { tot: Math.round(delar.reduce((n, d) => n + d.p, 0)), delar };
}
// Mest för pengarna: hotellet som ger mest standard och läge för priset. Varje extra hundralapp per person måste ge minst 0,8 poäng.
const nyVarde = k => k.po.delar.filter(d => d.namn === 'Boende' || d.namn === 'Läge').reduce((n, d) => n + d.p, 0) - k.pris / 100 * 0.8;
