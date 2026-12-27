// Fliken Nyår (laddas av index.html efter huvudskriptet och använder dess hjälpare: $, esc, kr, dm, EXT, stGal, stNamn). Öppen utan kod.
// Datan (data/nyar.json) är insamlad för hand och uppdateras inte av datorns jobb. En röst gäller en stad.
// Rösterna har ingen server: de sparas i webbläsaren och följer med i länken man delar (#/nyar?r=…). Den som öppnar länken får allas
// röster inlagda, och när hen delar vidare är de egna med. (ntfy.sh, som Stugor använder, tar sedan 2026-12-16 inte emot röster från webbsidor.)
let NYAR = null;
// Filtren är av/på: sen = hem 2 eller 3 januari, paket = flyg och hotell i en bokning, direkt = inga byten. tak = högsta pris per person (0 = inget tak), fran = avreseflygplatsens kod ('' = alla). De sparas i webbläsaren.
// val: { stad: { r: resan, h: hotellet } } när någon själv har valt. vy: 'kort' eller 'lista'. hotell och datum: städer där alla hotell respektive datum visas.
const NY = { sort: 'poang', vy: 'kort', sen: false, paket: false, direkt: false, tak: 0, fran: '', val: {}, oppen: new Set(), hotell: new Set(), datum: new Set(), nya: null };
const NY_FILTER = ['sen', 'paket', 'direkt'], NY_TAK = [0, 2500, 3000, 4000, 5000];
try { const f = JSON.parse(localStorage.getItem('nyar-filter')); for (const k of NY_FILTER) NY[k] = f?.[k] === true; if (typeof f?.fran === 'string') NY.fran = f.fran; if (NY_TAK.includes(f?.tak)) NY.tak = f.tak; } catch (e) {}
const nySparaFilter = () => { try { localStorage.setItem('nyar-filter', JSON.stringify(Object.fromEntries([...NY_FILTER, 'tak', 'fran'].map(k => [k, NY[k]])))); } catch (e) {} };
const nyRensa = () => { for (const k of NY_FILTER) NY[k] = false; NY.fran = ''; NY.tak = 0; nySparaFilter(); };
const NY_ALLT = {};
// Avreseflygplatserna, i den ordning de visas. nyFran: de som har resor kvar. Med bara en visas inget val.
const NY_FPL = { ARN: 'Arlanda', NYO: 'Skavsta', VST: 'Västerås', BMA: 'Bromma' };
const nyFpl = k => NY_FPL[k] || k;
const nyFran = () => { const m = new Set(NYAR.d.stader.flatMap(nyKvar).map(r => r.u.fran)); return [...Object.keys(NY_FPL).filter(k => m.has(k)), ...[...m].filter(k => !NY_FPL[k])]; };
const NY_DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const nyDag = d => NY_DAG[new Date(d.slice(0, 10) + 'T12:00').getDay()] + ' ' + dm(d);
const NY_VIA = { BEG: 'Belgrad', MUC: 'München', HEL: 'Helsingfors', ZRH: 'Zürich', WAW: 'Warszawa', AMS: 'Amsterdam' };
const nyVia = v => String(v || '').split(',').map(x => NY_VIA[x] || x).join(' och ');
const nyTal = n => String(n).replace('.', ',');
// Resor vars utresa redan har gått visas inte. Övriga följer filtren (f), som är NY om inget annat sägs. NY_ALLT = inga filter.
const nyKvar = s => s.resor.filter(r => new Date(r.u.avg) > new Date());
const nyArPaket = r => r.typ === 'paket';
const nyMed = (r, f) => (!f.fran || r.u.fran === f.fran) && (!f.sen || r.hem > '2027-01-01') && (!f.paket || nyArPaket(r)) && (!f.direkt || !r.u.byten && !r.h.byten) && (!f.tak || r.hotell.some(h => nyPris(r, h) <= f.tak));
const nyResor = (s, f = NY) => nyKvar(s).filter(r => nyMed(r, f));
const nyStader = f => NYAR.d.stader.filter(s => nyResor(s, f).length);
const nyBorta = () => NYAR.d.stader.filter(s => !nyKvar(s).length);
// Alla sätt att resa till en stad: varje resa med vart och ett av sina hotell, med pris per person och poäng (nyar/poang.js)
const nyKombo = (s, f = NY) => nyResor(s, f).flatMap(r => r.hotell.map((h, hi) => ({ r, h, hi, pris: nyPris(r, h), po: nyPoang(s, r, h) }))).filter(k => !f.tak || k.pris <= f.tak);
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
}

