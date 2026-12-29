import fs from 'node:fs/promises';
import path from 'node:path';

const DEBUG = process.env.CDP_URL || 'http://127.0.0.1:9222';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DOCS = path.resolve('docs/screenshots');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MINUS = '\u2212';

class CDP {
  constructor(socket) { this.socket = socket; this.id = 0; this.pending = new Map(); this.waiters = new Map(); socket.addEventListener('message', (e) => this.onMessage(e)); socket.addEventListener('close', () => { for (const p of this.pending.values()) p.reject(new Error('CDP closed')); }); }
  static async connect(url) { const s = new WebSocket(url); await new Promise((res, rej) => { s.addEventListener('open', res, { once: true }); s.addEventListener('error', rej, { once: true }); }); return new CDP(s); }
  onMessage(e) { const m = JSON.parse(e.data); if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result); return; } const list = this.waiters.get(m.method); if (list && list.length) { clearTimeout(list[0].timer); list.shift().resolve(m.params); } }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); }); }
  once(method, timeout = 10000) { return new Promise((resolve, reject) => { const list = this.waiters.get(method) || []; const entry = { resolve, timer: setTimeout(() => reject(new Error('Timed out waiting for ' + method)), timeout) }; list.push(entry); this.waiters.set(method, list); }); }
  close() { try { this.socket.close(); } catch (e) {} }
}

let passed = 0;
const failures = [];
function check(condition, message) { if (condition) { passed += 1; console.log('PASS ' + message); } else { failures.push(message); console.log('FAIL ' + message); throw new Error('Assertion failed: ' + message); } }
function info(label, value) { console.log('INFO ' + label + ': ' + (typeof value === 'string' ? value : JSON.stringify(value))); }

await fs.mkdir(DOCS, { recursive: true });
const targets = await (await fetch(DEBUG + '/json/list')).json();
const page = targets.find((t) => t.type === 'page' && (t.url || '').startsWith('http://127.0.0.1:8765')) || targets.find((t) => t.type === 'page' && !(t.url || '').startsWith('edge://'));
if (!page) throw new Error('No page target at ' + DEBUG);
const cdp = await CDP.connect(page.webSocketDebuggerUrl);
const errors = [];
cdp.socket.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('CONSOLE: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
});
async function ev(fn, ...args) {
  const expression = '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a)).join(',') + ')';
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) throw new Error('Page evaluation failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  return res.result.value;
}
async function waitFor(fn, args = [], timeout = 7000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await ev(fn, ...args)) return; await sleep(100); } throw new Error('Timed out: ' + fn.toString().replace(/\s+/g, ' ').slice(0, 140)); }
async function click(selector) { const ok = await ev((sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; }, selector); check(ok, 'click target exists: ' + selector); }
async function text(selector) { return await ev((sel) => { const el = document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }, selector); }
async function count(selector) { return await ev((sel) => document.querySelectorAll(sel).length, selector); }
async function setInput(selector, value) { await ev((sel, val) => { const el = document.querySelector(sel); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); }, selector, value); }
async function getState() { return await ev(() => JSON.parse(JSON.stringify(window.Kilo.state))); }
async function screenshot(filename) { await sleep(420); const res = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }); await fs.writeFile(path.join(DOCS, filename), Buffer.from(res.data, 'base64')); info('screenshot', filename); }
async function scrollToSelector(selector, offset = -14) { await ev((sel, off) => { const el = document.querySelector(sel); if (!el) throw new Error('missing scroll target ' + sel); el.scrollIntoView({ block: 'start' }); window.scrollBy(0, off); }, selector, offset); await sleep(300); }
async function waitBoot() { await waitFor(() => !!window.Kilo && !!document.querySelector('#screen-today.is-active .hero-number, #screen-today.is-active .hero-empty-title')); await waitFor(() => document.querySelectorAll('.tab').length === 4); await sleep(350); }
async function reloadFresh() { const loaded = cdp.once('Page.loadEventFired'); await ev(() => { localStorage.removeItem('kilodiary.state.v1'); location.reload(); return true; }); await loaded; await waitBoot(); await ev(() => { window.scrollTo(0, 0); return true; }); }
async function reloadKeep() { const loaded = cdp.once('Page.loadEventFired'); await ev(() => { location.reload(); return true; }); await loaded; await waitBoot(); }
async function waitToastGone() { await waitFor(() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('is-visible'); }, [], 7000); await sleep(450); }
async function cjkIn(selector, allowSelector = '') {
  return await ev((sel, allow) => {
    const bad = [];
    const roots = Array.from(document.querySelectorAll(sel));
    const re = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const t = node.nodeValue.trim();
        if (!t || !re.test(t)) continue;
        const el = node.parentElement;
        if (allow && el && el.closest(allow)) continue;
        if (el && el.closest('script, style')) continue;
        bad.push(t.slice(0, 100));
      }
      for (const el of [root].concat(Array.from(root.querySelectorAll('[aria-label],[placeholder],[title]')))) {
        for (const attr of ['aria-label', 'placeholder', 'title']) {
          const v = el.getAttribute && el.getAttribute(attr);
          if (v && re.test(v) && !(allow && el.closest(allow))) bad.push('[' + attr + '] ' + v.slice(0, 100));
        }
      }
    }
    return Array.from(new Set(bad)).slice(0, 20);
  }, selector, allowSelector);
}
async function checkNoCjk(label, selector, allow = '') { const bad = await cjkIn(selector, allow); check(bad.length === 0, label + ' contains no Chinese UI text' + (bad.length ? ' (' + JSON.stringify(bad) + ')' : '')); }
async function checkNoOverflow(label) { const m = await ev(() => { const opt = document.querySelector('.theme-option'); const lang = document.querySelector('.lang-option'); return { iw: window.innerWidth, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, themeOverflow: !!opt && opt.scrollWidth > opt.clientWidth + 1, langOverflow: !!lang && lang.scrollWidth > lang.clientWidth + 1 }; }); check(m.sw <= m.iw + 1 && m.bw <= m.iw + 1 && !m.themeOverflow && !m.langOverflow, 'no horizontal overflow on ' + label + ' ' + JSON.stringify(m)); }

