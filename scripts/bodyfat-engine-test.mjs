import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.resolve(here, '..', 'app/src/main/assets/www/js/bodyfat-engine.js'));

let passed = 0;
const failures = [];
function check(cond, label) {
  if (cond) { passed += 1; console.log('PASS ' + label); }
  else { failures.push(label); console.log('FAIL ' + label); throw new Error('Assertion failed: ' + label); }
}
function near(a, b, eps = 0.002) { return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= eps; }
// Age 26 during the fixtures, so the 18-29 adult age adjustment is -0.5.
const adultMale = { birthDate: '2000-01-01', sex: 'male' };
const adultFemale = { birthDate: '2000-01-01', sex: 'female' };
function mk(events, metric, value, date, time, id, extra) {
  const r = E.appendMeasurement(events, Object.assign({ metric, value, date, time: time || null, id }, extra || {}));
  if (!r.ok) throw new Error('fixture measurement rejected: ' + JSON.stringify(r));
  return r.events;
}
function baseEvents() {
  let ev = [];
  ev = mk(ev, 'height', 175, '2026-10-20', '08:00', 'h-base');
  ev = mk(ev, 'waist', 80, '2026-10-20', '08:01', 'w-base');
  ev = mk(ev, 'weight', 70, '2026-10-20', '08:02', 'p-base');
  return ev;
}
function refsFrom(dateValuePairs, context) {
  return dateValuePairs.map(([date, value], i) => ({ id: 'ref-' + i, date, value, context: context || 'default', quality: 'reported' }));
}

// ---------- Formula family and age boundaries ----------
const cases = [
  ['2012-01-01', '2024-01-01', 'male', 'rfmp_12_14', 170, 70, null, 74 - 22 * 170 / 70],
  ['2012-01-01', '2024-01-01', 'female', 'rfmp_12_14', 170, 70, null, 79 - 22 * 170 / 70],
  ['2010-01-01', '2025-01-01', 'male', 'rfm_15_17', 170, 70, null, 64 - 20 * 170 / 70],
  ['2010-01-01', '2025-01-01', 'female', 'rfm_15_17', 170, 70, null, 76 - 20 * 170 / 70],
  ['1990-01-01', '2018-01-01', 'male', 'adult_male', 175, 80, 70, 10.14 + 0.52 * 80 - 0.16 * 175 - 0.5],
  ['1990-01-01', '2018-01-01', 'female', 'adult_female', 170, 75, 60, 0.65 * (5.76 + 0.666 * (60 / (1.7 * 1.7)) + 0.180 * 75) + 0.35 * (28.33 + 0.52 * 75 - 0.19 * 170) - 0.5]
];
for (const [dob, at, sex, fid, h, wa, w, expected] of cases) {
  const ai = E.ageInfo(dob, at);
  check(E.formulaForAge(ai, sex) === fid, 'age routing ' + fid + ' ' + sex + ' at ' + at);
  const v = E.formulaValue(fid, { sex, ageYears: ai.ageYears, height: h, waist: wa, weight: w });
  check(v.ok && near(v.raw_value, expected, 0.0001), fid + ' matches supplied definition ' + sex);
}
const b14 = E.ageInfo('2012-01-01', '2026-12-31');
check(b14.completedYears === 14 && b14.fraction > 0.99, 'age computes whole years plus fraction on day before fifteenth birthday');
check(E.formulaForAge(b14, 'male') === 'rfmp_12_14', '14 remains in RFMp');
check(E.formulaForAge(E.ageInfo('2012-01-01', '2027-01-01'), 'male') === 'rfm_15_17', '15 switches to RFM 15-17 on birthday');
check(E.formulaForAge(E.ageInfo('2010-01-01', '2027-01-01'), 'male') === 'transition_17', '17 enters transition');
check(E.formulaForAge(E.ageInfo('2009-01-01', '2027-01-01'), 'female') === 'adult_female', '18 uses adult sex-specific formula');
check(E.formulaForAge(E.ageInfo('2010-01-01', '2021-12-31'), 'male') === null, 'under 12 is refused not extrapolated');
check(E.ageInfo('2020-01-01', '2019-01-01') === null, 'measurement before birth rejected');

const i175 = E.ageInfo('2000-01-01', '2017-07-02'); // age 17.5 approximately (not day-exact half year)
const lam = 0.5 + 0.5 * (i175.ageYears - 17);
const trans = E.formulaValue('transition_17', { sex: 'male', ageYears: i175.ageYears, height: 170, waist: 70, weight: null });
const tTeen = 64 - 20 * 170 / 70, tAdult = 10.14 + 0.52 * 70 - 0.16 * 170 - 0.5;
check(Math.abs(i175.ageYears - 17.5) < 0.01 && trans.ok && near(trans.lambda, lam, 0.00001), 'transition lambda uses elapsed age not integer jump');
check(near(trans.raw_value, (1 - lam) * tTeen + lam * tAdult, 0.00001), 'transition blends teen RFM and adult formula with age adjustment only on adult part');
check(E.formulaValue('transition_17', { sex: 'female', ageYears: 17.5, height: 170, waist: 70, weight: null }).ok === false, 'female transition refuses when BMI weight is missing');
check(E.formulaValue('rfmp_12_14', { sex: 'male', ageYears: 13, height: 170, waist: 70, weight: null }).ok === true, 'youth RFM does not require weight');
check(E.formulaValue('adult_male', { sex: 'male', ageYears: 35, height: 175, waist: 80, weight: null }).ok === true, 'adult male formula does not require weight');
const fMissing = E.formulaValue('adult_female', { sex: 'female', ageYears: 35, height: 170, waist: 75, weight: null });
check(!fMissing.ok && fMissing.missing.includes('weight'), 'adult female missing weight is refused rather than base2-only surrogate');
for (const a of [18, 29, 30, 39, 40, 49, 50, 59, 60, 70]) {
  const p = { sex: 'male', ageYears: a, height: 175, waist: 80, weight: 70 };
  const v = E.formulaValue('adult_male', p).raw_value;
  const expectedAdj = a <= 29 ? -0.5 : a <= 39 ? 0 : a <= 49 ? 0.3 : a <= 59 ? 0.6 : 1.0;
  check(near(v - (10.14 + 0.52 * 80 - 0.16 * 175), expectedAdj, 0.00001), 'adult age adjustment at ' + a);
}
check(E.formulaValue('adult_male', { sex: 'male', ageYears: 35, height: 250, waist: 30, weight: 70 }).clamped === true, 'guardrail flags/clamps implausible formula result');
check(E.formulaValue('adult_male', { sex: null, ageYears: 35, height: 175, waist: 80, weight: 70 }).ok === false, 'missing sex refuses formula');

