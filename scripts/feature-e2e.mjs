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
async function setSelect(selector, value) { await ev((sel, val) => { const el = document.querySelector(sel); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); }, selector, value); await sleep(120); }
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

/* ---------- Fresh state + compact storage ---------- */
await reloadFresh();
let state = await getState();
let raw = await ev(() => localStorage.getItem(window.Kilo.STORE_KEY));
let packed = JSON.parse(raw);
check(packed.v === 2 && Array.isArray(packed.r) && packed.r.length === 37 && packed.r[0].length >= 6, 'localStorage now stores 37 records in the compact v2 array format');
check(Object.keys(packed).sort().join(',') === 'd,l,p,r,s,t,v', 'compact envelope uses short keys (v,r,p,t,s,d,l)');
check(raw.length < 2500, '37 demo records now serialize below 2500 chars (was 4689): ' + raw.length);
check((await ev(() => new TextEncoder().encode(localStorage.getItem(window.Kilo.STORE_KEY)).length)) < 2500, 'compact UTF-8 byte count is also below 2500 (was 4937)');
info('compact chars/bytes', raw.length + '/' + (await ev(() => new TextEncoder().encode(localStorage.getItem(window.Kilo.STORE_KEY)).length)));
check(state.records.length === 37 && state.records[0].id === 'seed-01' && state.records[0].tags[0] === '空腹' && state.records[0].note === '开始记录的第一天，慢慢来。', 'compact round-trip preserves ids, dates, tags, body fat and seeded notes');
check(state.appearance.themeId === 'cream' && state.language === 'zh' && state.sample === true && state.setupDone === true, 'compact round-trip preserves theme, language and flags');
check(await ev(() => window.Kilo.encodeStoredState(window.Kilo.state) === localStorage.getItem(window.Kilo.STORE_KEY)), 'encoded state is stable after reload');

const normalizeTimes = await ev(() => {
  var K = window.Kilo, date = K.todayKey();
  var legacy = K.normalizeRecord({ date: date, weight: 60, slot: 'evening', tags: [], note: '' });
  var unknown = K.normalizeRecord({ date: date, weight: 60, time: null, slot: null, tags: [], note: '' });
  return { legacyTime: legacy.time, legacySlot: legacy.slot, unknownTime: unknown.time, unknownSlot: unknown.slot };
});
check(normalizeTimes.legacyTime === '21:30' && normalizeTimes.unknownTime === null && normalizeTimes.unknownSlot === null, 'legacy records without time still fall back, but explicit null time stays unknown');

const legacyState = await ev(() => JSON.stringify(window.Kilo.state));
const legacyLoaded = cdp.once('Page.loadEventFired');
await ev((text) => { localStorage.setItem(window.Kilo.STORE_KEY, text); location.reload(); return true; }, legacyState);
await legacyLoaded; await waitBoot();
raw = await ev(() => localStorage.getItem(window.Kilo.STORE_KEY));
packed = JSON.parse(raw);
state = await getState();
check(packed.v === 2 && raw.length < 2500 && state.records.length === 37, 'old full state JSON is migrated to compact storage on first load');
check(state.records[0].id === 'seed-01' && state.records[0].note === '开始记录的第一天，慢慢来。', 'legacy migration does not lose records');