await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
let loaded = cdp.once('Page.loadEventFired'); await cdp.send('Page.navigate', { url: BASE }); await loaded; await sleep(500); await reloadFresh();

/* ---------- Core data model: any measurement can stand alone ---------- */
await reloadFresh(); await sleep(350);
let base = await getState();
const todayAtStart = await ev(() => window.Kilo.todayKey());
check(base.records.length === 37 && !base.records.some((r) => r.date === todayAtStart), 'fresh demo starts with 37 past weight entries and no entry today');
check(!(await text('#screen-today')).includes('已向目标前进') && await count('.hero-progress-labels span') === 1 && (await text('.hero-progress-labels')).includes('还差'), 'today no longer shows the moved-toward-goal wording and keeps only the remaining-goal label');
const single = await ev(() => {
  var K = window.Kilo, d = K.todayKey();
  return { w: K.normalizeRecord({ date: d, weight: 60 }).weight, f: K.normalizeRecord({ date: d, bodyFat: 25 }).bodyFat, h: K.normalizeRecord({ date: d, height: 170.5 }).height, wa: K.normalizeRecord({ date: d, waist: 75.5 }).waist, bm: K.normalizeRecord({ date: d, bmiManual: 23.4 }).bmiManual, none: K.normalizeRecord({ date: d, time: '07:35' }) };
});
check(single.w === 60 && single.f === 25 && single.h === 170.5 && single.wa === 75.5 && single.bm === 23.4 && single.none === null, 'normalizeRecord accepts weight, body fat, height, waist or manual BMI on its own and rejects an empty record');
const rng = await ev(() => window.Kilo.RANGES.map((r) => r.id));
check(rng.indexOf('365d') >= 0 && rng.length === 5, 'RANGES includes the 365-day option with the existing ranges');