// ---------- Immutable ledger ----------
let led = [];
led = mk(led, 'weight', 70.0, '2026-12-01', '08:00', 'w1');
led = mk(led, 'weight', 70.6, '2026-12-01', '20:00', 'w2');
led = mk(led, 'waist', 80, '2026-12-01', '08:03', 'a1');
const originalSnapshot = JSON.stringify(led);
const corr = E.appendCorrection(led, 'w1', { value: 70.2, note: 'transcription correction' }, { id: 'c1', createdAt: '2026-12-02T00:00:00Z' });
check(corr.ok && corr.events.length === 4 && JSON.stringify(led) === originalSnapshot, 'correction appends, original array/measurements untouched');
led = corr.events;
let resolved = E.resolveLedger(led);
check(resolved.active.some((m) => m.id === 'w2') && resolved.active.some((m) => m.id === 'c1') && !resolved.active.some((m) => m.id === 'w1'), 'active view uses corrected value, other same-day measurement preserved');
check(E.resolveLedger(led).normalized.find((m) => m.id === 'w1').value === 70, 'corrected original raw value still 70 in append-only ledger');
const flagged = E.appendFlag(led, 'w2', 'suspect', 'measurement condition changed', { id: 'f1' });
check(flagged.ok && E.resolveLedger(flagged.events).active.find((m) => m.id === 'w2').quality === 'suspect', 'quality flag is an appended event');
check(E.resolveLedger(led).active.find((m) => m.id === 'w2').quality === 'reported', 'flag does not mutate original raw ledger');
led = flagged.events;
const retr = E.appendRetraction(led, 'w2', { id: 'x1', reason: 'recorded twice' });
check(retr.ok && !E.resolveLedger(retr.events).active.some((m) => m.id === 'w2') && retr.events.some((m) => m.id === 'w2'), 'retraction removes from active view but retains raw event');
led = retr.events;
check(!E.appendMeasurement(led, { metric: 'weight', value: 10, date: '2026-12-01', id: 'bad' }).ok, 'implausible raw value rejected');
check(E.normalizeLedger([{ metric: 'bad', value: 1, date: '2026-12-01' }]).rejected[0] === 0, 'unknown metric rejected and reported');
let same = E.appendMeasurement(led, { metric: 'weight', value: 71, date: '2026-12-01', time: '21:00', id: 'w3' });
check(same.ok && same.events.filter((m) => m.kind === 'measurement' && m.metric === 'weight' && m.date === '2026-12-01').length === 3, 'adding a third same-day measurement is accepted, no overwrite');
const migrated = E.migrateLegacyRecords([{ id: 'r-old', date: '2025-01-02', time: null, weight: 63.4, height: 168.2, waist: 74.1, bodyFat: 24.0 }, { id: 'r2', date: '2025-02-01', time: '07:10', weight: 63.0 }]);
check(migrated.length === 4 && migrated.every((m) => m.kind === 'measurement' && m.source === 'legacy_daily_record'), 'legacy records migrate to one append-only measurement per metric');
check(migrated.find((m) => m.id === 'legacy-r-old-weight').time === null && migrated.find((m) => m.id === 'legacy-r2-weight').time === '07:10', 'legacy time precision preserved, unknown time not invented');
check(E.migrateLegacyRecords([]).length === 0 && !JSON.stringify(migrated).includes('bodyFat'), 'legacy migration does not turn manual body fat reference into an input measurement');

// ---------- Daily aggregation and asynchronous time series ----------
let series = [];
series = mk(series, 'weight', 70.0, '2026-12-01', '08:00', 's1');
series = mk(series, 'weight', 70.4, '2026-12-01', '20:00', 's2');
series = mk(series, 'weight', 70.1, '2026-12-01', '12:00', 's3');
series = mk(series, 'waist', 80, '2026-11-01', '08:00', 'waist-old');
series = mk(series, 'height', 175, '2026-06-01', '08:00', 'height-old');
series = mk(series, 'waist', 81, '2026-12-05', '08:00', 'waist-new');
let wd = E.dailyAggregates(series, 'weight');
check(wd.length === 1 && wd[0].count === 3 && wd[0].median === 70.1 && wd[0].firstTime === '08:00' && wd[0].lastTime === '20:00' && wd[0].mad === 0.1, 'same-day median/count/MAD/first-last time');
let outlierLedger = [];
for (let i = 0; i < 3; i++) outlierLedger = mk(outlierLedger, 'weight', 70 + i * 0.1, '2026-12-01', '0' + (8 + i) + ':00', 'ok' + i);
outlierLedger = mk(outlierLedger, 'weight', 90, '2026-12-01', '21:00', 'out');
let od = E.dailyAggregates(outlierLedger, 'weight')[0];
check(od.median === 70.15 && od.outlierCount === 1 && E.detectQuality(outlierLedger).some((f) => f.type === 'within_day_dispersion'), 'within-day outlier does not pull median and is flagged not deleted');
check(E.resolveLedger(outlierLedger).active.length === 4, 'outlier remains in raw active ledger');

