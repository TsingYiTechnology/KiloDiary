import fs from 'node:fs/promises';

const DEBUG = process.env.CDP_URL || 'http://127.0.0.1:9222';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(socket) { this.socket = socket; this.id = 0; this.pending = new Map(); this.waiters = new Map(); socket.addEventListener('message', (e) => this.onMessage(e)); socket.addEventListener('close', () => { for (const p of this.pending.values()) p.reject(new Error('CDP closed')); }); }
  static async connect(url) { const s = new WebSocket(url); await new Promise((res, rej) => { s.addEventListener('open', res, { once: true }); s.addEventListener('error', rej, { once: true }); }); return new CDP(s); }
  onMessage(e) { const m = JSON.parse(e.data); if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result); return; } const list = this.waiters.get(m.method); if (list && list.length) { clearTimeout(list[0].timer); list.shift().resolve(m.params); } }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); }); }
  once(method, timeout = 10000) { return new Promise((resolve, reject) => { const list = this.waiters.get(method) || []; const entry = { resolve, timer: setTimeout(() => reject(new Error('Timed out waiting for ' + method)), timeout) }; list.push(entry); this.waiters.set(method, list); }); }
  close() { try { this.socket.close(); } catch (e) {} }
}
let passed = 0; const failures = [];
function check(cond, label) { if (cond) { passed += 1; console.log('PASS ' + label); } else { failures.push(label); console.log('FAIL ' + label); throw new Error('Assertion failed: ' + label); } }
const targets = await (await fetch(DEBUG + '/json/list')).json();
const page = targets.find((t) => t.type === 'page' && (t.url || '').startsWith('http://127.0.0.1:8765')) || targets.find((t) => t.type === 'page' && !(t.url || '').startsWith('edge://'));
if (!page) throw new Error('No page target at ' + DEBUG);
const cdp = await CDP.connect(page.webSocketDebuggerUrl);
const errors = [];
cdp.socket.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (msg.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)); if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('CONSOLE: ' + msg.params.args.map((a) => a.value || a.description || '').join(' ')); });
async function ev(fn, ...args) { const expression = '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a)).join(',') + ')'; const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (res.exceptionDetails) throw new Error('Page evaluation failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text)); return res.result.value; }
async function waitFor(fn, args = [], timeout = 7000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await ev(fn, ...args)) return; await sleep(100); } throw new Error('Timed out: ' + fn.toString().replace(/\s+/g, ' ').slice(0, 140)); }
async function click(selector) { const ok = await ev((sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; }, selector); check(ok, 'click target exists: ' + selector); }
async function setInput(selector, value) { await ev((sel, val) => { const el = document.querySelector(sel); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); }, selector, value); }
async function waitBoot() { await waitFor(() => !!window.Kilo && !!document.querySelector('#screen-today.is-active')); await sleep(250); }
async function reloadFresh() { const loaded = cdp.once('Page.loadEventFired'); await ev(() => { localStorage.removeItem('kilodiary.state.v1'); localStorage.removeItem('kilodiary.measurements.v1'); location.reload(); return true; }); await loaded; await waitBoot(); }
async function reloadKeep() { const loaded = cdp.once('Page.loadEventFired'); await ev(() => { location.reload(); return true; }); await loaded; await waitBoot(); }

await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
let loaded = cdp.once('Page.loadEventFired'); await cdp.send('Page.navigate', { url: BASE }); await loaded; await reloadFresh();

/* legacy raw measurement migration */
let mig = await ev(() => {
  const K = window.Kilo; const expectedCount = K.state.records.reduce((n, r) => n + ['height', 'waist', 'weight'].filter((m) => r[m] != null).length, 0);
  let stored = null; try { stored = JSON.parse(localStorage.getItem(K.MEASURE_KEY)); } catch (e) {}
  return { expected: expectedCount, actual: K.measurements.length, legacy: K.measurements.filter((m) => m.source === 'legacy_daily_record').length, separate: !!stored && stored.v === 1 && stored.events.length === K.measurements.length, token: !!stored && stored.token === K.measurementToken(), compactHasMeasurements: JSON.parse(localStorage.getItem(K.STORE_KEY)).m !== undefined };
});
check(mig.actual === mig.expected && mig.actual > 0 && mig.legacy === mig.actual, 'fresh demo migrates every legacy weight/height/waist into the independent measurement ledger');
check(mig.separate && mig.token && !mig.compactHasMeasurements, 'ledger is stored separately with a state token; compact v2 daily-row storage stays compatible');
const legacyFirst = await ev(() => { const K = window.Kilo; return K.measurements[0]; });
check(legacyFirst.id.startsWith('legacy-') && legacyFirst.quality === 'reported' && legacyFirst.source === 'legacy_daily_record', 'migrated measurements retain deterministic ids, quality and legacy source');
await reloadKeep();
check(await ev(() => window.Kilo.measurements.length) === mig.actual, 'ledger reloads with same count and token, without duplicating legacy migration');