// Sortering: flest gillningar, sedan minst nedröstningar, sedan vår egen ordning
const nyRank = (a, b) => nyUpp(b).length - nyUpp(a).length || nyNer(a).length - nyNer(b).length || a.ordning - b.ordning;
const nySort = l => { const m = new Map(l.map(s => [s, { p: nyMin(s), po: nyMax(s) }])), g = s => m.get(s);
  return [...l].sort(NY.sort === 'pris' ? (a, b) => g(a).p - g(b).p : NY.sort === 'fest' ? (a, b) => b.betyg - a.betyg || g(b).po - g(a).po : NY.sort === 'poang' ? (a, b) => g(b).po - g(a).po || g(a).p - g(b).p : nyRank); };

function nyFlyg(f, namn) {
  const nasta = f.avg.slice(0, 10) !== f.ank.slice(0, 10);
  const inre = `<b>${namn}</b><span class="ny-t"><span class="num">${nyDag(f.avg)} ${f.avg.slice(11)}–${f.ank.slice(11)}</span>${nasta ? ` <span class="mute">(${nyDag(f.ank)})</span>` : ''}
    <span class="sub">${esc(f.bolag)} ${esc(f.fran)}–${esc(f.till)}${f.byten ? (f.via ? `, byte i ${esc(nyVia(f.via))}` : `, ${f.byten === 1 ? 'ett byte' : f.byten + ' byten'}`) : ', direkt'}</span></span>${f.pris ? `<span class="num ny-hp">${kr(f.pris)}<span class="sub">per person</span></span>` : ''}`;
  return f.url ? `<a class="ny-rad" href="${esc(f.url)}" ${EXT}>${inre}</a>` : `<div class="ny-rad">${inre}</div>`;
}
// En hotellrad: cirkeln väljer hotellet (pris och poäng räknas om), namnet leder till bokningssidan.
// Priset är alltid per person: halva rummet, eller hela paketet med flyg. Datan har rummets pris (h.pris, h.medlem).
function nyHotell(s, k, valt, varde) {
  const h = k.h, id = esc(s.id), km = h.km == null ? '' : nyTal(h.km < 1 ? Math.round(h.km * 1000) + ' m' : h.km + ' km') + ' från centrum';
  const st = h.st ? `<span class="ny-st" role="img" aria-label="${nyTal(h.st)} ${h.st === 1 ? 'stjärna' : 'stjärnor'}">${'★'.repeat(Math.floor(h.st))}${h.st % 1 ? '½' : ''}</span>` : '';
  const sub = [h.betyg ? `betyg ${nyTal(h.betyg.toFixed(1))}` : 'betyg saknas', km, h.omr && !h.km ? esc(h.omr) : '', h.frukost ? 'frukost ingår' : '', h.medlem ? `${kr(Math.round(h.medlem / 2)).replace(/\s/g, "\u00a0")} med gratis Booking-konto` : ''].filter(Boolean).join(' · ');
  return `<div class="ny-rad ny-ho${valt ? ' on' : ''}"><button type="button" class="ny-pick" data-nyho="${k.hi}" data-id="${id}" aria-pressed="${valt}" aria-label="Räkna med ${esc(h.namn)}"></button>
    <span class="ny-t">${h.url ? `<a href="${esc(h.url)}" ${EXT}>${esc(h.namn)}</a>` : esc(h.namn)} ${st}${varde ? ' <span class="ny-varde">Mest för pengarna</span>' : ''}<span class="sub">${sub}</span></span>
    <span class="num ny-hp">${kr(h.pp ?? Math.round(h.pris / 2))}<span class="sub">per person${h.pp ? '<br>med flyg' : ''}</span></span></div>`;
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
  const knapp = (x, n) => { const typ = [x.u.fran !== 'ARN' && !NY.fran ? 'från ' + nyFpl(x.u.fran) : '', nyArPaket(x) ? 'paket' : '', x.etikett ? x.etikett.toLowerCase().replace('malmö', 'Malmö') : '', x.natt ? 'nattflyg' : ''].filter(Boolean).join(', ');
    return `<button type="button" data-nyval="${n}" data-id="${esc(s.id)}" aria-pressed="${x === k.r}">${dm(x.ut)} <b class="num">${kr(x === k.r ? k.pris : nyValj(alla.filter(y => y.r === x)).pris)}</b>${typ ? ` <span>${esc(typ)}</span>` : ''}</button>`; };
  // Två utresor per hemresedag räcker för det mesta (de som sorteringen sätter överst, och den valda). Resten visas på begäran.
  const alltid = NY.datum.has(s.id), hemma = d => rs.map((x, n) => [x, n]).filter(([x]) => x.hem === d), basta = l => { const m = new Map(l.map(([x]) => [x, nyValj(alla.filter(y => y.r === x))])), v = [...m].sort(([, a], [, b]) => nyValj([a, b]) === a ? -1 : 1).slice(0, 2).map(([x]) => x); return l.filter(([x]) => x === k.r || v.includes(x)); };
  const dagar = [...new Set(rs.map(x => x.hem))].sort().map(d => [d, alltid ? hemma(d) : basta(hemma(d))]), dolda = rs.length - dagar.reduce((n, [, l]) => n + l.length, 0);
  return `<div class="ny-dat">${dagar.map(([d, l]) => `<div role="group" aria-label="Hem ${dm(d)}, välj utresa"><span>Hem ${dm(d)}</span><div>${l.sort(([a], [b]) => a.ut.localeCompare(b.ut)).map(([x, n]) => knapp(x, n)).join('')}</div></div>`).join('')}${dolda || alltid ? `<button type="button" class="linkbtn ny-fler" data-nydatum data-id="${esc(s.id)}">${alltid ? 'Visa färre utresor' : `Visa ${dolda} ${dolda === 1 ? 'utresa' : 'utresor'} till`}</button>` : ''}</div>`;
}
// Tips för dagarna efter nyårsfirandet: visas när man håller musen över knappen eller trycker på den
const nyTips = s => !s.tips?.length ? '' : `<div class="ny-tips"><button type="button" data-nytips aria-expanded="false" aria-controls="${esc(s.id)}-tips">Tips efter tolvslaget</button>
  <ul id="${esc(s.id)}-tips" hidden>${s.tips.map(t => `<li><span class="ny-nar">${esc(t.nar)}</span><a href="${esc(t.url)}" ${EXT}>${esc(t.rubrik)}</a>${t.pris ? ` <span class="mute">${esc(t.pris)}</span>` : ''}<span class="sub">${esc(t.text)}</span></li>`).join('')}</ul></div>`;