let asyncLedger = [];
asyncLedger = mk(asyncLedger, 'height', 175, '2026-10-01', '08:00', 'h1');
asyncLedger = mk(asyncLedger, 'waist', 80, '2026-11-01', '08:00', 'wa1');
asyncLedger = mk(asyncLedger, 'weight', 70, '2026-12-01', '08:00', 'we1');
const ao = E.estimate({ events: asyncLedger, profile: adultMale, at: '2026-12-01' });
check(ao.estimated && ao.inputs.height.date === '2026-10-01' && ao.inputs.waist.date === '2026-11-01' && ao.inputs.weight.date === '2026-12-01', 'asynchronous series align without requiring same date');
check(ao.inputs.height.age_days === 61 && ao.inputs.waist.age_days === 30 && ao.inputs.weight.age_days === 0, 'input ages recorded independently in days');
check(ao.inputs.height.source === 'carried_forward' && ao.inputs.waist.source === 'carried_forward' && ao.inputs.weight.source === 'measured', 'only actual target-day value is marked measured');
check(ao.input_state === 'D' && ao.confidence.data_completeness === 'moderate' && ao.time_series.used_extrapolation === true, 'partial target-day inputs lower confidence and set extrapolation flag');
let exactLedger = [];
exactLedger = mk(exactLedger, 'height', 175, '2026-12-01', '08:00', 'eh');
exactLedger = mk(exactLedger, 'waist', 80, '2026-12-01', '08:05', 'ew');
exactLedger = mk(exactLedger, 'weight', 70, '2026-12-01', '08:10', 'ep');
const ex = E.estimate({ events: exactLedger, profile: adultMale, at: '2026-12-01' });
check(ex.input_state === 'A' && ex.confidence.data_completeness === 'high' && ex.estimated && ex.bf_percent === 23.2, 'Level A complete measured data estimates with adult male formula');
check(ex.inputs.height.measured_at === '2026-12-01T08:00' && ex.inputs.weight.measured_at === '2026-12-01T08:10', 'input trace stores actual measurement time');
let onlyH = mk(mk([], 'height', 175, '2026-12-01', '08:00', 'onlyh'), 'waist', 80, '2026-12-01', '08:05', 'onlyw');
let noW = E.estimate({ events: onlyH, profile: adultMale, at: '2026-12-01' });
check(noW.estimated && noW.formula_id === 'adult_male' && noW.input_state === 'B', 'Level B adult male still estimates without weight (formula does not require it)');
const fOnly = E.estimate({ events: onlyH, profile: adultFemale, at: '2026-12-01' });
check(!fOnly.estimated && fOnly.bf_percent === null && fOnly.missing_inputs.includes('weight'), 'Level B adult female refuses instead of using unvalidated base2 only');
check(fOnly.confidence.level === 'insufficient' && fOnly.warnings.some((w) => w.includes('do_not_substitute')), 'refusal explains no substitute formula and low/insufficient confidence');

let staleH = mk([], 'height', 175, '2024-01-01', '08:00', 'oldh');
staleH = mk(staleH, 'waist', 80, '2026-12-01', '08:00', 'neww');
let youthStale = E.estimate({ events: staleH, profile: { birthDate: '2012-01-01', sex: 'male' }, at: '2026-12-01' });
check(!youthStale.estimated, 'height 700 days old is refused for growing youth, not copied to current as measured');
let adultH = mk(mk([], 'height', 175, '2024-01-01', '08:00', 'ahste'), 'height', 175.2, '2024-01-15', '08:00', 'ahste2');
adultH = mk(adultH, 'waist', 80, '2026-12-01', '08:00', 'awnew');
let adultStale = E.estimate({ events: adultH, profile: adultMale, at: '2026-12-01' });
check(adultStale.estimated && adultStale.inputs.height.source !== 'measured' && adultStale.inputs.height.date === '2024-01-15', 'adult stable height may be carried longer but is still marked estimated');
check(adultStale.inputs.height.age_days === 1051, 'adult stale height age_days is explicit');

let interp = [];
interp = mk(interp, 'weight', 70, '2026-01-01', '08:00', 'ip1');
interp = mk(interp, 'weight', 73, '2026-01-10', '08:00', 'ip2');
let dailyIp = E.dailyAggregates(interp, 'weight');
let iv = E.interpolateValue(dailyIp, '2026-01-05', 'weight', null);
check(iv.source === 'interpolated' && near(iv.value, 71.3333, 0.001) && iv.warning.includes('future'), 'descriptive interpolation uses bracketing days and labels retrospective future use');
let fw = E.forwardValue(dailyIp, '2026-01-05', 'weight', null, interp);
check(fw.source === 'carried_forward' && fw.value === 70 && fw.estimated === true, 'causal estimate at past date does not use future bracketing value');
let futureExtended = interp.slice();
futureExtended = mk(futureExtended, 'weight', 80, '2026-01-06', '08:00', 'futureOutlier');
let causalA = E.estimate({ events: interp, profile: adultMale, at: '2026-01-05' });
let causalB = E.estimate({ events: futureExtended, profile: adultMale, at: '2026-01-05' });
// Only the weight input differs when the future value is inserted because no weight at target exists; future should not change age0 source.
check(causalA.inputs.weight.source === 'carried_forward' && causalB.inputs.weight.source === 'carried_forward' && causalA.inputs.weight.value === causalB.inputs.weight.value, 'future measurement does not alter earlier weight estimate source/value');