/* reset to a small controlled state without demo body-fat references */
await ev(() => {
  const K = window.Kilo;
  K.state.records = []; K.state.profile = { goal: 58, height: 175, birthDate: '1990-01-01', sex: 'male' }; K.state.sample = false; K.state.setupDone = true; K.measurements = []; K.persist(); K.renderAll(); return true;
});
await ev(() => { document.querySelector('.tab[data-tab=today]').click(); return true; }); await sleep(100);
check(await ev(() => window.Kilo.measurements.length === 0 && window.Kilo.state.records.length === 0), 'controlled test state has no records or measurements');

/* add a same-day record via actual UI; ensure separate per-metric ledger events */
await ev(() => window.Kilo.openRecordSheet({})); await sleep(200);
await setInput('#weightInput', '70'); await setInput('#recordWaistInput', '80'); await setInput('#recordHeightInput', '175'); await setInput('#bodyFatInput', '');
await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(300); await waitFor(() => !window.Kilo.ui.recordOpen);
let afterAdd = await ev(() => {
  const K = window.Kilo; const r = K.state.records[0]; const active = K.BodyFat.resolveLedger(K.measurements).active;
  const e = K.bodyFatAssessment(K.todayKey());
  return { rec: r, ledger: K.measurements.map((m) => ({ metric: m.metric, value: m.value, source: m.source, recordId: m.recordId })), active: active.map((m) => ({ metric: m.metric, value: m.value })), e: { estimated: e.estimated, formula: e.formula_id, bf: e.bf_percent, state: e.input_state, conf: e.confidence.level, raw: e.raw_bf_percent, warnings: e.warnings, refs: e.calibration.reference_count } };
});
check(afterAdd.rec && afterAdd.rec.weight === 70 && afterAdd.rec.waist === 80 && afterAdd.rec.height === 175 && afterAdd.rec.bodyFat === null, 'actual record form saves all three body metrics with manual body fat left blank');
check(afterAdd.ledger.length === 3 && afterAdd.ledger.every((m) => m.source === 'manual' && m.recordId === afterAdd.rec.id), 'record save creates one independent manual measurement per metric, linked to its record');
check(afterAdd.active.length === 3 && afterAdd.active.some((m) => m.metric === 'weight' && m.value === 70) && afterAdd.active.some((m) => m.metric === 'waist' && m.value === 80), 'new measurements are active with their original values');
check(afterAdd.e.estimated && afterAdd.e.formula === 'adult_male' && afterAdd.e.bf === 23.7 && afterAdd.e.state === 'A' && afterAdd.e.refs === 0 && afterAdd.e.conf === 'low', 'one-day complete inputs produce adult male estimate 23.7 but overall confidence is low because sampling density and calibration evidence are insufficient');
await click('.tab[data-tab=trend]'); await waitFor(() => !!document.querySelector('#bodyFatV2Card')); await sleep(200);
let card = await ev(() => { const el = document.querySelector('#bodyFatV2Card'); return { text: el.innerText.replace(/\s+/g, ' ').trim(), formula: el.getAttribute('data-formula'), confidence: el.getAttribute('data-confidence'), v: el.querySelector('.bf-v2-headline strong') && el.querySelector('.bf-v2-headline strong').textContent, old: !!document.querySelector('#bodyFatEstimateCard'), chartDots: document.querySelectorAll('#bodyFatV2Chart .mdot').length, chartLines: document.querySelectorAll('#bodyFatV2Chart .mline').length, smallText: document.querySelectorAll('#bodyMetricsSection .metric-card-note, #bodyMetricsSection .disclaimer, #bodyMetricsSection .bf-confidence-hints, .fat-note, .bmi-note, #bodyMetricsSection .metric-legend').length, oldLabels: document.querySelector('#bodyMetricsSection').innerText.includes('新版体脂估算') || document.querySelector('#bodyMetricsSection').innerText.includes('异步时序') || document.querySelector('#bodyMetricsSection').innerText.includes('推算') }; });
check(card.formula === 'adult_male' && card.v === '23.7' && card.text.includes('体脂率估算') && !card.oldLabels, 'trend page renders body-fat estimate card without 新版/异步时序/推算 labels or input pills');
check(!card.old && card.chartDots === 1 && card.chartLines === 0, 'legacy four-line card is gone; one recorded date still yields one v2 data point');
let topAndHome = await ev(() => { const K = window.Kilo; return { top: document.querySelector('.fat-value').textContent.trim(), source: document.querySelector('.fat-card').getAttribute('data-fat-source'), chip: document.querySelector('.fat-chip').textContent, body: document.querySelector('[data-bodyfat-source]').getAttribute('data-bodyfat-source'), bodyText: document.querySelector('[data-bodyfat-source]').innerText.replace(/\s+/g, ' ').trim() }; });
check(topAndHome.top === '23.7%' && topAndHome.source === 'estimate' && topAndHome.chip.includes('可信度') && topAndHome.body === 'estimate' && topAndHome.bodyText.includes('23.7'), 'trend top body indicator and home body fat both use the 23.7 v2 estimate when available');
check(card.smallText === 0, 'no explanatory small text below any metric card remains');