/* ---------- Per-page text motion ---------- */
const motionToday = await ev(() => ({
  overline: getComputedStyle(document.querySelector('#screen-today .intro .overline')).animationName,
  title: getComputedStyle(document.querySelector('#screen-today #todayTitle')).animationName,
  number: getComputedStyle(document.querySelector('#screen-today .hero-number')).animationName,
  kd: document.getAnimations().filter((a) => a.animationName && a.animationName.indexOf('kd') === 0).length
}));
check(motionToday.overline.includes('kdOverlineIn') && motionToday.title.includes('kdHeadingIn') && motionToday.number.includes('kdNumberIn') && motionToday.kd > 0, 'Today has active staggered text motion: ' + JSON.stringify(motionToday));
const motionChecks = [
  ['trend', '#screen-trend #trendTitle', 'kdHeadingIn', '#screen-trend .lede', 'kdLedeIn', '#screen-trend .pace-title h2', 'kdSectionIn'],
  ['history', '#screen-history #historyTitle', 'kdHeadingIn', '#screen-history .lede', 'kdLedeIn', '#screen-history .cal-title h2', 'kdCalTitleIn'],
  ['profile', '#screen-profile #profileTitle', 'kdHeadingIn', '#screen-profile .lede', 'kdLedeIn', '#screen-profile .profile-copy h2', 'kdCalTitleIn']
];
for (const [tab, hsel, hname, lsel, lname, ssel, sname] of motionChecks) {
  await click('.tab[data-tab="' + tab + '"]'); await sleep(110);
  const m = await ev((hsel, lsel, ssel) => ({
    title: getComputedStyle(document.querySelector(hsel)).animationName,
    lede: getComputedStyle(document.querySelector(lsel)).animationName,
    extra: getComputedStyle(document.querySelector(ssel)).animationName,
    kd: document.getAnimations().filter((a) => a.animationName && a.animationName.indexOf('kd') === 0).length
  }), hsel, lsel, ssel);
  check(m.title.includes(hname) && m.lede.includes(lname) && m.extra.includes(sname) && m.kd > 0, tab + ' page has active text motion: ' + JSON.stringify(m));
}
await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await click('.tab[data-tab="today"]'); await sleep(120);
const reducedMotion = await ev(() => ({
  title: getComputedStyle(document.querySelector('#todayTitle')).animationName,
  overline: getComputedStyle(document.querySelector('#screen-today .intro .overline')).animationName,
  kd: document.getAnimations().filter((a) => a.animationName && a.animationName.indexOf('kd') === 0).length
}));
check(reducedMotion.title === 'none' && reducedMotion.overline === 'none' && reducedMotion.kd === 0, 'prefers-reduced-motion disables the new text animations');
await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await sleep(100);
check((await ev(() => getComputedStyle(document.querySelector('#todayTitle')).animationName)).includes('kdHeadingIn'), 'text motion returns when reduced-motion preference is removed');
await sleep(450);

