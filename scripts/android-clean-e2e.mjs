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
const APK = path.resolve('dist/KiloDiary-clean.apk');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function run(args, opts = {}) {
  if (opts.buffer) return execFileSync(ADB, args, { maxBuffer: 40 * 1024 * 1024 });
  return execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }).trim();
}
function tryRun(args) { try { return run(args); } catch (error) { return (error.stdout || '') + (error.stderr || ''); } }
function getPid() { return run(['shell', 'pidof', PACKAGE]).split(/\s+/)[0]; }
function forward(pid) { run(['forward', 'tcp:' + CDP_PORT, 'localabstract:webview_devtools_remote_' + pid]); }
function screencap(filename, folder = DOCS) {
  const buf = run(['exec-out', 'screencap', '-p'], { buffer: true });
  return fs.writeFile(path.join(folder, filename), buf).then(() => filename);
}

let passed = 0;
const failures = [];
function check(cond, msg) { if (cond) { passed++; console.log('PASS ' + msg); } else { failures.push(msg); console.log('FAIL ' + msg); throw new Error('Assertion failed: ' + msg); } }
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
  while (Date.now() - start < timeout) { try { if (await evaluate(cdp, fn, ...args)) return; } catch (e) { lastError = e.message; } await sleep(180); }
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
  await sleep(500);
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