/* ---------- Birth date + sex unlock estimated body-fat curves ---------- */
await click('.tab[data-tab="profile"]'); await sleep(300);
await click('[data-action="edit-profile"]'); await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open')); await sleep(200);
await setInput('#birthDateInput', '1995-06-15');
await ev(() => { var el = document.querySelector('#sexSelect'); el.value = 'male'; el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; });
await ev(() => document.querySelector('#profileForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.profileOpen && window.Kilo.state.profile.birthDate === '1995-06-15'); await sleep(240);
check(await ev(() => window.Kilo.state.profile.sex === 'male'), 'birth date and sex are saved in the profile from the settings form');
await click('.tab[data-tab="trend"]'); await waitFor(() => document.querySelector('#bodyFatV2Card')); await sleep(380);
check(await count('#bodyFatEstimateCard') === 0 && await count('#bodyFatV2Card') === 1 && !(await text('#bodyMetricsSection')).includes('BMI 换算法'), 'legacy four-curve body-fat card is removed; only the v2 body-fat card is rendered');
check(await count('#metric-height-card .mdot') > 0 && await count('#metric-height-card .mdot[data-manual="1"]') === 0 && await count('#metric-bmi-card .mdot') > 0, 'height uses dynamic estimates from profile height; BMI is computed for the same dates');
await click('.tab[data-tab="today"]'); await waitFor(() => document.querySelector('#screen-today').classList.contains('is-active'));

/* ---------- Enter a weightless entry today with height, waist, BMI, body fat ---------- */
const today = await ev(() => window.Kilo.todayKey());
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(260);
check((await ev(() => document.querySelector('#weightInput').value)) === '', 'new record no longer pre-fills or privileges weight');
check((await ev(() => ['#weightInput', '#bodyFatInput', '#recordBmiInput', '#recordHeightInput', '#recordWaistInput'].every((s) => { const el = document.querySelector(s); return !!el && el.closest('.record-metric-field') && el.closest('.record-metric-grid'); }))) && (await count('.record-metric-field')) === 5 && (await count('.weight-field')) === 0 && await count('.record-metric-weight [data-action="weight-up"]') === 1 && await count('.record-metric-weight [data-action="weight-down"]') === 1, 'all five body metrics use the same field level and grid; old hero weight/stepper block is gone');
check((await ev(() => ['#recordHeightInput', '#recordWaistInput', '#recordBmiInput'].every((s) => !!document.querySelector(s)) && document.querySelector('#recordHeightInput').getAttribute('step') === '0.1')), 'record sheet exposes dedicated height, waist and BMI inputs');
await setInput('#recordHeightInput', '170.5'); await setInput('#recordWaistInput', '80.5'); await setInput('#recordBmiInput', '24.1'); await setInput('#bodyFatInput', '28.2'); await setInput('#timeInput', '07:35');
await click('.tag-chip[data-tag="空腹"]');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor((d) => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.date === d), [today]); await sleep(380);
let st = await getState(); let rec = st.records.find((r) => r.date === today);
check(rec.weight === null && rec.height === 170.5 && rec.waist === 80.5 && rec.bmiManual === 24.1 && rec.bodyFat === 28.2 && rec.time === '07:35', 'UI saves a weightless entry with independent height/waist/BMI/body-fat values');
check((await text('.toast-text')).includes('身体数据'), 'weightless save reports body data instead of a fake weight');
check(await ev(() => window.Kilo.weightRecords().length === 37) && (await text('.hero-number')) === '62.40', 'a weightless entry does not become a fake weight point or change the latest weight');
let compact = await ev(() => JSON.parse(localStorage.getItem(window.Kilo.STORE_KEY)).r.find((row) => row[1] === window.Kilo.todayKey()));
check(compact && compact[2] === 0 && compact[7] === 170.5 && compact[8] === 80.5 && compact[9] === 24.1 && compact[3] === 28.2, 'compact v2 row keeps 0 as the no-weight sentinel plus height, waist and manual BMI');

await click('.tab[data-tab="history"]'); await sleep(320);
check((await text('#screen-history')).includes('身高 170.5 cm') && (await text('#screen-history')).includes('腰围 80.5 cm') && (await text('#screen-history')).includes('BMI 24.1') && !(await text('#screen-history')).includes('NaN'), 'history shows a weightless entry with its metrics and no NaN');
check((await text('.cal-day.is-today .cal-weight')) === 'BMI 24.1', 'the calendar shows the manual BMI for a weightless day');

/* ---------- Curves, manual BMI & manual body fat take priority at that date ---------- */
await click('.tab[data-tab="trend"]'); await sleep(760);
check(await count('#metric-height-card .mdot[data-date="' + today + '"]') === 1 && (await ev((d) => document.querySelector('#metric-height-card .mdot[data-date="' + d + '"]').getAttribute('data-value'), today)) === '170.5', 'height curve contains the new 170.5 cm point');
check((await ev((d) => document.querySelector('#metric-bmi-card .mdot[data-date="' + d + '"]').getAttribute('data-value'), today)) === '24.1' && await count('#metric-bmi-card .mdot[data-date="' + today + '"][data-manual="1"]') === 1, 'manual BMI becomes the fixed point on the BMI curve instead of the formula value');
check((await ev((d) => document.querySelector('#metric-waist-card .mdot[data-date="' + d + '"]').getAttribute('data-value'), today)) === '80.5', 'waist curve contains the new 80.5 cm point');
check(await count('#metric-bodyFat-card') === 0 && await count('#bodyFatEstimateCard') === 0 && await count('#bodyFatV2Card') === 1 && await count('#bodyFatV2Chart .mdot[data-date="' + today + '"]') === 1, 'legacy four-line card stays gone; v2 card now has its own curve with the measured reference point');
let v2Curve = await ev(() => { const K = window.Kilo; const pts = Array.from(document.querySelectorAll('#bodyFatV2Chart .mdot')); return { dots: pts.length, lines: document.querySelectorAll('#bodyFatV2Chart .mline').length, first: pts[0] && pts[0].getAttribute('data-date'), last: pts[pts.length - 1] && pts[pts.length - 1].getAttribute('data-date'), today: pts.some((p) => p.getAttribute('data-date') === K.todayKey()), oldLabels: document.querySelector('#bodyMetricsSection').innerText.match(/新版体脂估算|异步时序 v2|推算|体脂实测参考点|新版估算曲线/) }; });
check(v2Curve.dots >= 20 && v2Curve.lines === 1 && v2Curve.today && v2Curve.first < today, 'with 37 weight dates and one waist/height entry, v2 uses the same interpolated dates and draws one continuous curve including today');
check(!v2Curve.oldLabels, 'visible labels 新版体脂估算 / 异步时序 v2 / 推算 / legend text are all removed');
check(await count('#bodyMetricsSection .metric-card-note') === 0 && await count('#bodyMetricsSection .disclaimer') === 0 && await count('#bodyFatV2Card .bf-confidence-hints') === 0 && await count('#bodyMetricsSection .metric-legend') === 0 && await count('.fat-note') === 0 && await count('.bmi-note') === 0, 'all explanatory small text below metric cards, fat card, BMI card and legend has been removed');
check((await text('.fat-value')) === '28.2%' && (await ev(() => document.querySelector('.fat-card').getAttribute('data-fat-source'))) === 'estimate', 'top body metric fat card now uses the v2 assessment (measured reference 28.2% on that date) instead of old v1 summary');
let bfV2Point = await ev((d) => { const el = document.querySelector('#bodyFatV2Chart .mdot[data-date="' + d + '"]'); return el ? { m: el.getAttribute('data-metric'), v: el.getAttribute('data-value'), manual: el.getAttribute('data-manual'), est: el.getAttribute('data-estimated'), conf: el.getAttribute('data-confidence'), formula: el.getAttribute('data-formula') } : null; }, today);
check(bfV2Point && bfV2Point.m === 'bf-v2' && bfV2Point.v === '28.2' && bfV2Point.manual === '1' && bfV2Point.formula === 'adult_male' && !!bfV2Point.conf, 'manual body fat at target date is preserved as a measured reference point on the v2 curve: ' + JSON.stringify(bfV2Point));
check(await count('#metric-waist-card .mdot[data-manual="1"]') === 1 && await count('#metric-waist-card .mdot[data-estimated="1"]') > 0, 'waist entries are interpolated dynamically for dates without a waist measurement');
/* ---------- With no manual body fat the three formulas are distinct; manual BMI still feeds the BMI method ---------- */
rec = rec;
await ev((id) => { window.Kilo.openRecordSheet({ recordId: id }); return true; }, rec.id); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(220);
check((await ev(() => document.querySelector('#recordHeightInput').value)) === '170.5' && (await ev(() => document.querySelector('#recordWaistInput').value)) === '80.5' && (await ev(() => document.querySelector('#recordBmiInput').value)) === '24.1', 'editing restores the saved optional measurements');
await setInput('#weightInput', '65.0'); await setInput('#bodyFatInput', '');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor((d) => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.date === d && r.weight === 65), [today]); await sleep(500);
st = await getState(); rec = st.records.find((r) => r.date === today);
check(rec.weight === 65 && rec.bodyFat === null && rec.height === 170.5 && rec.waist === 80.5 && rec.bmiManual === 24.1, 'editing adds weight and clears manual body fat while preserving the other metrics');
check((await text('.hero-number')) === '65.00', 'adding weight to the same entry makes it the latest weight point');
const formulas = await ev((id) => { var K = window.Kilo, r = K.findById(id); return { age: K.ageAt(r.date), bmi: K.bmiForRecord(r), bf: K.estimateBodyFat(r, 'bmi'), waist: K.estimateBodyFat(r, 'waist'), slim: K.estimateBodyFat(r, 'waistSlim') }; }, rec.id);
check(formulas.age === 31 && formulas.bmi === 24.1, 'age is derived from birth date at the measurement date and manual BMI still wins: ' + JSON.stringify(formulas));
check(formulas.bf === 19.9 && formulas.waist === 33.6 && formulas.slim === 14.6, 'three formulas give distinct expected values: BMI 19.9, waist 33.6, waist trim 14.6 (' + JSON.stringify(formulas) + ')');
let bfV2Calc = await ev((d) => { const K = window.Kilo; const el = document.querySelector('#bodyFatV2Chart .mdot[data-date="' + d + '"]'); const a = K.bodyFatAssessment(K.todayKey()); return { point: el ? { v: el.getAttribute('data-value'), manual: el.getAttribute('data-manual'), est: el.getAttribute('data-estimated'), conf: el.getAttribute('data-confidence'), formula: el.getAttribute('data-formula') } : null, bf: a.bf_percent, formula: a.formula_id, confidence: a.confidence.level, hints: a.confidence.improvement_hints }; }, today);
check(bfV2Calc.point && bfV2Calc.point.v === '24.7' && bfV2Calc.point.manual === null && bfV2Calc.point.est === '1' && bfV2Calc.point.formula === 'adult_male' && bfV2Calc.formula === 'adult_male' && bfV2Calc.bf === 24.7, 'after manual body fat is cleared the v2 curve uses the adult male formula value 24.7, not any legacy formula curve');
check(bfV2Calc.point.conf === 'low' && bfV2Calc.confidence === 'low' && Array.isArray(bfV2Calc.hints) && bfV2Calc.hints.includes('add_at_least_three_reference_dates_in_same_formula_and_context') && bfV2Calc.hints.includes('measure_the_required_metrics_more_often_in_the_last_30_days'), 'v2 point now honestly reports low overall confidence from single-day sampling and carries actionable calibration/sampling hints');
check(await count('#bodyFatEstimateCard .mdot[data-date="' + today + '"][data-manual]') === 0 && await count('#bodyFatV2Chart .mdot[data-date="' + today + '"][data-manual="1"]') === 0, 'clearing manual body fat removes the measured-reference marker from the v2 curve');

