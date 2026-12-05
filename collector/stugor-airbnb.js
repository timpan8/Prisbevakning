// Stugor – Airbnb. Läser hela hus med bubbelpool i södra/mellersta Sverige för alla helger (fre–sön) i webbläsaren
// (Claude in Chrome eller konsolen). Klistra in hela filen på en sida på www.airbnb.se (vilken som helst, t.ex. startsidan)
// och kör funktionen. Skriptet bara läser: det hämtar sökresultatsidor från samma sajt med fetch() i lugn takt (3,5–5 s
// mellan hämtningarna), bokar inget, loggar inte in, fyller inte i något och skickar ingen data någonstans – resultatet
// sparas som en fil i Hämtade filer (stugor-airbnb-ÅÅÅÅMMDD-HHMM.json) och returneras som en kort sammanfattning.
// Avbryter om sajten slutar skicka data (spärr/kontroll) och sparar det som hunnit läsas.
//
//   await abStugor()                                alla fredagar från i morgon och 6 månader fram, 5 sidor (á 18) per helg
//   await abStugor({ helger: ['2026-12-04'], sidor: 5 })   bara vissa helger (fredagens datum)
//   await abStugor({ helger: ['2027-01-15'], sidor: 15, rutor: stugRutor(3, 3) })   djupsökning: 9 kartrutor, alla sidor
//   await abDjup()                                  djupsökning (rullande): var tredje helg, 4 kartrutor, alla sidor,
//                                                   bara hus med minst 3 sovrum, och läser upp till 60 nya annonser
//                                                   (bastu, sängar, privat/delad badtunna). Varje helg söks var 3:e dag,
//                                                   så att priserna inte hinner bli gamla (webbprisDagar = 4). ~15–20 min.
//   stugRullande(3)                                 helgerna som djupsökningen tar i dag
//   stugHelger({ manader: 6 })                      listan med fredagar som används som standard
//   stugOmgangar(3)                                 standardhelgerna delade i 3 omgångar (för flera flikar), t.ex.
//                                                   await abStugor({ helger: stugOmgangar(2)[0], del: 1 })
//   window.__st                                     framsteg medan den kör; window.__stStopp = true avbryter snyggt
//
// Filen följer formatet i stugor/merge.mjs. Den har INGEN kallorLasta för Airbnb (bara de första sidorna läses, sorterat
// på relevans) – gamla Airbnb-priser försvinner i stället efter några dagar. Tar ~15 min för 26 helger.
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const pad = n => String(n).padStart(2, '0');
  const isoDag = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const plusDagar = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDag(d); };
  const num = s => +String(s || '').replace(/[^0-9]/g, '') || null;

  // Pauser via en Web Worker: i dolda flikar bromsar webbläsaren setTimeout till en gång i minuten
  let worker = null;
  function sov(ms) {
    try {
      if (!worker && typeof Worker !== 'undefined') worker = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(0),e.data)'])));
    } catch (e) { worker = false; }
    if (!worker) return new Promise(r => setTimeout(r, ms));
    return new Promise(r => { const w = worker; const f = () => { w.removeEventListener('message', f); r(); }; w.addEventListener('message', f); w.postMessage(ms); });
  }
  const pause = (a, b) => sov(a + Math.random() * (b - a));

  // Fredagar från i morgon och `manader` fram (samma som stugor/lib.mjs)
  W.stugHelger = W.stugHelger || function ({ manader = 6 } = {}) {
    const idag = isoDag(new Date()), slut = plusDagar(idag, Math.round(manader * 30.5)), out = [];
    let d = plusDagar(idag, 1);
    while (new Date(d + 'T12:00:00').getDay() !== 5) d = plusDagar(d, 1);
    for (; d <= slut; d = plusDagar(d, 7)) out.push(d);
    return out;
  };
  // Delar helgerna i n lika stora omgångar i följd (omgång 1 = de närmaste helgerna)
  W.stugOmgangar = W.stugOmgangar || function (n = 2, helger = W.stugHelger()) {
    const st = Math.ceil(helger.length / n), out = [];
    for (let i = 0; i < n; i++) out.push(helger.slice(i * st, (i + 1) * st));
    return out.filter(x => x.length);
  };

  // Var n:e helg, rullande per dag: helg med veckonummer v tas när (v + dagnummer) % n === 0, så varje helg
  // kommer med var n:e dag oavsett vilken dag listan börjar
  W.stugRullande = function (n = 3, helger = W.stugHelger(), dag = isoDag(new Date())) {
    const dnr = iso => Math.round(Date.parse(iso + 'T12:00:00Z') / 864e5);
    return helger.filter(h => (Math.floor(dnr(h) / 7) + dnr(dag)) % n === 0);
  };

  // Restid som stugor/lib.mjs: fågelväg × 1,25 / 85 km/h till närmaste av Stockholm, Göteborg, Jönköping
  const UTG = [[59.3293, 18.0686], [57.7089, 11.9746], [57.7826, 14.1618]];
  function timmar(lat, lon) {
    if (lat == null || lon == null) return null;
    const R = Math.PI / 180;
    return Math.min(...UTG.map(([a, b]) => {
      const h = Math.sin((lat - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(lat * R) * Math.sin((lon - b) * R / 2) ** 2;
      return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.25 / 85;
    }));
  }
  const MAX_TIMMAR = 3.3, MAX_PRIS = 8000;
  const NEKADE = /lägenhet|hotell|vandrarhem|pensionat|b&b|bed and breakfast|camping|tält|båt(?!hus)|resort|motell|husbil|husvagn|glamping|rum i /i;

  // Kartruta [syd, väst, nord, öst]. Hela området är standard; en sökning visar högst ca 270 träffar (15 sidor),
  // så en djupsökning delar området i mindre rutor (stugRutor) och läser alla sidor i varje.
  const HELA = [55.3, 11.0, 61.6, 19.6];
  W.stugRutor = function (rader = 3, kolumner = 3) {
    const [s, v, n, o] = HELA, dy = (n - s) / rader, dx = (o - v) / kolumner, out = [];
    for (let i = 0; i < rader; i++) for (let j = 0; j < kolumner; j++)
      out.push([+(s + i * dy).toFixed(3), +(v + j * dx).toFixed(3), +(s + (i + 1) * dy).toFixed(3), +(v + (j + 1) * dx).toFixed(3)]);
    return out;
  };
  function sokUrl(helg, sida, ruta = HELA, minSovrum = null) {
    const p = new URLSearchParams({ checkin: helg, checkout: plusDagar(helg, 2), adults: '4', 'room_types[]': 'Entire home/apt', 'amenities[]': '25',
      ne_lat: String(ruta[2]), ne_lng: String(ruta[3]), sw_lat: String(ruta[0]), sw_lng: String(ruta[1]), search_by_map: 'true', price_max: '4000' });
    if (minSovrum) p.set('min_bedrooms', String(minSovrum));
    if (sida > 0) p.set('cursor', btoa(JSON.stringify({ section_offset: 0, items_offset: sida * 18, version: 1 })));
    return 'https://www.airbnb.se/s/Sverige/homes?' + p.toString();
  }

  // Tolkar en sökresultatsida (HTML-text). Ger null om sidan saknar sökdata (spärr/kontroll/annat innehåll).
  // { sidor, antal (råa träffar), erbjudanden: [...] (filtrerade) }
  W.abParse = function (html, helg) {
    const m = String(html).match(/<script[^>]*id="data-deferred-state-0"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return null;
    let res;
    try {
      const d = JSON.parse(m[1]);
      const ent = (d.niobeClientData || []).map(x => x && x[1]).find(x => x?.data?.presentation?.staysSearch) || d.niobeClientData?.[0]?.[1];
      res = ent.data.presentation.staysSearch.results;
    } catch (e) { return null; }
    if (!res || !Array.isArray(res.searchResults)) return null;
    const son = plusDagar(helg, 2), erbjudanden = [];
    for (const r of res.searchResults) {
      const L = r?.demandStayListing; if (!L?.id) continue;
      let kod; try { kod = atob(L.id).split(':')[1]; } catch (e) { continue; }
      if (!kod) continue;
      const pl = r.structuredDisplayPrice?.primaryLine || {};
      const pris = num(pl.discountedPrice || pl.price);
      const lat = L.location?.coordinate?.latitude ?? null, lon = L.location?.coordinate?.longitude ?? null;
      const titel = String(r.title || '');
      const [typRaw, ...ortDel] = titel.split(' i ');
      const typ = typRaw ? typRaw.trim().toLowerCase() : null;
      if (!pris || pris > MAX_PRIS) continue;
      if (NEKADE.test(titel)) continue;
      const t = timmar(lat, lon); if (t != null && t > MAX_TIMMAR) continue;
      const info = (r.structuredContent?.mapPrimaryLine || []).map(x => x?.body).filter(Boolean);
      const sovrum = num((info.join(' ').match(/(\d+)\s*sovrum/i) || [])[1]);
      const bilder = (r.contextualPictures || []).map(x => x?.picture).filter(Boolean).slice(0, 4).map(u => u + (u.includes('?') ? '&' : '?') + 'im_w=720');
      const betyg = parseFloat((String(r.avgRatingLocalized || '').match(/\d+[.,]\d+|\d+/) || [''])[0].replace(',', '.')) || null;
      erbjudanden.push({
        kalla: 'airbnb', kod, namn: r.nameLocalized?.localizedStringWithTranslationPreference || titel || null,
        typ, ort: ortDel.join(' i ').trim() || null, lat, lon, sovrum, bilder,
        url: `https://www.airbnb.se/rooms/${kod}`, betyg,
        bubbelpool: true, bubbelpoolText: 'Bubbelpool (Airbnbs filter)',
        helg, natter: 2, pris, prisUrl: `https://www.airbnb.se/rooms/${kod}?check_in=${helg}&check_out=${son}&adults=4`
      });
    }
    return { sidor: res.paginationInfo?.pageCursors?.length || 1, antal: res.searchResults.length, erbjudanden };
  };


  // Väljer upp till 6 bilder som snabbt visar det viktiga: omslaget, badtunnan/bubbelpoolen, bastun, vardagsrummet,
  // ett sovrum och utsidan/utsikten – i den ordningen, och fyller sedan på i annonsens ordning (planritningar sist).
  // bilder: [{ url, text }] där text är taggar/bildtext.
  const BILD_ONSKAN = [/badtunna|bubbel|jacuzzi|spabad|spa\b|hot.?tub|wellness|pool|varmbad|vildmarksbad|badtunn/i, /bastu|sauna/i,
    /living|vardagsrum|sittgrupp|sittområde|lounge/i, /bedroom|säng|sovrum/i,
    /exterior|backyard|trädgård|utanför|byggnaden|natur|utsikt|view|lake|sjö|strand|beach|water|fasad/i];
  const BILD_SIST = /planlösning|floor.?plan|karta|map\b|tjänstedjur/i;
  W.stugValjBilder = function (bilder, n = 6) {
    const lista = bilder.filter((b, i) => b.url && bilder.findIndex(x => x.url === b.url) === i);
    if (!lista.length) return [];
    const valda = [lista[0]];
    for (const re of BILD_ONSKAN) {
      const b = lista.find(x => !valda.includes(x) && re.test(x.text || '') && !BILD_SIST.test(x.text || ''));
      if (b && valda.length < n) valda.push(b);
    }
    for (const b of lista) if (valda.length < n && !valda.includes(b) && !BILD_SIST.test(b.text || '')) valda.push(b);
    for (const b of lista) if (valda.length < n && !valda.includes(b)) valda.push(b);
    return valda.map(b => b.url);
  };

  // Badtunna/bastu som kostar extra ("vildmarksbad och bastu kan hyras för 1000:-"): kostnad/avgift/hyra/belopp inom ca 70
  // tecken från ordet, i samma mening, och inte "ingår"/"gratis", Bookings faktalistor (husdjur, handdukar, parkering)
  // eller Airbnbs sidrubrik ("… – Hus att hyra i X").
  // { bubbelpool?: text, bastu?: text }
  W.stugExtra = function (text) {
    const BS = String.fromCharCode(92);
    const T = String(text).split(BS + 'u003c').join('<').split(BS + 'n').join(' . ').replace(/<[^>]+>/g, ' . ').replace(/\s+/g, ' ');
    const ORD = /badtunna|badtunnan|vildmarksbad|bubbelpool|jacuzzi|spabad|hot ?tub|bastu|bastun|sauna/gi;
    const KOST = /kostnad(?!sfri)|avgift|tillägg|mot betalning|\bhyra\b|hyras|\d+\s*(kr|:-|sek|kronor)\b/i;
    const INTE = /ingår|inkluder|utan extra|gratis|kostnadsfri|husdjur|handduk|parkering|husregler|faciliteter|i betyg|poäng|wifi|debiteras|böter|ersätt|skadegör|nedskräp|nedsmuts|städavgift|deposition|förorena|tömning|att hyra (i|på|vid|nära)\b|"\w+":"/i; // sidrubriken "… – Hus att hyra i X" och JSON
    const ut = {};
    for (const m of T.matchAll(ORD)) {
      let a = Math.max(0, m.index - 70), b = Math.min(T.length, m.index + m[0].length + 70);
      const s = T.slice(a, b), i = m.index - a;
      const start = Math.max(s.lastIndexOf('. ', i), s.lastIndexOf('! ', i), s.lastIndexOf('? ', i)) + 1;
      const slutR = s.slice(i).search(/[.!?] /), mening = s.slice(start, slutR < 0 ? s.length : i + slutR + 1).trim();
      if (!KOST.test(mening) || INTE.test(mening)) continue;
      const k = /bastu|sauna/i.test(m[0]) ? 'bastu' : 'bubbelpool';
      const ren = mening.split('"').find(x => ORD.test(x) && (ORD.lastIndex = 0, true)) || mening;
      ORD.lastIndex = 0;
      if (!ut[k]) ut[k] = ren.replace(/^[\s,:.]+/, '').trim().slice(0, 160);
    }
    return ut;
  };

  // En bastu i texten som inte hör till huset: gym, simhall, badhus, hotell/spa i närheten, "7 min", "2 km" bort
  W.stugBastuAnnan = t => /gym|simhall|badhus|hotell|spa-?anläggning|friskvård|camping|närhet|\d+\s*(min|km)\b|minuter/i.test(t);

  // Annonssidan: sovrum/sängar ur rubriken, gäster, bastu och badtunna (privat eller delad) ur bekvämligheterna.
  // Ger null om sidan saknar data (för snabb hämtning ger ett tomt skal – vänta och försök igen).
  W.abDetalj = function (html, kod) {
    const m = String(html).match(/<script[^>]*id="data-deferred-state-0"[^>]*>([\s\S]*?)<\/script>/); if (!m) return null;
    const j = m[1].replace(/\\"/g, '"');
    const am = [...j.matchAll(/"available":(true|false),"title":"([^"]*)","icon":"([A-Z_0-9]*)"/g)].map(x => ({ ok: x[1] === 'true', t: x[2], i: x[3] }));
    if (am.length < 5) return null;
    const ugc = (j.match(/"localizedStringWithTranslationPreference":"([^"]*\d+ sovrum[^"]*)"/) || j.match(/"localizedStringWithTranslationPreference":"([^"]*\d+ sängar?[^"]*)"/) || [])[1] || '';
    const sovrum = num((ugc.match(/(\d+) sovrum/) || [])[1]), sangar = num((ugc.match(/(\d+) säng/) || [])[1]);
    const gaster = num((j.match(/Upp till (\d+) övernattande gäster/) || [])[1]);
    const spa = am.filter(a => a.ok && (a.i === 'SYSTEM_JACUZZI' || /bubbelpool|badtunna|jacuzzi|spabad|hot tub/i.test(a.t)));
    const privat = spa.filter(a => !/delad/i.test(a.t)), delad = spa.filter(a => /delad/i.test(a.t));
    // Bastu: bland bekvämligheterna eller i annonstexten ("bastutunna ute", "egen bastu") – inte de som saknas (available:false)
    const text = j.replace(/"available":false,"title":"[^"]*","icon":"[A-Z_0-9]*"/g, '');
    const bastuAm = am.some(a => a.ok && (a.i === 'SYSTEM_SAUNA' || /bastu/i.test(a.t)));
    // …men inte en bastu någon annanstans ("Gym med bastu – 7 min", "simhall med bastu i byn")
    const bastuTxt = [...text.replace(/u003cbr ?\/?>|\\n/g, ' . ').matchAll(/[^."\\]{0,60}(bastu|sauna)[^."\\]{0,60}/gi)].map(x => x[0])
      .find(x => !W.stugBastuAnnan(x));
    const o = { kalla: 'airbnb', kod, bastu: bastuAm || !!bastuTxt, bubbelpoolKollad: isoDag(new Date()) };
    if (!bastuAm && bastuTxt) o.bastuText = 'Står i annonstexten: ' + bastuTxt.trim().slice(0, 120);
    if (sovrum) o.sovrum = sovrum; if (sangar) o.sangar = sangar;
    if (gaster) { o.maxGaster = gaster; o.baddar = gaster; }
    if (privat.length) { o.bubbelpool = true; o.bubbelpoolText = privat[0].t.slice(0, 80); }
    else if (delad.length) { o.bubbelpool = false; o.bubbelpoolText = delad[0].t.slice(0, 80); }
    // Grill bland bekvämligheterna (BBQ-grill, Grill …)
    o.grill = am.some(a => a.ok && (a.i === 'SYSTEM_GRILL' || /grill|bbq/i.test(a.t)));
    // Bilder i annonsens ordning, med text om vad de visar: Airbnbs taggar (Exterior, Living_room, Pool …),
    // värdens bildtext ("Bastu/relax") och rummet i fotorundturen ("Bubbelbad", "Bastu", "Exteriör")
    const u = String(html).replace(/\\"/g, '"').split(String.fromCharCode(92) + 'u002F').join('/');
    const bm = new Map(), lagg = (url, t) => { if (!url) return; if (!bm.has(url)) bm.set(url, new Set()); if (t) bm.get(url).add(t); };
    for (const del of u.split('"__typename":"ImageEntity"').slice(1)) {
      const c = del.slice(0, 1500), url = (c.match(/"uri":"(https:[^"]+)"/) || [])[1];
      lagg(url);
      const cap = c.match(/"caption":\{"__typename":"MediaText","user":\{"__typename":"UGCText","localizedStringWithTranslationPreference":"([^"]*)"/);
      const alt = c.match(/"altText":"([^"]*)"/), tg = c.match(/"tags":\[([^\]]*)\]/);
      if (cap) lagg(url, cap[1]); if (alt) lagg(url, alt[1]);
      if (tg) for (const y of tg[1].matchAll(/"name":"([^"]+)"/g)) lagg(url, y[1]);
    }
    for (const del of u.split('"__typename":"MediaTourStop"').slice(1)) {
      const namn = (del.match(/^,"id":"[^"]*","name":"([^"]*)"/) || [])[1]; if (!namn) continue;
      for (const y of del.split('"description"')[0].matchAll(/"uri":"(https:[^"]+)"/g)) lagg(y[1], namn);
    }
    // Äldre annonser har bilder direkt under /im/pictures/<id>/… – ta med allt som är en ImageEntity eller en värdbild,
    // men inte Airbnbs egna ikoner och profilbilder
    const ordning = [...new Set([...u.matchAll(/https:\/\/a0\.muscache\.com\/im\/pictures\/[^"?\s\\]+/g)].map(x => x[0]))]
      .filter(x => bm.has(x) || /\/pictures\/(?:hosting|miso|prohost-api)\//.test(x));
    const bilder = ordning.map(url => ({ url, text: [...(bm.get(url) || [])].join(' ') }));
    if (bilder.length >= 3) {
      const valda = W.stugValjBilder(bilder), txt = url => bilder.find(b => b.url === url)?.text || '';
      o.bilder = valda.map(x => x + '?im_w=720'); o.bilderValda = o.bubbelpoolKollad;
      // Finns badtunnan/bastun bland de valda bilderna? (annars har annonsen ingen bild som säger att den visar den)
      o.bildBad = valda.some(x => BILD_ONSKAN[0].test(txt(x)));
      if (o.bastu) o.bildBastu = valda.some(x => BILD_ONSKAN[1].test(txt(x)));
    }
    const ex = W.stugExtra(j);
    if (ex.bubbelpool) o.bubbelpoolExtra = ex.bubbelpool; if (ex.bastu) o.bastuExtra = ex.bastu;
    return o;
  };

  // Kontroll av utvalda hus (t.ex. de gillade): läser annonsen för varje kod och sparar husInfo med fakta och bilder.
  // koder: ['873910221289552455', ...] (från node stugor/kontrollista.mjs). Fil: stugor-airbnb-ÅÅÅÅMMDD-HHMM-kontroll.json
  W.abKontroll = async function (koder, { download = true } = {}) {
    if (typeof location !== 'undefined' && !/airbnb\./.test(location.hostname)) throw new Error('Kör skriptet på en sida på www.airbnb.se');
    W.__stStopp = false;
    const st = W.__st = { kalla: 'airbnb', fas: 'kontroll', startad: new Date().toISOString(), kvar: koder.length, kollade: 0, fel: 0, borta: [], status: 'kör' };
    const husInfo = []; let fel = 0, avbrott = null;
    W.__kontrollDelvis = husInfo; // det som hunnit kontrolleras, om körningen avbryts
    for (let i = 0; i < koder.length; i++) {
      if (W.__stStopp) { avbrott = 'stoppad'; break; }
      let d = null, borta = false;
      try {
        const r = await fetch('/rooms/' + koder[i] + '?adults=4', { credentials: 'include' });
        if (r.status === 404 || r.status === 410) borta = true; else if (r.ok) d = W.abDetalj(await r.text(), koder[i]);
      } catch (e) {}
      if (borta) { st.borta.push(koder[i]); st.kvar--; continue; }
      if (!d) { fel++; st.fel++; if (fel >= 4) { avbrott = 'ingen annonsdata 4 gånger i rad – spärr?'; break; } await pause(15000, 25000); i--; continue; }
      fel = 0; husInfo.push(d); kollat(koder[i]); st.kollade = husInfo.length; st.kvar = koder.length - i - 1;
      await pause(4000, 6000);
    }
    const res = { kalla: 'airbnb', hamtad: new Date().toISOString(), avbrott, erbjudanden: [], husInfo, bortaAnnonser: st.borta };
    st.status = avbrott ? 'avbruten: ' + avbrott : 'klar';
    W.__kontroll = res;
    if (download && husInfo.length) spara(res, 'kontroll');
    return { kollade: husInfo.length, av: koder.length, borta: st.borta, avbrott,
      ingenPrivatBadtunna: husInfo.filter(h => h.bubbelpool !== true).map(h => h.kod + ': ' + h.bubbelpoolText) };
  };
  // Vilka annonser som lästs och när – sparas i sajtens localStorage så att samma hus inte läses om på 30 dagar
  const KOLL = 'stugKollade';
  const kollade = () => { try { return JSON.parse(localStorage.getItem(KOLL) || '{}'); } catch (e) { return {}; } };
  const kollat = (kod) => { try { const k = kollade(); k[kod] = isoDag(new Date()); localStorage.setItem(KOLL, JSON.stringify(k)); } catch (e) {} };

  function spara(res, del) {
    const n = new Date(), ts = `${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}-${pad(n.getHours())}${pad(n.getMinutes())}`;
    const blob = new Blob([JSON.stringify(res, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `stugor-airbnb-${ts}${del ? '-' + (typeof del === 'number' ? 'del' + del : del) : ''}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  W.abStugor = async function ({ helger = W.stugHelger(), sidor = 5, rutor = [HELA], minSovrum = null, kontroll = 0, del = null, download = true, maxFel = 3 } = {}) {
    if (typeof location !== 'undefined' && !/airbnb\./.test(location.hostname)) throw new Error('Kör skriptet på en sida på www.airbnb.se');
    W.__stStopp = false;
    const st = W.__st = { kalla: 'airbnb', startad: new Date().toISOString(), helger: helger.length, klaraHelger: 0, helg: null, sida: 0,
      hamtningar: 0, fel: 0, erbjudanden: 0, status: 'kör' };
    const basta = new Map(); // kod|helg -> billigaste
    let fel = 0, avbrott = null;
    yttre: for (const helg of helger) {
      st.helg = helg;
      for (const ruta of rutor) {
      st.ruta = ruta.join(',');
      for (let s = 0, antalSidor = sidor; s < Math.min(sidor, antalSidor); s++) {
        if (W.__stStopp) { avbrott = 'stoppad'; break yttre; }
        st.sida = s + 1;
        let p = null;
        try {
          const r = await fetch(sokUrl(helg, s, ruta, minSovrum), { credentials: 'include' });
          st.hamtningar++;
          if (r.ok) p = W.abParse(await r.text(), helg);
        } catch (e) { p = null; }
        if (!p) {
          fel++; st.fel++;
          if (fel >= maxFel) { avbrott = `ingen sökdata ${fel} gånger i rad – spärr eller kontroll?`; break yttre; }
          await pause(12000, 20000); s--; continue;
        }
        fel = 0;
        antalSidor = p.sidor;
        for (const o of p.erbjudanden) { const k = o.kod + '|' + o.helg, g = basta.get(k); if (!g || o.pris < g.pris) basta.set(k, o); }
        st.erbjudanden = basta.size;
        if (!p.antal) break;
        await pause(3500, 5000);
      }
      }
      if (!avbrott) st.klaraHelger++;
    }
    const erbjudanden = [...basta.values()];
    // Kontroll i annonsen: hus som inte lästs på 30 dagar, flest sovrum och billigast först, högst `kontroll` st
    const husInfo = [];
    if (kontroll > 0 && !avbrott) {
      st.fas = 'kontroll';
      const k = kollade(), grans = plusDagar(isoDag(new Date()), -30), billigast = new Map();
      for (const o of erbjudanden) { const g = billigast.get(o.kod); if (!g || o.pris < g.pris) billigast.set(o.kod, o); }
      const ko = [...billigast.values()].filter(o => !k[o.kod] || k[o.kod] < grans)
        .sort((a, b) => (b.sovrum || 0) - (a.sovrum || 0) || a.pris - b.pris).slice(0, kontroll).map(o => o.kod);
      st.kvar = ko.length; fel = 0;
      for (let i = 0; i < ko.length; i++) {
        if (W.__stStopp) { avbrott = 'stoppad under kontrollen'; break; }
        let d = null, borta = false;
        try {
          const r = await fetch('/rooms/' + ko[i] + '?adults=4', { credentials: 'include' }); st.hamtningar++;
          if (r.status === 404 || r.status === 410) borta = true; else if (r.ok) d = W.abDetalj(await r.text(), ko[i]);
        } catch (e) {}
        if (borta) { st.kvar--; continue; }
        if (!d) { fel++; st.fel++; if (fel >= 4) { avbrott = 'kontrollen avbruten: ingen annonsdata 4 gånger i rad'; break; } await pause(15000, 25000); i--; continue; }
        fel = 0; husInfo.push(d); kollat(ko[i]); st.kollade = husInfo.length; st.kvar = ko.length - i - 1;
        await pause(4000, 6000);
      }
    }
    const res = { kalla: 'airbnb', hamtad: new Date().toISOString(), helger, sidorPerHelg: sidor, minSovrum, avbrott, erbjudanden };
    if (husInfo.length) res.husInfo = husInfo;
    st.status = avbrott ? 'avbruten: ' + avbrott : 'klar';
    if (download && erbjudanden.length) spara(res, del);
    const perHelg = {};
    for (const o of erbjudanden) perHelg[o.helg] = (perHelg[o.helg] || 0) + 1;
    return { antal: erbjudanden.length, kontrollerade: husInfo.length, helger: st.klaraHelger + '/' + helger.length, hamtningar: st.hamtningar, avbrott, perHelg,
      billigast: erbjudanden.slice().sort((a, b) => a.pris - b.pris).slice(0, 5).map(o => `${o.helg} ${o.pris} kr ${o.namn} (${o.ort})`) };
  };

  // Rullande djupsökning: var tredje helg, 2×2 kartrutor, alla sidor, minst 3 sovrum, och läser upp till 60 annonser
  W.abDjup = (o = {}) => W.abStugor({ helger: W.stugRullande(3), sidor: 15, rutor: W.stugRutor(2, 2), minSovrum: 3, kontroll: 60, del: 'djup', ...o });
})();
