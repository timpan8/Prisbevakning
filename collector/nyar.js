// Läser om priserna till fliken Nyår (data/nyar.json). Körs i webbläsaren, en flik per sajt, utan inloggning:
//   https://www.google.com/travel/flights  →  await nyarFlyg()
//   https://www.booking.com                →  await nyarHotell()
// Resultatet laddas ner som nyar-flyg-*.json och nyar-hotell-*.json och finns i window.__s. Lägg in det med: node nyar/uppdatera.mjs <filerna>
// Paketen (SAS, Norwegian, TripX, Expedia) läses inte här. Ett anrop i taget med paus, och stopp direkt om sajten säger nej (403/429).
(() => {
  const DATA = 'https://timpan8.github.io/Prisbevakning/data/nyar.json';
  const paus = () => new Promise(r => setTimeout(r, 2200 + Math.random() * 1300));
  const hamta = async (d) => d || (await fetch(DATA + '?t=' + Date.now())).json();
  const separat = d => d.stader.flatMap(s => s.resor.filter(r => r.typ !== 'paket').map(r => ({ s, r })));
  const spara = (namn, ut, ladda) => {
    window.__s = JSON.stringify(ut);
    if (ladda) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([window.__s], { type: 'application/json' })); a.download = `${namn}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`; a.click(); }
    return { klart: ut.klart, last: Object.keys(ut.svar).length, fel: ut.fel };
  };
  async function kor(namn, jobb, las, ladda) {
    const ut = { typ: namn, hamtat: new Date().toISOString(), klart: false, svar: {}, fel: [] }; window.__nyar = ut;
    for (const j of jobb) {
      try { ut.svar[j.k] = await las(j); } catch (e) { ut.fel.push(j.k + ' ' + e.message); if (/^(403|429)/.test(e.message) || ut.fel.length > 5) return spara(namn, ut, ladda); }
      await paus();
    }
    ut.klart = true; return spara(namn, ut, ladda);
  }
  const text = async u => { const r = await fetch(u, { credentials: 'include' }); if (!r.ok) throw new Error(r.status + ''); return r.text(); };

  // Flygen: varje sparad Google-länk läses en gång. Svaret är alla flyg den dagen: [pris, från, till, avgång, ankomst, byten]
  window.nyarFlyg = async ({ data, ladda = true } = {}) => {
    const d = await hamta(data), url = [...new Set(separat(d).flatMap(({ r }) => [r.u.url, r.h.url]).filter(u => /google\.[a-z]+\/travel/.test(u || '')))];
    const tid = (dag, t) => `${dag[0]}-${String(dag[1]).padStart(2, '0')}-${String(dag[2]).padStart(2, '0')}T${String(t?.[0] || 0).padStart(2, '0')}:${String(t?.[1] || 0).padStart(2, '0')}`;
    return kor('nyar-flyg', url.map(k => ({ k })), async ({ k }) => {
      const m = (await text(new URL(k).pathname + new URL(k).search)).match(/AF_initDataCallback\(\{key: 'ds:1'[\s\S]*?data:([\s\S]*?), sideChannel: \{\}\}\);/); if (!m) throw new Error('ingen flygdata');
      const j = JSON.parse(m[1]);
      return [j[2], j[3]].flatMap(g => g?.[0] || []).map(f => { const L = f[0][2], a = L[0], z = L[L.length - 1]; return [f[1]?.[0]?.[1] || null, a[3], z[6], tid(a[20], a[8]), tid(z[21], z[10]), L.length - 1]; });
    }, ladda);
  };

  // Hotellen: en sökning per stad och datum (samma villkor som urvalet). Svaret är { sidnamn: [pris utan inloggning, medlemspris eller null, betyg, antal] }
  window.nyarHotell = async ({ data, ladda = true } = {}) => {
    const hitta = (x, n = 0) => { if (!x || typeof x !== 'object' || n > 40) return null; if (Array.isArray(x) && x.some(e => e?.basicPropertyData)) return x; for (const k in x) { const r = hitta(x[k], n + 1); if (r) return r; } return null; };
    const d = await hamta(data), jobb = new Map();
    for (const { s, r } of separat(d)) for (const h of r.hotell) { const m = h.url.match(/checkin=([\d-]+)&checkout=([\d-]+)/); if (m) { const pers = h.pers || 2, k = [s.namn, m[1], m[2], ...(pers === 4 ? ['4'] : [])].join('|'); jobb.set(k, { k, stad: r.etikett === 'Bo i Malmö' ? 'Malmö' : s.namn, inn: m[1], ut: m[2], pers }); } }
    return kor('nyar-hotell', [...jobb.values()], async ({ stad, inn, ut, pers }) => {
      const m = (await text(`/searchresults.sv.html?ss=${encodeURIComponent(stad)}&checkin=${inn}&checkout=${ut}&group_adults=${pers}&no_rooms=1&group_children=0&selected_currency=SEK&order=price&nflt=${encodeURIComponent('review_score=80;roomfacility=38;distance=3000')}`)).match(/<script[^>]*data-capla-store-data="apollo"[^>]*>([\s\S]*?)<\/script>/);
      const l = m && hitta(JSON.parse(m[1])); if (!l) throw new Error('ingen hotelldata');
      const kr = x => Math.round(x?.amountPerStay?.amountUnformatted || 0);
      return Object.fromEntries(l.map(x => { const b = x.basicPropertyData, p = kr(x.priceDisplayInfoIrene?.displayPrice), o = kr(x.priceDisplayInfoIrene?.priceBeforeDiscount);
        const utan = x.geniusInfo && o > p ? (p / o >= 0.84 ? o : Math.round(p / 0.9)) : p; // Medlemsrabatten är 10 % – resten av rabatten gäller alla
        return [b.pageName, [utan, utan > p ? p : null, b.reviews?.totalScore ?? null, b.reviews?.reviewsCount ?? null]]; }).filter(([, v]) => v[0]));
    }, ladda);
  };
})();