let trendLedger = [];
for (let i = 0; i < 10; i++) {
  const d = new Date(Date.UTC(2026, 10, 1 + i));
  const date = d.toISOString().slice(0, 10);
  trendLedger = mk(trendLedger, 'weight', 70 - i * 0.1, date, '08:00', 'tr' + i);
}
let tDaily = E.dailyAggregates(trendLedger, 'weight');
let ext = E.forwardValue(tDaily, '2026-11-12', 'weight', null, trendLedger);
check(ext.source === 'trend_extrapolation' && ext.value < 69.1 && ext.estimated, 'stable recent weight trend extrapolates with decay and remains labelled estimated');
let tooFar = E.forwardValue(tDaily, '2026-12-20', 'weight', null, trendLedger);
check(tooFar.value === null && tooFar.source === 'none' && /stale/.test(tooFar.reason), 'extrapolation stops at max staleness instead of extending forever');
let noSlope = E.forwardValue(E.dailyAggregates(interp, 'weight'), '2026-01-12', 'weight', null, interp);
check(noSlope.source === 'carried_forward' && noSlope.value === 73, 'insufficient points use bounded last-known carry with low confidence, not invented slope');

let recov = [];
recov = mk(recov, 'weight', 70, '2026-01-01', '08:00', 'r1');
recov = mk(recov, 'weight', 68, '2026-06-01', '08:00', 'r2');
let recovDaily = E.dailyAggregates(recov, 'weight');
check(E.forwardValue(recovDaily, '2026-06-01', 'weight', null, recov).source === 'measured' && E.forwardValue(recovDaily, '2026-06-01', 'weight', null, recov).value === 68, 'measurement resumes after long gap and is marked measured at its own date');
check(E.forwardValue(recovDaily, '2026-03-01', 'weight', null, recov).value === null, 'long gap in the middle cannot borrow June value for March');

// time windows / derived features / joint patterns
let featLedger = [];
for (let i = 0; i < 9; i++) {
  const date = new Date(Date.UTC(2026, 10, 1 + i * 3)).toISOString().slice(0, 10);
  featLedger = mk(featLedger, 'weight', 70 + i * 0.3, date, '08:00', 'fw' + i);
  featLedger = mk(featLedger, 'waist', 80 + i * 0.4, date, '08:02', 'fa' + i);
  featLedger = mk(featLedger, 'height', 175, date, '08:04', 'fh' + i);
}
const fwins = E.trendFeatures(featLedger, '2026-11-25');
check(fwins.weight['7'].days === 7 && fwins.weight['30'].available && fwins.weight['90'].available, 'trend layers expose 7/30/90 day windows');
check(fwins.weight['30'].reliable === true && fwins.weight['30'].slopePerDay > 0 && fwins.weight['30'].sampleCount >= 3, 'reliable window reports Theil-Sen slope, coverage and sample counts');
check(fwins.weight['7'].reliable === true, 'sufficient 7-day coverage is accepted');
check(Object.keys(fwins.weight).length === 3 && fwins.weight['30'].changePct > 0, 'windows contain change and change percent');
const feats = E.derivedFeatures(featLedger, adultMale, '2026-11-25');
check(feats.bmi != null && feats.whtr != null && feats.waist_weight_ratio != null, 'derived BMI/WHtR/waist-weight features computed');
check(feats.windows.weight['30'].reliable && feats.windows.waist['30'].reliable, 'derived features include both independent 30-day windows');
check(feats.joint_change_30d.pattern === 'weight_up_waist_up' && /not_causal/.test(feats.joint_change_30d.note), 'joint change pattern labels descriptive association and never emits fixed fat delta');

