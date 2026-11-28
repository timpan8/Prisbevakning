// Tester för bostadsbevakningens logik (node --test). Egna inställningar i testet, så att ändringar i
// boende/installningar.json inte får testerna att fallera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uteslutet, krKvmAr, kvmPris, bedom, mergeAnnons, arkivera, dubblett, slaIhop, liknar, pickNotices } from './lib.mjs';

const INST = {
  maxUtrop: 4e6, minRum: 3, minRumTvaor: 2, maxMinuter: 40, notisPoang: 6,
  mal: { namn: 'Solna strand', lat: 59.3535, lon: 17.9744 },
  centrum: { namn: 'T-Centralen', lat: 59.3311, lon: 18.0599 },
  uteslutnaOmraden: { sarskiltUtsatta: ['Rinkeby', 'Alby'], utsatta: [], egna: [] },
  ord: { balkong: ['balkong'], takterrass: ['takterrass'] },
  bonus: { balkong: { poang: 2 }, takterrass: { poang: 3 }, avgift: { poang: 2, maxKrKvm: 650 }, stor2a: { poang: 2, minKvm: 55 }, restid: { poang: 1, maxMinuter: 25 } },
};
// En bostad långt från centrum, utan bonus från läget
const lgh = (x = {}) => ({ id: 'hemnet-1', kalla: 'hemnet', kod: '1', adress: 'Testgatan 5', omrade: 'Sundbyberg', lat: 59.40, lon: 17.90,
  rum: 3, kvm: 70, utrop: 3500000, avgift: 5000, restid: { solnaStrand: 30 }, priser: [], ...x });

test('utsatta områden: början av sammansatt ord, korta namn bara som hela ord', () => {
  assert.equal(uteslutet({ omrade: 'Rinkebyskolan' }, INST), 'Rinkeby');
  assert.equal(uteslutet({ omrade: 'Alby' }, INST), 'Alby');
  assert.equal(uteslutet({ omrade: 'Albyberget' }, INST), null);
  assert.equal(uteslutet({ omrade: 'Solna' }, INST), null);
});

test('kr/kvm och år samt kvm-pris', () => {
  assert.equal(krKvmAr({ avgift: 5000, kvm: 60 }), 1000);
  assert.equal(kvmPris({ utrop: 3e6, kvm: 60 }), 50000);
  assert.equal(krKvmAr({ avgift: 5000 }), null);
});

test('bedömning: krav ger kategori', () => {
  assert.equal(bedom(lgh(), INST).kategori, 'huvud');
  assert.equal(bedom(lgh({ rum: 2 }), INST).kategori, 'tvaa');
  const dyr = bedom(lgh({ utrop: 4500000 }), INST);
  assert.equal(dyr.kategori, 'ovriga');
  assert.match(dyr.kravMiss[0], /utropspris/);
  assert.equal(bedom(lgh({ restid: { solnaStrand: 50 } }), INST).kategori, 'ovriga');
  assert.equal(bedom(lgh({ omrade: 'Rinkeby' }), INST).kategori, 'ovriga');
  assert.ok(bedom(lgh({ restid: undefined }), INST).kravMiss.includes('restiden räknas ut vid nästa körning'));
});

test('bedömning: bonus från text och poäng', () => {
  const a = bedom(lgh({ beskrivning: 'Ljus lägenhet med balkong i söderläge', avgift: 3000 }), INST);
  // balkong 2 + låg avgift 2 (3000 × 12 / 70 = 514 kr/kvm)
  assert.deepEqual(a.bonus.sort(), ['avgift', 'balkong']);
  assert.equal(a.poang, 4);
});

test('bedömning: granskning väger tyngre än texten', () => {
  const inst = { ...INST, _granskning: { 'hemnet-1': { taggar: { balkong: { varde: false } }, falt: { kvm: { varde: 80 } } } } };
  const a = bedom(lgh({ beskrivning: 'balkong' }), inst);
  assert.ok(!a.bonus.includes('balkong'));
  assert.equal(a.kvm, 80);
});

test('bedömning: stor tvåa får bonus, liten inte', () => {
  assert.ok(bedom(lgh({ rum: 2, kvm: 60 }), INST).bonus.includes('stor2a'));
  assert.ok(!bedom(lgh({ rum: 2, kvm: 45 }), INST).bonus.includes('stor2a'));
});

test('inlärda regler ger poäng', () => {
  const inst = { ...INST, larda: [{ falt: 'kvm', op: '<', varde: 50, poang: -3, varfor: 'för liten' }] };
  const a = bedom(lgh({ kvm: 40 }), inst);
  assert.deepEqual(a.larda, ['för liten']);
  assert.equal(a.poang, -3);
});

test('liknar en gillad: nära, liknande kvm-pris och minst lika många rum', () => {
  const g = lgh({ id: 'booli-9' });
  const db = { annonser: { 'booli-9': g } };
  assert.deepEqual(liknar(lgh({ lat: 59.401 }), { 'booli-9': { val: 'gilla' } }, db), ['booli-9']);
  assert.deepEqual(liknar(lgh({ lat: 59.401, utrop: 6e6 }), { 'booli-9': { val: 'gilla' } }, db), []);
  assert.deepEqual(liknar(lgh({ lat: 59.401 }), { 'booli-9': { val: 'ogilla' } }, db), []);
});

