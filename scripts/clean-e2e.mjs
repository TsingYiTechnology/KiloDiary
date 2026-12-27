import fs from 'node:fs/promises';
import path from 'node:path';

const DEBUG = process.env.CDP_URL || 'http://127.0.0.1:9222';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DOCS = path.resolve('docs/screenshots');
const ART = path.resolve('.work/test-artifacts');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CDP {
  constructor(socket) {
    this.socket = socket; this.id = 0; this.pending = new Map(); this.waiters = new Map();
    socket.addEventListener('message', (event) => this.onMessage(event));
    socket.addEventListener('close', () => { for (const p of this.pending.values()) p.reject(new Error('CDP socket closed')); });
  }
  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    return new CDP(socket);
  }
  onMessage(event) {
    const msg = JSON.parse(event.data);
    if (msg.id) { const p = this.pending.get(msg.id); if (!p) return; this.pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result); return; }
    const waiters = this.waiters.get(msg.method);
    if (waiters && waiters.length) { const waiter = waiters.shift(); clearTimeout(waiter.timer); waiter.resolve(msg.params); }
  }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); }); }
  once(method, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const list = this.waiters.get(method) || [];
      const entry = { resolve, timer: setTimeout(() => { const cur = this.waiters.get(method) || []; const at = cur.indexOf(entry); if (at >= 0) cur.splice(at, 1); reject(new Error('Timed out waiting for ' + method)); }, timeout) };
      list.push(entry); this.waiters.set(method, list);
    });
  }
  close() { try { this.socket.close(); } catch (error) {} }
}

let passed = 0;
const failures = [];
function check(condition, message) {
  if (condition) { passed += 1; console.log('PASS ' + message); }
  else { failures.push(message); console.log('FAIL ' + message); throw new Error('Assertion failed: ' + message); }
}
function info(label, value) { console.log('INFO ' + label + ': ' + (typeof value === 'string' ? value : JSON.stringify(value))); }

await fs.mkdir(DOCS, { recursive: true });
await fs.mkdir(ART, { recursive: true });

const targets = await (await fetch(DEBUG + '/json/list')).json();
const page = targets.find((t) => t.type === 'page' && (t.url || '').startsWith('http://127.0.0.1:8765'))
  || targets.find((t) => t.type === 'page' && !(t.url || '').startsWith('edge://'));
if (!page) throw new Error('No page target at ' + DEBUG);
const cdp = await CDP.connect(page.webSocketDebuggerUrl);
const errors = [];
cdp.socket.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('CONSOLE: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !/favicon/.test(msg.params.entry.url || '') && !/ERR_ABORTED/.test(msg.params.entry.text || '')) errors.push('LOG: ' + msg.params.entry.text);
});

async function ev(fn, ...args) {
  const expression = '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a)).join(',') + ')';
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) throw new Error('Page evaluation failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  return res.result.value;
}
async function waitFor(fn, args = [], timeout = 7000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { if (await ev(fn, ...args)) return; await sleep(100); }
  throw new Error('Timed out waiting for condition: ' + fn.toString().replace(/\s+/g, ' ').slice(0, 160));
}
async function click(selector) {
  const ok = await ev((sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; }, selector);
  check(ok, 'click target exists: ' + selector);
}
async function text(selector) { return await ev((sel) => { const el = document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }, selector); }
async function count(selector) { return await ev((sel) => document.querySelectorAll(sel).length, selector); }
async function getState() { return await ev(() => JSON.parse(JSON.stringify(window.Kilo.state))); }
async function setInput(selector, value) {
  await ev((sel, val) => { const el = document.querySelector(sel); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); }, selector, value);
}
async function screenshot(filename, folder = DOCS) {
  await sleep(450);
  const res = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await fs.writeFile(path.join(folder, filename), Buffer.from(res.data, 'base64'));
}
async function reloadPage() {
  const loaded = cdp.once('Page.loadEventFired');
  await ev(() => { location.reload(); return true; });
  await loaded;
  await sleep(300);
}
async function appReady() {
  await waitFor(() => !!window.Kilo && !!document.querySelector('#screen-today.is-active .hero-number, #screen-today.is-active .hero-empty-title'));
  await waitFor(() => document.querySelectorAll('.tab').length === 4);
  await sleep(300);
}

