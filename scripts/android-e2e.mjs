import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
const ADB = path.join(SDK, 'platform-tools', 'adb.exe');
const CDP_PORT = 9333;
const PACKAGE = 'com.kilodiary.app';
const ACTIVITY = PACKAGE + '/.MainActivity';
const DOCS = path.resolve('docs/screenshots');
const ART = path.resolve('.work/test-artifacts');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(args, opts = {}) {
  if (opts.buffer) return execFileSync(ADB, args, { maxBuffer: 40 * 1024 * 1024 });
  return execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }).trim();
}
function tryRun(args) { try { return run(args); } catch (error) { return (error.stdout || '') + (error.stderr || ''); } }
function getPid() { return run(['shell', 'pidof', PACKAGE]).split(/\s+/)[0]; }
function forward(pid) { run(['forward', 'tcp:' + CDP_PORT, 'localabstract:webview_devtools_remote_' + pid]); }
function screencap(filename, folder = DOCS) {
  const buf = run(['exec-out', 'screencap', '-p'], { buffer: true });
  const out = path.join(folder, filename);
  return fs.writeFile(out, buf).then(() => out);
}

let passed = 0;
const failures = [];
function check(cond, msg) {
  if (cond) { passed++; console.log('PASS ' + msg); }
  else { failures.push(msg); console.log('FAIL ' + msg); throw new Error('Assertion failed: ' + msg); }
}
function info(label, value) { console.log('INFO ' + label + ': ' + (typeof value === 'string' ? value : JSON.stringify(value))); }

class CDP {
  constructor(socket) {
    this.socket = socket; this.id = 0; this.pending = new Map(); this.exceptions = [];
    socket.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') this.exceptions.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
    socket.addEventListener('close', () => { for (const p of this.pending.values()) p.reject(new Error('CDP closed')); });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    return new CDP(ws);
  }
  send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++this.id; this.pending.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); }); }
  close() { try { this.socket.close(); } catch (e) {} }
}

async function evaluate(cdp, fn, ...args) {
  const expression = '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a)).join(',') + ')';
  const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  return res.result.value;
}
async function waitFor(cdp, fn, args = [], timeout = 10000) {
  const start = Date.now(); let lastError = '';
  while (Date.now() - start < timeout) {
    try { if (await evaluate(cdp, fn, ...args)) return; } catch (e) { lastError = e.message; }
    await sleep(180);
  }
  throw new Error('Timeout: ' + fn.toString().replace(/\s+/g, ' ').slice(0, 140) + ' ' + lastError);
}
async function getText(cdp, selector) { return await evaluate(cdp, (sel) => { const el = document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }, selector); }
async function click(cdp, selector) { const ok = await evaluate(cdp, (sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; }, selector); check(ok, 'tap target exists: ' + selector); }
async function state(cdp) { return await evaluate(cdp, () => JSON.parse(JSON.stringify(window.Kilo.state))); }
async function setInput(cdp, selector, value) {
  await evaluate(cdp, (sel, val) => { const el = document.querySelector(sel); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); }, selector, value);
}
async function waitAppReady(cdp, timeout = 15000) {
  await waitFor(cdp, () => !!window.Kilo && !!document.querySelector('#screen-today.is-active .hero-number, #screen-today.is-active .hero-empty-title'), [], timeout);
  await sleep(600);
}
async function connectWebView(attempts = 30) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const targets = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json();
      const target = targets.find((t) => t.type === 'page');
      if (!target) throw new Error('no page target yet');
      const cdp = await CDP.connect(target.webSocketDebuggerUrl);
      await cdp.send('Runtime.enable');
      await cdp.send('Page.enable');
      await waitAppReady(cdp);
      return cdp;
    } catch (e) { lastError = e.message; await sleep(500); }
  }
  throw new Error('Could not connect to WebView CDP: ' + lastError);
}
async function freshSeed(cdp) {
  try { await evaluate(cdp, () => { localStorage.removeItem('kilodiary.state.v1'); location.reload(); return true; }); } catch (e) {}
  await sleep(500);
  await waitAppReady(cdp);
  await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
  await sleep(350);
}
async function waitPaint(ms = 550) { await sleep(ms); }
async function waitToastGone(cdp, timeout = 6500) {
  await waitFor(cdp, () => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('is-visible'); }, [], timeout);
  await sleep(500);
}

await fs.mkdir(DOCS, { recursive: true });
await fs.mkdir(ART, { recursive: true });