/* ---------- Clear manual BMI -> BMI falls back to weight / height^2 ---------- */
await ev((id) => { window.Kilo.openRecordSheet({ recordId: id }); return true; }, rec.id); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(220);
await setInput('#recordBmiInput', ''); await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor((d) => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.date === d && r.bmiManual === null), [today]); await sleep(420);
const computedBmi = await ev((id) => window.Kilo.bmiForRecord(window.Kilo.findById(id)), rec.id);
check(computedBmi === 22.4, 'without a manual value BMI is computed from weight 65.0 and height 170.5 -> 22.4');
check((await ev((d) => document.querySelector('#metric-bmi-card .mdot[data-date="' + d + '"]').getAttribute('data-value'), today)) === '22.4', 'BMI curve falls back to its calculated point when the manual BMI is cleared');

/* ---------- Persistence and backup ---------- */
await reloadKeep(); await sleep(420);
st = await getState(); rec = st.records.find((r) => r.date === today);
check(rec.weight === 65 && rec.height === 170.5 && rec.waist === 80.5 && rec.bodyFat === null && rec.bmiManual === null && st.profile.birthDate === '1995-06-15' && st.profile.sex === 'male', 'all metrics and birth profile survive reload');
const bk = await ev((id) => { var K = window.Kilo, b = K.buildBackup(), v = K.validateBackup(JSON.stringify(b)); var r = b.records.find((x) => x.id === id); var vr = v.data && v.data.records.find((x) => x.id === id); return { profile: b.profile, r: r && { h: r.height, w: r.waist, wkg: r.weight, bmi: r.bmi, bmiManual: r.bmiManual }, vr: vr && { h: vr.height, w: vr.waist, wkg: vr.weight }, valid: !!v.data }; }, rec.id);
check(bk.valid && bk.profile.birthDate === '1995-06-15' && bk.profile.sex === 'male' && bk.r.h === 170.5 && bk.r.w === 80.5 && bk.r.wkg === 65 && bk.r.bmi === 22.4 && bk.r.bmiManual === null && bk.vr.h === 170.5 && bk.vr.w === 80.5 && bk.vr.wkg === 65, 'backup export and validation preserve the new metrics, birth profile and computed BMI');
await reloadFresh();
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
check(errors.length === 0, 'no uncaught page exceptions or console errors in the multi-metric flow');
console.log('METRICS_E2E_OK ' + passed + ' checks passed');
cdp.close();
