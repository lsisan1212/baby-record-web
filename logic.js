// Pure logic shared by the web app, tests and the push reminder script.
export const FEED_CAP_MIN = 240;   // legacy default formula cap; cap is per-kind std interval
export const FEED_FLOOR_MIN = 90;  // ...and never below 1.5h
export const MERGE_WINDOW_MIN = 30;

const ts = r => (typeof r.occurredAt === 'number' ? r.occurredAt : Date.parse(r.occurredAt));
export const isFeed = r => r.type === 'milk';
export const isBottled = r => r.type === 'milk' && r.feedType !== 'direct' && r.amountMl > 0;

/** Age from birth date (yyyy-mm-dd) at `now`: {months, days, totalDays}. */
export function ageOf(birthDate, now = Date.now()) {
  const b = new Date(birthDate + 'T00:00:00');
  const n = new Date(now); n.setHours(0, 0, 0, 0);
  const totalDays = Math.max(0, Math.round((n - b) / 864e5));
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  let anchor = new Date(b); anchor.setMonth(anchor.getMonth() + months);
  if (anchor > n) { months--; anchor = new Date(b); anchor.setMonth(anchor.getMonth() + months); }
  return { months, days: Math.round((n - anchor) / 864e5), totalDays };
}

/**
 * Next feeding for one baby.
 * settings: {standardMl=120, formulaIntervalMin=240, breastIntervalMin=180, proportional=true}
 * Legacy settings: standardIntervalMin migrates to formulaIntervalMin, breast defaults 180.
 * Meal = chain of milk records <=30min apart. Kind rule: larger bottled amount wins
 * (formula vs breast); tie, or any direct feed in the meal, uses breast (shorter).
 * Interval = kind std interval x totalMl/standardMl, capped at kind std, floor 1.5h.
 * Direct-only meal has no amount: breast std interval, percent null.
 * Returns {dueAt, intervalMin, percent|null, kind, lastFeedAt, elapsedH} or null.
 */
export function nextFeed(records, settings = {}, now = Date.now()) {
  const stdMl = settings.standardMl || 120;
  const stdMinOf = kind => kind === 'formula'
    ? (settings.formulaIntervalMin || settings.standardIntervalMin || 240)
    : (settings.breastIntervalMin || 180);
  const feeds = records.filter(isFeed).sort((a, b) => ts(b) - ts(a));
  if (!feeds.length) return null;
  const lastAt = ts(feeds[0]);
  let formulaMl = 0, breastMl = 0, hasDirect = false, cursor = lastAt;
  for (const r of feeds) {
    if (cursor - ts(r) > MERGE_WINDOW_MIN * 6e4) break;
    cursor = ts(r);
    if (r.feedType === 'direct') hasDirect = true;
    else if (r.amountMl > 0) (r.feedType === 'formula' ? formulaMl += r.amountMl : breastMl += r.amountMl);
  }
  const kind = (!hasDirect && formulaMl > breastMl) ? 'formula' : 'breast';
  const stdMin = stdMinOf(kind), total = formulaMl + breastMl;
  let intervalMin = stdMin, percent = null;
  if (settings.proportional !== false && total > 0) {
    percent = Math.round((total / stdMl - 1) * 100);
    intervalMin = Math.min(stdMin, Math.max(FEED_FLOOR_MIN, stdMin * total / stdMl));
  }
  return { dueAt: lastAt + intervalMin * 6e4, intervalMin, percent, kind, lastFeedAt: lastAt, elapsedH: (now - lastAt) / 36e5 };
}

/** Terse explanation line, e.g. "配方奶 · +8% · 間隔 4 小時 · 已過 0.5 小時". */
export function feedLine(nf, lang = 'zh') {
  if (!nf) return '';
  const h = m => (Math.round(m / 6) / 10).toString().replace(/\.0$/, '');
  const parts = [];
  if (nf.kind) parts.push(lang === 'en' ? (nf.kind === 'formula' ? 'Formula' : 'Breast milk') : (nf.kind === 'formula' ? '配方奶' : '人奶'));
  if (nf.percent !== null) parts.push((nf.percent > 0 ? '+' : '') + nf.percent + '%');
  parts.push(lang === 'en' ? `every ${h(nf.intervalMin)}h` : `間隔 ${h(nf.intervalMin)} 小時`);
  parts.push(lang === 'en' ? `${h(nf.elapsedH * 60)}h ago` : `已過 ${h(nf.elapsedH * 60)} 小時`);
  return parts.join(' · ');
}

