// Fliken Nyår (laddas av index.html efter huvudskriptet och använder dess hjälpare: $, esc, kr, dm, EXT, stGal, stNamn). Öppen utan kod.
// Datan (data/nyar.json) är insamlad för hand och uppdateras inte av datorns jobb. En röst gäller en stad.
// Rösterna har ingen server: de sparas i webbläsaren och följer med i länken man delar (#/nyar?r=…). Den som öppnar länken får allas
// röster inlagda, och när hen delar vidare är de egna med. (ntfy.sh, som Stugor använder, tar sedan 2026-12-16 inte emot röster från webbsidor.)
let NYAR = null;
// Sökningen. pers: 2 eller 4. ut/hem: valda dagar ('29'…'31' / '01'…'03'), fran: valda avreseflygplatser, vill: önskemål ur NY_VILL – tomt = alla går bra. tak: högsta pris per person (0 = inget tak). Sparas i webbläsaren.
// val: { stad: { r: resan, h: hotellet } } när någon själv har valt. vy: 'kort' eller 'lista'. hotell och datum: städer där alla hotell respektive datum visas.
const NY = { sort: 'poang', vy: 'kort', pers: 2, ut: new Set(), hem: new Set(), fran: new Set(), vill: new Set(), tak: 0, fler: false, val: {}, oppen: new Set(), hotell: new Set(), datum: new Set(), nya: null };
// Önskemålen: grupp, namn och villkor för stad, resa och hotell. forst = syns utan att öppna "Fler val".
const NY_VILL = {
  fyr: { g: 'Firandet', namn: 'Fyrverkeri', forst: true, ok: s => s.fyrverkeri === 'ja' || s.fyrverkeri === 'show' },
  gratis: { g: 'Firandet', namn: 'Gratis stadsfest', ok: s => s.gratis && s.betyg >= 3 },
  nara: { g: 'Firandet', namn: 'Gångavstånd till festen', forst: true, ok: (s, r, h) => (h.kmf ?? 9) <= 1.5 },
  direkt: { g: 'Resan', namn: 'Direktflyg', forst: true, ok: (s, r) => !nyMark(r) && !r.u.byten && !r.h.byten },
  mark: { g: 'Resan', namn: 'Tåg, buss eller båt', forst: true, ok: (s, r) => nyMark(r) },
  sov: { g: 'Resan', namn: 'Inget flyg före kl. 8', ok: (s, r) => r.u.avg.slice(11) >= '08:00' && r.h.avg.slice(11) >= '08:00' },
  natter: { g: 'Resan', namn: 'Minst tre nätter', ok: (s, r) => r.natter >= 3 },
  paket: { g: 'Resan', namn: 'Resa och hotell i ett', forst: true, ok: (s, r) => r.typ === 'paket' },
  fin: { g: 'Boendet', namn: 'Minst fyra stjärnor', forst: true, ok: (s, r, h) => h.st >= 4 },
  betyg: { g: 'Boendet', namn: 'Betyg 8,5 eller mer', ok: (s, r, h) => h.betyg >= 8.5 },
  frukost: { g: 'Boendet', namn: 'Frukost ingår', ok: (s, r, h) => !!h.frukost },
};
// Färdsätt: satt på en sträcka är 'tåg', 'buss' eller 'båt' (kan vara två, 'tåg och buss'). Saknas det är det flyg.
const nyMark = r => !!(r.u.satt || r.h.satt);
const nyFard = r => [...new Set([r.u, r.h].flatMap(f => (f.satt || 'flyg').split(' och ')))];
const nyLista2 = l => l.join(', ').replace(/, ([^,]*)$/, ' och $1');
const nyStor = t => t[0].toUpperCase() + t.slice(1);
const NY_DAGAR = { ut: ['29', '30', '31'], hem: ['01', '02', '03'] };
try {
  const f = JSON.parse(localStorage.getItem('nyar-filter')) || {}, lista = (l, ok) => new Set((Array.isArray(l) ? l : []).filter(ok));
  NY.pers = f.pers === 4 ? 4 : 2; NY.tak = +f.tak > 0 ? +f.tak : 0;
  NY.ut = lista(f.ut, d => NY_DAGAR.ut.includes(d)); NY.hem = lista(f.sen ? ['02', '03'] : f.hem, d => NY_DAGAR.hem.includes(d)); // sen, paket och direkt sparades så före 27 december
  NY.fran = lista(typeof f.fran === 'string' ? [f.fran] : f.fran, k => /^[A-Z]{3}$/.test(k)); NY.vill = lista(f.vill || ['paket', 'direkt'].filter(k => f[k] === true), k => NY_VILL[k]);
} catch (e) {}
const nySparaFilter = () => { try { localStorage.setItem('nyar-filter', JSON.stringify({ pers: NY.pers, tak: NY.tak, ...Object.fromEntries(['ut', 'hem', 'fran', 'vill'].map(k => [k, [...NY[k]]])) })); } catch (e) {} };
const nyRensa = () => { for (const k of ['ut', 'hem', 'fran', 'vill']) NY[k] = new Set(); NY.tak = 0; nySparaFilter(); };
const nyNagot = () => !!NY.tak || ['ut', 'hem', 'fran', 'vill'].some(k => NY[k].size);
const nyVaxla = (m, k) => { const n = new Set(m); if (!n.delete(k)) n.add(k); return n; };
const NY_ALLT = {};
// Avreseflygplatserna, i den ordning de visas. nyFran: de som har resor kvar. Med bara en visas inget val.
const NY_FPL = { ARN: 'Arlanda', NYO: 'Skavsta', VST: 'Västerås', BMA: 'Bromma' };
const nyFpl = k => NY_FPL[k] || k;
const nyFran = () => { const m = new Set(NYAR.d.stader.flatMap(nyKvar).filter(r => !r.u.satt).map(r => r.u.fran)); return [...Object.keys(NY_FPL).filter(k => m.has(k)), ...[...m].filter(k => !NY_FPL[k])]; };
const NY_DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const nyDag = d => NY_DAG[new Date(d.slice(0, 10) + 'T12:00').getDay()] + ' ' + dm(d);
const NY_VIA = { BEG: 'Belgrad', MUC: 'München', HEL: 'Helsingfors', ZRH: 'Zürich', WAW: 'Warszawa', AMS: 'Amsterdam' };
const nyVia = v => String(v || '').split(',').map(x => NY_VIA[x] || x).join(' och ');
const nyTal = n => String(n).replace('.', ',');
// Resor vars utresa redan har gått visas inte. Övriga följer sökningen (f), som är NY om inget annat sägs. NY_ALLT = inga krav, två personer.
const nyKvar = s => s.resor.filter(r => new Date(r.u.avg) > new Date());
const nyArPaket = r => r.typ === 'paket';
// Alla sätt att resa till en stad: varje resa med vart och ett av sina boenden, med pris per person och poäng (nyar/poang.js). Räknas en gång per stad.
const NY_K = new WeakMap();
const nyAlla = s => { if (!NY_K.has(s)) NY_K.set(s, s.resor.flatMap(r => r.hotell.map((h, hi) => ({ r, h, hi, pris: nyPris(r, h), po: nyPoang(s, r, h) })))); return NY_K.get(s); };
const nyOk = (s, { r, h, pris }, f) => (h.pers !== 4 || f.pers === 4) && (!f.tak || pris <= f.tak) && (!f.ut?.size || f.ut.has(r.ut.slice(8))) && (!f.hem?.size || f.hem.has(r.hem.slice(8)))
  && (!f.fran?.size || f.fran.has(r.u.fran)) && [...(f.vill || [])].every(v => NY_VILL[v].ok(s, r, h));
