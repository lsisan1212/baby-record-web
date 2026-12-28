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
test('direct feed uses standard interval, no percent', () => {
  const nf = nextFeed([{ type: 'milk', feedType: 'direct', durationMin: 30, occurredAt: now - H }], {}, now);
  assert.equal(nf.percent, null); assert.equal(nf.intervalMin, 240);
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
  assert.equal(feedLine(nextFeed([feed(130, 0.5)], {}, now)), '+8% · 間隔 4 小時 · 已過 0.5 小時');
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