/* ---------- Custom year / month / day picker ---------- */
const today = await ev(() => window.Kilo.todayKey());
const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1, day = Number(today.slice(8, 10));
const prevM = m === 0 ? 11 : m - 1;
check(await ev(() => document.querySelector('#dateInput').type === 'hidden'), 'record date is now backed by a hidden ISO value consumed by the existing save logic');
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(260);
check((await text('#dateTriggerMain')) === await ev((d) => window.Kilo.formatDateLong(d), today), 'date trigger shows the full localized date with year');
check((await text('#dateTriggerSub')) === await ev((d) => window.Kilo.weekdayFull(window.Kilo.parseYmd(d).getDay()), today), 'date trigger shows the localized weekday');
check((await ev(() => document.querySelector('#datePicker').hidden)) === true, 'date picker starts closed');
await click('#dateTrigger'); await sleep(220);
check((await ev(() => document.querySelector('#datePicker').hidden)) === false && (await ev(() => document.querySelector('#dateTrigger').getAttribute('aria-expanded'))) === 'true', 'date trigger opens the custom picker and exposes aria-expanded');
check((await ev(() => window.Kilo.ui.datePickerOpen)) === true, 'date picker state is tracked for keyboard handling');
check((await ev(() => document.querySelector('#datePickerYear').value)) === String(y) && (await ev(() => document.querySelector('#datePickerMonth').value)) === String(m), 'year and month selects start on the record date');
check((await ev(() => document.querySelectorAll('#datePickerMonth option').length)) === 12, 'month select offers all 12 months');
check((await ev(() => document.querySelector('#datePickerMonth').selectedOptions[0].textContent)) === await ev((mi) => window.Kilo.monthName(mi), m), 'month select uses localized month names');
check((await count('#datePickerGrid button.dp-day')) === day, 'day grid enables past/today dates only (future days disabled)');
check((await count('#datePickerGrid .dp-day.is-future')) === (new Date(y, m + 1, 0).getDate() - day), 'future day cells are rendered but disabled as non-buttons');
check(await ev((t) => !!document.querySelector('#datePickerGrid .dp-day.is-selected[data-date="' + t + '"]'), today), 'pick today date is marked as selected');
await click('[data-action="date-picker-prev"]'); await sleep(180);
check((await ev(() => document.querySelector('#datePickerMonth').value)) === String(prevM), 'previous-month arrow updates the selected month');
await click('[data-action="date-picker-next"]'); await sleep(180);
check((await ev(() => document.querySelector('#datePickerMonth').value)) === String(m), 'next-month arrow returns to the current month');
const prevYear = y - 1;
await setSelect('#datePickerYear', String(prevYear));
check((await ev(() => document.querySelector('#datePickerMonth').value)) === String(m), 'changing the year keeps the chosen month');
await setSelect('#datePickerMonth', String(m));
await click('[data-action="date-picker-day"][data-date="' + prevYear + '-' + String(m + 1).padStart(2, '0') + '-15"]'); await sleep(240);
const pickedDate = prevYear + '-' + String(m + 1).padStart(2, '0') + '-15';
check((await ev(() => document.querySelector('#dateInput').value)) === pickedDate, 'clicking a day commits that exact ISO date');
check((await ev(() => window.Kilo.ui.datePickerOpen)) === false && (await ev(() => document.querySelector('#datePicker').hidden)) === true, 'picking a day closes the picker');
check((await text('#dateTriggerMain')) === await ev((d) => window.Kilo.formatDateLong(d), pickedDate), 'date trigger updates to the picked date including year');
check((await ev(() => document.activeElement && document.activeElement.id)) === 'dateTrigger', 'focus returns to the date trigger after picking');
check((await text('#recordSheetTitle')).startsWith('补记') === true, 'record title becomes a backfill title after picking a past year date');
await click('#dateTrigger'); await sleep(200);
check((await ev(() => document.querySelector('#datePickerYear').value)) === String(prevYear), 'reopening picker restores the picked year');
await ev(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; }); await sleep(180);
check((await ev(() => document.querySelector('#datePicker').hidden)) === true && (await ev(() => window.Kilo.ui.recordOpen)) === true, 'Escape closes only the date picker, not the record sheet');
await click('#dateTrigger'); await sleep(180);
await click('[data-action="date-picker-today"]'); await sleep(240);
check((await ev(() => document.querySelector('#dateInput').value)) === today && (await ev(() => window.Kilo.ui.datePickerOpen)) === false, 'Back to today selects today and closes the picker');
await scrollToSelector('#dateTrigger', -80);
await screenshot('11-date-picker.png');

