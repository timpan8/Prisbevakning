// Delas av index.html och boende/sida.js: kryptering (samma format som tools/crypt.mjs) och skrivning till GitHub.
// Laddas före huvudskriptet; konstanterna blir globala för de skript som laddas efter.
const ITER = 250000;
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const nyckelAv = async (pass, salt, iter, anv) => crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.trim().toLowerCase()), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, [anv]);

async function decrypt(box, pass) {
  const key = await nyckelAv(pass, unb64(box.salt), box.iter || ITER, 'decrypt');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function encrypt(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await nyckelAv(pass, salt, ITER, 'encrypt');
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

// GitHub-nyckeln finns bara i webbläsaren (arkivet och gilla/ogilla skrivs direkt till repot)
const REPO = 'timpan8/Prisbevakning';
const ghToken = () => { try { return localStorage.getItem('pb-gh-token') || localStorage.getItem('ergo-gh-token') || ''; } catch (e) { return ''; } };

// Hämtar den krypterade filens senaste version (sha), låter andra(data) ändra innehållet och skriver tillbaka.
// Försöker igen om någon hann före. Returnerar det sparade innehållet.
async function ghSparaKrypterad(fil, meddelande, andra, pass) {
  const t = ghToken(); if (!t) throw Object.assign(new Error('Ingen GitHub-nyckel'), { noToken: true });
  const api = `https://api.github.com/repos/${REPO}/contents/${fil}`, head = { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' };
  for (let i = 0; i < 3; i++) {
    const r = await fetch(api + '?ref=main&t=' + Date.now(), { headers: head, cache: 'no-store' });
    if (r.status === 401 || r.status === 403) throw new Error('GitHub-nyckeln saknar behörighet till ' + REPO + '.');
    const cur = r.ok ? await r.json() : null;
    const data = cur?.content ? await decrypt(JSON.parse(atob(cur.content.replace(/\n/g, ''))), pass) || {} : {};
    andra(data);
    const body = { message: meddelande, branch: 'main', content: btoa(JSON.stringify(await encrypt(data, pass)) + '\n'), ...(cur?.sha ? { sha: cur.sha } : {}) };
    const w = await fetch(api, { method: 'PUT', headers: { ...head, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (w.ok) return data;
    if (w.status !== 409 && w.status !== 422) throw new Error('GitHub svarade ' + w.status + '.');
  }
  throw new Error('Kunde inte spara, försök igen.');
}