const nyKombo = (s, f = NY) => { const nu = new Date(); return nyAlla(s).filter(k => new Date(k.r.u.avg) > nu && nyOk(s, k, f)); };
const nyResor = (s, f = NY) => [...new Set(nyKombo(s, f).map(k => k.r))];
const nyStader = f => NYAR.d.stader.filter(s => nyKombo(s, f).length);
const nyBorta = () => NYAR.d.stader.filter(s => !nyKvar(s).length);
const nyBast = l => [...l].sort((a, b) => b.po.tot - a.po.tot || a.pris - b.pris)[0];
const nyBilligast = l => [...l].sort((a, b) => a.pris - b.pris || b.po.tot - a.po.tot)[0];
const nyMin = (s, f) => nyBilligast(nyKombo(s, f)).pris;
const nyMax = (s, f) => nyBast(nyKombo(s, f)).po.tot;
// Det som kortet visar: eget val, annars billigaste resan (sorterat på pris) eller den med bäst poäng
const nyValj = l => (NY.sort === 'pris' ? nyBilligast : nyBast)(l);
function nyValt(s) {
  const l = nyKombo(s), v = NY.val[s.id], valj = nyValj;
  return (v && l.find(k => k.r === v.r && k.h === v.h)) || (v && valj(l.filter(k => k.r === v.r))) || valj(l);
}
const nySlut = () => !nyStader(NY_ALLT).length;

