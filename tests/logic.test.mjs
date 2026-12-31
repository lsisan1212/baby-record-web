import { test } from 'node:test';
import assert from 'node:assert';
import { ageOf, nextFeed, feedLine, nextPump, suggested, perFeedPlan, tempFlag, formulaStage, diaperSize } from '../logic.js';

const H = 36e5, now = Date.parse('2026-12-28T12:00:00');
const feed = (ml, hAgo, feedType = 'formula') => ({ type: 'milk', feedType, amountMl: ml, occurredAt: now - hAgo * H });

test('age: months+days and total days', () => {
  const a = ageOf('2026-11-16', Date.parse('2026-12-26T12:00:00'));
  assert.deepEqual(a, { months: 1, days: 10, totalDays: 40 });
});
test('proportional: +25% would be 5h but caps at 4h', () => {
  const nf = nextFeed([feed(150, 1)], {}, now);
  assert.equal(nf.percent, 25); assert.equal(nf.intervalMin, 240);
});
test('proportional: -25% shortens to 3h', () => {
  const nf = nextFeed([feed(90, 1)], {}, now);
  assert.equal(nf.percent, -25); assert.equal(nf.intervalMin, 180);
});
test('floor 1.5h for tiny feed', () => {
  assert.equal(nextFeed([feed(30, 0)], {}, now).intervalMin, 90);
});
test('direct feed uses breast interval (3h), no percent', () => {
  const nf = nextFeed([{ type: 'milk', feedType: 'direct', durationMin: 30, occurredAt: now - H }], {}, now);
  assert.equal(nf.percent, null); assert.equal(nf.intervalMin, 180); assert.equal(nf.kind, 'breast');
});
test('bottled breast milk: 3h standard, proportional, capped at 3h', () => {
  assert.equal(nextFeed([feed(120, 1, 'breast')], {}, now).intervalMin, 180);
  assert.equal(nextFeed([feed(150, 1, 'breast')], {}, now).intervalMin, 180); // cap = breast std
  assert.equal(nextFeed([feed(90, 1, 'breast')], {}, now).intervalMin, 135);  // -25% of 3h
  assert.equal(nextFeed([feed(30, 1, 'breast')], {}, now).intervalMin, 90);   // floor 1.5h
});
test('custom per-kind intervals + legacy migration', () => {
  const s = { formulaIntervalMin: 300, breastIntervalMin: 150 };
  assert.equal(nextFeed([feed(120, 1)], s, now).intervalMin, 300);
  assert.equal(nextFeed([feed(120, 1, 'breast')], s, now).intervalMin, 150);
  // legacy: old standardIntervalMin becomes formula interval, breast defaults 3h
  assert.equal(nextFeed([feed(120, 1)], { standardIntervalMin: 210 }, now).intervalMin, 210);
  assert.equal(nextFeed([feed(120, 1, 'breast')], { standardIntervalMin: 210 }, now).intervalMin, 180);
});
test('mixed meal within 30min: larger amount decides kind', () => {
  // 90 formula + 30 breast = 120 total, formula wins -> 4h
  let nf = nextFeed([feed(30, 0.2, 'breast'), feed(90, 0.6)], {}, now);
  assert.equal(nf.kind, 'formula'); assert.equal(nf.percent, 0); assert.equal(nf.intervalMin, 240);
  // 30 formula + 90 breast, breast wins -> 3h
  nf = nextFeed([feed(90, 0.2, 'breast'), feed(30, 0.6)], {}, now);
  assert.equal(nf.kind, 'breast'); assert.equal(nf.intervalMin, 180);
});
test('mixed meal tie or direct involved: shorter (breast) interval', () => {
  let nf = nextFeed([feed(60, 0.2, 'breast'), feed(60, 0.6)], {}, now);
  assert.equal(nf.kind, 'breast'); assert.equal(nf.intervalMin, 180);
  nf = nextFeed([{ type: 'milk', feedType: 'direct', durationMin: 15, occurredAt: now - 0.2 * H }, feed(120, 0.6)], {}, now);
  assert.equal(nf.kind, 'breast'); assert.equal(nf.intervalMin, 180);
});
test('proportional off uses kind interval', () => {
  assert.equal(nextFeed([feed(60, 1, 'breast')], { proportional: false }, now).intervalMin, 180);
});
test('30-min merge sums bottled feeds', () => {
  const nf = nextFeed([feed(60, 0.2), feed(60, 0.6)], {}, now);
  assert.equal(nf.percent, 0);
});
test('proportional off', () => {
  const nf = nextFeed([feed(60, 1)], { proportional: false }, now);
  assert.equal(nf.percent, null); assert.equal(nf.intervalMin, 240);
});
test('feedLine terse format', () => {
  assert.equal(feedLine(nextFeed([feed(130, 0.5)], {}, now)), '配方奶 · +8% · 間隔 4 小時 · 已過 0.5 小時');
  assert.equal(feedLine(nextFeed([feed(120, 0.5, 'breast')], {}, now)), '人奶 · 0% · 間隔 3 小時 · 已過 0.5 小時');
});
test('next pump: direct feed resets, bottled does not', () => {
  const recs = [
    { type: 'pump', amountMl: 100, occurredAt: now - 5 * H },
    { type: 'milk', feedType: 'direct', durationMin: 20, occurredAt: now - 2 * H },
    feed(120, 1),
  ];
  const np = nextPump(recs, 240, now);
  assert.equal(np.basisType, 'direct'); assert.equal(np.dueAt, now + 2 * H);
});
test('suggested amount capped at 960', () => {
  const s = suggested(4.6, 1);
  assert.ok(s.dailyLo >= 690 && s.dailyHi <= 960);
  assert.equal(suggested(10, 1).dailyHi, 960);
});
test('per-feed plan', () => {
  const p = perFeedPlan(120, 720);
  assert.equal(p.feedsPerDay, 6); assert.equal(p.intervalH, 4);
});
test('temp flag / stage / diaper', () => {
  assert.equal(tempFlag(38.1), 'fever'); assert.equal(tempFlag(37.6), 'watch'); assert.equal(tempFlag(36.8), 'ok');
  assert.equal(formulaStage(1), 1); assert.equal(formulaStage(6), 2); assert.equal(formulaStage(10), 3);
  assert.equal(diaperSize(4.6), 'NB/S'); assert.equal(diaperSize(7), 'S'); assert.equal(diaperSize(9), 'M');
});