/* UI edit adds correction events, never overwrites original raw measurement */
await ev(() => { const K = window.Kilo; K.openRecordSheet({ recordId: K.state.records[0].id }); return true; }); await sleep(200);
await setInput('#weightInput', '71'); await setInput('#recordWaistInput', '85'); await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(300); await waitFor(() => !window.Kilo.ui.recordOpen);
let afterEdit = await ev(() => {
  const K = window.Kilo; const r = K.state.records[0]; const raw = K.measurements.filter((m) => m.recordId === r.id); const active = K.BodyFat.resolveLedger(K.measurements).active.filter((m) => m.recordId === r.id);
  return { n: raw.length, kinds: raw.map((m) => m.kind), originals: raw.filter((m) => m.kind === 'measurement').map((m) => ({ metric: m.metric, value: m.value })), active: active.map((m) => ({ metric: m.metric, value: m.value })), e: K.bodyFatAssessment(K.todayKey()) };
});
check(afterEdit.n === 5 && afterEdit.kinds.filter((k) => k === 'correction').length === 2, 'editing two metric values appends two corrections to raw ledger');
check(afterEdit.originals.some((m) => m.metric === 'weight' && m.value === 70) && afterEdit.originals.some((m) => m.metric === 'waist' && m.value === 80), 'old raw weight 70 / waist 80 remain byte-for-byte in append-only ledger after correction');
check(afterEdit.active.some((m) => m.metric === 'weight' && m.value === 71) && afterEdit.active.some((m) => m.metric === 'waist' && m.value === 85) && afterEdit.active.length === 3, 'active view reflects corrected 71 kg / 85 cm for the same record');
check(afterEdit.e.bf_percent !== null && afterEdit.e.bf_percent === 26.3 && afterEdit.e.formula_id === 'adult_male', 'new-algorithm estimate updates to 26.3 after waist correction');