// ---------- Calibration: gating, robust median, frequency balance, local smoothing ----------
let base = baseEvents();
const rawAdult = 10.14 + 0.52 * 80 - 0.16 * 175 - 0.5; // 23.24
function estimateWithRefs(ev, refs, opts, at) { return E.estimate({ events: ev, profile: adultMale, at: at || '2026-12-15', references: refs, options: opts || {} }); }
let tooFew = estimateWithRefs(base, refsFrom([['2026-10-25', rawAdult + 2], ['2026-11-05', rawAdult + 2]]));
check(tooFew.calibration.global_enabled === false && tooFew.calibration.reference_count === 2 && tooFew.bf_percent === round1(rawAdult), 'fewer than 3 reference dates does not enable calibration');
let inconsistent = estimateWithRefs(base, refsFrom([['2026-10-25', rawAdult + 5], ['2026-11-05', rawAdult + 5], ['2026-11-15', rawAdult - 5]]));
check(inconsistent.calibration.global_enabled === false && inconsistent.calibration.consistency.direction_agreement < 0.75, 'inconsistent delta direction disables global calibration');
let unstable = estimateWithRefs(base, refsFrom([['2026-10-25', rawAdult + 0], ['2026-11-05', rawAdult + 4], ['2026-11-15', rawAdult + 8]]));
check(unstable.calibration.global_enabled === false && unstable.calibration.consistency.normalized_mad > 3, 'excessive normalized MAD disables global calibration');
const consistentRefs = refsFrom([['2026-10-25', rawAdult + 2], ['2026-11-05', rawAdult + 2], ['2026-11-15', rawAdult + 2], ['2026-11-25', rawAdult + 2]]);
let consistent = estimateWithRefs(base, consistentRefs);
check(consistent.calibration.global_enabled === true && consistent.calibration.global_adjustment === 2 && consistent.calibration.local_adjustment === 0, 'global weighted median applies +2 and local residual is recomputed from calibrated value (no double compensation)');
check(near(consistent.bf_percent, rawAdult + 2, 0.1) && consistent.raw_bf_percent === round1(rawAdult) && consistent.calibration.local_enabled === true, 'final BF equals raw plus global plus local only once');
check(consistent.calibration.reference_count === 4 && consistent.calibration.formula_id === 'adult_male', 'calibration tracks reference count and formula context');
let clamped = estimateWithRefs(base, refsFrom([['2026-10-25', rawAdult + 12], ['2026-11-05', rawAdult + 12], ['2026-11-15', rawAdult + 12], ['2026-11-25', rawAdult + 12]]));
check(clamped.calibration.global_enabled === true && clamped.calibration.global_adjustment === 5 && clamped.calibration.global_clamped === true, 'global bias is clamped at +5 percentage points');
let tooHigh = estimateWithRefs(base, refsFrom([['2026-10-25', 74], ['2026-11-05', 74], ['2026-11-15', 74], ['2026-11-25', 74]]));
check(tooHigh.estimated && tooHigh.bf_percent <= 75 && tooHigh.bf_percent >= 3, 'calibrated ordinary estimate remains inside physiologic guardrails');

// same-day high frequency: 10 copies of an outlier must count as one date
let hfRefs = [];
for (let i = 0; i < 10; i++) hfRefs.push({ id: 'hf-out-' + i, date: '2026-10-25', value: rawAdult + 10, context: 'default' });
hfRefs.push({ id: 'hf-b', date: '2026-11-05', value: rawAdult + 2, context: 'default' });
hfRefs.push({ id: 'hf-c', date: '2026-11-15', value: rawAdult + 2, context: 'default' });
hfRefs.push({ id: 'hf-d', date: '2026-11-25', value: rawAdult + 2, context: 'default' });
let hf = estimateWithRefs(base, hfRefs);
check(E.groupReferenceDays(hfRefs).length === 4, 'same-day references collapse to 4 date units for calibration');
check(hf.calibration.global_enabled === true && hf.calibration.global_adjustment === 2 && hf.calibration.reference_count === 4, 'ten same-day outlier readings do not outweigh later reference dates');
let hfOne = estimateWithRefs(base, [{ id: 'single', date: '2026-10-25', value: rawAdult + 10, context: 'default' }].concat(hfRefs.filter((r) => r.date !== '2026-10-25')));
check(hf.calibration.global_adjustment === hfOne.calibration.global_adjustment, 'adding same-day repeats neither increases date weight nor shifts global result');

// direct PCHIP shape, boundedness, exponential tails
const ps = E.pchipSlopes([0, 10, 20, 30], [0, 2, 1, 3]);
for (let x = 0; x <= 30; x += 0.5) {
  const i = Math.min(2, Math.floor(x / 10));
  const y = E.pchipEval([0, 10, 20, 30], [0, 2, 1, 3], ps, x);
  const lo = Math.min([0, 2, 1, 3][i], [0, 2, 1, 3][i + 1]) - 1e-9, hi = Math.max([0, 2, 1, 3][i], [0, 2, 1, 3][i + 1]) + 1e-9;
  if (y < lo || y > hi) { check(false, 'PCHIP overshoots local bracket at x=' + x); break; }
}
check(true, 'PCHIP stays within adjacent anchor bounds at all tested interior points (no overshoot)');
const dayOf = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000);
const inside = E.localAdjustment([{ date: '2026-11-01', residual: 0 }, { date: '2026-11-11', residual: 2 }, { date: '2026-11-21', residual: 1 }], dayOf('2026-11-06'));
check(inside.enabled && inside.method === 'pchip_monotone_cubic' && inside.inside === true && inside.adjustment >= 0 && inside.adjustment <= 2, 'local residual uses PCHIP inside reference range');
const rightTail = E.localAdjustment([{ date: '2026-11-01', residual: 1 }, { date: '2026-11-11', residual: 2 }], dayOf('2026-11-16'));
check(rightTail.enabled && rightTail.inside === false && near(rightTail.adjustment, 2 * Math.exp(-5 / 35), 0.0001), 'local residual decays exponentially outside right boundary with tau 35d');
const leftTail = E.localAdjustment([{ date: '2026-11-11', residual: 1 }, { date: '2026-11-21', residual: 2 }], dayOf('2026-11-01'));
check(leftTail.enabled && leftTail.inside === false && near(leftTail.adjustment, 1 * Math.exp(-10 / 35), 0.0001), 'local residual decays exponentially outside left boundary');