/* ---------- Optional time: save a record with only a date ---------- */
await click('#dateTrigger'); await sleep(240); await scrollToSelector('#dateTrigger', -80);
await screenshot('12-date-picker-open.png');
await click('[data-action="close-date-picker"]'); await sleep(180);
check((await ev(() => document.querySelector('#timeUnknownToggle').getAttribute('aria-pressed'))) === 'false' && (await ev(() => document.querySelector('#timeInput').disabled)) === false, 'new record still starts with an enabled exact time by default');
await click('#timeUnknownToggle'); await sleep(150);
check((await ev(() => document.querySelector('#timeUnknownToggle').getAttribute('aria-pressed'))) === 'true' && (await ev(() => document.querySelector('#timeInput').disabled)) === true && (await ev(() => document.querySelector('#timeInput').value)) === '', 'Time unknown disables the share of minute input and stores an explicit empty choice');
check((await text('#timePeriodLabel')) === '时间未记' && (await ev(() => document.querySelector('#timePeriodBadge').classList.contains('is-unknown'))), 'period badge is replaced by 时间未记 instead of deriving a fake period');
check((await ev(() => document.querySelector('#timeUnknownHint').hidden)) === false, 'an explanatory hint explains that only the date is saved');
await click('#timeUnknownToggle'); await sleep(150);
check((await ev(() => document.querySelector('#timeUnknownToggle').getAttribute('aria-pressed'))) === 'false' && await ev(() => window.Kilo.isValidTime(document.querySelector('#timeInput').value)), 'turning Time unknown off restores a usable time');
await click('#timeUnknownToggle'); await sleep(150);
await setInput('#weightInput', '62.3'); await setInput('#bodyFatInput', '26.1');
await scrollToSelector('#timeUnknownToggle', -250);
await screenshot('13-time-unknown.png');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.recordOpen && window.Kilo.state.records.length === 38); await sleep(380);
state = await getState();
const todayRec = state.records.find((r) => r.date === today);
check(todayRec && todayRec.weight === 62.3 && todayRec.bodyFat === 26.1 && todayRec.time === null && todayRec.slot === null, 'saved record keeps date/weight/body fat and stores null time and slot');
(raw = await ev(() => localStorage.getItem(window.Kilo.STORE_KEY)));
packed = JSON.parse(raw);
const compactToday = packed.r.find((row) => row[1] === today);
check(compactToday && compactToday[4] === '' && raw.length < 2600, 'compact storage marks the missing time as an empty slot without storing a fake time or slot');
check((await text('.hero-status')).includes('今天已记录 · 时间未记'), 'Today hero reports a recorded day with no precise time');
check((await text('.record-row .record-slot')) === '时间未记' && (await ev(() => document.querySelector('.record-row .record-slot').classList.contains('is-unknown'))), 'record row uses 时间未记 instead of a fabricated time');
check((await ev(() => document.querySelector('.record-row .record-slot').getAttribute('aria-label'))) !== null || (await ev(() => document.querySelector('.record-row').getAttribute('aria-label'))).includes('时间未记'), 'record row accessible name mentions the missing time');
await scrollToSelector('.hero-status', -120);
await screenshot('14-today-unknown-time.png');

/* ---------- History / Trend / backup / reload persistence ---------- */
await click('.tab[data-tab="history"]'); await sleep(350);
check(await ev((id) => !!document.querySelector('.record-row[data-record-id="' + id + '"] .record-slot.is-unknown'), todayRec.id), 'History lists the record with an unknown time marker');
check((await text('.record-row[data-record-id="' + todayRec.id + '"] .record-slot')) === '时间未记', 'History row shows 时间未记');
await click('.tab[data-tab="trend"]'); await sleep(500);
await ev((id) => { var K = window.Kilo; K.updateTrendSelection(id, K.chartModel('30d')); return true; }, todayRec.id); await sleep(180);
check((await text('#trendTipMeta')) === await ev((d) => { var K = window.Kilo; return K.formatCn(d, false) + ' · ' + K.t('时间未记'); }, today), 'Trend tooltip says Time not recorded instead of a fake time');
check((await ev(() => document.querySelector('#trendChartWrap').getAttribute('aria-label'))).includes('时间未记'), 'Trend chart accessible name mentions the unknown time');
const backupCheck = await ev((today) => { var K = window.Kilo; var b = K.buildBackup(); var rec = b.records.find((r) => r.date === today); var valid = K.validateBackup(JSON.stringify(b)); var vr = valid.data && valid.data.records.find((r) => r.date === today); return { rec: rec ? { time: rec.time, slot: rec.slot } : null, valid: vr ? { time: vr.time, slot: vr.slot } : null }; }, today);
check(backupCheck.rec && backupCheck.rec.time === null && backupCheck.rec.slot === null, 'backup export writes null time/slot for a record without a precise time');
check(backupCheck.valid && backupCheck.valid.time === null && backupCheck.valid.slot === null, 'backup validation round-trips the unknown-time record');