// Röster: { namn: { t: sekunder, r: { kaunas: 1, riga: -1 } } }. Den senaste versionen av en persons röster gäller.
let NY_ROST = {}; try { NY_ROST = JSON.parse(localStorage.getItem('nyar-roster')) || {}; } catch (e) {}
const nySpara = () => { try { localStorage.setItem('nyar-roster', JSON.stringify(NY_ROST)); } catch (e) {} };
const nyKod = s => s.id.replace('nyar-', '');
const nyVem = (s, v) => Object.keys(NY_ROST).filter(n => NY_ROST[n].r[nyKod(s)] === v);
const nyUpp = s => nyVem(s, 1), nyNer = s => nyVem(s, -1);
const nyNu = () => Math.floor(Date.now() / 1000);
// Länken: personer med & emellan, "namn.tid.stad.stad.-stad". Tecken som chattappar gör om till fetstil m.m. kodas också.
const nyKoda = n => encodeURIComponent(n).replace(/[.!~*'()_]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const nyUrl = () => {
  const p = Object.entries(NY_ROST).map(([n, v]) => [nyKoda(n), v.t.toString(36), ...Object.entries(v.r).map(([k, r]) => (r < 0 ? '-' : '') + k)].join('.'));
  return location.origin + location.pathname + '#/nyar' + (p.length ? '?r=' + p.join('&') : '');
};
function nyLas(q) {
  const ut = {};
  for (const del of q.replace(/^r=/, '').split('&').slice(0, 60)) {
    const [n, t, ...st] = del.split('.'); let namn = ''; try { namn = decodeURIComponent(n).trim().slice(0, 40); } catch (e) {}
    const tid = /^[0-9a-z]{1,8}$/.test(t || '') ? parseInt(t, 36) : 0; if (!namn || namn === '__proto__' || !(tid > 0)) continue;
    const r = {}; for (const x of st) if (/^-?[a-z]{2,20}$/.test(x)) r[x.replace('-', '')] = x[0] === '-' ? -1 : 1;
    ut[namn] = { t: Math.min(tid, nyNu()), r };
  }
  return ut;
}
// Lägger in rösterna från en öppnad länk
window.nyTaEmot = () => {
  if (!NY_LANK) return; const nya = nyLas(NY_LANK); NY_LANK = null; const vem = [];
  for (const [n, v] of Object.entries(nya)) if (!(NY_ROST[n]?.t >= v.t)) { NY_ROST[n] = v; if (Object.keys(v.r).length) vem.push(n); }
  if (vem.length) NY.nya = vem;
  nySpara(); nyarKort();
};
function nyRosta(id, v) {
  const n = stNamn(), k = id.replace('nyar-', ''), p = NY_ROST[n] || { r: {} }, r = { ...p.r };
  if (r[k] === v) delete r[k]; else r[k] = v;
  NY_ROST[n] = { t: Math.max(nyNu(), (p.t || 0) + 1), r }; nySpara(); renderNyar(); nyarKort();
}
// Har jag röster som ännu inte finns i en länk jag har delat?
const nyOskickat = () => { const p = NY_ROST[stNamn()]; let s = 0; try { s = +localStorage.getItem('nyar-skickat') || 0; } catch (e) {} return !!p && p.t > s; };

async function loadNyar() {
  NYAR = { laddar: true };
  try {
    const get = p => fetch(p + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
    const d = await get('data/nyar.json');
    NYAR = d ? { d } : { fel: true };
  } catch (e) { NYAR = { fel: true }; }
  if (NYAR.d && nySlut()) document.querySelectorAll('[data-v="nyar"], #ov-nyar, #till-nyar').forEach(x => x.classList.add('hide'));
  nyarKort(); if (location.hash === '#/nyar') renderNyar();
  if (NYAR.d && !nySlut()) nyVader();
}

// Sortering: flest gillningar, sedan minst nedröstningar, sedan vår egen ordning
const nyRank = (a, b) => nyUpp(b).length - nyUpp(a).length || nyNer(a).length - nyNer(b).length || a.ordning - b.ordning;
const nySort = l => { const m = new Map(l.map(s => [s, { p: nyMin(s), po: nyMax(s) }])), g = s => m.get(s);
  return [...l].sort(NY.sort === 'pris' ? (a, b) => g(a).p - g(b).p : NY.sort === 'fest' ? (a, b) => b.betyg - a.betyg || g(b).po - g(a).po : NY.sort === 'poang' ? (a, b) => g(b).po - g(a).po || g(a).p - g(b).p : nyRank); };

// fyra: boendet är för fyra, då räknas en hytt för fyra på båten (f.pris4) när den finns
function nyFlyg(f0, namn, fyra) {
  const f = fyra && f0.pris4 ? { ...f0, pris: f0.pris4, url: f0.url4 || f0.url } : f0;
  const nasta = f.avg.slice(0, 10) !== f.ank.slice(0, 10);
  const inre = `<b>${namn}</b><span class="ny-t"><span class="num">${nyDag(f.avg)} ${f.avg.slice(11)}–${f.ank.slice(11)}</span>${nasta ? ` <span class="mute">(${nyDag(f.ank)})</span>` : ''}
    <span class="sub">${f.satt ? `${nyStor(esc(f.satt))} med ${esc(f.bolag)}, ` : esc(f.bolag) + ' '}${esc(f.fran)}–${esc(f.till)}${f.byten ? (f.via ? `, byte i ${esc(nyVia(f.via))}` : `, ${f.byten === 1 ? 'ett byte' : f.byten + ' byten'}`) : f.satt === 'båt' ? '' : ', direkt'}${f !== f0 ? ', en hytt för fyra' : ''}</span></span>${f.pris ? `<span class="num ny-hp">${kr(f.pris)}<span class="sub">per person</span></span>` : ''}`;
  const rad = f.url ? `<a class="ny-rad" href="${esc(f.url)}" ${EXT}>${inre}</a>` : `<div class="ny-rad">${inre}</div>`, a = f.anslut;
  // Anslutningsbussen mellan flygplatsen och staden, när flygplatsen ligger i en annan stad
  const buss = a ? `<a class="ny-rad" href="${esc(a.url)}" ${EXT}><b>Buss</b><span class="ny-t"><span class="num">${nyDag(a.avg)} ${a.avg.slice(11)}–${a.ank.slice(11)}</span><span class="sub">${esc(a.bolag)} ${esc(a.fran)}–${esc(a.till)}</span></span><span class="num ny-hp">${kr(a.pris)}<span class="sub">per person</span></span></a>` : '';
  return namn === 'Hem' ? buss + rad : rad + buss;
}
// Bokningslänken: fyra personer i dubbelrum behöver två rum
const nyBoka = h => NY.pers === 4 && !h.pers ? h.url.replace('group_adults=2&no_rooms=1', 'group_adults=4&no_rooms=2') : h.url;
// En hotellrad: cirkeln väljer hotellet (pris och poäng räknas om), namnet leder till bokningssidan.
// Priset är alltid per person: rummet delat på två (h.pers = 4: på fyra), eller hela paketet med flyg. Datan har rummets pris (h.pris, h.medlem).
function nyHotell(s, k, valt, varde) {
  const h = k.h, r = k.r, id = esc(s.id), km = h.km == null ? '' : nyTal(h.km < 1 ? Math.round(h.km * 1000) + ' m' : h.km + ' km') + ' från centrum';
  const st = h.st ? `<span class="ny-st" role="img" aria-label="${nyTal(h.st)} ${h.st === 1 ? 'stjärna' : 'stjärnor'}">${'★'.repeat(Math.floor(h.st))}${h.st % 1 ? '½' : ''}</span>` : '';
  const sub = [h.betyg ? `betyg ${nyTal(h.betyg.toFixed(1))}` : 'betyg saknas', km, h.omr && !h.km ? esc(h.omr) : '', h.rum ? esc(h.rum) : NY.pers === 4 ? 'två dubbelrum' : '', h.frukost ? 'frukost ingår' : '', h.sajt ? 'hos ' + esc(h.sajt) : '', h.medlem ? `${kr(Math.round(h.medlem / (h.pers || 2))).replace(/\s/g, "\u00a0")} med gratis Booking-konto` : ''].filter(Boolean).join(' · ');
  return `<div class="ny-rad ny-ho${valt ? ' on' : ''}"><button type="button" class="ny-pick" data-nyho="${k.hi}" data-id="${id}" aria-pressed="${valt}" aria-label="Räkna med ${esc(h.namn)}"></button>
    <span class="ny-t">${h.url ? `<a href="${esc(nyBoka(h))}" ${EXT}>${esc(h.namn)}</a>` : esc(h.namn)} ${st}${varde ? ' <span class="ny-varde">Mest för pengarna</span>' : ''}<span class="sub">${sub}</span></span>
    <span class="num ny-hp">${kr(h.pp ?? Math.round(h.pris / (h.pers || 2)))}<span class="sub">per person${h.pp ? '<br>med ' + nyLista2(nyFard(r)) : h.pers === 4 ? '<br>delat på fyra' : ''}</span></span></div>`;
}
// Poängen med uppdelning: vad resan får per kriterium och varför
function nyPoangRuta(s, k) {
  const l = k.po.delar, id = esc(s.id), topp = [...l].sort((a, b) => b.p / b.max - a.p / a.max), svag = topp[topp.length - 1];
  return `<details class="ny-po" data-nypo="${id}"${NY.oppen.has(s.id) ? ' open' : ''}><summary><b class="num">${k.po.tot}</b><span>poäng av 100<span class="sub">Starkast: ${topp.slice(0, 2).map(d => d.namn.toLowerCase()).join(' och ')}. Svagast: ${svag.namn.toLowerCase()}.</span></span></summary>
    <ul>${l.map(d => `<li><span>${d.namn}</span><i style="--p:${Math.round(d.p / d.max * 100)}%"></i><span class="num">${nyTal(d.p)}/${d.max}</span><span class="sub">${esc(d.varfor)}</span></li>`).join('')}</ul></details>`;
}
// Datumen, grupperade efter hemresedag
function nyDatum(s, k, alla) {
  const rs = nyResor(s); if (rs.length < 2) return '';
  const knapp = (x, n) => { const typ = [x.u.fran !== 'ARN' && !x.u.satt && NY.fran.size !== 1 ? 'från ' + nyFpl(x.u.fran) : '', nyMark(x) ? nyLista2(nyFard(x)) : '', nyArPaket(x) ? 'paket' : '', x.etikett ? x.etikett.toLowerCase().replace('malmö', 'Malmö') : '', x.natt ? 'nattflyg' : ''].filter(Boolean).join(', ');
    return `<button type="button" data-nyval="${n}" data-id="${esc(s.id)}" aria-pressed="${x === k.r}">${dm(x.ut)} <b class="num">${kr(x === k.r ? k.pris : nyValj(alla.filter(y => y.r === x)).pris)}</b>${typ ? ` <span>${esc(typ)}</span>` : ''}</button>`; };
  // Två utresor per hemresedag räcker för det mesta (de som sorteringen sätter överst, och den valda). Resten visas på begäran.
  const alltid = NY.datum.has(s.id), hemma = d => rs.map((x, n) => [x, n]).filter(([x]) => x.hem === d), basta = l => { const m = new Map(l.map(([x]) => [x, nyValj(alla.filter(y => y.r === x))])), v = [...m].sort(([, a], [, b]) => nyValj([a, b]) === a ? -1 : 1).slice(0, 2).map(([x]) => x); return l.filter(([x]) => x === k.r || v.includes(x)); };
  const dagar = [...new Set(rs.map(x => x.hem))].sort().map(d => [d, alltid ? hemma(d) : basta(hemma(d))]), dolda = rs.length - dagar.reduce((n, [, l]) => n + l.length, 0);
  return `<div class="ny-dat">${dagar.map(([d, l]) => `<div role="group" aria-label="Hem ${dm(d)}, välj utresa"><span>Hem ${dm(d)}</span><div>${l.sort(([a], [b]) => a.ut.localeCompare(b.ut)).map(([x, n]) => knapp(x, n)).join('')}</div></div>`).join('')}${dolda || alltid ? `<button type="button" class="linkbtn ny-fler" data-nydatum data-id="${esc(s.id)}">${alltid ? 'Visa färre utresor' : `Visa ${dolda} ${dolda === 1 ? 'utresa' : 'utresor'} till`}</button>` : ''}</div>`;
}
// Nyårsguiden: en ruta per stad som följer kvällen från förkvällen till dagarna efter. Avsnitt: [rubrik, [typ, etikett] …] ur stadens natt och mat.
const NY_GUIDE = [
  ['Förkvällen', ['kvall', '']],
  ['Mat och dryck', ['ratt', 'Det här äter man på nyår'], ['enkelt', 'Utan bokning'], ['middag', 'Nyårsmiddag'], ['skal', 'Att skåla med']],
  ['Tolvslaget', ['tolv', 'Här ska ni stå'], ['alternativ', 'Plan B'], ['sed', 'Nyårssed']],
  ['Efter midnatt', ['efter', 'Fortsätt här'], ['hem', 'Vägen hem']],
];
const NY_KARTA = 'https://www.google.com/maps/';
const nyKarta = p => NY_KARTA + 'search/?api=1&query=' + encodeURIComponent(p);
// Kvällens rutt i Google Maps: från det valda boendet via maten och festplatsen. Kartan i mobilen klarar högst tre stopp på vägen. Ligger festen långt bort visas kollektivtrafiken dit i stället.
// Matställen som stänger senast kl. 18 hoppas över. langt på festplatsen: den ligger för långt från centrum för att gå.
function nyRutt(s) {
  const { h } = nyValt(s), dagtid = x => { const slut = +(x.kl || '').match(/(\d{1,2})(?:\.\d\d)?(?!.*\d)/)?.[1]; return x.typ === 'enkelt' && slut > 6 && slut <= 18; };
  const post = t => [...(s.natt || []), ...(s.mat || [])].find(x => x.typ === t && x.plats && !dagtid(x)), hitta = t => post(t)?.plats, tolv = hitta('tolv'); if (!tolv) return null;
  const fran = h.pos ? 'origin=' + encodeURIComponent(h.pos) : '', lank = o => NY_KARTA + 'dir/?' + new URLSearchParams({ api: 1, ...o }) + (fran && '&' + fran);
  if (h.kmf > 3.5 || post('tolv').langt) return h.pos ? { namn: 'Vägen från boendet till festen', url: lank({ destination: tolv, travelmode: 'transit' }) } : null;
  const via = ['kvall', 'enkelt', 'tolv', 'efter'].map(hitta).filter((p, n, l) => p && l.findIndex(x => x?.toLowerCase() === p.toLowerCase()) === n); if (via.length < 2) return null;
  return { namn: 'Kvällens rutt på kartan', url: lank({ destination: via.pop(), waypoints: via.slice(-3).join('|'), travelmode: 'walking' }) };
}
// Prognosen för tolvslaget hämtas av besökarens webbläsare från Open-Meteo (gratis, utan nyckel). Bara städernas lägen skickas. Går det inte visas inget väder.
const NY_VADER = {}, NY_WMO = [[0, 'klart'], [2, 'lätta moln'], [3, 'mulet'], [48, 'dimma'], [57, 'duggregn'], [67, 'regn'], [77, 'snö'], [82, 'regnskurar'], [86, 'snöbyar'], [99, 'åska']];
async function nyVader() {
  try {
    const l = NYAR.d.stader.filter(s => s.pos), p = l.map(s => s.pos.split(',')), ar = +NYAR.d.hamtat.slice(0, 4) + 1, h = ar + '-01-01T00:00';
    const v = await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: p.map(x => x[0]).join(), longitude: p.map(x => x[1]).join(), hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m', wind_speed_unit: 'ms', timezone: 'auto', start_hour: h, end_hour: h })).then(r => r.ok ? r.json() : null);
    [v].flat().forEach((x, n) => { const q = k => x?.hourly?.[k]?.[0]; if (q('temperature_2m') != null) NY_VADER[l[n].id] = { t: Math.round(q('temperature_2m')), k: Math.round(q('apparent_temperature')), r: q('precipitation_probability'), v: Math.round(q('wind_speed_10m')), s: NY_WMO.find(([k]) => q('weather_code') <= k)?.[1] }; });
    if (location.hash === '#/nyar') $('ny-ut') && ($('ny-ut').innerHTML = nyResultat());
  } catch (e) {}
}
const nyGrad = t => (t < 0 ? '−' : '') + Math.abs(t) + '°';
const nyGuidePost = (t, etikett) => `<li>${etikett || t.kl ? `<span class="ny-nar">${esc(nyStor([etikett, t.kl].filter(Boolean).join(', ')))}</span>` : ''}<a class="ny-g-r" href="${esc(t.url)}" ${EXT}>${esc(t.rubrik)}</a>${t.boka ? '<span class="ny-varde">Boka</span>' : ''}<p>${esc(t.text)}</p>${t.pris || t.plats ? `<span class="ny-g-m">${t.pris ? `<span>${esc(nyStor(t.pris))}</span>` : ''}${t.plats ? `<a href="${esc(nyKarta(t.plats))}" ${EXT} aria-label="${esc(t.rubrik)} på kartan">Karta</a>` : ''}</span>` : ''}</li>`;
function nyGuide(s) {
  const alla = [...(s.natt || []), ...(s.mat || [])], v = NY_VADER[s.id], rutt = nyRutt(s);
  const del = (rubrik, rader, fore = '') => rader || fore ? `<section class="ny-g-del${rubrik === 'Tolvslaget' ? ' natt' : ''}"><h3>${rubrik}</h3><div>${fore}${rader ? `<ul>${rader}</ul>` : ''}</div></section>` : '';
  const program = `<p class="ny-g-prog">${esc(s.text)} <a href="${esc(s.kalla.url)}" ${EXT}>${esc(s.kalla.namn)}</a>${s.bekraftat ? '' : ' (årets program är inte bekräftat av staden)'}</p>${s.viktigt ? `<a class="ny-viktigt" href="${esc(s.viktigtUrl)}" ${EXT}>${esc(s.viktigt)}</a>` : ''}`;
  const vader = v ? `<p class="ny-g-vader"><b>${nyGrad(v.t)}</b><span>${esc(nyStor(v.s || 'okänt väder'))}, känns som ${nyGrad(v.k)}, vind ${v.v} m/s${v.r == null ? '' : v.r < 10 ? ' och troligen uppehåll' : ` och ${v.r} % risk för regn eller snö`}. <a href="https://open-meteo.com/" ${EXT}>Prognos kl. 00 från Open-Meteo</a></span></p>` : '';
  return `<div class="ny-g-topp"><h2 id="ny-g-h">Nyår i ${esc(s.namn)}</h2><button type="button" class="ny-g-stang" data-nystang aria-label="Stäng guiden"></button></div>
    ${rutt ? `<a class="ny-boka" href="${esc(rutt.url)}" ${EXT}>${rutt.namn}</a>` : ''}
    ${NY_GUIDE.map(([rubrik, ...typer]) => del(rubrik, typer.flatMap(([typ, etikett]) => alla.filter(t => t.typ === typ).map(t => nyGuidePost(t, etikett))).join(''), rubrik === 'Tolvslaget' ? vader + program : '')).join('')}
    ${del('Dagarna efter', alla.filter(t => t.typ === 'frukost').map(t => nyGuidePost(t, '1 jan')).join('') + (s.tips || []).map(t => nyGuidePost(t, t.nar)).join(''))}
    <p class="ny-g-fot">Rubrikerna leder till källan. Kolla tiderna där innan ni går, för mycket ändras kring nyår.</p>`;
}
const nyGuideRuta = document.createElement('dialog'); nyGuideRuta.className = 'ny-guide'; nyGuideRuta.setAttribute('aria-labelledby', 'ny-g-h'); $('v-nyar').append(nyGuideRuta);
const nyGuideKnapp = s => `<button type="button" class="ny-g-knapp" data-nyguide="${esc(s.id)}" aria-haspopup="dialog"><b>Nyårsguide</b><span>${!s.natt?.some(t => t.typ === 'tolv') ? 'Programmet, vädret och tips för dagarna efter' : s.mat ? 'Var ni ska stå, vad ni ska äta och vägen hem' : 'Var ni ska stå, vart ni går sen och vägen hem'}</span></button>`;
function nyKort(s) {
  const M = NYAR.d.max, k = nyValt(s), r = k.r, alla = nyKombo(s), har = alla.filter(x => x.r === r).sort((a, b) => a.pris - b.pris), min = har[0], varde = [...har].sort((a, b) => nyVarde(b) - nyVarde(a))[0];
  const syns = NY.hotell.has(s.id) || har.length < 4 ? har : har.filter(x => x.h === k.h || x === min || x === varde);
  const ner = nyNer(s), upp = nyUpp(s), jag = stNamn(), eN = ner.includes(jag), eU = upp.includes(jag), id = esc(s.id);
  const vote = `<div class="st-vote"><button type="button" class="upp${eU ? ' on' : ''}" data-nyrost="1" data-id="${id}" aria-pressed="${eU}" aria-label="Gilla ${esc(s.namn)}" title="${eU ? 'Du gillar den – tryck för att ångra' : 'Gilla'}"><span class="e">👍</span>${upp.length || ''}</button><button type="button" class="ner${eN ? ' on' : ''}" data-nyrost="-1" data-id="${id}" aria-pressed="${eN}" aria-label="Rösta ner ${esc(s.namn)}" title="${eN ? 'Du har röstat ner den – tryck för att ångra' : 'Rösta ner'}"><span class="e">👎</span>${ner.length || ''}</button></div>`;
  const fyr = { ja: '🎆 Fyrverkeri', show: '🎆 Pyroshow', privat: '🎇 Privata raketer' }[s.fyrverkeri];
  const tags = `<div class="st-tag">${k.pris <= M ? `<span class="ok">Under ${kr(M)}</span>` : ''}${fyr ? `<span>${fyr}</span>` : ''}</div>`;
  const gal = stGal({ bilder: [s.bild.url, k.h.bild].filter(Boolean), typ: 'Nyår', ort: s.namn }, s.bild.sida).replace('<div class="st-gal">', `<div class="st-gal">${tags}${vote}`);
  return `<article class="st-card ny-kort${upp.length > ner.length ? ' gillad' : ''}${ner.length > upp.length ? ' ned' : ''}" id="${id}" tabindex="-1">${gal}
    <div class="st-body"><div class="st-top"><div><strong>${esc(s.namn)}</strong><span class="sub">${esc(s.land)} · nyårsfest ${s.betyg} av 5${NY_VADER[s.id] ? `<br>${nyGrad(NY_VADER[s.id].t)} och ${NY_VADER[s.id].s || 'okänt väder'} vid tolvslaget` : ''}</span></div>
      <div class="st-pr"><b class="num${k.pris <= M ? ' good' : ''}">${kr(k.pris)}</b><span>totalt per person</span></div></div>
      ${upp.length || ner.length ? `<div class="st-rost">${upp.length ? `<span class="st-namn-upp">👍 ${esc(upp.join(', '))}</span>` : ''}${ner.length ? `<span class="st-namn-ner">👎 ${esc(ner.join(', '))}</span>` : ''}</div>` : ''}
      ${nyPoangRuta(s, k)}
      <p class="ny-text">${esc(s.text)} <a href="${esc(s.kalla.url)}" ${EXT}>${esc(s.kalla.namn)}</a>${s.bekraftat ? '' : ' <span class="mute">(årets program är inte bekräftat av staden)</span>'}</p>
      ${nyGuideKnapp(s)}
      ${s.viktigt ? `<a class="ny-viktigt" href="${esc(s.viktigtUrl)}" ${EXT}>${esc(s.viktigt)}</a>` : ''}
      ${nyDatum(s, k, alla)}
      <div class="ny-resa">${nyFlyg(r.u, 'Ut', k.h.pers === 4)}${nyFlyg(r.h, 'Hem', k.h.pers === 4)}${syns.map(x => nyHotell(s, x, x.h === k.h, har.length > 1 && x === varde)).join('')}${r.tillagg ? `<a class="ny-rad" href="${esc(r.tillagg.url)}" ${EXT}><b>Tåg</b><span class="ny-t">${esc(r.tillagg.text)}<span class="sub">${esc(r.tillagg.info)}</span></span><span class="num ny-hp">${kr(r.tillagg.pris)}<span class="sub">per person</span></span></a>` : ''}
        <div class="ny-sum"><span>Totalt per person<span class="sub">${nyLista2([...nyFard(r), `${r.natter} ${r.natter === 1 ? 'hotellnatt' : 'hotellnätter'}`])}${nyArPaket(r) ? ' i samma paket' : ''}</span></span><b class="num">${kr(k.pris)}</b></div></div>
      ${har.length > 3 && (syns.length < har.length || NY.hotell.has(s.id)) ? `<button type="button" class="linkbtn ny-fler" data-nyfler data-id="${id}">${syns.length < har.length ? `Visa ${har.length - syns.length} hotell till` : 'Visa färre hotell'}</button>` : ''}
      <div class="st-not">${r.natt && r.u.via ? ` Natten mot ${dm(r.u.ank)} tillbringas på flygplatsen i ${esc(nyVia(r.u.via))}.` : ''}${!nyArPaket(r) && r.u.bolag !== r.h.bolag ? ` ${nyMark(r) ? 'Ut- och hemresan' : 'Flygen'} bokas var för sig.` : ''}${!nyMark(r) && r.u.fran !== r.h.till ? ` Du flyger ut från ${esc(nyFpl(r.u.fran))} och landar på ${esc(nyFpl(r.h.till))}.` : ''}${r.obs ? ' ' + esc(r.obs) : ''}${NY.pers === 4 && nyArPaket(r) && !k.h.pers ? ' Paketet gäller två personer, så boka två likadana.' : ''}</div>
      ${nyArPaket(r) ? `<a class="ny-boka" href="${esc(k.h.url)}" ${EXT}>Se paketet hos ${esc(r.arr)}</a>` : ''}
    </div></article>`;
}
// Listan: en rad per stad att jämföra i. Ett tryck öppnar stadens kort.
function nyLista(l) {
  return `<div class="ny-lh"><span>Poäng</span><span>Stad</span><span>Totalt per person</span></div><ol class="ny-lista">${l.map(s => { const { r, h, pris, po } = nyValt(s), n = nyUpp(s).length, byten = Math.max(r.u.byten || 0, r.h.byten || 0);
    const sub = [`${dm(r.ut)}–${dm(r.hem)}`, h.st ? `${nyTal(h.st)} ${h.st === 1 ? 'stjärna' : 'stjärnor'}` : '', h.betyg ? `betyg ${nyTal(h.betyg.toFixed(1))}` : '', nyMark(r) ? nyLista2(nyFard(r)) : `${byten ? 'byte' : 'direktflyg'}${r.u.fran === 'ARN' ? '' : ' från ' + esc(nyFpl(r.u.fran))}`, nyArPaket(r) ? 'paket' : ''].filter(Boolean).join(' · ');
    return `<li><button type="button" data-nygo="${esc(s.id)}"><b class="num">${po.tot}</b><span class="ny-t"><strong>${esc(s.namn)}</strong>${n ? ` <span class="st-namn-upp">👍 ${n}</span>` : ''}<span class="sub">${sub}</span></span><span class="num${pris <= NYAR.d.max ? ' good' : ''}">${kr(pris)}</span></button></li>`; }).join('')}</ol>`;
}
function nyTopp() {
  const l = nyStader(NY_ALLT).filter(s => nyUpp(s).length).sort(nyRank).slice(0, 5);
  if (!l.length) return '<div class="ny-topp tom">Tryck 👍 på de städer du vill till och dela sedan länken i gruppchatten. Rösterna följer med, och alla som öppnar den kan lägga till sina.</div>';
  return `<ol class="ny-topp">${l.map(s => `<li><button type="button" data-nygo="${esc(s.id)}"><strong>${esc(s.namn)}</strong> <span class="st-namn-upp">👍 ${nyUpp(s).length}</span>${nyNer(s).length ? ` <span class="st-namn-ner">👎 ${nyNer(s).length}</span>` : ''}<span class="sub">${esc(nyUpp(s).join(', '))} · från ${kr(nyMin(s, NY_ALLT))}</span></button></li>`).join('')}</ol>`;
}
// Sökpanelen: dagarna på var sin sida om tolvslaget, prisreglaget med en prick per stad, och önskemålen
const nyLagst = f => { const l = NYAR.d.stader.flatMap(s => nyKombo(s, f).map(k => k.pris)); return l.length ? Math.min(...l) : 0; };
const nyTolv = `<svg class="ny-tolv" viewBox="-30 -30 60 60" aria-hidden="true"><path d="${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, r = i % 3 ? 24 : 29, x = n => (n * Math.sin(a)).toFixed(1) + ' ' + (-n * Math.cos(a)).toFixed(1); return `M${x(19)}L${x(r)}`; }).join('')}"/><circle r="15"/><text y="5">12</text></svg>`;
function nyDagar() {
  const dag = (sida, d) => { const p = nyLagst({ ...NY, [sida]: new Set([d]) }), vald = NY[sida].has(d), datum = (sida === 'ut' ? '2026-12-' : '2027-01-') + d;
    return `<button type="button" data-nydag="${sida}-${d}" aria-pressed="${vald}"${p || vald ? '' : ' disabled'} aria-label="${sida === 'ut' ? 'Ut' : 'Hem'} ${nyDag(datum)}${p ? ', från ' + kr(p) : ', inga resor'}"><span>${NY_DAG[new Date(datum + 'T12:00').getDay()]}</span><b>${+d}</b><span class="num">${p ? kr(p).replace(/\s?kr/, '') : '–'}</span></button>`; };
  const sida = (k, namn) => `<div class="ny-sida" role="group" aria-label="${namn}"><span class="ny-lab">${namn}</span><div>${NY_DAGAR[k].map(d => dag(k, d)).join('')}</div></div>`;
  return sida('ut', 'Ut i december') + nyTolv + sida('hem', 'Hem i januari');
}
// Reglagets ändar: billigaste resan och den dyraste av städernas billigaste. Längst till höger = inget tak.
const nySpann = () => { const l = NYAR.d.stader.map(s => nyKombo(s, { pers: 4 }).map(k => k.pris)).filter(l => l.length).map(l => Math.min(...l)); return [Math.floor(Math.min(...l) / 100) * 100, Math.ceil(Math.max(...l) / 100) * 100 + 100]; };
const nyTakText = () => NY.tak ? `Högst ${kr(NY.tak)} per person` : 'Alla priser';
function nyPrickar() {
  const [lo, hi] = nySpann(), n = 30, kol = Array.from({ length: n + 1 }, () => []);
  for (const s of nyStader({ ...NY, tak: 0 })) { const p = nyMin(s, { ...NY, tak: 0 }); kol[Math.min(n, Math.max(0, Math.round((p - lo) / (hi - lo) * n)))].push([p, s.namn]); }
  return kol.map(l => `<span>${l.sort((a, b) => a[0] - b[0]).map(([p, namn]) => `<i data-p="${p}"${NY.tak && p > NY.tak ? ' class="over"' : ''} title="${esc(namn)} från ${kr(p)}"></i>`).join('')}</span>`).join('');
}
function nyOnskemal() {
  const chip = (k, v) => { const n = nyStader({ ...NY, vill: new Set([...NY.vill, k]) }).length, pa = NY.vill.has(k); return `<button type="button" data-nyvill="${k}" aria-pressed="${pa}"${n || pa ? '' : ' disabled'}>${v.namn} <span class="num" title="${n} städer">${n}</span></button>`; };
  const V = Object.entries(NY_VILL), fpl = nyFran(), forst = V.filter(([k, v]) => v.forst || (!NY.fler && NY.vill.has(k)));
  const flyg = fpl.length > 1 ? `<div class="ny-grupp"><span class="ny-lab">Flyg från</span><div class="ny-chips" role="group" aria-label="Flyg från">${fpl.map(k => `<button type="button" data-nyfran="${esc(k)}" aria-pressed="${NY.fran.has(k)}">${esc(nyFpl(k))} <span class="num">${nyStader({ ...NY, fran: new Set([k]) }).length}</span></button>`).join('')}</div></div>` : '';
  const fler = `<button type="button" class="ny-merval" data-nymer aria-expanded="${NY.fler}">${NY.fler ? 'Färre val' : `Fler val${NY.fran.size ? ' (flygplats vald)' : ''}`}</button>`;
  if (!NY.fler) return `<div class="ny-chips" role="group" aria-label="Önskemål">${forst.map(([k, v]) => chip(k, v)).join('')}${fler}</div>`;
  return `<div class="ny-grupper">${['Firandet', 'Resan', 'Boendet'].map(g => `<div class="ny-grupp"><span class="ny-lab">${g}</span><div class="ny-chips" role="group" aria-label="${g}">${V.filter(([, v]) => v.g === g).map(([k, v]) => chip(k, v)).join('')}</div></div>`).join('')}${flyg}</div>${fler}`;
}
// Små lättnader som ger fler städer, de som ger mest först
function nyNastan(har) {
  const ut = [], prova = (text, andring) => { const n = nyStader({ ...NY, ...andring }).length - har.length; if (n > 0) ut.push({ text, n, andring }); };
  if (NY.tak) { const p = nyStader({ ...NY, tak: 0 }).filter(s => !har.includes(s)).map(s => nyMin(s, { ...NY, tak: 0 })).sort((a, b) => a - b), tre = p[Math.min(2, p.length - 1)]; if (p.length) { const till = Math.ceil((tre <= NY.tak + 800 ? tre : p[0]) / 100) * 100; prova(`Höj till ${kr(till)}`, { tak: till }); } }
  for (const [sida, dagar] of Object.entries(NY_DAGAR)) if (NY[sida].size) for (const d of dagar) if (!NY[sida].has(d)) prova(sida === 'ut' ? `Res ut redan ${+d} dec`.replace('redan 31', '31') : `Ta med hemresa ${+d} jan`, { [sida]: new Set([...NY[sida], d]) });
  for (const v of NY.vill) prova(`Släpp på ”${NY_VILL[v].namn.toLowerCase()}”`, { vill: nyVaxla(NY.vill, v) });
  if (NY.fran.size) prova('Alla flygplatser', { fran: new Set() });
  return ut.sort((a, b) => b.n - a.n).slice(0, 3);
}
const nySeg = (namn, attr, l, vald) => `<div class="seg" role="group" aria-label="${namn}">${l.map(([k, n]) => `<button type="button" ${attr}="${k}" aria-pressed="${vald === k}">${n}</button>`).join('')}</div>`;
function nyResultat() {
  const alla = nySort(nyStader()), nagot = nyNagot(), utan = nagot ? nyStader(NY_ALLT).filter(s => !alla.includes(s)).map(s => s.namn) : [], borta = nyBorta().map(s => s.namn), antal = alla.reduce((n, s) => n + nyResor(s).length, 0);
  const om = { poang: 'Poängen väger ihop pris, nyårsfirande, boende, läge, dagar och restider. Öppna den på ett kort för att se varför.', pris: 'Varje stad visas med sin billigaste resa.', fest: 'Vår bedömning av årets program: fyrverkeri, stadsfest och om det är gratis.', gillade: 'Flest 👍 först.' }[NY.sort];
  NY.forslag = nagot ? nyNastan(alla) : [];
  const forslag = NY.forslag.length ? `<div class="ny-nastan"><span>${alla.length ? 'Få fler att välja på:' : 'Ändra en sak så finns det resor:'}</span>${NY.forslag.map((f, i) => `<button type="button" data-nynastan="${i}">${esc(f.text)} <span>+${f.n} ${f.n === 1 ? 'stad' : 'städer'}</span></button>`).join('')}</div>` : '';
  return `<div class="ny-res"><h3>${alla.length} ${alla.length === 1 ? 'stad' : 'städer'}<span>, ${antal} ${antal === 1 ? 'resa' : 'resor'}</span></h3>${nagot ? '<button type="button" class="linkbtn" data-nyrensa>Rensa alla val</button>' : ''}
      <label class="ny-sort">Visa först <select id="ny-sort">${[['poang', 'bäst poäng'], ['pris', 'lägst pris'], ['fest', 'bäst nyårsfest'], ['gillade', 'flest gillningar']].map(([k, n]) => `<option value="${k}"${NY.sort === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${nySeg('Visa som', 'data-nyvy', [['kort', 'Kort'], ['lista', 'Lista']], NY.vy)}</div>
    ${forslag}
    ${alla.length ? `<p class="hint ny-om">${om}</p>` : `<p class="hint ny-om">Inga resor passar alla valen.${NY.forslag.length ? '' : ' Rensa valen och börja om.'}</p>`}
    ${!alla.length ? '' : NY.vy === 'lista' ? nyLista(alla) : `<div class="st-grid ny-grid">${alla.map(nyKort).join('')}</div>`}
    ${utan.length && alla.length ? `<p class="hint ny-om">Inget som passar valen till ${esc(utan.join(', '))}.</p>` : ''}
    ${borta.length ? `<p class="hint ny-om">Resorna till ${esc(borta.join(', '))} har redan avgått.</p>` : ''}`;
}
function renderNyar() {
  const el = $('nyar'); if (!el) return;
  if (!NYAR || NYAR.laddar) { el.innerHTML = '<p class="st-intro">Hämtar nyårsresorna …</p>'; return; }
  if (NYAR.fel) { el.innerHTML = '<p class="st-intro">Nyårsresorna kunde inte laddas just nu. Ladda om sidan om en stund.</p>'; return; }
  if (nySlut()) { el.innerHTML = '<p class="st-intro">Alla nyårsresor har avgått.</p>'; return; }
  const d = NYAR.d, fpl = nyFran(), [lo, hi] = nySpann(); NY.fran = new Set([...NY.fran].filter(k => fpl.includes(k))); if (NY.tak >= hi) NY.tak = 0; if (NY.tak && NY.tak < lo) NY.tak = lo;
  // Behåll det som skrivs i namnfältet när sidan ritas om
  const f = $('ny-namn'), skriver = f && document.activeElement === f, namn = f ? f.value : stNamn();
  const tid = h => `${+h.slice(8, 10)} ${MONTHS[+h.slice(5, 7) - 1]} kl. ${h.slice(11, 16)}`;
  el.innerHTML = `<h2 class="ny-h">Vart ska vi fira nyår?</h2>
    <p class="st-intro">Resa från ${esc(fpl.map(nyFpl).join(', ').replace(/, ([^,]*)$/, ' eller $1'))} och boende, <b>totalpris per person</b>. Priserna lästes av ${tid(d.hamtat)}${d.paketHamtat ? ` (paketen ${tid(d.paketHamtat)})` : ''} och ändras snabbt.</p>
    <details class="ny-info"><summary>Så har vi valt och räknat</summary><ul>
      <li>Alla resor är framme senast kl. 15 på nyårsafton, och ingen går hem före lunch på nyårsdagen.</li>
      <li>Med 2 personer delar ni ett dubbelrum. Med 4 personer visas också familjerum och lägenheter för fyra, och hotellen räknas som två dubbelrum.</li>
      <li>Flygpriserna är lästa för en person. Bokar fyra samtidigt kan de sista platserna kosta mer.</li>
      <li>Räkna med att bara en liten väska som får plats under sätet ingår på flyget. Kabinväska och incheckat bagage kostar ofta extra.</li>
      ${fpl.some(k => k !== 'ARN') ? '<li>Resan till flygplatsen ingår inte. Flygbussen till Skavsta och Västerås kostar från 229 kr och tar 80 minuter. Till Bromma går tunnelbana och tvärbana för 43 kr.</li>' : ''}
      <li>Alla priser på sidan är per person. Booking visar priset för hela rummet.</li>
      <li>100 poäng fördelas på pris 35, nyårsfirande 17, boende 14, läge 13, dagar 12 och restider 9. Hemresa 2 eller 3 januari ger fler poäng än 1 januari.</li>
      <li><b>Mest för pengarna</b> är boendet som ger mest standard och bäst läge för priset, till exempel när fyra eller fem stjärnor bara kostar lite mer än tre.</li>
      <li>Tåg, buss och båt går från Stockholm och är med där de är billigare än flyget. Hemresedagen är dagen ni lämnar staden, så med nattbåt eller nattbuss är ni hemma dagen efter.</li>
      <li>Paket är resa och hotell i samma bokning, högst ${kr(d.paketMax)} per person.</li></ul></details>
    <div class="ny-bar"><label for="ny-namn">Ditt namn</label><input id="ny-namn" type="text" maxlength="40" autocomplete="given-name" placeholder="Syns när du röstar" value="${esc(namn)}"><button type="button" class="ny-dela" data-nydela>Dela med kompisar</button></div>
    ${NY.nya ? `<div class="ny-nya" role="status">Röster från ${esc(NY.nya.join(', '))} är inlagda.</div>` : ''}
    ${nyTopp()}
    <section class="ny-sok" aria-label="Hitta resa">
      <div class="ny-vi"><span class="ny-lab">Vi är</span>${nySeg('Antal personer', 'data-nypers', [['2', '2 personer'], ['4', '4 personer']], String(NY.pers))}</div>
      <div class="ny-tidslinje" id="ny-dagar">${nyDagar()}</div>
      <div class="ny-pris"><label class="ny-lab" for="ny-tak"><b id="ny-taktext">${nyTakText()}</b><span>Varje prick är en stad</span></label>
        <div class="ny-prickar" id="ny-prickar">${nyPrickar()}</div>
        <input type="range" id="ny-tak" min="${lo}" max="${hi}" step="100" value="${NY.tak || hi}" aria-valuetext="${nyTakText()}"></div>
      <div class="ny-onska" id="ny-onska">${nyOnskemal()}</div>
    </section>
    <div id="ny-ut">${nyResultat()}</div>
    <div class="rs-fot">Stadsbilder från Wikimedia Commons: ${nyStader(NY_ALLT).map(s => `<a href="${esc(s.bild.sida)}" ${EXT}>${esc(s.namn)}</a> (${esc(s.bild.av)}, ${esc(s.bild.lic)})`).join(', ')}.</div>
    ${nyOskickat() ? '<div class="ny-skicka"><span>De andra ser inte dina röster förrän du delar länken.</span><button type="button" class="ny-dela" data-nydela>Skicka mina röster</button></div>' : ''}`;
  if (skriver) { const n = $('ny-namn'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
}
// Reglaget: texten och prickarna följer fingret, resten ritas om när det har stannat upp
let nyTakTid;
const nyTakAndra = v => { NY.tak = +v >= +$('ny-tak').max ? 0 : +v; $('ny-taktext').textContent = nyTakText(); $('ny-tak').setAttribute('aria-valuetext', nyTakText());
  for (const i of $('ny-prickar').querySelectorAll('i')) i.classList.toggle('over', !!NY.tak && +i.dataset.p > NY.tak);
  clearTimeout(nyTakTid); nyTakTid = setTimeout(() => { nySparaFilter(); $('ny-dagar').innerHTML = nyDagar(); $('ny-onska').innerHTML = nyOnskemal(); $('ny-ut').innerHTML = nyResultat(); }, 140); };
const nySparaNamn = () => { const n = ($('ny-namn')?.value || '').trim().slice(0, 40); if (n) try { localStorage.setItem('st-namn', n); } catch (e) {} return n; };
async function nyDela(b) {
  const url = nyUrl(), n = stNamn(), mina = v => nyStader(NY_ALLT).filter(s => NY_ROST[n]?.r[nyKod(s)] === v).map(s => s.namn).join(', ');
  const upp = mina(1), ner = mina(-1), klar = () => { try { localStorage.setItem('nyar-skickat', NY_ROST[n]?.t || nyNu()); } catch (e) {} };
  const text = 'Vart ska vi fira nyår?' + (upp ? ` ${n} gillar ${upp}.` : '') + (ner ? ` ${upp ? 'Inte' : n + ' vill inte till'} ${ner}.` : '') + ' Öppna länken, rösta och skicka den vidare:';
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'Vart ska vi fira nyår?', text, url }); klar(); renderNyar(); }
    else { await navigator.clipboard.writeText(text + ' ' + url); klar(); b.textContent = '✓ Kopierat – klistra in i chatten'; setTimeout(renderNyar, 2500); }
  } catch (e) { if (e.name !== 'AbortError') { prompt('Kopiera länken:', url); klar(); renderNyar(); } }
}
const nyRitaOm = fokus => { renderNyar(); $('nyar').querySelector(fokus)?.focus({ preventScroll: true }); };
// Guiden stängs med krysset, Esc eller ett tryck utanför. Den ligger utanför #nyar och påverkas inte när sidan ritas om.
nyGuideRuta.addEventListener('click', e => { if (e.target === nyGuideRuta || e.target.closest('[data-nystang]')) nyGuideRuta.close(); });
$('v-nyar').addEventListener('click', e => {
  const nav = e.target.closest('button[data-stnav]');
  if (nav) { const s = nav.parentElement.querySelector('.st-strip'); s?.scrollBy({ left: +nav.dataset.stnav * s.clientWidth, behavior: 'smooth' }); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.nyrost) {
    if (!nySparaNamn() && !stNamn()) { const n = $('ny-namn'); n.classList.add('fel'); n.placeholder = 'Skriv ditt namn först'; n.scrollIntoView({ block: 'center' }); n.focus(); return; }
    nyRosta(b.dataset.id, +b.dataset.nyrost);
  }
  else if (b.dataset.nyval || b.dataset.nyho) {
    const s = NYAR.d.stader.find(x => x.id === b.dataset.id), r = b.dataset.nyval ? nyResor(s)[+b.dataset.nyval] : nyValt(s).r;
    NY.val[s.id] = { r, h: b.dataset.nyho ? r.hotell[+b.dataset.nyho] : null }; renderNyar();
    $(s.id).querySelector(b.dataset.nyval ? `[data-nyval="${b.dataset.nyval}"]` : `[data-nyho="${b.dataset.nyho}"]`)?.focus({ preventScroll: true });
  }
  else if ('nyfler' in b.dataset || 'nydatum' in b.dataset) { const id = b.dataset.id, [m, a] = 'nyfler' in b.dataset ? [NY.hotell, '[data-nyfler]'] : [NY.datum, '[data-nydatum]']; m[m.has(id) ? 'delete' : 'add'](id); renderNyar(); $(id).querySelector(a)?.focus({ preventScroll: true }); }
  else if (b.dataset.nydag) { const [sida, d] = b.dataset.nydag.split('-'); NY[sida] = nyVaxla(NY[sida], d); if (NY[sida].size === 3) NY[sida] = new Set(); nySparaFilter(); nyRitaOm(`[data-nydag="${b.dataset.nydag}"]`); }
  else if (b.dataset.nyvill) { const k = b.dataset.nyvill; NY.vill = nyVaxla(NY.vill, k); nySparaFilter(); nyRitaOm(`[data-nyvill="${k}"]`); }
  else if (b.dataset.nyfran) { const k = b.dataset.nyfran; NY.fran = nyVaxla(NY.fran, k); nySparaFilter(); nyRitaOm(`[data-nyfran="${k}"]`); }
  else if (b.dataset.nypers) { NY.pers = +b.dataset.nypers; nySparaFilter(); nyRitaOm(`[data-nypers="${NY.pers}"]`); }
  else if ('nymer' in b.dataset) { NY.fler = !NY.fler; nyRitaOm('[data-nymer]'); }
  else if (b.dataset.nynastan) { Object.assign(NY, NY.forslag[+b.dataset.nynastan].andring); nySparaFilter(); nyRitaOm('[data-nyrensa]'); }
  else if ('nyrensa' in b.dataset) { nyRensa(); nyRitaOm('[data-nydag]'); }
  else if (b.dataset.nyvy) { NY.vy = b.dataset.nyvy; nyRitaOm(`[data-nyvy="${NY.vy}"]`); }
  else if (b.dataset.nygo) {
    const id = b.dataset.nygo, stad = NYAR.d.stader.find(x => x.id === id);
    if (!nyKombo(stad).length) { nyRensa(); renderNyar(); }
    if (NY.vy !== 'kort' || !$(id)) { NY.vy = 'kort'; renderNyar(); }
    $(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); $(id)?.focus({ preventScroll: true });
  }
  else if (b.dataset.nyguide) { nyGuideRuta.innerHTML = nyGuide(NYAR.d.stader.find(x => x.id === b.dataset.nyguide)); nyGuideRuta.showModal(); nyGuideRuta.scrollTop = 0; }
  else if ('nydela' in b.dataset) nyDela(b);
});
// Rita om först efter en stund: fältet tappar fokus när man trycker på en röstknapp, och ritades sidan om direkt skulle klicket gå förlorat
$('v-nyar').addEventListener('change', e => {
  if (e.target.id === 'ny-namn') { nySparaNamn(); setTimeout(renderNyar, 500); }
  else if (e.target.id === 'ny-sort') { NY.sort = e.target.value; NY.val = {}; nyRitaOm('#ny-sort'); }
});
$('v-nyar').addEventListener('input', e => { if (e.target.id === 'ny-tak') nyTakAndra(e.target.value); });
$('v-nyar').addEventListener('toggle', e => { const id = e.target.dataset?.nypo; if (id) NY.oppen[e.target.open ? 'add' : 'delete'](id); }, true);
$('v-nyar').addEventListener('scroll', e => {
  const s = e.target; if (!s.classList?.contains('st-strip')) return;
  const c = s.parentElement.querySelector('.st-cnt'); if (c) c.textContent = `${Math.round(s.scrollLeft / s.clientWidth) + 1}/${s.children.length}`;
}, true);

// Kortet på översikten
function nyarKort() {
  const el = $('ov-nyar'); if (!el || !NYAR?.d || nySlut()) return;
  const l = nyStader(NY_ALLT), min = [...l].sort((a, b) => nyMin(a, NY_ALLT) - nyMin(b, NY_ALLT))[0], po = [...l].sort((a, b) => nyMax(b, NY_ALLT) - nyMax(a, NY_ALLT))[0], topp = l.filter(s => nyUpp(s).length).sort(nyRank)[0];
  $('n-nyar').textContent = l.length;
  el.innerHTML = `<h3>Nyår<span>${l.length} städer →</span></h3>
    <div class="big num">${kr(nyMin(min, NY_ALLT))}</div>
    <div class="row"><span>Billigast: ${esc(min.namn)} · totalt per person</span></div>
    <div class="row"><span>Under ${kr(NYAR.d.max)}</span><b>${l.filter(s => nyMin(s, NY_ALLT) <= NYAR.d.max).length}</b></div>
    <div class="row"><span>Bäst poäng</span><b>${esc(po.namn)} · ${nyMax(po, NY_ALLT)} av 100</b></div>
    <div class="row"><span>Leder omröstningen</span><b>${topp ? `${esc(topp.namn)} 👍 ${nyUpp(topp).length}` : '–'}</b></div>`;
}
window.nyTaEmot();
loadNyar();