// direct measured reference hard constraint and no self-calibration
let refWithTarget = consistentRefs.concat([{ id: 'target-ref', date: '2026-12-15', value: 45, context: 'default' }]);
let targetHit = estimateWithRefs(base, refWithTarget);
check(targetHit.bf_percent === 45 && targetHit.is_reference_point === true, 'valid measured BF reference is retained at its target date, never overwritten by model');
check(targetHit.warnings.includes('reference_conflict_gt_10pp_review_measurement_conditions') && targetHit.raw_bf_percent === round1(rawAdult), 'reference conflict >10 pp warns without deleting/changing raw measurement');
check(!targetHit.calibration.reference_ids.includes('target-ref') && targetHit.calibration.reference_ids.length === 4, 'target reference is not included in its own calibration');
let targetWithoutSelf = estimateWithRefs(base, consistentRefs);
check(targetHit.calibration.global_adjustment === targetWithoutSelf.calibration.global_adjustment && targetHit.calibration.local_adjustment === targetWithoutSelf.calibration.local_adjustment, 'global/local calibration is identical with or without target reference');
check(targetHit.used_record_ids.length >= 2 && targetHit.algorithm_version === E.VERSION && targetHit.formula_version === E.FORMULA_VERSION && targetHit.parameter_version === E.PARAM_VERSION, 'result traces algorithm, formula, parameter versions and raw record ids');

// context isolation by device/method
let ctxA = refsFrom([['2026-10-25', rawAdult + 2], ['2026-11-05', rawAdult + 2], ['2026-11-15', rawAdult + 2]], 'caliper');
let ctxB = refsFrom([['2026-10-25', rawAdult - 2], ['2026-11-05', rawAdult - 2], ['2026-11-15', rawAdult - 2]], 'bia');
let ctxEst = estimateWithRefs(base, ctxA.concat(ctxB), { calibrationContext: 'bia' });
check(ctxEst.calibration.context === 'bia' && ctxEst.calibration.global_adjustment === -2 && ctxEst.bf_percent < rawAdult, 'device/method calibration contexts stay isolated and selectable');
let ctxDefault = estimateWithRefs(base, ctxA.concat(ctxB));
check(ctxDefault.calibration.context === 'bia' || ctxDefault.calibration.context === 'caliper', 'without explicit context only one reference context is selected, never pooled');
check(ctxDefault.calibration.reference_count === 3, 'mixed reference contexts are not pooled into 6 calibration points');

// formula-age isolation: teen references cannot calibrate adult formula
let ageLedger = [];
ageLedger = mk(ageLedger, 'height', 175, '2025-01-01', '08:00', 'ageh');
ageLedger = mk(ageLedger, 'waist', 76, '2025-01-01', '08:02', 'agew');
ageLedger = mk(ageLedger, 'weight', 65, '2025-01-01', '08:04', 'agep');
ageLedger = mk(ageLedger, 'height', 175, '2026-12-01', '08:00', 'ageh2');
ageLedger = mk(ageLedger, 'waist', 76, '2026-12-01', '08:02', 'agew2');
ageLedger = mk(ageLedger, 'weight', 65, '2026-12-01', '08:04', 'agep2');
let teenRefs = refsFrom([['2025-05-10', 20], ['2025-07-10', 20], ['2025-09-10', 20]]);
let adultFromTeen = E.estimate({ events: ageLedger, profile: { birthDate: '2008-02-01', sex: 'male' }, at: '2026-12-15', references: teenRefs });
check(adultFromTeen.formula_id === 'adult_male' && adultFromTeen.calibration.reference_count === 0 && adultFromTeen.calibration.global_enabled === false, 'teen/transition references are isolated from adult male formula calibration');

// leakage: truncating all future events must yield the exact same estimate
let leak = [];
leak = mk(leak, 'height', 175, '2026-01-01', '08:00', 'lh');
leak = mk(leak, 'waist', 80, '2026-02-01', '08:00', 'lw');
leak = mk(leak, 'weight', 70, '2026-03-01', '08:00', 'lp');
leak = mk(leak, 'waist', 79, '2026-04-01', '08:00', 'lw2');
leak = mk(leak, 'weight', 69, '2026-04-01', '08:00', 'lp2');
leak = mk(leak, 'weight', 95, '2026-05-01', '08:00', 'lp3');
const leakAt = '2026-03-15';
const beforeCut = leak.filter((m) => m.date <= leakAt);
const refsForLeak = refsFrom([['2026-01-20', 20], ['2026-02-20', 21], ['2026-03-10', 22]]);
const trimmedRefs = refsForLeak.filter((r) => r.date < leakAt);
const fullEst = E.estimate({ events: leak, profile: adultMale, at: leakAt, references: refsForLeak });
const trimEst = E.estimate({ events: beforeCut, profile: adultMale, at: leakAt, references: trimmedRefs });
check(JSON.stringify(fullEst) === JSON.stringify(trimEst), 'target-time estimate is bit-identical after removing all later measurements and references (no leakage)');
check(fullEst.estimated && fullEst.inputs.weight.date === '2026-03-01' && fullEst.inputs.weight.value === 70, 'past-only alignment on a leak test uses latest prior not later correction');
let earlyFull = E.estimate({ events: leak, profile: adultMale, at: '2026-02-20', references: refsForLeak });
let capEst = E.forwardValue(E.dailyAggregates(leak, 'weight'), leakAt, 'weight', E.ageInfo(adultMale.birthDate, leakAt), leak);
check(capEst.value === 70 && capEst.date === '2026-03-01', 'leak test fixture weight not influenced by April measurement');