function nyKort(s) {
  const M = NYAR.d.max, k = nyValt(s), r = k.r, alla = nyKombo(s), har = alla.filter(x => x.r === r).sort((a, b) => a.pris - b.pris), min = har[0], varde = [...har].sort((a, b) => nyVarde(b) - nyVarde(a))[0];
  const syns = NY.hotell.has(s.id) || har.length < 4 ? har : har.filter(x => x.h === k.h || x === min || x === varde);
  const ner = nyNer(s), upp = nyUpp(s), jag = stNamn(), eN = ner.includes(jag), eU = upp.includes(jag), id = esc(s.id);
  const vote = `<div class="st-vote"><button type="button" class="upp${eU ? ' on' : ''}" data-nyrost="1" data-id="${id}" aria-pressed="${eU}" aria-label="Gilla ${esc(s.namn)}" title="${eU ? 'Du gillar den – tryck för att ångra' : 'Gilla'}"><span class="e">👍</span>${upp.length || ''}</button><button type="button" class="ner${eN ? ' on' : ''}" data-nyrost="-1" data-id="${id}" aria-pressed="${eN}" aria-label="Rösta ner ${esc(s.namn)}" title="${eN ? 'Du har röstat ner den – tryck för att ångra' : 'Rösta ner'}"><span class="e">👎</span>${ner.length || ''}</button></div>`;
  const fyr = { ja: '🎆 Fyrverkeri', show: '🎆 Pyroshow', privat: '🎇 Privata raketer' }[s.fyrverkeri];
  const tags = `<div class="st-tag">${k.pris <= M ? `<span class="ok">Under ${kr(M)}</span>` : ''}${fyr ? `<span>${fyr}</span>` : ''}</div>`;
  const gal = stGal({ bilder: [s.bild.url, k.h.bild].filter(Boolean), typ: 'Nyår', ort: s.namn }, s.bild.sida).replace('<div class="st-gal">', `<div class="st-gal">${tags}${vote}`);
  return `<article class="st-card ny-kort${upp.length > ner.length ? ' gillad' : ''}${ner.length > upp.length ? ' ned' : ''}" id="${id}" tabindex="-1">${gal}
    <div class="st-body"><div class="st-top"><div><strong>${esc(s.namn)}</strong><span class="sub">${esc(s.land)} · nyårsfest ${s.betyg} av 5</span></div>
      <div class="st-pr"><b class="num${k.pris <= M ? ' good' : ''}">${kr(k.pris)}</b><span>totalt per person</span></div></div>
      ${upp.length || ner.length ? `<div class="st-rost">${upp.length ? `<span class="st-namn-upp">👍 ${esc(upp.join(', '))}</span>` : ''}${ner.length ? `<span class="st-namn-ner">👎 ${esc(ner.join(', '))}</span>` : ''}</div>` : ''}
      ${nyPoangRuta(s, k)}
      <p class="ny-text">${esc(s.text)} <a href="${esc(s.kalla.url)}" ${EXT}>${esc(s.kalla.namn)}</a>${s.bekraftat ? '' : ' <span class="mute">(årets program är inte bekräftat av staden)</span>'}</p>
      ${nyTips(s)}
      ${s.viktigt ? `<a class="ny-viktigt" href="${esc(s.viktigtUrl)}" ${EXT}>${esc(s.viktigt)}</a>` : ''}
      ${nyDatum(s, k, alla)}
      <div class="ny-resa">${nyFlyg(r.u, 'Ut')}${nyFlyg(r.h, 'Hem')}${syns.map(x => nyHotell(s, x, x.h === k.h, har.length > 1 && x === varde)).join('')}
        <div class="ny-sum"><span>Totalt per person<span class="sub">flyg och ${r.natter} ${r.natter === 1 ? 'hotellnatt' : 'hotellnätter'}${nyArPaket(r) ? ' i samma paket' : ''}</span></span><b class="num">${kr(k.pris)}</b></div></div>
      ${har.length > 3 && (syns.length < har.length || NY.hotell.has(s.id)) ? `<button type="button" class="linkbtn ny-fler" data-nyfler data-id="${id}">${syns.length < har.length ? `Visa ${har.length - syns.length} hotell till` : 'Visa färre hotell'}</button>` : ''}
      <div class="st-not">${r.natt && r.u.via ? ` Natten mot ${dm(r.u.ank)} tillbringas på flygplatsen i ${esc(nyVia(r.u.via))}.` : ''}${!nyArPaket(r) && r.u.bolag !== r.h.bolag ? ' Flygen bokas var för sig.' : ''}${r.u.fran !== r.h.till ? ` Du flyger ut från ${esc(nyFpl(r.u.fran))} och landar på ${esc(nyFpl(r.h.till))}.` : ''}${r.obs ? ' ' + esc(r.obs) : ''}</div>
      ${nyArPaket(r) ? `<a class="ny-boka" href="${esc(k.h.url)}" ${EXT}>Se paketet hos ${esc(r.arr)}</a>` : ''}
    </div></article>`;
}
// Listan: en rad per stad att jämföra i. Ett tryck öppnar stadens kort.
function nyLista(l) {
  return `<div class="ny-lh"><span>Poäng</span><span>Stad</span><span>Totalt per person</span></div><ol class="ny-lista">${l.map(s => { const { r, h, pris, po } = nyValt(s), n = nyUpp(s).length, byten = Math.max(r.u.byten || 0, r.h.byten || 0);
    const sub = [`${dm(r.ut)}–${dm(r.hem)}`, h.st ? `${nyTal(h.st)} ${h.st === 1 ? 'stjärna' : 'stjärnor'}` : '', h.betyg ? `betyg ${nyTal(h.betyg.toFixed(1))}` : '', `${byten ? 'byte' : 'direktflyg'}${r.u.fran === 'ARN' ? '' : ' från ' + esc(nyFpl(r.u.fran))}`, nyArPaket(r) ? 'paket' : ''].filter(Boolean).join(' · ');
    return `<li><button type="button" data-nygo="${esc(s.id)}"><b class="num">${po.tot}</b><span class="ny-t"><strong>${esc(s.namn)}</strong>${n ? ` <span class="st-namn-upp">👍 ${n}</span>` : ''}<span class="sub">${sub}</span></span><span class="num${pris <= NYAR.d.max ? ' good' : ''}">${kr(pris)}</span></button></li>`; }).join('')}</ol>`;
}
function nyTopp() {
  const l = nyStader(NY_ALLT).filter(s => nyUpp(s).length).sort(nyRank).slice(0, 5);
  if (!l.length) return '<div class="ny-topp tom">Tryck 👍 på de städer du vill till och dela sedan länken i gruppchatten. Rösterna följer med, och alla som öppnar den kan lägga till sina.</div>';
  return `<ol class="ny-topp">${l.map(s => `<li><button type="button" data-nygo="${esc(s.id)}"><strong>${esc(s.namn)}</strong> <span class="st-namn-upp">👍 ${nyUpp(s).length}</span>${nyNer(s).length ? ` <span class="st-namn-ner">👎 ${nyNer(s).length}</span>` : ''}<span class="sub">${esc(nyUpp(s).join(', '))} · från ${kr(nyMin(s, NY_ALLT))}</span></button></li>`).join('')}</ol>`;
}
function renderNyar() {
  const el = $('nyar'); if (!el) return;
  if (!NYAR || NYAR.laddar) { el.innerHTML = '<p class="st-intro">Hämtar nyårsresorna …</p>'; return; }
  if (NYAR.fel) { el.innerHTML = '<p class="st-intro">Nyårsresorna kunde inte laddas just nu. Ladda om sidan om en stund.</p>'; return; }
  const d = NYAR.d, M = d.max, fpl = nyFran(); if (NY.fran && !fpl.includes(NY.fran)) NY.fran = '';
  const alla = nySort(nyStader());
  if (nySlut()) { el.innerHTML = '<p class="st-intro">Alla nyårsresor har avgått.</p>'; return; }
  // Behåll det som skrivs i namnfältet när sidan ritas om
  const f = $('ny-namn'), skriver = f && document.activeElement === f, namn = f ? f.value : stNamn();
  const seg = (namn, attr, l, vald) => `<div class="seg" role="group" aria-label="${namn}">${l.map(([k, n]) => `<button type="button" ${attr}="${k}" aria-pressed="${vald === k}">${n}</button>`).join('')}</div>`;
  const namnF = { sen: 'Hem 2 eller 3 januari', paket: 'Flyg och hotell i ett paket', direkt: 'Bara direktflyg' }, nagot = !!NY.fran || !!NY.tak || NY_FILTER.some(k => NY[k]);
  const chip = k => { const n = nyStader({ ...NY, [k]: true }).length; return `<button type="button" data-nyf="${k}" aria-pressed="${NY[k]}"${n || NY[k] ? '' : ' disabled'}>${namnF[k]} <span class="num" title="${n} städer">${n}</span></button>`; };
  const utan = nagot ? nyStader(NY_ALLT).filter(s => !alla.includes(s)).map(s => s.namn) : [], borta = nyBorta().map(s => s.namn), antal = alla.reduce((n, s) => n + nyResor(s).length, 0);
  const om = { poang: 'Poängen väger ihop pris, nyårsfirande, boende, läge, dagar och flygtider. Öppna den på ett kort för att se varför.', pris: 'Varje stad visas med sin billigaste resa.', fest: 'Vår bedömning av årets program: fyrverkeri, stadsfest och om det är gratis.', gillade: 'Flest 👍 först.' }[NY.sort];
  const tid = h => `${+h.slice(8, 10)} ${MONTHS[+h.slice(5, 7) - 1]} kl. ${h.slice(11, 16)}`;
  el.innerHTML = `<h2 class="ny-h">Vart ska vi fira nyår?</h2>
    <p class="st-intro">Flyg från ${esc(fpl.map(nyFpl).join(', ').replace(/, ([^,]*)$/, ' eller $1'))} och hotell, <b>totalpris per person när två delar rum</b>. Priserna lästes av ${tid(d.hamtat)}${d.paketHamtat ? ` (paketen ${tid(d.paketHamtat)})` : ''} och ändras snabbt.</p>
    <details class="ny-info"><summary>Så har vi valt och räknat</summary><ul>
      <li>Alla resor är framme senast kl. 15 på nyårsafton, och ingen går hem före lunch på nyårsdagen.</li>
      <li>Räkna med att bara en liten väska som får plats under sätet ingår på flyget. Kabinväska och incheckat bagage kostar ofta extra.</li>
      ${fpl.some(k => k !== 'ARN') ? '<li>Resan till flygplatsen ingår inte. Flygbussen till Skavsta och Västerås kostar från 229 kr och tar 80 minuter. Till Bromma går tunnelbana och tvärbana för 43 kr.</li>' : ''}
      <li>Alla priser på sidan är per person. Booking visar priset för hela rummet, alltså det dubbla.</li>
      <li>100 poäng fördelas på pris 35, nyårsfirande 17, boende 14, läge 13, dagar 12 och flygtider 9. Hemresa 2 eller 3 januari ger fler poäng än 1 januari.</li>
      <li><b>Mest för pengarna</b> är hotellet som ger mest standard och bäst läge för priset, till exempel när fyra eller fem stjärnor bara kostar lite mer än tre.</li>
      <li>Paket är flyg och hotell i samma bokning, högst ${kr(d.paketMax)} per person.</li></ul></details>
    <div class="ny-bar"><label for="ny-namn">Ditt namn</label><input id="ny-namn" type="text" maxlength="40" autocomplete="given-name" placeholder="Syns när du röstar" value="${esc(namn)}"><button type="button" class="ny-dela" data-nydela>Dela med kompisar</button></div>
    ${NY.nya ? `<div class="ny-nya" role="status">Röster från ${esc(NY.nya.join(', '))} är inlagda.</div>` : ''}
    ${nyTopp()}
    <div class="ny-filt"><div class="ny-chips" role="group" aria-label="Visa bara">${NY_FILTER.map(chip).join('')}</div>
      <div class="ny-sort"><span>Högst per person</span>${seg('Högsta pris per person', 'data-nytak', NY_TAK.map(t => [String(t), t ? `${kr(t)}` : 'Alla']), String(NY.tak))}</div>
      ${fpl.length > 1 ? `<div class="ny-sort"><span>Flyg från</span>${seg('Flyg från', 'data-nyfran', [['', 'Alla'], ...fpl.map(k => [esc(k), `${esc(nyFpl(k))} <span class="num">${nyStader({ ...NY, fran: k }).length}</span>`])], NY.fran)}</div>` : ''}
      <div class="ny-sort"><span>Sortera efter</span>${seg('Sortera efter', 'data-nysort', [['poang', 'Poäng'], ['pris', 'Pris'], ['fest', 'Nyårsfest'], ['gillade', 'Gillade']], NY.sort)}</div></div>
    <div class="ny-res"><h3>${alla.length} ${alla.length === 1 ? 'stad' : 'städer'}<span>, ${antal} ${antal === 1 ? 'resa' : 'resor'}</span></h3>${nagot ? '<button type="button" class="linkbtn" data-nyrensa>Rensa filter</button>' : ''}${seg('Visa som', 'data-nyvy', [['kort', 'Kort'], ['lista', 'Lista']], NY.vy)}</div>
    <p class="hint ny-om">${alla.length ? om : 'Inga resor passar alla valen. Stäng av något av filtren.'}</p>
    ${!alla.length ? '' : NY.vy === 'lista' ? nyLista(alla) : `<div class="st-grid ny-grid">${alla.map(nyKort).join('')}</div>`}
    ${utan.length && alla.length ? `<p class="hint ny-om">Inget som passar valen till ${esc(utan.join(', '))}.</p>` : ''}
    ${borta.length ? `<p class="hint ny-om">Resorna till ${esc(borta.join(', '))} har redan avgått.</p>` : ''}
    <div class="rs-fot">Stadsbilder från Wikimedia Commons: ${nyStader(NY_ALLT).map(s => `<a href="${esc(s.bild.sida)}" ${EXT}>${esc(s.namn)}</a> (${esc(s.bild.av)}, ${esc(s.bild.lic)})`).join(', ')}.</div>
    ${nyOskickat() ? '<div class="ny-skicka"><span>De andra ser inte dina röster förrän du delar länken.</span><button type="button" class="ny-dela" data-nydela>Skicka mina röster</button></div>' : ''}`;
  if (skriver) { const n = $('ny-namn'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
}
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
// Tipsrutan: en i taget. Musen öppnar den, ett tryck låser den öppen (dataset.fast), Esc eller ett tryck utanför stänger.
function nyTipsVisa(t) {
  for (const x of document.querySelectorAll('.ny-tips')) { const pa = x === t; x.classList.toggle('on', pa); x.lastElementChild.hidden = !pa; x.firstElementChild.setAttribute('aria-expanded', pa); if (!pa) delete x.dataset.fast; }
}
let nyTipsTid;
$('v-nyar').addEventListener('pointerover', e => { const t = e.pointerType === 'mouse' && e.target.closest('.ny-tips'); if (!t) return; clearTimeout(nyTipsTid); if (!t.classList.contains('on')) nyTipsTid = setTimeout(() => nyTipsVisa(t), 150); });
$('v-nyar').addEventListener('pointerout', e => { const t = e.pointerType === 'mouse' && e.target.closest('.ny-tips'); if (!t || t.contains(e.relatedTarget)) return; clearTimeout(nyTipsTid); if (t.classList.contains('on') && !t.dataset.fast) nyTipsTid = setTimeout(() => nyTipsVisa(null), 250); });
$('v-nyar').addEventListener('keydown', e => { const t = e.key === 'Escape' && document.querySelector('.ny-tips.on'); if (t) { nyTipsVisa(null); t.firstElementChild.focus(); } });
$('v-nyar').addEventListener('click', e => {
  if (!e.target.closest('.ny-tips') && document.querySelector('.ny-tips.on')) nyTipsVisa(null);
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
  else if (b.dataset.nyf) { const k = b.dataset.nyf; NY[k] = !NY[k]; nySparaFilter(); nyRitaOm(`[data-nyf="${k}"]`); }
  else if (b.dataset.nytak) { NY.tak = +b.dataset.nytak; nySparaFilter(); nyRitaOm(`[data-nytak="${NY.tak}"]`); }
  else if ('nyfran' in b.dataset) { NY.fran = b.dataset.nyfran; nySparaFilter(); nyRitaOm(`[data-nyfran="${NY.fran}"]`); }
  else if ('nyrensa' in b.dataset) { nyRensa(); nyRitaOm('[data-nyf]'); }
  else if (b.dataset.nysort) { NY.sort = b.dataset.nysort; NY.val = {}; nyRitaOm(`[data-nysort="${NY.sort}"]`); }
  else if (b.dataset.nyvy) { NY.vy = b.dataset.nyvy; nyRitaOm(`[data-nyvy="${NY.vy}"]`); }
  else if (b.dataset.nygo) {
    const id = b.dataset.nygo, stad = NYAR.d.stader.find(x => x.id === id);
    for (const k of ['direkt', 'paket', 'tak', 'sen']) if (!nyKombo(stad).length) NY[k] = k === 'tak' ? 0 : false;
    if (!nyKombo(stad).length) NY.fran = '';
    if (NY.vy !== 'kort' || !$(id)) { NY.vy = 'kort'; renderNyar(); }
    $(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); $(id)?.focus({ preventScroll: true });
  }
  else if ('nytips' in b.dataset) { const t = b.parentElement, fast = t.dataset.fast; nyTipsVisa(fast ? null : t); if (!fast) t.dataset.fast = 1; }
  else if ('nydela' in b.dataset) nyDela(b);
});
// Rita om först efter en stund: fältet tappar fokus när man trycker på en röstknapp, och ritades sidan om direkt skulle klicket gå förlorat
$('v-nyar').addEventListener('change', e => { if (e.target.id === 'ny-namn') { nySparaNamn(); setTimeout(renderNyar, 500); } });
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