await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Log.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
// Simulate the clean build's build-flag override before every document boots.
const injected = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.KILO_BUILD = { variant: 'clean', clean: true };" });
info('clean flag injection', injected.identifier);

let loaded = cdp.once('Page.loadEventFired');
await cdp.send('Page.navigate', { url: BASE });
await loaded;
await sleep(500);
await ev(() => { localStorage.removeItem('kilodiary.state.v1'); return true; });
await reloadPage();
await appReady();
await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open'));
await sleep(350);

/* ---------- Clean first launch ---------- */
let state = await getState();
check(await ev(() => window.Kilo.IS_CLEAN === true && window.Kilo.BUILD.variant === 'clean'), 'clean build flag is active');
check(state.records.length === 0 && state.sample === false && state.setupDone === false, 'fresh clean build starts with zero records and pending setup');
check(state.appearance.themeId === 'cream', 'clean build starts with the default cream theme');
check((await text('.hero-goal')) === '尚未设置目标', 'empty hero does not show the demo default goal');
check((await text('.hero-cta')).includes('设置身高与目标') && (await text('.hero-empty-title')).includes('第一笔记录'), 'empty hero invites the user to set their real profile');
check(await ev(() => document.querySelector('#profileSheet').classList.contains('is-open')), 'clean first launch opens the setup sheet automatically');
check((await text('#profileSheetTitle')) === '先设置你的起点' && (await text('#profileSubmitBtn')) === '开始使用', 'setup sheet uses first-run wording');
check((await ev(() => document.querySelector('#goalInput').value)) === '' && (await ev(() => document.querySelector('#heightInput').value)) === '', 'setup inputs are blank instead of demo defaults');
await screenshot('clean-first-run.png');
info('screenshot', 'clean-first-run.png');

/* Dismissing setup must not unlock record entry or reveal fake goal values. */
await click('#profileSheet .sheet-close');
await sleep(240);
check((await getState()).setupDone === false, 'dismissing setup leaves the clean profile unset');
check((await text('.hero-goal')) === '尚未设置目标', 'dismissed setup still hides default goal values');
await click('.hero-cta');
await waitFor(() => window.Kilo.ui.profileOpen === true);
check((await getState()).records.length === 0 && await ev(() => window.Kilo.ui.recordOpen === false), 'trying to record before setup redirects to setup instead of opening the record sheet');
await ev(() => document.querySelector('#profileForm').requestSubmit());
await sleep(180);
check((await text('#profileFormError')).includes('目标体重'), 'setup validates an empty goal');
await setInput('#goalInput', '64.5');
await setInput('#heightInput', '100');
await ev(() => document.querySelector('#profileForm').requestSubmit());
await sleep(180);
check((await text('#profileFormError')).includes('身高'), 'setup validates out-of-range height');
await setInput('#heightInput', '172');
await ev(() => document.querySelector('#profileForm').requestSubmit());
await waitFor(() => window.Kilo.state.setupDone === true && window.Kilo.ui.profileOpen === false);
await sleep(220);
state = await getState();
check(state.profile.goal === 64.5 && state.profile.height === 172 && state.records.length === 0, 'setup saves the real goal and height without adding fake records');
check((await text('.toast-text')).includes('设置完成'), 'setup completion is confirmed by toast');
check((await text('.hero-goal')) === '目标 64.50 kg' && (await text('.hero-cta')).includes('记录第一笔体重'), 'Today shows the user-set goal and record CTA');

/* ---------- First real record ---------- */
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(250);
check((await ev(() => document.querySelector('#weightInput').value)) === '', 'first record does not prefill a fake previous weight');
check((await ev(() => document.querySelector('#bodyFatInput').value)) === '', 'first record leaves body fat optional and blank');
check(await ev(() => /^([01]\d|2[0-3]):[0-5]\d$/.test(document.querySelector('#timeInput').value)), 'first record starts with a valid minute-precision time');
await setInput('#weightInput', '70.2');
await setInput('#bodyFatInput', '22.5');
await setInput('#timeInput', '07:40');
await click('.tag-chip[data-tag="空腹"]');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.weight === 70.2));
await sleep(350);
state = await getState();
let rec = state.records[0];
check(state.records.length === 1 && rec.weight === 70.2 && rec.bodyFat === 22.5 && rec.time === '07:40' && rec.slot === 'morning', 'first clean record stores weight, body fat and exact time');
check((await text('.hero-number')) === '70.20' && (await text('.hero-status')).includes('今天已记录 · 07:40'), 'Today shows the first real weight with its time');
check((await text('.body-cell:nth-child(1)')).includes('172') && (await text('.body-cell:nth-child(3)')).includes('23.7') && (await text('.body-cell:nth-child(4)')).includes('22.5'), 'body snapshot uses real height, computed BMI 23.7 and body fat 22.5');
await screenshot('clean-first-record.png', ART);