// ---------- Backtest: chronological rolling origin and calibration improvement bookkeeping ----------
let btLedger = [];
let btRefs = [];
const bt0 = Date.UTC(2026, 8, 1); // 2026-09-01
for (let i = 0; i < 10; i++) {
  const date = new Date(bt0 + i * 8 * 86400000).toISOString().slice(0, 10);
  btLedger = mk(btLedger, 'height', 175, date, '08:00', 'bth' + i);
  btLedger = mk(btLedger, 'waist', 80, date, '08:02', 'btw' + i);
  btLedger = mk(btLedger, 'weight', 70, date, '08:04', 'btp' + i);
  btRefs.push({ id: 'btref-' + i, date, value: rawAdult + 1.5 + (i % 3 - 1) * 0.15, context: 'default' });
}
let bt = E.backtest({ events: btLedger, profile: adultMale, references: btRefs });
check(bt.methodology === 'chronological_rolling_origin' && bt.evaluated === 10 && bt.rows.length === 10, 'backtest evaluates every future reference exactly once in chronological order');
check(bt.rows.slice(0, 3).every((r) => r.calibration_global === false) && bt.rows.slice(3).some((r) => r.calibration_global === true), 'backtest only enables calibration after enough strictly prior reference dates');
check(bt.rows.every((r) => r.predicted != null && r.actual != null), 'all fixture points produce comparable predictions');
check(bt.before_calibration.n === 10 && bt.after_calibration.n === 10 && bt.after_calibration.mae < bt.before_calibration.mae, 'backtest records MAE/RMSE/bias before and after and reports improvement only from rolling outcomes');
check(['mae', 'rmse', 'mean_bias', 'n'].every((k) => typeof bt.after_calibration[k] === 'number'), 'backtest summary includes MAE, RMSE, mean bias and count');
check(bt.by_formula.adult_male && bt.by_formula.adult_male.n === 10 && bt.by_input_state.A && bt.by_input_state.A.n === 10 && bt.by_age_band.adult_male && bt.by_freshness.high && bt.by_sampling.moderate, 'backtest reports non-empty errors by formula, completeness, freshness and sampling frequency');
let btFuture = btRefs.slice(); btFuture[9] = Object.assign({}, btRefs[9], { value: 70 });
let btChanged = E.backtest({ events: btLedger, profile: adultMale, references: btFuture });
check(JSON.stringify(btChanged.rows.slice(0, 9)) === JSON.stringify(bt.rows.slice(0, 9)), 'changing the last reference leaves all earlier backtest rows unchanged');
let btNoRefs = E.backtest({ events: [], profile: adultMale, references: [] });
check(btNoRefs.evaluated === 0 && btNoRefs.all.mae === null, 'empty backtest returns null metrics not fabricated zero accuracy');

// ---------- Quality flags are non-destructive ----------
let jumps = [];
jumps = mk(jumps, 'weight', 60, '2026-01-01', '08:00', 'j1');
jumps = mk(jumps, 'weight', 66, '2026-01-02', '08:00', 'j2');
jumps = mk(jumps, 'waist', 80, '2026-01-01', '08:00', 'j3');
jumps = mk(jumps, 'waist', 95, '2026-01-02', '08:00', 'j4');
jumps = mk(jumps, 'height', 170, '2026-01-01', '08:00', 'j5');
jumps = mk(jumps, 'height', 176, '2026-01-05', '08:00', 'j6');
const qflags = E.detectQuality(jumps);
check(qflags.some((f) => f.metric === 'weight' && f.type === 'large_change'), 'unreasonable short-term weight jump flagged');
check(qflags.some((f) => f.metric === 'waist' && f.type === 'large_change'), 'unreasonable waist jump flagged');
check(qflags.some((f) => f.metric === 'height' && f.type === 'implausible_height_change'), 'large short-term height change flagged');
const beforeQualityCheck = JSON.stringify(E.resolveLedger(jumps).active);
E.detectQuality(jumps);
check(E.resolveLedger(jumps).active.length === 6 && JSON.stringify(E.resolveLedger(jumps).active) === beforeQualityCheck, 'quality flags never delete or modify raw measurements');
let flaggedFlag = E.appendFlag(jumps, 'j2', 'suspect', 'scale changed');
check(E.detectQuality(flaggedFlag.events).some((f) => f.type === 'record_flagged_suspect' && f.ids.includes('j2')), 'explicit suspect quality is reported as non-destructive flag');

// ---------- Output / version contract ----------
check(E.algorithm_version_for_test === undefined && E.VERSION.includes('2.0.0') && E.PARAM_HASH === E.PARAM_HASH.toLowerCase(), 'algorithm and parameter versions are exposed deterministically');
check(typeof E.PARAMS.calibration.halfLifeDays === 'number' && E.PARAMS.calibration.halfLifeDays === 90 && E.PARAMS.calibration.localTauDays === 35 && E.PARAMS.calibration.globalClamp === 5, 'calibration engineering parameters are centralized');
check(!Object.prototype.hasOwnProperty.call(ex.confidence, 'confidence_interval') && !Object.prototype.hasOwnProperty.call(ex, 'confidence_interval'), 'no fabricated personal confidence interval field is emitted');
check(Array.isArray(ex.confidence.uncertainty_notes) && ex.confidence.uncertainty_notes.length > 0 && ex.warnings.length > 0, 'confidence includes uncertainty notes/warnings even on successful estimates');
check(ex.time_series.daily_aggregation === 'median' && ex.time_series.trend_method.length > 0 && ex.time_series.windows['30'].weight, 'successful output includes daily aggregation, trend method and windows');
check(E.compareBacktests(bt, btChanged).a === E.VERSION && E.compareBacktests(bt, btChanged).after === btChanged.all, 'same-data backtest reports can be compared by algorithm version');

// ---------- Confidence now must honor sampling, calibration quality and actionable hints ----------
check(ex.confidence.sampling_quality === 'low' && ex.confidence.level === 'low', 'single-day complete measured inputs are not overstated: low sampling keeps overall confidence low');
check(ex.confidence.improvement_hints.includes('measure_the_required_metrics_more_often_in_the_last_30_days') && ex.confidence.improvement_hints.includes('add_at_least_three_reference_dates_in_same_formula_and_context'), 'confidence exposes actionable hints for sparse sampling and missing calibration');
check(!consistent.calibration.global_clamped, 'a small in-range weighted median is not flagged as clamped because of floating-point rounding');