await fs.mkdir(DOCS, { recursive: true });
await fs.mkdir(ART, { recursive: true });
info('installing', APK);
const installOutput = run(['install', '-r', APK]);
check(/Success/.test(installOutput), 'clean APK installs over the existing app (same package, debug signature)');
run(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
run(['shell', 'wm', 'dismiss-keyguard']);
run(['shell', 'am', 'force-stop', PACKAGE]);
await sleep(600);
info('launch', run(['shell', 'am', 'start', '-W', '-n', ACTIVITY]));
await sleep(4500);
let pid = getPid();
check(!!pid, 'clean KiloDiary process is running on the emulator');
forward(pid);
let cdp = await connectWebView();
await waitFor(cdp, () => document.querySelector('#profileSheet').classList.contains('is-open'));
await sleep(450);

/* ---------- Installing clean over demo must discard untouched sample data ---------- */
let st = await state(cdp);
check(await evaluate(cdp, () => window.Kilo.IS_CLEAN === true && window.Kilo.BUILD.variant === 'clean'), 'Android WebView is running the clean build flag');
check(st.records.length === 0 && st.sample === false && st.setupDone === false, 'clean APK over pristine demo storage starts with zero records and pending setup');
check(st.appearance.themeId === 'cream', 'clean Android start keeps the default cream theme');
check((await getText(cdp, '.hero-goal')) === '尚未设置目标' && (await getText(cdp, '.hero-cta')).includes('设置身高与目标'), 'clean Android empty hero hides demo defaults and asks for the real profile');
check((await getText(cdp, '#profileSheetTitle')) === '先设置你的起点' && (await getText(cdp, '#profileSubmitBtn')) === '开始使用', 'Android setup sheet uses first-run wording');
check((await evaluate(cdp, () => document.querySelector('#goalInput').value + '|' + document.querySelector('#heightInput').value)) === '|', 'Android setup inputs start empty');
await screencap('android-clean-first-run.png');
info('screenshot', 'android-clean-first-run.png');

await click(cdp, '#profileSheet .sheet-close');
await sleep(260);
check((await state(cdp)).setupDone === false, 'dismissing Android setup leaves the profile unset');
await click(cdp, '.hero-cta');
await waitFor(cdp, () => window.Kilo.ui.profileOpen === true);
check((await state(cdp)).records.length === 0 && await evaluate(cdp, () => window.Kilo.ui.recordOpen === false), 'Android record CTA redirects to setup before a real profile exists');
await setInput(cdp, '#goalInput', '60.5');
await setInput(cdp, '#heightInput', '168');
await evaluate(cdp, () => document.querySelector('#profileForm').requestSubmit());
await waitFor(cdp, () => window.Kilo.state.setupDone === true && window.Kilo.ui.profileOpen === false);
await sleep(260);
check((await getText(cdp, '.hero-goal')) === '目标 60.5 kg' && (await getText(cdp, '.hero-cta')).includes('记录第一笔体重'), 'Android Today shows the real 60.5 kg goal and record CTA');
check((await state(cdp)).records.length === 0, 'Android setup adds no sample records');

/* ---------- First real record on the clean Android build ---------- */
await click(cdp, '.hero-cta');
await waitFor(cdp, () => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(260);
check((await evaluate(cdp, () => document.querySelector('#weightInput').value)) === '', 'Android clean record sheet has no prefilled fake weight');
check((await evaluate(cdp, () => document.querySelector('#bodyFatInput').value)) === '', 'Android clean record sheet leaves optional body fat blank');
await setInput(cdp, '#weightInput', '68.4');
await setInput(cdp, '#bodyFatInput', '24.6');
await setInput(cdp, '#timeInput', '08:15');
check((await getText(cdp, '#timePeriodLabel')) === '晨起', 'Android clean record 08:15 derives 晨起');
await evaluate(cdp, () => document.querySelector('#recordForm').requestSubmit());
await waitFor(cdp, () => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.weight === 68.4));
await sleep(320);
st = await state(cdp);
const rec = st.records[0];
check(st.records.length === 1 && rec.weight === 68.4 && rec.bodyFat === 24.6 && rec.time === '08:15' && rec.slot === 'morning', 'Android clean first record stores weight, body fat 24.6% and exact time');
check((await getText(cdp, '.hero-number')) === '68.4' && (await getText(cdp, '.hero-status')).includes('今天已记录 · 08:15'), 'Android Today shows the real first weight with its time');
check((await getText(cdp, '.body-cell:nth-child(1)')).includes('168') && (await getText(cdp, '.body-cell:nth-child(3)')).includes('24.2') && (await getText(cdp, '.body-cell:nth-child(4)')).includes('24.6'), 'Android body snapshot uses 168 cm, BMI 24.2 and body fat 24.6%');
await screencap('android-clean-first-record.png', ART);

await click(cdp, '.tab[data-tab="profile"]');
await waitFor(cdp, () => document.querySelector('#screen-profile').classList.contains('is-active'));
await sleep(300);
check((await evaluate(cdp, () => document.querySelectorAll('[data-action="reset-demo"]').length)) === 0, 'Android clean Profile has no 恢复演示数据 action');
check(!(await getText(cdp, '#screen-profile')).includes('恢复演示数据'), 'Android clean Profile never mentions demo restore');
check((await getText(cdp, '.profile-chip')) === '本地数据' && (await getText(cdp, '.profile-copy h2')) === '我的本地档案', 'Android clean Profile presents itself as local data');
check((await getText(cdp, '.goal-grid')).includes('60.5') && (await getText(cdp, '.goal-grid')).includes('168'), 'Android clean Profile shows the real goal and height');

/* ---------- Persistence across restart ---------- */
cdp.close();
run(['shell', 'am', 'force-stop', PACKAGE]);
await sleep(700);
await sleep(1800);
run(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
await sleep(5200);
pid = getPid();
forward(pid);
cdp = await connectWebView();
st = await state(cdp);
const again = st.records[0];
check(st.records.length === 1 && again && again.weight === 68.4 && again.bodyFat === 24.6 && again.time === '08:15', 'Android clean record, body fat and time survive a process restart');
check(st.setupDone === true && st.profile.goal === 60.5 && st.profile.height === 168, 'Android clean setup persists across process restart');
check(!(await evaluate(cdp, () => window.Kilo.ui.profileOpen)) && (await getText(cdp, '.hero-number')) === '68.4', 'restarted clean app opens directly on the real Today record, not setup');
check(cdp.exceptions.length === 0, 'no uncaught JavaScript exceptions in the clean Android WebView');
cdp.close();
console.log('');
info('android clean checks passed', passed);
if (failures.length) { console.log('FAILURES ' + JSON.stringify(failures)); process.exitCode = 1; }
else console.log('ANDROID_CLEAN_E2E_OK ' + passed + ' checks passed');