/** Next pumping (shared): later of last pump / last direct feed + interval. */
export function nextPump(records, intervalMin = 240, now = Date.now()) {
  const basis = records
    .filter(r => r.type === 'pump' || (r.type === 'milk' && r.feedType === 'direct'))
    .sort((a, b) => ts(b) - ts(a))[0];
  if (!basis) return null;
  const at = ts(basis);
  return { dueAt: at + intervalMin * 6e4, intervalMin, basisAt: at, basisType: basis.type === 'pump' ? 'pump' : 'direct', elapsedH: (now - at) / 36e5 };
}

/** Suggested daily amount: 150–200 ml/kg/day, capped ~960 ml. Reference only. */
export function suggested(weightKg, ageMonths) {
  if (!weightKg) return null;
  const perKg = ageMonths < 3 ? [150, 200] : ageMonths < 6 ? [140, 180] : [120, 160];
  const lo = Math.min(960, Math.round(weightKg * perKg[0] / 10) * 10);
  const hi = Math.min(960, Math.round(weightKg * perKg[1] / 10) * 10);
  const mid = Math.round((lo + hi) / 2 / 10) * 10;
  return { dailyLo: lo, dailyHi: hi, dailyMid: mid };
}

/** Per-feed calculator: given ml/feed and daily target -> feeds/day, interval. */
export function perFeedPlan(mlPerFeed, dailyMid) {
  if (!mlPerFeed || !dailyMid) return null;
  const feeds = dailyMid / mlPerFeed;
  return { feedsPerDay: Math.round(feeds * 10) / 10, intervalH: Math.round(24 / feeds * 10) / 10, dailyMl: Math.round(mlPerFeed * Math.round(feeds)) };
}

export function tempFlag(c) { return c >= 38 ? 'fever' : c >= 37.5 ? 'watch' : 'ok'; }

/** Formula stage by age in months (HiPP reference). */
export function formulaStage(months) { return months < 6 ? 1 : months < 10 ? 2 : 3; }
/** Diaper size by weight kg. */
export function diaperSize(kg) {
  if (!kg) return 'S';
  return kg < 5 ? 'NB/S' : kg < 8 ? 'S' : kg < 11 ? 'M' : kg < 14 ? 'L' : 'XL';
}
/** Clothing size by age months (height cm takes precedence when given). */
export function clothingSize(months, heightCm) {
  const table = [[3, '0–3M', 62], [6, '3–6M', 68], [9, '6–9M', 74], [12, '9–12M', 80], [18, '12–18M', 86], [24, '18–24M', 92]];
  if (heightCm) { for (const [, s, h] of table) if (heightCm <= h) return s; return '18–24M+'; }
  for (const [m, s] of table) if (months < m) return s;
  return '18–24M+';
}

/** Split timestamp for custom date+time control. hour is 0-23, or 1-12 with ampm when h12. */
export function splitDateTime(ts, h12) {
  const d = new Date(ts), pad = n => String(n).padStart(2, '0');
  const h = d.getHours();
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    ampm: h < 12 ? 'AM' : 'PM', hour: h12 ? (h % 12 || 12) : h, minute: d.getMinutes() };
}
/** Combine custom control values to timestamp; ampm null/undefined = 24h hour. Returns NaN on bad date. */
export function combineDateTime(date, hour, minute, ampm) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!m) return NaN;
  let h = +hour;
  if (ampm) h = (h % 12) + (ampm === 'PM' ? 12 : 0);
  return new Date(+m[1], +m[2] - 1, +m[3], h, +minute || 0).getTime();
}

/** Formula nutrition gap: intake from ml/day of formula vs 0-6m reference.
 * mode: 'mixed' | 'formula' | 'breast'. HK guidance: breast/mixed-fed supplement vit D 400IU/day
 * regardless of formula gap; fully formula-fed generally none. Vit A near UL (>=500µg) warns. */
export function nutrientRows(per100, nutrients, mlPerDay, mode) {
  return nutrients.map(n => {
    const v = per100?.[n.key];
    const intake = v == null ? null : v * (mlPerDay || 0) / 100;
    const gap = intake == null || n.ref == null ? null : Math.max(0, n.ref - intake);
    let status = 'info';
    if (intake == null) status = 'unknown';
    else if (n.key === 'vitD' && mode !== 'formula') status = 'vitD-supplement';
    else if (n.key === 'vitA' && intake >= 500) status = 'vitA-near-ul';
    else if (gap != null) status = gap > 0 ? 'gap' : 'ok';
    return { key: n.key, intake, gap, status, iu: n.iu && intake != null ? Math.round(intake * 40) : null };
  });
}