let denseLedger = [];
for (let i = 0; i < 15; i++) {
  const date = new Date(Date.UTC(2026, 11, 1) + i * 2 * 86400000).toISOString().slice(0, 10);
  denseLedger = mk(denseLedger, 'height', 175, date, '08:00', 'dense-h-' + i);
  denseLedger = mk(denseLedger, 'waist', 80 - i * 0.2, date, '08:02', 'dense-w-' + i);
  denseLedger = mk(denseLedger, 'weight', 70 - i * 0.1, date, '08:04', 'dense-p-' + i);
}
const denseNoRef = E.estimate({ events: denseLedger, profile: adultMale, at: '2026-12-29' });
check(denseNoRef.confidence.sampling_quality === 'high' && denseNoRef.confidence.data_completeness === 'high' && denseNoRef.confidence.level === 'moderate', 'high 30-day sampling removes the sampling hint but no calibration caps overall confidence at moderate');
check(!denseNoRef.confidence.improvement_hints.includes('measure_the_required_metrics_more_often_in_the_last_30_days') && denseNoRef.confidence.improvement_hints.includes('add_at_least_three_reference_dates_in_same_formula_and_context'), 'sampling hint disappears when the required metrics are measured frequently enough');
let denseRefs = [];
for (const i of [0, 4, 8, 12]) {
  const date = new Date(Date.UTC(2026, 11, 1) + i * 2 * 86400000).toISOString().slice(0, 10);
  const raw = E.formulaValue('adult_male', { sex: 'male', ageYears: E.ageInfo('1990-01-01', date).ageYears, height: 175, waist: 80 - i * 0.2, weight: 70 - i * 0.1 }).value;
  denseRefs.push({ id: 'dense-ref-' + i, date, value: Math.round((raw + 2) * 10) / 10, context: 'user_consistent' });
}
const denseHigh = E.estimate({ events: denseLedger, profile: adultMale, at: '2026-12-29', references: denseRefs });
check(denseHigh.confidence.level === 'high' && denseHigh.confidence.sampling_quality === 'high' && denseHigh.confidence.calibration_quality === 'high', 'high confidence requires recent dense sampling AND consistent prior calibration, not a label upgrade');
check(denseHigh.confidence.improvement_hints.length === 0 && denseHigh.calibration.global_enabled && denseHigh.calibration.local_enabled, 'when evidence satisfies all current gates there are no remaining data-action hints');
const lowSampling = E.estimate({ events: denseLedger.filter((m) => m.date >= '2026-12-27'), profile: adultMale, at: '2026-12-29', references: denseRefs.slice(0, 3) });
check(lowSampling.confidence.sampling_quality === 'low' && lowSampling.confidence.level !== 'high' && lowSampling.confidence.improvement_hints.includes('measure_the_required_metrics_more_often_in_the_last_30_days'), 'reducing recent sampling to two dates lowers sampling quality and confidence, with the sampling hint shown');

// ---------- Height is a formula input but not a confidence-rating input ----------
const sparseHeightLedger = denseLedger.filter((m) => m.metric !== 'height' || m.id === 'dense-h-0');
const sparseHeight = E.estimate({ events: sparseHeightLedger, profile: adultMale, at: '2026-12-29', references: denseRefs });
check(sparseHeight.estimated && sparseHeight.inputs.height.source === 'carried_forward' && sparseHeight.confidence.level === 'high' && sparseHeight.confidence.data_completeness === 'high' && sparseHeight.confidence.data_freshness === 'high' && sparseHeight.confidence.sampling_quality === 'high' && sparseHeight.confidence.improvement_hints.length === 0, 'single old carried-forward height neither lowers confidence dimensions nor leaves height hints');
const suspectHeight = E.appendFlag(denseLedger, 'dense-h-14', 'suspect', 'height measured at different posture');
const suspectHeightEst = E.estimate({ events: suspectHeight.events, profile: adultMale, at: '2026-12-29', references: denseRefs });
check(suspectHeightEst.quality_flags.some((f) => f.metric === 'height' && f.type === 'record_flagged_suspect') && suspectHeightEst.confidence.data_quality === 'high' && suspectHeightEst.confidence.level === 'high' && !suspectHeightEst.confidence.uncertainty_notes.includes('quality_flags_present'), 'suspect height remains visible as a quality flag but is excluded from confidence quality and notes');
const suspectWaist = E.appendFlag(denseLedger, 'dense-w-14', 'suspect', 'waist measured over clothing');
const suspectWaistEst = E.estimate({ events: suspectWaist.events, profile: adultMale, at: '2026-12-29', references: denseRefs });
check(suspectWaistEst.confidence.data_quality === 'low' && suspectWaistEst.confidence.level === 'low', 'suspect waist still lowers confidence, so exclusion applies only to height');
const noHeightLedger = denseLedger.filter((m) => m.metric !== 'height');
const noHeightEst = E.estimate({ events: noHeightLedger, profile: adultMale, at: '2026-12-29', references: denseRefs });
check(!noHeightEst.estimated && noHeightEst.bf_percent === null && noHeightEst.confidence.level === 'insufficient', 'height is still required to calculate; missing height refuses instead of producing a confidence rating');

function round1(v) { return Math.round(v * 10) / 10; }

console.log('\nRESULT passed=' + passed + ' failed=' + failures.length);
if (failures.length) process.exit(1);