await reloadKeep(); await sleep(300);
state = await getState();
const persisted = state.records.find((r) => r.date === today);
check(persisted && persisted.weight === 62.3 && persisted.time === null && persisted.slot === null, 'unknown time survives a full reload from compact storage');
check((await text('.hero-status')).includes('今天已记录 · 时间未记'), 'reloaded Today still reports 时间未记');

await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(240);
check((await ev(() => document.querySelector('#timeUnknownToggle').getAttribute('aria-pressed'))) === 'true' && (await ev(() => document.querySelector('#timeInput').disabled)) === true && (await ev(() => document.querySelector('#timeInput').value)) === '', 'editing an unknown-time record restores the unknown toggle and leaves the minute input disabled');
check((await text('#timePeriodLabel')) === '时间未记', 'editing unknown-time record restores the 时间未记 badge');
await click('#timeUnknownToggle'); await sleep(120);
check((await ev(() => document.querySelector('#timeInput').disabled)) === false && await ev(() => window.Kilo.isValidTime(document.querySelector('#timeInput').value)), 'turning unknown off while editing offers a real default time again');
await click('#timeUnknownToggle'); await sleep(100);
await ev(() => window.Kilo.closeRecordSheet(false)); await sleep(220);
state = await getState();
check(state.records.find((r) => r.date === today).time === null, 'closing the sheet without saving keeps the unknown time intact');

/* ---------- English date/time surfaces ---------- */
await reloadFresh();
await ev(() => { window.Kilo.state.language = 'en'; window.Kilo.renderAll(); return true; }); await sleep(320);
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(250);
check((await text('#recordSheetTitle')) === 'Log weight' && (await text('.date-trigger-edit')) === 'Change', 'English record sheet labels the new date trigger Change');
check((await text('#dateTriggerMain')) === await ev((d) => window.Kilo.formatDateLong(d), today) && (await text('#dateTriggerSub')) === await ev((d) => window.Kilo.weekdayFull(window.Kilo.parseYmd(d).getDay()), today), 'English date trigger uses Month day, year and full weekday');
check((await text('#timeUnknownToggle')) === 'Time unknown', 'Time unknown toggle is localized');
await click('#dateTrigger'); await sleep(220);
check((await text('#datePickerTitle')) === 'Choose date' && (await ev(() => document.querySelector('#datePickerYear').getAttribute('aria-label'))) === 'Year' && (await ev(() => document.querySelector('#datePickerMonth').getAttribute('aria-label'))) === 'Month', 'English date picker labels/select aria labels are localized');
check((await ev(() => document.querySelector('#datePickerMonth').selectedOptions[0].textContent)) === await ev((mi) => window.Kilo.monthName(mi), m), 'English month select uses English month names');
check((await ev(() => document.querySelector('[data-action="date-picker-prev"]').getAttribute('aria-label'))) === 'Previous month' && (await ev(() => document.querySelector('[data-action="date-picker-next"]').getAttribute('aria-label'))) === 'Next month', 'English month navigation has localized accessible names');
check((await text('[data-action="date-picker-today"]')) === 'Back to today', 'English picker footer uses localized labels');
await checkNoCjk('English record sheet + date picker', '#recordSheet');
await click('#timeUnknownToggle'); await sleep(160);
check((await text('#timePeriodLabel')) === 'Time not recorded' && (await text('#timeUnknownHint')).startsWith('Only the date is saved'), 'English unknown-time badge and hint are localized');
await checkNoCjk('English unknown-time sheet', '#recordSheet');
await reloadFresh();
console.log('');
info('new feature checks passed', passed);
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
if (failures.length) { console.log('FAILURES ' + JSON.stringify(failures)); process.exitCode = 1; }
else { check(errors.length === 0, 'no uncaught page exceptions or console errors across the feature flow'); console.log('FEATURE_E2E_OK ' + passed + ' checks passed'); }
cdp.close();
