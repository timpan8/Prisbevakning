// Fliken Nyår (laddas av index.html efter huvudskriptet och använder dess hjälpare: $, esc, kr, dm, EXT, stGal, stNamn). Öppen utan kod.
// Datan (data/nyar.json) är insamlad för hand och uppdateras inte av datorns jobb. En röst gäller en stad.
// Rösterna har ingen server: de sparas i webbläsaren och följer med i länken man delar (#/nyar?r=…). Den som öppnar länken får allas
// röster inlagda, och när hen delar vidare är de egna med. (ntfy.sh, som Stugor använder, tar sedan 2026-12-16 inte emot röster från webbsidor.)
let NYAR = null;
const NY = { sort: 'gillade', val: {}, nya: null };
const NY_DAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const nyDag = d => NY_DAG[new Date(d.slice(0, 10) + 'T12:00').getDay()] + ' ' + dm(d);
const NY_VIA = { BEG: 'Belgrad', MUC: 'München', HEL: 'Helsingfors', ZRH: 'Zürich', WAW: 'Warszawa', AMS: 'Amsterdam' };
const nyVia = v => String(v || '').split(',').map(x => NY_VIA[x] || x).join(' och ');
const nyTal = n => String(n).replace('.', ',');
// Resor vars utresa redan har gått visas inte
const nyResor = s => s.resor.filter(r => new Date(r.u.avg) > new Date());
const nyMin = s => Math.min(...nyResor(s).map(r => r.pris));
const nyStader = () => NYAR.d.stader.filter(s => nyResor(s).length);
const nySlut = () => !nyStader().length;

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
const nySort = l => [...l].sort(NY.sort === 'pris' ? (a, b) => nyMin(a) - nyMin(b) : NY.sort === 'fest' ? (a, b) => b.betyg - a.betyg || nyMin(a) - nyMin(b) : nyRank);