run(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
run(['shell', 'wm', 'dismiss-keyguard']);
run(['shell', 'am', 'force-stop', PACKAGE]);
await sleep(500);
info('launch', run(['shell', 'am', 'start', '-W', '-n', ACTIVITY]));
await sleep(4500);
let pid = getPid();
check(!!pid, 'KiloDiary process is running on the emulator');
forward(pid);
info('webview pid', pid);
let cdp = await connectWebView();
await freshSeed(cdp);

let initial = await evaluate(cdp, () => ({ ua: navigator.userAgent, records: window.Kilo.state.records.length, title: document.title, hero: document.querySelector('.hero-number')?.textContent || '', screenW: window.innerWidth, screenH: window.innerHeight, dpr: window.devicePixelRatio }));
info('android webview', initial);
check(/Android/.test(initial.ua), 'page is running inside Android WebView');
check(initial.title === 'KiloDiary · 体重手账' && initial.records === 37 && initial.hero === '62.40', 'Android WebView renders the live 37-record demo');
check(Math.abs(initial.screenW - 411) <= 2, 'WebView layout uses the phone width (about 411 CSS px)');

check((await state(cdp)).records.length === 37, 'fresh seed resets to 37 records in WebView storage');
let st = await state(cdp);
const today = await evaluate(cdp, () => window.Kilo.todayKey());
check(st.appearance.themeId === 'cream' && st.records[st.records.length - 1].bodyFat === 26.7 && /^\d{2}:\d{2}$/.test(st.records[st.records.length - 1].time), 'fresh Android state carries theme, body fat and exact time');
check(await evaluate(cdp, () => document.querySelectorAll('.topbar .icon-btn').length === 0), 'top-right settings button is removed in Android WebView');
check(await evaluate(cdp, () => document.querySelectorAll('#bodyCard .body-cell').length === 4 && document.querySelector('#bodyCard').textContent.includes('体脂率')), 'Android Today shows four metrics: height, weight, BMI and body fat');
check((await getText(cdp, '.body-cell:nth-child(4)')).includes('26.7'), 'Android body snapshot displays latest body fat 26.7%');
await waitPaint(600);
await screencap('android-today.png');
info('screenshot', 'android-today.png');

await click(cdp, '.tab[data-tab="trend"]');
await waitFor(cdp, () => document.querySelector('#screen-trend').classList.contains('is-active') && !!document.querySelector('#trendChartWrap .chart-point'));
check((await getText(cdp, '.range-summary strong')) === '\u22121.20', 'Android trend tab shows the −1.2 kg 30-day change');
check((await evaluate(cdp, () => document.querySelectorAll('#trendChartWrap .chart-point').length)) === 20, 'Android chart draws 20 data points');
check((await getText(cdp, '.fat-value')) === '26.7%', 'Android trend insights show body fat 26.7%');
/* The SVG line draws itself; wait for the animation to finish before the doc screenshot. */
await waitFor(cdp, () => { const line = document.querySelector('#trendChartWrap .chart-line'); return !!line && parseFloat(getComputedStyle(line).strokeDashoffset) <= 0.001; }, [], 4000);
await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
await waitPaint(400);
await screencap('android-trend.png');

await click(cdp, '.tab[data-tab="history"]');
await waitFor(cdp, () => document.querySelector('#screen-history').classList.contains('is-active'));
check((await evaluate(cdp, () => document.querySelectorAll('.cal-day.has-record').length)) > 0, 'Android calendar marks recorded days');
check((await evaluate(cdp, () => !!document.querySelector('.cal-day.is-today') && !document.querySelector('.cal-day.is-today').classList.contains('has-record'))), 'Android calendar outlines today and shows no record yet');
check(await evaluate(cdp, () => /^\d{2}:\d{2} · (晨起|日间|睡前)$/.test(document.querySelector('.record-row .record-slot').textContent.trim())), 'Android history rows show exact time and derived period');
check(await evaluate(cdp, () => document.querySelectorAll('.record-row .record-fat').length > 0), 'Android history rows show recorded body fat');
await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
await waitPaint(600);
await screencap('android-history.png');

await click(cdp, '.tab[data-tab="profile"]');
await waitFor(cdp, () => document.querySelector('#screen-profile').classList.contains('is-active'));
check((await getText(cdp, '.profile-chip')) === '演示数据', 'Android profile reports demo data');
check((await getText(cdp, '.privacy-card')).includes('不申请联网权限'), 'Android privacy note mentions no network permission');
check((await evaluate(cdp, () => document.querySelectorAll('.theme-option').length)) === 4, 'Android Profile offers four color themes');
check((await getText(cdp, '#currentThemeName')) === '奶油青柠' && await evaluate(cdp, () => document.querySelector('.theme-option.is-active')?.getAttribute('data-theme-id') === 'cream'), 'Android starts with the cream theme active');
await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
await waitPaint(600);
await screencap('android-profile.png');

/* Palette switch in the real Android WebView, including theme persistence across restart. */
await click(cdp, '.theme-option[data-theme-id="sea"]');
await sleep(550);
st = await state(cdp);
check(st.appearance.themeId === 'sea' && await evaluate(cdp, () => document.documentElement.dataset.theme === 'sea'), 'Android theme switch to 海盐蓝 is applied and persisted');
check((await getText(cdp, '#currentThemeName')) === '海盐蓝', 'Android theme label updates to 海盐蓝');
check(await evaluate(cdp, () => getComputedStyle(document.querySelector('#screen-trend .chart-line')).stroke === 'rgb(18, 62, 74)'), 'Android chart line follows the selected sea palette');
await waitToastGone(cdp);
await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
await waitPaint(500);
await screencap('android-theme-sea.png');
info('screenshot', 'android-theme-sea.png');
await click(cdp, '.theme-option[data-theme-id="cream"]');
await sleep(350);
check((await state(cdp)).appearance.themeId === 'cream' && await evaluate(cdp, () => document.documentElement.dataset.theme === 'cream'), 'Android can return to the default cream theme');
await waitToastGone(cdp);

/* Record through the sheet (DOM-driven with userGesture; layout/interaction handlers are shared with the browser build). */
await click(cdp, '.tab[data-tab="today"]');
await waitFor(cdp, () => document.querySelector('#screen-today').classList.contains('is-active'));
await click(cdp, '.hero-cta');
await waitFor(cdp, () => document.querySelector('#recordSheet').classList.contains('is-open'));
await waitPaint(650);
check((await evaluate(cdp, () => document.querySelector('#weightInput').value)) === '62.40', 'Android record sheet prefills 62.40 kg');
check(await evaluate(cdp, () => /^([01]\d|2[0-3]):[0-5]\d$/.test(document.querySelector('#timeInput').value)), 'Android record sheet offers a minute-precision time input');
check((await evaluate(cdp, () => document.querySelector('#bodyFatInput').value)) === '', 'Android record sheet leaves optional body fat blank for a new record');
await screencap('android-record-sheet.png');
await setInput(cdp, '#weightInput', '62.1');
await setInput(cdp, '#bodyFatInput', '26.4');
await setInput(cdp, '#timeInput', '07:35');
check((await getText(cdp, '#timePeriodLabel')) === '晨起', 'Android exact time 07:35 derives 晨起');
await click(cdp, '.tag-chip[data-tag="空腹"]');
await evaluate(cdp, () => document.querySelector('#recordForm').requestSubmit());
await waitFor(cdp, () => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.date === window.Kilo.todayKey() && r.weight === 62.1 && r.bodyFat === 26.4 && r.time === '07:35'));
const saved = (await state(cdp)).records.find((r) => r.date === today);
check(saved && saved.bodyFat === 26.4 && saved.slot === 'morning', 'Android record stores body fat 26.4% and derives 晨起');
check((await getText(cdp, '.hero-status')) === '今天已记录 · 07:35', 'Android UI updates to 今天已记录 with the exact time');
check((await getText(cdp, '.toast-text')).includes('已记下 62.1 kg'), 'Android toast confirms the saved weight');
check((await getText(cdp, '.body-cell:nth-child(4)')).includes('26.4'), 'Android Today body snapshot updates to recorded body fat');
await waitPaint(350);
await screencap('android-today-logged.png', ART);

