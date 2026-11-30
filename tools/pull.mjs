// Säker uppdatering av utvecklingsmappen: används i stället för `git pull --rebase --autostash` (RUTIN.md, Claude-rutinen).
//
//   node tools/pull.mjs
//
// Allt under data/ skrivs bara av datorns jobb (i Automation/repos/Prisbevakning) och publiceras därifrån. Lokala ändringar
// där kommer från provkörningar (t.ex. boende/merge.mjs, som alltid skriver rådatan i data/boende-ra) och krockar med
// jobbens nyare versioner vid pull. Därför tas de bort först, så att GitHubs version gäller. Ändrad kod läggs undan och
// tillbaka som vanligt (--autostash). Går det inte rent skrivs det ut tydligt och koden blir kvar i git stash.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// Konflikter kvar från en tidigare pull: datafilerna tar GitHubs version, annat måste lösas för hand
const status = () => git('status', '--porcelain').split('\n').filter(Boolean);
const olosta = status().filter(r => /^(UU|AA|DU|UD|AU|UA|DD) /.test(r)).map(r => r.slice(3));
const kodKonflikt = olosta.filter(f => !f.startsWith('data/'));
if (kodKonflikt.length) { console.error('Olösta konflikter i kod, lös dem för hand först: ' + kodKonflikt.join(', ')); process.exit(2); }

const data = status().filter(r => !r.startsWith('??')).map(r => r.slice(3)).filter(f => f.startsWith('data/'));
if (data.length) {
  git('reset', '-q', '--', 'data');
  git('checkout', 'HEAD', '--', 'data');
  console.log(`Tog bort lokala ändringar i ${data.length} datafiler (GitHubs version gäller): ${data.slice(0, 5).join(', ')}${data.length > 5 ? ' …' : ''}`);
}

try {
  const ut = git('pull', '--rebase', '--autostash', '-q');
  if (ut) console.log(ut);
} catch (e) {
  console.error('git pull misslyckades: ' + (e.stderr || e.message).trim());
  process.exit(1);
}
const kvar = status().filter(r => /^(UU|AA|DU|UD|AU|UA|DD) /.test(r));
if (kvar.length) { console.error('Konflikt när den lokala koden lades tillbaka (finns kvar i git stash): ' + kvar.map(r => r.slice(3)).join(', ')); process.exit(1); }
console.log('Uppdaterad: ' + git('log', '-1', '--format=%h %s'));