function nyFlyg(f, namn) {
  const nasta = f.avg.slice(0, 10) !== f.ank.slice(0, 10);
  const inre = `<b>${namn}</b><span class="ny-t"><span class="num">${nyDag(f.avg)} ${f.avg.slice(11)}–${f.ank.slice(11)}</span>${nasta ? ` <span class="mute">(${nyDag(f.ank)})</span>` : ''}
    <span class="sub">${esc(f.bolag)} ${esc(f.fran)}–${esc(f.till)}${f.byten ? `, byte i ${esc(nyVia(f.via))}` : ', direkt'}</span></span>${f.pris ? `<span class="num">${kr(f.pris)}</span>` : ''}`;
  return f.url ? `<a class="ny-rad" href="${esc(f.url)}" ${EXT}>${inre}</a>` : `<div class="ny-rad">${inre}</div>`;
}
function nyHotell(h, r, forst, bas) {
  const diff = h.pris && !forst ? Math.round((h.pris - bas) / 2) : null;
  const inre = `<b>${forst ? 'Bo' : 'Eller'}</b><span class="ny-t">${esc(h.namn)}
    <span class="sub">★ ${nyTal(h.betyg.toFixed(1))}${h.km != null ? ` · ${nyTal(h.km < 1 ? Math.round(h.km * 1000) + ' m' : h.km + ' km')} från centrum` : h.omr ? ` · ${esc(h.omr)}` : ''}${h.frukost ? ' · frukost ingår' : ''}${h.medlem ? ` · ${kr(h.medlem)} med gratis Booking-konto` : ''}</span></span>
    ${h.pris ? `<span class="num"${forst ? ' title="Hela rummet, alla nätter"' : ''}>${forst ? kr(h.pris) + ' <span class="sub">rummet</span>' : (diff >= 0 ? '+' : '−') + kr(Math.abs(diff)) + ' <span class="sub">/pers</span>'}</span>` : ''}`;
  return h.url ? `<a class="ny-rad${forst ? '' : ' alt'}" href="${esc(h.url)}" ${EXT}>${inre}</a>` : `<div class="ny-rad">${inre}</div>`;
}
function nyKort(s) {
  const M = NYAR.d.max, rs = nyResor(s), i = Math.min(NY.val[s.id] ?? 0, rs.length - 1), r = rs[i];
  const ner = nyNer(s), upp = nyUpp(s), jag = stNamn(), eN = ner.includes(jag), eU = upp.includes(jag), id = esc(s.id);
  const vote = `<div class="st-vote"><button type="button" class="upp${eU ? ' on' : ''}" data-nyrost="1" data-id="${id}" aria-pressed="${eU}" aria-label="Gilla ${esc(s.namn)}" title="${eU ? 'Du gillar den – tryck för att ångra' : 'Gilla'}"><span class="e">👍</span>${upp.length || ''}</button><button type="button" class="ner${eN ? ' on' : ''}" data-nyrost="-1" data-id="${id}" aria-pressed="${eN}" aria-label="Rösta ner ${esc(s.namn)}" title="${eN ? 'Du har röstat ner den – tryck för att ångra' : 'Rösta ner'}"><span class="e">👎</span>${ner.length || ''}</button></div>`;
  const fyr = { ja: '🎆 Fyrverkeri', show: '🎆 Pyro- och lasershow', privat: '🎇 Privata raketer' }[s.fyrverkeri];
  const tags = `<div class="st-tag">${r.pris <= M ? `<span class="ok">Under ${kr(M)}</span>` : ''}${fyr ? `<span>${fyr}</span>` : ''}</div>`;
  const gal = stGal({ bilder: [s.bild.url, r.hotell[0].bild].filter(Boolean), typ: 'Nyår', ort: s.namn }, s.bild.sida).replace('<div class="st-gal">', `<div class="st-gal">${tags}${vote}`);
  return `<article class="st-card ny-kort${upp.length > ner.length ? ' gillad' : ''}${ner.length > upp.length ? ' ned' : ''}" id="${id}">${gal}
    <div class="st-body"><div class="st-top"><div><strong>${esc(s.namn)}</strong><span class="sub">${esc(s.land)} · nyårsfest ${s.betyg} av 5</span></div>
      <div class="st-pr"><b class="num${r.pris <= M ? ' good' : ''}">${kr(r.pris)}</b><span>per person</span></div></div>
      ${upp.length || ner.length ? `<div class="st-rost">${upp.length ? `<span class="st-namn-upp">👍 ${esc(upp.join(', '))}</span>` : ''}${ner.length ? `<span class="st-namn-ner">👎 ${esc(ner.join(', '))}</span>` : ''}</div>` : ''}
      <p class="ny-text">${esc(s.text)} <a href="${esc(s.kalla.url)}" ${EXT}>${esc(s.kalla.namn)}</a>${s.bekraftat ? '' : ' <span class="mute">(årets program är inte bekräftat av staden)</span>'}</p>
      ${s.viktigt ? `<a class="ny-viktigt" href="${esc(s.viktigtUrl)}" ${EXT}>${esc(s.viktigt)}</a>` : ''}
      ${rs.length > 1 ? `<div class="ny-dat" role="group" aria-label="Datum">${rs.map((x, n) => `<button type="button" data-nyval="${n}" data-id="${id}" aria-pressed="${n === i}">${dm(x.ut)}–${dm(x.hem)} <b class="num">${kr(x.pris)}</b>${x.etikett ? ` <span>${esc(x.etikett)}</span>` : x.natt ? ' <span>nattflyg</span>' : x.typ === 'paket' ? ' <span>paket</span>' : ''}</button>`).join('')}</div>` : ''}
      <div class="ny-resa">${nyFlyg(r.u, 'Ut')}${nyFlyg(r.h, 'Hem')}${r.hotell.map((h, n) => nyHotell(h, r, !n, r.hotell[0].pris)).join('')}</div>
      <div class="st-not">${r.natter} ${r.natter === 1 ? 'hotellnatt' : 'hotellnätter'}.${r.natt ? ` Natten mot nyårsafton tillbringas på flygplatsen i ${esc(nyVia(r.u.via))}.` : ''}${r.typ !== 'paket' && r.u.bolag !== r.h.bolag ? ' Flygen bokas var för sig.' : ''}${r.obs ? ' ' + esc(r.obs) : ''}</div>
      ${r.typ === 'paket' ? `<a class="ny-boka" href="${esc(r.url)}" ${EXT}>Se paketet hos ${esc(r.arr)}</a>` : ''}
    </div></article>`;
}
function nyTopp() {
  const l = nyStader().filter(s => nyUpp(s).length).sort(nyRank).slice(0, 5);
  if (!l.length) return '<div class="ny-topp tom">Ingen har röstat än. Tryck 👍 på de städer du vill till, så syns topplistan här.</div>';
  return `<ol class="ny-topp">${l.map(s => `<li><button type="button" data-nygo="${esc(s.id)}"><strong>${esc(s.namn)}</strong> <span class="st-namn-upp">👍 ${nyUpp(s).length}</span>${nyNer(s).length ? ` <span class="st-namn-ner">👎 ${nyNer(s).length}</span>` : ''}<span class="sub">${esc(nyUpp(s).join(', '))} · från ${kr(nyMin(s))}</span></button></li>`).join('')}</ol>`;
}
function renderNyar() {
  const el = $('nyar'); if (!el) return;
  if (!NYAR || NYAR.laddar) { el.innerHTML = '<p class="st-intro">Hämtar nyårsresorna …</p>'; return; }
  if (NYAR.fel) { el.innerHTML = '<p class="st-intro">Nyårsresorna kunde inte laddas just nu. Ladda om sidan om en stund.</p>'; return; }
  const d = NYAR.d, alla = nySort(nyStader()), M = d.max;
  if (!alla.length) { el.innerHTML = '<p class="st-intro">Alla nyårsresor har avgått.</p>'; return; }
  // Behåll det som skrivs i namnfältet när sidan ritas om
  const f = $('ny-namn'), skriver = f && document.activeElement === f, namn = f ? f.value : stNamn();
  const gal = l => `<div class="st-grid ny-grid">${l.map(nyKort).join('')}</div>`;
  const under = alla.filter(s => nyMin(s) <= M), over = alla.filter(s => nyMin(s) > M);
  const seg = [['gillade', 'Mest gillade'], ['pris', 'Billigast'], ['fest', 'Bäst nyårsfest']];
  const h = d.hamtat, tid = `${+h.slice(8, 10)} ${MONTHS[+h.slice(5, 7) - 1]} kl. ${h.slice(11, 16)}`;
  el.innerHTML = `<h2 class="ny-h">Vart ska vi fira nyår?</h2>
    <p class="st-intro">Flyg från Arlanda och hotell, <b>pris per person när två delar rum</b>. Ingen resa går hem före lunch på nyårsdagen, och alla är framme senast kl. 15 på nyårsafton. Priserna lästes av ${tid} och ändras snabbt. Handbagage ingår, större väskor kostar extra.</p>
    <div class="ny-bar"><label for="ny-namn">Ditt namn</label><input id="ny-namn" type="text" maxlength="40" autocomplete="given-name" placeholder="Syns när du röstar" value="${esc(namn)}"><button type="button" class="ny-dela" data-nydela>Dela med kompisar</button></div>
    <p class="hint">Rösterna följer med i länken. Tryck 👍 eller 👎, dela sedan länken i gruppchatten. Den som öppnar den ser allas röster och kan lägga till sina.</p>
    ${NY.nya ? `<div class="ny-nya" role="status">Röster från ${esc(NY.nya.join(', '))} är inlagda.</div>` : ''}
    ${nyTopp()}
    <div class="rs-filt"><div><span>Sortera</span><div class="seg" role="group" aria-label="Sortera">${seg.map(([k, n]) => `<button type="button" data-nysort="${k}" aria-pressed="${NY.sort === k}">${n}</button>`).join('')}</div></div></div>
    ${NY.sort === 'fest' ? `<section class="rs-sec"><div class="rs-h"><h2>Bästa nyårsstäderna i Europa</h2></div><p class="hint">Vår bedömning av årets program: fyrverkeri, stadsfest och om det är gratis.</p>${gal(alla)}</section>`
    : `${under.length ? `<section class="rs-sec"><div class="rs-h"><h2>Under ${kr(M)}</h2><span class="mal">${under.length} städer</span></div>${gal(under)}</section>` : ''}
    ${over.length ? `<section class="rs-sec"><div class="rs-h"><h2>Över ${kr(M)}</h2><span class="mal">${over.length} städer</span></div>${gal(over)}</section>` : ''}`}
    <div class="rs-fot">Stadsbilder från Wikimedia Commons: ${alla.map(s => `<a href="${esc(s.bild.sida)}" ${EXT}>${esc(s.namn)}</a> (${esc(s.bild.av)}, ${esc(s.bild.lic)})`).join(', ')}.</div>
    ${nyOskickat() ? '<div class="ny-skicka"><span>De andra ser inte dina röster förrän du delar länken.</span><button type="button" class="ny-dela" data-nydela>Skicka mina röster</button></div>' : ''}`;
  if (skriver) { const n = $('ny-namn'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
}
const nySparaNamn = () => { const n = ($('ny-namn')?.value || '').trim().slice(0, 40); if (n) try { localStorage.setItem('st-namn', n); } catch (e) {} return n; };
async function nyDela(b) {
  const url = nyUrl(), n = stNamn(), mina = v => nyStader().filter(s => NY_ROST[n]?.r[nyKod(s)] === v).map(s => s.namn).join(', ');
  const upp = mina(1), ner = mina(-1), klar = () => { try { localStorage.setItem('nyar-skickat', NY_ROST[n]?.t || nyNu()); } catch (e) {} };
  const text = 'Vart ska vi fira nyår?' + (upp ? ` ${n} gillar ${upp}.` : '') + (ner ? ` ${upp ? 'Inte' : n + ' vill inte till'} ${ner}.` : '') + ' Öppna länken, rösta och skicka den vidare:';
  try {
    if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'Vart ska vi fira nyår?', text, url }); klar(); renderNyar(); }
    else { await navigator.clipboard.writeText(text + ' ' + url); klar(); b.textContent = '✓ Kopierat – klistra in i chatten'; setTimeout(renderNyar, 2500); }
  } catch (e) { if (e.name !== 'AbortError') { prompt('Kopiera länken:', url); klar(); renderNyar(); } }
}
$('v-nyar').addEventListener('click', e => {
  const nav = e.target.closest('button[data-stnav]');
  if (nav) { const s = nav.parentElement.querySelector('.st-strip'); s?.scrollBy({ left: +nav.dataset.stnav * s.clientWidth, behavior: 'smooth' }); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.nyrost) {
    if (!nySparaNamn() && !stNamn()) { const n = $('ny-namn'); n.classList.add('fel'); n.placeholder = 'Skriv ditt namn först'; n.scrollIntoView({ block: 'center' }); n.focus(); return; }
    nyRosta(b.dataset.id, +b.dataset.nyrost);
  }
  else if (b.dataset.nyval) { NY.val[b.dataset.id] = +b.dataset.nyval; renderNyar(); }
  else if (b.dataset.nysort) { NY.sort = b.dataset.nysort; renderNyar(); }
  else if (b.dataset.nygo) $(b.dataset.nygo)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else if ('nydela' in b.dataset) nyDela(b);
});
// Rita om först efter en stund: fältet tappar fokus när man trycker på en röstknapp, och ritades sidan om direkt skulle klicket gå förlorat
$('v-nyar').addEventListener('change', e => { if (e.target.id === 'ny-namn') { nySparaNamn(); setTimeout(renderNyar, 500); } });
$('v-nyar').addEventListener('scroll', e => {
  const s = e.target; if (!s.classList?.contains('st-strip')) return;
  const c = s.parentElement.querySelector('.st-cnt'); if (c) c.textContent = `${Math.round(s.scrollLeft / s.clientWidth) + 1}/${s.children.length}`;
}, true);

// Kortet på översikten
function nyarKort() {
  const el = $('ov-nyar'); if (!el || !NYAR?.d || nySlut()) return;
  const l = nyStader(), min = [...l].sort((a, b) => nyMin(a) - nyMin(b))[0], topp = l.filter(s => nyUpp(s).length).sort(nyRank)[0];
  $('n-nyar').textContent = l.length;
  el.innerHTML = `<h3>Nyår<span>${l.length} städer →</span></h3>
    <div class="big num">${kr(nyMin(min))}</div>
    <div class="row"><span>Billigast: ${esc(min.namn)} · per person</span></div>
    <div class="row"><span>Under ${kr(NYAR.d.max)}</span><b>${l.filter(s => nyMin(s) <= NYAR.d.max).length}</b></div>
    <div class="row"><span>Leder omröstningen</span><b>${topp ? `${esc(topp.namn)} 👍 ${nyUpp(topp).length}` : '–'}</b></div>`;
}
window.nyTaEmot();
loadNyar();