/* Real Android hardware back should close the sheet through MainActivity.onBackPressed. */
await click(cdp, '.hero-cta');
await waitFor(cdp, () => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(250);
run(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
await sleep(700);
check((await evaluate(cdp, () => window.Kilo.ui.recordOpen === false)), 'Android hardware Back closes the open record sheet');
check((await evaluate(cdp, () => window.Kilo.ui.activeTab === 'today')), 'Back on a closed sheet keeps the user on Today');
info('focus after back', tryRun(['shell', 'dumpsys', 'window']).split('\n').filter((l) => l.includes('mCurrentFocus')).slice(0, 1).join(' ').trim());

/* Native export bridge -> MediaStore Downloads. */
const exportPath = await evaluate(cdp, () => {
  const K = window.Kilo;
  return window.KiloNative.exportBackup('KiloDiary-android-test.json', JSON.stringify(K.buildBackup(), null, 2));
});
info('native export returned', exportPath);
check(typeof exportPath === 'string' && exportPath.startsWith('下载/KiloDiary/') && exportPath.endsWith('.json'), 'native export bridge reports a saved path');
const exportFile = exportPath.split('/').pop();
const downloadList = tryRun(['shell', 'ls', '-1', '/sdcard/Download/KiloDiary/']).split(/\r?\n/);
info('device downloads', downloadList.filter((name) => name.startsWith('KiloDiary-android-test')).join(', '));
check(downloadList.includes(exportFile), 'exported backup appears at the returned Downloads path');
const exportedText = run(['exec-out', 'cat', '/sdcard/Download/KiloDiary/' + exportFile]);
const exported = JSON.parse(exportedText);
check(exported.app === 'KiloDiary' && exported.schema === 2 && exported.records.length === 38, 'native-exported schema 2 JSON includes the new Today record');
const exportedToday = exported.records.find((r) => r.date === today);
check(exportedToday && exportedToday.weight === 62.1 && exportedToday.bodyFat === 26.4 && exportedToday.time === '07:35' && exportedToday.bmi === 22.8, 'native export includes weight, body fat, exact time and computed BMI 22.8');
check(exported.profile.height === 165 && exported.appearance && exported.appearance.themeId === 'cream', 'native export includes height and the active theme');
check(exported.records.every((r) => typeof r.bodyFat === 'number' && typeof r.bmi === 'number' && /^\d{2}:\d{2}$/.test(r.time)), 'native export rows all carry body fat, BMI and time');
await fs.writeFile(path.join(ART, 'android-export-backup.json'), exportedText);

/* Native file chooser integration: import button should open a system picker, Back should dismiss it. */
await click(cdp, '.tab[data-tab="profile"]');
await waitFor(cdp, () => document.querySelector('#screen-profile').classList.contains('is-active'));
await sleep(250);
await evaluate(cdp, () => { document.querySelector('[data-action="import-backup"]').click(); return true; });
await sleep(1600);
const focusPicker = tryRun(['shell', 'dumpsys', 'window']).split('\n').filter((l) => l.includes('mCurrentFocus')).slice(0, 1).join(' ').trim();
info('focus after import tap', focusPicker);
const pickerOpened = !focusPicker.includes(PACKAGE + '/');
check(pickerOpened, 'import opens the Android system file picker');
if (pickerOpened) {
  run(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
  await sleep(750);
  const focusAfterPicker = tryRun(['shell', 'dumpsys', 'window']).split('\n').filter((l) => l.includes('mCurrentFocus')).slice(0, 1).join(' ').trim();
  info('focus after picker back', focusAfterPicker);
  check(focusAfterPicker.includes(PACKAGE + '/'), 'Back from system picker returns to KiloDiary');
}

await click(cdp, '.theme-option[data-theme-id="sea"]');
await sleep(450);
check((await state(cdp)).appearance.themeId === 'sea', 'sea theme is selected before the Android process restart');
// Give WebView storage a beat to flush the newest preference before a hard process stop.
await sleep(1800);

/* Persistence across a full process restart. */
cdp.close();
run(['shell', 'am', 'force-stop', PACKAGE]);
await sleep(500);
run(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
await sleep(5200);
pid = getPid();
forward(pid);
cdp = await connectWebView();
const persisted = await state(cdp);
const stillToday = persisted.records.find((r) => r.date === today);
check(persisted.records.length === 38 && stillToday && stillToday.weight === 62.1, 'record survives a full app process restart in local storage');
check(stillToday.bodyFat === 26.4 && stillToday.time === '07:35' && stillToday.slot === 'morning', 'body fat 26.4% and exact time 07:35 survive the process restart');
check(persisted.appearance.themeId === 'sea' && await evaluate(cdp, () => document.documentElement.dataset.theme === 'sea'), 'selected sea theme survives the Android process restart');
check((await getText(cdp, '.hero-number')) === '62.10' && (await getText(cdp, '.hero-status')) === '今天已记录 · 07:35', 'restarted app restores logged Today state and time');
await screencap('android-restarted-persisted.png', ART);

/* Canonical state for final verification screenshots was already captured above before interactions. */
await freshSeed(cdp);
await waitPaint(500);
check((await state(cdp)).records.length === 37 && (await state(cdp)).appearance.themeId === 'cream', 'demo state and default theme restored after Android tests');
check(cdp.exceptions.length === 0, 'no uncaught JavaScript exceptions in Android WebView');
await evaluate(cdp, () => { window.scrollTo(0, 0); return true; });
await waitPaint(500);
cdp.close();
console.log('');
info('android checks passed', passed);
if (failures.length) { console.log('FAILURES ' + JSON.stringify(failures)); process.exitCode = 1; } else { console.log('ANDROID_E2E_OK ' + passed + ' checks passed'); }