/* append a second weight measurement through the visible Measure again UI */
await ev(() => { const K = window.Kilo; K.openRecordSheet({ recordId: K.state.records[0].id }); return true; }); await sleep(220);
check(await ev(() => { const b = document.querySelector('#addAnotherMeasureBtn'); return !!b && !b.hidden; }), 'edit sheet exposes a Measure again action for same-day additional measurements');
await ev(() => document.querySelector('#addAnotherMeasureBtn').click()); await sleep(220);
check(await ev(() => { const K = window.Kilo; return !!K.ui.appendBaseId && document.querySelector('#weightInput').value === '' && document.querySelector('#bodyFatInput').value === '' && document.querySelector('#recordId').value === '' && document.querySelector('#addAnotherMeasureBtn').hidden; }), 'Measure again opens a blank append-mode form bound to the existing day without editing the old record');
await setInput('#weightInput', '72.4'); await setInput('#timeInput', '20:30'); await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(300); await waitFor(() => !window.Kilo.ui.recordOpen);
let extra = await ev(() => {
  const K = window.Kilo; const wd = K.BodyFat.dailyAggregates(K.measurements, 'weight').slice(-1)[0]; const e = K.bodyFatAssessment(K.todayKey()); const added = K.measurements.find((m) => m.method === 'same_day_additional');
  return { added: !!added, method: added && added.method, count: wd.count, median: wd.median, weightInput: e.inputs.weight.value, weightSource: e.inputs.weight.source, recordWeight: K.state.records[0].weight, recordCount: K.state.records.length };
});
check(extra.added && extra.count === 2 && extra.median === 71.7 && extra.recordCount === 1, 'same-day extra weight measurement via UI is accepted; daily representative is median 71.7 and the single daily projection remains');
check(extra.recordWeight === 71 && extra.weightInput === 71.7 && extra.weightSource === 'measured', 'daily record keeps its projection while estimator uses robust same-day median as measured');
await reloadKeep();
let persisted = await ev(() => { const K = window.Kilo; const active = K.BodyFat.resolveLedger(K.measurements).active; return { n: K.measurements.length, kinds: K.measurements.map((m) => m.kind), activeWeight: active.filter((m) => m.metric === 'weight').map((m) => m.value), hasExtra: active.some((m) => m.value === 72.4 && m.time === '20:30'), e: K.bodyFatAssessment(K.todayKey()) }; });
check(persisted.n === 6 && persisted.kinds.includes('correction') && persisted.hasExtra, 'append-only ledger with correction and extra same-day measurement survives reload');
check(persisted.activeWeight.includes(71) && persisted.activeWeight.includes(72.4) && persisted.e.bf_percent === 26.3, 'after reload corrected value plus extra measurement stay active and estimate is stable');

/* editing the daily record again must correct its primary measurement, not the same-day extra */
await ev(() => { const K = window.Kilo; K.openRecordSheet({ recordId: K.state.records[0].id }); return true; }); await sleep(220);
await setInput('#weightInput', '73'); await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(300); await waitFor(() => !window.Kilo.ui.recordOpen);
let afterPrimaryEdit = await ev(() => { const K = window.Kilo; const active = K.BodyFat.resolveLedger(K.measurements).active.filter((m) => m.metric === 'weight'); return { weights: active.map((m) => m.value).sort((a, b) => a - b), methods: active.map((m) => m.method), n: K.measurements.length, e: K.bodyFatAssessment(K.todayKey()).bf_percent }; });
check(afterPrimaryEdit.weights.join(',') === '72.4,73' && afterPrimaryEdit.methods.includes('same_day_additional') && afterPrimaryEdit.n === 7 && afterPrimaryEdit.e === 26.3, 'editing daily record after a same-day extra corrects only its primary weight (73) and leaves extra 72.4 untouched');

/* backup envelope preserves immutable raw events and validator rejects corrupted ledger */
let bk = await ev(() => {
  const K = window.Kilo; const b = K.buildBackup(); const ok = K.validateBackup(JSON.stringify(b)); const bad = JSON.parse(JSON.stringify(b)); bad.measurements[0].value = 999; const rejected = K.validateBackup(JSON.stringify(bad));
  return { n: b.measurements.length, kinds: b.measurements.map((m) => m.kind), ok: !ok.error && ok.data.measurements.length === b.measurements.length, err: rejected.error || '', raw: b.measurements.find((m) => m.metric === 'weight' && m.value === 70) !== undefined };
});
check(bk.n === 7 && bk.kinds.includes('correction') && bk.ok, 'export schema 2 backup carries every raw measurement and correction event and validates');
check(bk.raw && bk.err.length > 0, 'backup retains superseded original value 70 and rejects out-of-range measurement ledger');
let imported = await ev(() => { const K = window.Kilo; const b = JSON.parse(JSON.stringify(K.buildBackup())); b.measurements.push(...[]); const v = K.validateBackup(JSON.stringify(b)); return { has: !!v.data.measurements && v.data.measurements.length === b.measurements.length, v: v.data.measurements[0].kind }; });
check(imported.has && imported.v === 'measurement', 'validated backup exposes measurement events for import alongside daily records');

