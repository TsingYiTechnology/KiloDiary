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

/* ---------- Formatting contract ---------- */
await reloadFresh(); await sleep(350);
const fmt = await ev(() => {
  var K = window.Kilo;
  return {
    w1: K.formatWeight(62.1), w2: K.formatWeight(62.1234), w3: K.formatWeight(62.129),
    r: K.round4(62.12345), neg: K.round4(-0.2766), input: K.formatWeightInput(62.1234), trim: K.formatWeightInput(62.3),
    fat: K.formatPercent(26.66), wStep: document.querySelector('#weightInput').getAttribute('step'), gStep: document.querySelector('#goalInput').getAttribute('step')
  };
});
check(fmt.w1 === '62.10' && fmt.w2 === '62.12' && fmt.w3 === '62.13', 'formatWeight always displays exactly two decimal places: ' + JSON.stringify(fmt));
check(fmt.r === 62.1235 && fmt.neg === -0.2766 && fmt.fat === '26.7', 'round4 rounds weights to four decimals and body fat stays one decimal');
check(fmt.input === '62.1234' && fmt.trim === '62.30' && fmt.wStep === '0.0001' && fmt.gStep === '0.0001', 'weight input keeps up to four stored decimals and both weight fields accept 0.0001 steps');
const norm = await ev(() => {
  var K = window.Kilo, d = K.todayKey();
  return { rec: K.normalizeRecord({ date: d, weight: 62.12345, bodyFat: 26.2, time: '07:35', slot: 'morning', tags: [], note: '' }).weight, goal: K.normalizeProfile({ goal: 58.98765, height: 165 }).goal };
});
check(norm.rec === 62.1235 && norm.goal === 58.9877, 'normalization stores record weight and target weight rounded to four decimals');

/* ---------- Enter and persist a four-decimal weight through the UI ---------- */
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(250);
check((await ev(() => document.querySelector('#weightInput').value)) === '62.40', 'existing one-decimal weight still pre-fills as an editable two-decimal input without losing its value');
await setInput('#weightInput', '62.1234');
await setInput('#timeInput', '07:35');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.weight === 62.1234)); await sleep(420);
let st = await getState(); const todayStr = await ev(() => window.Kilo.todayKey()); let todayRec = st.records.find((r) => r.date === todayStr);
check(todayRec.weight === 62.1234, 'UI saves the entered 62.1234 kg exactly at four-decimal storage precision');
let raw = await ev(() => JSON.parse(localStorage.getItem(window.Kilo.STORE_KEY)));
let rawToday = raw.r.find((row) => row[1] === todayRec.date);
check(rawToday[2] === 62.1234, 'compact localStorage stores the four-decimal number (not a two-decimal display string)');
check((await text('.hero-number')) === '62.12' && (await text('.hero-goal')).includes('目标 58.00 kg'), 'Today hero displays the new weight and goal with two decimals');
check((await text('#bodyCard')).includes('62.12'), 'body snapshot also uses the two-decimal display for weight');
check((await text('.hero-delta strong')).includes('−0.28 kg'), 'latest change is calculated from 4-decimal values (62.1234 − 62.4 = −0.2766) and displayed as −0.28 kg');
const sm = await ev(() => { var s = window.Kilo.summary(); return { latestChange: s.latestChange, totalChange: s.totalChange, remaining: s.remaining, toward: s.toward }; });
check(sm.latestChange === -0.2766 && sm.totalChange === -3.2766, 'summary keeps four-decimal intermediate differences: ' + JSON.stringify(sm));
check((await text('.record-row .record-weight')).includes('62.12'), 'record list displays weight with two decimals');
await click('.tab[data-tab="history"]'); await sleep(360);
check((await text('.cal-day.is-today .cal-weight')) === '62.12', 'history calendar cell displays the two-decimal weight');
check((await text('.record-row[data-record-id="' + todayRec.id + '"] .record-weight')).includes('62.12'), 'history list displays the two-decimal weight');
await click('.tab[data-tab="trend"]'); await sleep(500);
await ev((id) => { var K = window.Kilo; K.updateTrendSelection(id, K.chartModel('30d')); return true; }, todayRec.id); await sleep(180);
check((await text('#trendTipWeight')) === '62.12', 'trend tooltip displays the two-decimal weight');
check((await text('.stat-triple')).includes('62.12') && (await count('.journey-cell')) === 0, 'trend stats show two decimals and the removed START NOW card is absent');

/* ---------- Reload round-trip, editing, and 4-decimal goal ---------- */
await reloadKeep(); await sleep(350);
st = await getState(); todayRec = st.records.find((r) => r.date === todayStr);
check(todayRec.weight === 62.1234 && (await text('.hero-number')) === '62.12', 'four-decimal weight survives a reload while display stays two decimals');
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(240);
check((await ev(() => document.querySelector('#weightInput').value)) === '62.1234', 'edit form restores all four stored decimals rather than the two-decimal display string');
await click('[data-action="weight-down"]'); await sleep(80);
check((await ev(() => document.querySelector('#weightInput').value)) === '62.0234', 'weight step arithmetic preserves four decimal places (62.1234 − 0.1 = 62.0234)');
await click('[data-action="weight-up"]'); await sleep(80);
await ev(() => window.Kilo.closeRecordSheet(false)); await sleep(180);
await click('.tab[data-tab="profile"]'); await sleep(350);
await click('[data-action="edit-profile"]'); await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open')); await sleep(200);
check((await ev(() => document.querySelector('#goalInput').value)) === '58.00', 'goal input shows the old one-decimal value in editable two-decimal form');
await setInput('#goalInput', '58.9876');
await ev(() => document.querySelector('#profileForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.profileOpen && window.Kilo.state.profile.goal === 58.9876); await sleep(260);
check((await text('.goal-grid')).includes('58.99'), 'goal card displays the four-decimal target weight rounded to two decimals');
await click('[data-action="edit-profile"]'); await sleep(220);
check((await ev(() => document.querySelector('#goalInput').value)) === '58.9876', 'reopened goal input keeps the four-decimal stored target');
await ev(() => window.Kilo.closeProfileSheet(false)); await sleep(180);
const backupPrecision = await ev(() => {
  var K = window.Kilo, b = K.buildBackup(), v = K.validateBackup(JSON.stringify(b));
  var t = b.records.find((r) => r.weight === 62.1234) || null;
  var vv = v.data && v.data.records.find((r) => r.weight === 62.1234) || null;
  return { exportWeight: t && t.weight, validWeight: vv && vv.weight, goal: b.profile.goal, validGoal: v.data && v.data.profile.goal };
});
check(backupPrecision.exportWeight === 62.1234 && backupPrecision.validWeight === 62.1234 && backupPrecision.goal === 58.9876 && backupPrecision.validGoal === 58.9876, 'backup export and validation preserve four-decimal record and goal weights');
await reloadFresh();
console.log('');
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
check(errors.length === 0, 'no uncaught page exceptions or console errors in the precision flow');
console.log('PRECISION_E2E_OK ' + passed + ' checks passed');
cdp.close();