/* ---------- Clean profile, no demo action, backup ---------- */
await click('.tab[data-tab="profile"]');
await waitFor(() => document.querySelector('#screen-profile').classList.contains('is-active'));
await sleep(300);
check((await count('[data-action="reset-demo"]')) === 0, 'clean build has no 恢复演示数据 action');
check(!(await text('#screen-profile')).includes('恢复演示数据'), 'clean profile does not mention restoring demo data');
check((await text('.profile-chip')) === '本地数据' && (await text('.profile-copy h2')) === '我的本地档案', 'clean profile presents itself as local data, not a demo');
check((await text('.goal-grid')).includes('64.5') && (await text('.goal-grid')).includes('172'), 'clean profile shows the real user-entered goal and height');
const backupCheck = await ev(() => {
  const K = window.Kilo;
  const b = K.buildBackup();
  const v = K.validateBackup(JSON.stringify(b));
  return { schema: b.schema, n: b.records.length, weight: b.records[0].weight, fat: b.records[0].bodyFat, bmi: b.records[0].bmi, time: b.records[0].time, height: b.profile.height, goal: b.profile.goal, valid: v.data ? v.data.records.length : -1 };
});
check(backupCheck.schema === 2 && backupCheck.n === 1 && backupCheck.weight === 70.2 && backupCheck.fat === 22.5 && backupCheck.bmi === 23.7 && backupCheck.time === '07:40' && backupCheck.height === 172 && backupCheck.goal === 64.5, 'clean backup includes the single real record, BMI, body fat, time and profile');
check(backupCheck.valid === 1, 'clean backup round-trips through validation');

/* ---------- Persistence across reload ---------- */
await click('.tab[data-tab="today"]');
await sleep(250);
await reloadPage();
await appReady();
await sleep(500);
state = await getState();
check(state.records.length === 1 && state.setupDone === true && state.profile.height === 172 && state.profile.goal === 64.5, 'clean profile and first record persist across reload');
check((await text('.hero-number')) === '70.20' && !(await ev(() => window.Kilo.ui.profileOpen)), 'reload does not re-open setup and restores the real first weight');
check((await count('#screen-today .record-row')) === 0 && (await text('.hero-number')) === '70.20', 'reload keeps the real weight and Today no longer shows a recent-record list');

/* ---------- A clean build installed over pristine demo data starts blank ---------- */
await ev(() => {
  const K = window.Kilo;
  const recs = K.createSeedRecords();
  localStorage.setItem(K.STORE_KEY, JSON.stringify({ schema: 2, records: recs, profile: { goal: 58, height: 165 }, appearance: { themeId: 'cream' }, sample: true }));
  return recs.length;
});
await reloadPage();
await waitFor(() => !!window.Kilo && document.querySelector('#profileSheet').classList.contains('is-open'));
await sleep(520);
state = await getState();
check(state.records.length === 0 && state.setupDone === false && state.sample === false, 'clean build discards pristine demo records from shared app storage');
check((await text('.hero-goal')) === '尚未设置目标', 'Day-after-demo clean launch shows no prefilled default goal');
check((await ev(() => document.querySelector('#goalInput').value)) === '', 'setup inputs are blank again after demo data is discarded');

/* Leave the browser on a fresh empty clean state. */
await ev(() => { localStorage.removeItem('kilodiary.state.v1'); return true; });
await reloadPage();
await appReady();

await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: injected.identifier });
console.log('');
info('checks passed', passed);
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
if (failures.length) { console.log('FAILURES ' + JSON.stringify(failures)); process.exitCode = 1; }
else { check(errors.length === 0, 'no uncaught page exceptions or console errors'); console.log('CLEAN_E2E_OK ' + passed + ' checks passed'); }
cdp.close();