/* deleting the daily projection retracts active measurements; undo restores all incl same-day extra */
await ev(() => { const K = window.Kilo; K.openRecordSheet({ recordId: K.state.records[0].id }); return true; }); await sleep(220);
await click('[data-action="delete-record"]'); await sleep(180); await click('#confirmOk'); await sleep(400);
let afterDelete = await ev((recId) => { const K = window.Kilo; const a = K.BodyFat.resolveLedger(K.measurements).active.filter((m) => m.recordId === recId); return { recs: K.state.records.length, active: a.length, kinds: K.measurements.map((m) => m.kind), total: K.measurements.length }; }, afterAdd.rec.id);
check(afterDelete.recs === 0 && afterDelete.active === 0 && afterDelete.total === 11 && afterDelete.kinds.includes('retraction'), 'deleting the daily projection appends retractions for all four active measurements but keeps every raw event');
await click('.toast-action'); await sleep(450);
let afterUndo = await ev((recId) => { const K = window.Kilo; const a = K.BodyFat.resolveLedger(K.measurements).active.filter((m) => m.recordId === recId); return { recs: K.state.records.length, metrics: a.map((m) => m.metric).sort(), weights: a.filter((m) => m.metric === 'weight').map((m) => m.value).sort((x, y) => x - y), retractions: K.measurements.filter((m) => m.kind === 'retraction').length, e: K.bodyFatAssessment(K.todayKey()).bf_percent }; }, afterAdd.rec.id);
check(afterUndo.recs === 1 && afterUndo.metrics.join(',') === 'height,waist,weight,weight' && afterUndo.weights.join(',') === '72.4,73' && afterUndo.retractions === 4 && afterUndo.e === 26.3, 'undo restores primary corrected measurements and the same-day extra measurement with original values');

/* English UI contains no Chinese from the new card */
await ev(() => { window.Kilo.state.language = 'en'; window.Kilo.persist(); location.reload(); return true; });
await new Promise((r) => cdp.once('Page.loadEventFired').then(() => r())); await waitBoot(); await sleep(200);
await click('.tab[data-tab=trend]'); await waitFor(() => !!document.querySelector('#bodyFatV2Card')); await sleep(200);
let en = await ev(() => { const el = document.querySelector('#bodyFatV2Card'); const t = el.innerText.replace(/\s+/g, ' ').trim(); return { t, cjk: /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(t), formula: el.getAttribute('data-formula'), value: el.querySelector('.bf-v2-headline strong') && el.querySelector('.bf-v2-headline strong').textContent }; });
check(!en.cjk && en.t.includes('Body-fat estimate') && !en.t.includes('New body-fat') && !en.t.includes('Time-series') && en.t.includes('Confidence') && en.formula === 'adult_male' && en.value === '26.3', 'new estimation card fully translates to English, keeps formula and value after reload');

/* token invalidation: clearing only the compact state key cannot leak stale ledger data into a fresh demo */
await ev(() => { localStorage.removeItem('kilodiary.state.v1'); location.reload(); return true; }); await new Promise((r) => cdp.once('Page.loadEventFired').then(() => r())); await waitBoot();
let reset = await ev(() => { const K = window.Kilo; return { records: K.state.records.length, ledger: K.measurements.length, extra: K.measurements.some((m) => m.value === 72.4), legacy: K.measurements.every((m) => m.source === 'legacy_daily_record') }; });
check(reset.records === 37 && !reset.extra && reset.legacy && reset.ledger === reset.records, 'state-token mismatch discards stale ledger and re-migrates fresh demo measurements, no cross-state leakage');