import { splitDateTime, combineDateTime } from '../logic.js';
test('datetime control: 24h split/combine round-trip incl midnight/noon', () => {
  for (const hm of ['00:00', '00:30', '12:00', '12:30', '13:30', '23:59']) {
    const ts = Date.parse(`2026-12-29T${hm}:00`), v = splitDateTime(ts, false);
    assert.equal(v.date, '2026-12-29');
    assert.equal(combineDateTime(v.date, v.hour, v.minute, null), ts, hm);
  }
});
test('datetime control: 12h split/combine round-trip incl midnight/noon', () => {
  const cases = { '00:00': ['AM', 12], '11:59': ['AM', 11], '12:00': ['PM', 12], '13:30': ['PM', 1], '23:59': ['PM', 11] };
  for (const [hm, [ampm, hour]] of Object.entries(cases)) {
    const ts = Date.parse(`2026-12-29T${hm}:00`), v = splitDateTime(ts, true);
    assert.deepEqual([v.ampm, v.hour], [ampm, hour], hm);
    assert.equal(combineDateTime(v.date, v.hour, v.minute, v.ampm), ts, hm);
  }
  assert.ok(Number.isNaN(combineDateTime('', 1, 0, 'AM')));
});

import { nutrientRows } from '../logic.js';
import { FORMULAS, NUTRIENTS } from '../formulas.js';
test('nutrition: HiPP 520ml vitA/D intake and gap', () => {
  const hipp = FORMULAS.find(f => f.id === 'hipp1');
  const rows = nutrientRows(hipp.per100, NUTRIENTS, 520, 'mixed');
  const a = rows.find(r => r.key === 'vitA'), d = rows.find(r => r.key === 'vitD');
  assert.equal(Math.round(a.intake), 255); assert.equal(Math.round(a.gap), 145);
  assert.equal(d.intake.toFixed(2), '6.24'); assert.equal(d.iu, 250);
  assert.equal(d.status, 'vitD-supplement'); // mixed-fed: HK guidance 400IU regardless
  assert.equal(Math.round(rows.find(r => r.key === 'calcium').intake), 265); // 51mg/100ml overseas ref x 520ml
  const friso = FORMULAS.find(f => f.id === 'friso1');
  assert.deepEqual([friso.per100.vitA, friso.per100.vitD, friso.per100.calcium], [59, 1.5, 50]); // EU reference label
});
test('nutrition: fully formula vitD status by gap; vitA near UL warns', () => {
  const rows = nutrientRows({ vitA: 83, vitD: 1.5 }, NUTRIENTS, 800, 'formula');
  assert.equal(rows.find(r => r.key === 'vitD').status, 'ok'); // 12µg >= 10
  assert.equal(rows.find(r => r.key === 'vitA').status, 'vitA-near-ul'); // 664µg
});