test('mergeAnnons: prishistorik vid sänkning och höjning', () => {
  const db = { annonser: {} };
  const id = mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: '3500000', kvm: '70' });
  assert.equal(id, 'hemnet-1');
  assert.equal(db.annonser[id].kvm, 70);
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3500000 });
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3300000 });
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3400000 });
  assert.deepEqual(db.annonser[id].priser.map(p => p.typ), ['utrop', 'sankt', 'hojt']);
});

test('mergeAnnons: budgivning och högsta bud', () => {
  const db = { annonser: {} };
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3e6, budgivning: true, hogstaBud: 3100000 });
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3e6, budgivning: true, hogstaBud: 3200000 });
  const a = db.annonser['hemnet-1'];
  assert.equal(a.status, 'budgivning');
  assert.equal(a.priser.filter(p => p.typ === 'budgivning').length, 1);
  assert.equal(a.priser.find(p => p.typ === 'budgivning').pris, 3200000);
});

test('mergeAnnons: kommande försvinner när priset kommer', () => {
  const db = { annonser: {} };
  mergeAnnons(db, { kalla: 'svenskfast', kod: '7', kommande: true });
  assert.equal(db.annonser['svenskfast-7'].kommande, true);
  mergeAnnons(db, { kalla: 'svenskfast', kod: '7', utrop: 3e6 });
  assert.equal(db.annonser['svenskfast-7'].kommande, undefined);
});

test('arkivera: flyttar till arkivet med slutpris och första utropet', () => {
  const db = { annonser: {} };
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3500000, publicerad: '2026-11-01' });
  mergeAnnons(db, { kalla: 'hemnet', kod: '1', utrop: 3300000 });
  const s = arkivera(db, 'hemnet-1', { slutpris: 3600000, datum: '2026-11-21' });
  assert.equal(db.annonser['hemnet-1'], undefined);
  assert.equal(s.utrop, 3500000);
  assert.equal(s.sistaUtrop, 3300000);
  assert.equal(s.slutpris, 3600000);
  assert.equal(s.dagar, 20);
  assert.equal(arkivera(db, 'finns-inte'), null);
});

test('dubbletter: samma bostad på en annan sajt', () => {
  const db = { annonser: { 'hemnet-1': lgh() } };
  const o = { kalla: 'booli', kod: 'b1', adress: 'Testgatan 5, 3 tr', lat: 59.4001, lon: 17.9001, rum: 3, kvm: 71 };
  assert.equal(dubblett(db, o)?.id, 'hemnet-1');
  assert.equal(dubblett(db, { ...o, kalla: 'hemnet' }), null, 'samma sajt är aldrig dubblett');
  assert.equal(dubblett(db, { ...o, adress: 'Testgatan 7' }), null, 'annat husnummer');
  assert.equal(dubblett(db, { ...o, kvm: 80 }), null, 'annan storlek');
  assert.equal(dubblett(db, { ...o, rum: 2 }), null, 'annat antal rum');
  assert.equal(dubblett(db, { ...o, adress: 'Andra vägen 5', lat: 59.40025 }), null, 'annan gata ca 30 m bort');
  assert.equal(dubblett(db, { ...o, adress: 'Andra vägen 5' })?.id, 'hemnet-1', 'annan gata men inom 15 m (hörnhus)');
  assert.equal(dubblett(db, { ...o, adress: 'Testgatan 5', lat: null, lon: null })?.id, 'hemnet-1', 'samma adress utan position');
  assert.equal(dubblett(db, { kalla: 'booli', kod: 'x' }), null, 'varken adress eller position');
});

test('slaIhop: fyller luckor och minns den andra källan', () => {
  const a = lgh({ avgift: null, bilder: ['a.jpg'] });
  slaIhop(a, { kalla: 'booli', kod: 'b1', url: 'u', utrop: 3500000, avgift: '4200', bilder: ['b.jpg'], budgivning: true });
  slaIhop(a, { kalla: 'booli', kod: 'b1', url: 'u', utrop: 3500000 });
  assert.equal(a.avgift, 4200);
  assert.deepEqual(a.bilder, ['a.jpg', 'b.jpg']);
  assert.equal(a.ocksa.length, 1);
  assert.equal(a.status, 'budgivning');
});

test('notiser: ny bra bostad en gång, sänkt pris för gillade, aldrig ogillade', () => {
  const bra = bedom(lgh({ beskrivning: 'takterrass och balkong', avgift: 3000 }), INST);
  const ogillad = bedom(lgh({ id: 'hemnet-2', beskrivning: 'takterrass och balkong', avgift: 3000 }), INST);
  const db = { annonser: { [bra.id]: bra, [ogillad.id]: ogillad } };
  const val = { 'hemnet-2': { val: 'ogilla' } };
  const forsta = pickNotices(db, INST, val);
  assert.equal(forsta.length, 1);
  assert.match(forsta[0], /^🏠/);
  assert.deepEqual(pickNotices(db, INST, val), [], 'samma bostad notiseras inte två gånger');
  bra.utrop = 3200000;
  assert.match(pickNotices(db, INST, { ...val, [bra.id]: { val: 'gilla' } })[0], /sänkt till/);
});