/* Real v2 chart: 15 recent measurement dates produce a curve; consistent references raise confidence from moderate to high */
await ev(() => {
  const K = window.Kilo; const today = K.todayKey(); const dates = [];
  for (let i = 0; i < 15; i++) dates.push(K.addDays(today, -28 + i * 2));
  K.state.language = 'zh'; K.state.records = []; K.measurements = [];
  K.state.profile = { goal: 58, height: 175, birthDate: '1990-01-01', sex: 'male' }; K.state.sample = false; K.state.setupDone = true;
  const recs = dates.map((date, i) => ({ id: 'curve-' + i, date: date, weight: 70 - i * 0.1, bodyFat: null, height: 175, waist: 80 - i * 0.2, bmiManual: null, time: '08:00', slot: 'morning', tags: [], note: '' }));
  K.state.records = recs; recs.forEach((rec) => K.appendRecordMeasurements(rec));
  K.ui.trendRange = '30d'; K.persist(); K.renderAll(); document.querySelector('.tab[data-tab=trend]').click(); return true;
}); await sleep(600);
let curve = await ev(() => {
  const K = window.Kilo; const pts = Array.from(document.querySelectorAll('#bodyFatV2Chart .mdot')); const a = K.bodyFatAssessment(K.todayKey());
  return { old: !!document.querySelector('#bodyFatEstimateCard'), dots: pts.length, lines: document.querySelectorAll('#bodyFatV2Chart .mline').length, formulas: Array.from(new Set(pts.map((p) => p.getAttribute('data-formula')))), confs: Array.from(new Set(pts.map((p) => p.getAttribute('data-confidence')))), todayConf: (function () { const el = Array.from(pts).find((q) => q.getAttribute('data-date') === K.todayKey()); return el && el.getAttribute('data-confidence'); })(), today: !!document.querySelector('#bodyFatV2Chart .mdot[data-date="' + K.todayKey() + '"]'), level: a.confidence.level, sampling: a.confidence.sampling_quality, hints: a.confidence.improvement_hints, smallText: document.querySelectorAll('#bodyMetricsSection .metric-card-note, #bodyMetricsSection .disclaimer, #bodyMetricsSection .bf-confidence-hints, .fat-note, .bmi-note, #bodyMetricsSection .metric-legend').length };
});
check(!curve.old && curve.dots === 15 && curve.lines === 1 && curve.today, 'v2 renders a real continuous curve with 15 daily-replayed points and today included; old v1 curve is gone');
check(curve.formulas.join(',') === 'adult_male' && curve.confs.includes('low') && curve.confs.includes('moderate') && curve.todayConf === 'moderate' && curve.sampling === 'high' && curve.level === 'moderate' && curve.hints.includes('add_at_least_three_reference_dates_in_same_formula_and_context') && !curve.hints.includes('measure_the_required_metrics_more_often_in_the_last_30_days'), '15-day history honestly marks early sparse points low and today moderate; without calibration only the reference-date hint remains');
check(curve.smallText === 0, 'no explanatory small text is shown below or inside v2 chart labels');
await ev(() => {
  const K = window.Kilo;
  K.state.records.forEach((rec, i) => { if ([0, 4, 8, 12].indexOf(i) === -1) return; const raw = K.BodyFat.formulaValue('adult_male', { sex: 'male', ageYears: K.BodyFat.ageInfo('1990-01-01', rec.date).ageYears, height: rec.height, waist: rec.waist, weight: rec.weight }).value; rec.bodyFat = Math.round((raw + 2) * 10) / 10; });
  K.persist(); K.renderAll(); return true;
}); await sleep(600);
let high = await ev(() => {
  const K = window.Kilo; const a = K.bodyFatAssessment(K.todayKey()); const el = document.querySelector('#bodyFatV2Chart .mdot[data-date="' + K.todayKey() + '"]');
  return { level: a.confidence.level, sampling: a.confidence.sampling_quality, calQuality: a.confidence.calibration_quality, global: a.calibration.global_enabled, local: a.calibration.local_enabled, refs: a.calibration.reference_count, hints: a.confidence.improvement_hints, pointConf: el && el.getAttribute('data-confidence'), manual: el && el.getAttribute('data-manual'), dots: document.querySelectorAll('#bodyFatV2Chart .mdot').length, manualDots: document.querySelectorAll('#bodyFatV2Chart .mdot[data-manual="1"]').length, lines: document.querySelectorAll('#bodyFatV2Chart .mline').length };
});
check(high.level === 'high' && high.sampling === 'high' && high.calQuality === 'high' && high.global && high.local && high.refs === 4, 'four consistent prior reference dates plus dense recent measurements raise overall confidence to high only through global+local calibration and high sampling');
check(high.hints.length === 0 && high.pointConf === 'high' && high.manual === null && high.dots === 15 && high.manualDots === 4 && high.lines === 1, 'v2 curve still shows 15 points and one line after calibration; 4 measured references are solid and today is a high-confidence estimated point');

console.log('BROWSER_ERRORS ' + (errors.length ? JSON.stringify(errors) : 'none'));
check(errors.length === 0, 'no uncaught page exceptions or console errors in body-fat integration flow');
console.log('BODYFAT_INTEGRATION_E2E_OK ' + passed + ' checks passed');
cdp.close();
