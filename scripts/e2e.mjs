import fs from 'node:fs/promises';
import path from 'node:path';

const DEBUG = process.env.CDP_URL || 'http://127.0.0.1:9222';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DOCS = path.resolve('docs/screenshots');
const ART = path.resolve('.work/test-artifacts');
const DL = path.resolve('.work/downloads-' + Date.now());
const MINUS = '\u2212';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CDP {
  constructor(socket) {
    this.socket = socket;
    this.id = 0;
    this.pending = new Map();
    this.waiters = new Map();
    this.listeners = new Map();
    socket.addEventListener('message', (event) => this.onMessage(event));
    socket.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('CDP socket closed'));
    });
  }
  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new CDP(socket);
  }
  onMessage(event) {
    const msg = JSON.parse(event.data);
    if (msg.id) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    const waiters = this.waiters.get(msg.method);
    if (waiters && waiters.length) {
      const waiter = waiters.shift();
      clearTimeout(waiter.timer);
      waiter.resolve(msg.params);
    }
    for (const handler of (this.listeners.get(msg.method) || [])) handler(msg.params);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  once(method, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const list = this.waiters.get(method) || [];
      const entry = {
        resolve,
        timer: setTimeout(() => {
          const current = this.waiters.get(method) || [];
          const at = current.indexOf(entry);
          if (at >= 0) current.splice(at, 1);
          reject(new Error('Timed out waiting for ' + method));
        }, timeout)
      };
      list.push(entry);
      this.waiters.set(method, list);
    });
  }
  on(method, handler) {
    const list = this.listeners.get(method) || [];
    list.push(handler);
    this.listeners.set(method, list);
  }
}

let passed = 0;
const failures = [];
function check(condition, message) {
  if (condition) {
    passed += 1;
    console.log('PASS ' + message);
  } else {
    failures.push(message);
    console.log('FAIL ' + message);
    throw new Error('Assertion failed: ' + message);
  }
}
function info(label, value) {
  console.log('INFO ' + label + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)));
}

await fs.mkdir(DOCS, { recursive: true });
await fs.mkdir(ART, { recursive: true });
await fs.mkdir(DL, { recursive: true });

const targets = await (await fetch(DEBUG + '/json/list')).json();
const page = targets.find((t) => t.type === 'page' && (t.url || '').startsWith('http://127.0.0.1:8765'))
  || targets.find((t) => t.type === 'page' && !(t.url || '').startsWith('edge://'));
if (!page) throw new Error('No app page target at ' + DEBUG);
const cdp = await CDP.connect(page.webSocketDebuggerUrl);
const errors = [];
cdp.on('Runtime.exceptionThrown', (e) => errors.push('EXCEPTION: ' + (e.exceptionDetails.exception?.description || e.exceptionDetails.text)));
cdp.on('Runtime.consoleAPICalled', (e) => { if (e.type === 'error') errors.push('CONSOLE: ' + e.args.map((a) => a.value || a.description || '').join(' ')); });
cdp.on('Log.entryAdded', (e) => {
  if (e.entry.level === 'error' && !/favicon/.test(e.entry.url || '') && !/ERR_ABORTED/.test(e.entry.text || '')) errors.push('LOG: ' + e.entry.text);
});

async function ev(fn, ...args) {
  const expression = '(' + fn.toString() + ')(' + args.map((a) => JSON.stringify(a)).join(',') + ')';
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) {
    const detail = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
    throw new Error('Page evaluation failed: ' + detail);
  }
  return res.result.value;
}
async function waitFor(fn, args = [], timeout = 7000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await ev(fn, ...args)) return;
    await sleep(100);
  }
  throw new Error('Timed out waiting for condition: ' + fn.toString().replace(/\s+/g, ' ').slice(0, 160));
}
async function click(selector) {
  const ok = await ev((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
  check(ok, 'click target exists: ' + selector);
}
async function text(selector) {
  return await ev((sel) => {
    const el = document.querySelector(sel);
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }, selector);
}
async function count(selector) { return await ev((sel) => document.querySelectorAll(sel).length, selector); }
async function getState() { return await ev(() => JSON.parse(JSON.stringify(window.Kilo.state))); }
async function setInput(selector, value) {
  await ev((sel, val) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('input missing: ' + sel);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, selector, value);
}
async function screenshot(filename, folder = DOCS) {
  await sleep(420);
  const res = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const target = path.join(folder, filename);
  await fs.writeFile(target, Buffer.from(res.data, 'base64'));
  const meta = await ev(() => ({ w: window.innerWidth, h: window.innerHeight, y: Math.round(window.scrollY) }));
  info('screenshot ' + filename, meta);
}
async function scrollToSelector(selector, offset = -14) {
  await ev((sel, off) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('missing scroll target ' + sel);
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, off);
  }, selector, offset);
  await sleep(300);
}
async function checkNoOverflow(label) {
  const m = await ev(() => ({
    iw: window.innerWidth,
    sw: document.documentElement.scrollWidth,
    bw: document.body.scrollWidth,
    active: window.Kilo.ui.activeTab,
    sheet: document.querySelector('.sheet.is-open') ? document.querySelector('.sheet.is-open').scrollWidth : null
  }));
  check(m.sw <= m.iw + 1 && m.bw <= m.iw + 1, 'no horizontal overflow on ' + label + ' ' + JSON.stringify(m));
  if (m.sheet !== null) check(m.sheet <= m.iw + 1, 'no horizontal overflow inside sheet on ' + label);
}
async function waitBoot() {
  await waitFor(() => !!window.Kilo && !!document.querySelector('#screen-today.is-active .hero-number, #screen-today.is-active .hero-empty-title'));
  await waitFor(() => document.querySelectorAll('.tab').length === 4);
  await sleep(350);
}
async function reloadFresh() {
  const loaded = cdp.once('Page.loadEventFired');
  await ev(() => { localStorage.removeItem('kilodiary.state.v1'); location.reload(); return true; });
  await loaded;
  await waitBoot();
  await ev(() => { window.scrollTo(0, 0); return true; });
}

await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Log.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
try { await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true }); }
catch (error) { info('Browser.setDownloadBehavior unavailable', error.message); }

const initialLoad = cdp.once('Page.loadEventFired');
await cdp.send('Page.navigate', { url: BASE });
await initialLoad;
await sleep(450);
await reloadFresh();

const today = await ev(() => window.Kilo.todayKey());
const yesterday = await ev(() => window.Kilo.addDays(window.Kilo.todayKey(), -1));
const tomorrow = await ev(() => window.Kilo.addDays(window.Kilo.todayKey(), 1));
info('today', today);

/* ---------- Fresh demo: visual and structural baseline ---------- */
let state = await getState();
check(state.records.length === 37, 'fresh demo seeds 37 records');
check(state.profile.goal === 58 && state.profile.height === 165, 'fresh demo profile is goal 58 kg / height 165 cm');
check(state.sample === true, 'fresh demo is flagged as sample data');
check(state.appearance && state.appearance.themeId === 'cream', 'fresh demo starts with the cream theme');
check(state.records[0].bodyFat === 29.8 && state.records[state.records.length - 1].bodyFat === 26.7, 'seed records carry a gradual body-fat series');
check(state.records.every((r) => /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)), 'seed records carry minute-precision weigh times');
check(await ev(() => window.Kilo.state.records.every((r) => window.Kilo.slotForTime(r.time) === r.slot)), 'seed period labels are derived from the exact times');
check((await count('.topbar .icon-btn')) === 0, 'top-right settings button is removed from every screen');
check((await count('.topbar [data-tab="profile"]')) === 0, 'topbar no longer has a profile shortcut; the bottom tab remains');
check((await count('.tab[data-tab="profile"]')) === 1, 'bottom navigation still reaches Profile');
check((await text('.hero-number')) === '62.40', 'hero weight is 62.40 kg');
check((await text('.hero-status')).includes('今天还未记录'), 'hero shows not-yet-logged state');
check((await text('.hero-cta')).includes('记录今日身体数据'), 'hero offers log-today body-data CTA');
check(!(await text('.hero-progress-labels')).includes('已向目标前进') && (await count('.hero-progress-labels span')) === 1, 'goal progress copy no longer shows the moved-toward-goal wording');
check((await text('.hero-progress-labels')).includes('还差 4.40 kg'), 'goal progress copy shows 4.4 kg remaining');
check((await ev(() => document.querySelector('.progress-track').getAttribute('aria-valuenow'))) === '41', 'goal progress is 41%');
check((await count('.tab')) === 4, 'four bottom tabs are present');
check(await ev(() => document.querySelector('.hero-number').getBoundingClientRect().height > 40), 'hero weight is rendered at display size');
check((await count('#bodyCard .body-cell')) === 4, 'Today body snapshot has four metric cells');
{
  const bodyText = await text('#bodyCard');
  check(bodyText.includes('身高') && bodyText.includes('165') && bodyText.includes('体重') && bodyText.includes('62.40'), 'body snapshot shows height 165 cm and weight 62.40 kg');
  check(bodyText.includes('BMI') && bodyText.includes('22.9') && bodyText.includes('正常范围'), 'body snapshot shows BMI 22.9 in the normal range');
  check(bodyText.includes('体脂率') && bodyText.includes('26.7'), 'body snapshot shows latest body fat 26.7%');
}
await checkNoOverflow('today (fresh)');
await screenshot('01-today.png');

/* ---------- Open record sheet + validation ---------- */
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(260);
check(await ev(() => document.activeElement && document.activeElement.id === 'weightInput'), 'weight input receives focus when sheet opens');
check((await ev(() => document.querySelector('#weightInput').value)) === '', 'new record leaves weight blank like every other optional metric');
check((await ev(() => document.querySelector('#dateInput').value)) === today, 'new record defaults to today');
check(await ev(() => /^([01]\d|2[0-3]):[0-5]\d$/.test(document.querySelector('#timeInput').value)), 'new record starts with a valid hour:minute weigh time');
check((await text('#timePeriodLabel')) === (await ev(() => window.Kilo.SLOT_LABELS[window.Kilo.slotForTime(document.querySelector('#timeInput').value)])), 'time badge matches the entered hour');
check((await ev(() => document.querySelector('#bodyFatInput').value)) === '', 'new record leaves optional body fat blank');
check((await text('#recordSheetTitle')) === '记录身体数据', 'record sheet title is neutral 记录身体数据');
check(await ev(() => document.querySelector('#deleteRecordBtn').hidden === true), 'delete action is hidden for a new record');
await screenshot('05-record-sheet.png');

await setInput('#weightInput', '20');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await sleep(150);
check((await text('#recordFormError')).includes('30–300'), 'out-of-range weight shows a validation message');
check((await getState()).records.length === 37, 'invalid weight is not saved');
check(await ev(() => document.querySelector('#recordSheet').classList.contains('is-open')), 'record sheet stays open after validation error');

await setInput('#weightInput', '62.1');
await setInput('#bodyFatInput', '80');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await sleep(160);
check((await text('#recordFormError')).includes('体脂率'), 'out-of-range body fat shows a validation message');
check((await getState()).records.length === 37, 'invalid body fat is not saved');
await setInput('#bodyFatInput', '26.4');
await setInput('#timeInput', '21:07');
await sleep(80);
check((await text('#timePeriodLabel')) === '睡前', 'entering 21:07 classifies the period as 睡前');
await setInput('#timeInput', '07:35');
await sleep(80);
check((await text('#timePeriodLabel')) === '晨起', 'entering 07:35 classifies the period as 晨起');
check(await ev(() => document.querySelector('#recordFormError').hidden), 'correcting input clears the record error');
await click('.tag-chip[data-tag="空腹"]');
await setInput('#noteInput', '今天状态不错');
check((await text('#noteCount')) === '6/60', 'note character counter updates live');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await sleep(420);
state = await getState();
let todayRecord = state.records.find((r) => r.date === today);
check(state.records.length === 38, 'saving a new day adds one record');
check(todayRecord && todayRecord.weight === 62.1, 'new record stores weight 62.1 kg');
check(todayRecord.bodyFat === 26.4, 'new record stores body fat 26.4%');
check(todayRecord.time === '07:35' && todayRecord.slot === 'morning', 'new record stores exact time 07:35 and derives 晨起');
check(todayRecord.tags.includes('空腹') && todayRecord.note === '今天状态不错', 'new record stores tags and note');
check(await ev(() => !document.querySelector('#recordSheet').classList.contains('is-open')), 'record sheet closes after save');
check((await text('.hero-status')).includes('今天已记录 · 07:35'), 'hero status updates with the recorded time');
check((await text('.hero-cta')).includes('更新今日记录'), 'hero CTA switches to update state');
check((await text('.toast-text')).includes('已记下 62.10 kg'), 'toast confirms the saved weight');
check((await text('#bodyCard')).includes('26.4') && (await text('.body-cell:nth-child(3)')).includes('22.8'), 'Today body snapshot reflects new body fat and recomputed BMI');
await checkNoOverflow('today after save');

/* ---------- Edit + step adjustment ---------- */
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(240);
check((await text('#recordSheetTitle')) === '编辑记录', 'existing record opens in edit mode');
check(await ev(() => !document.querySelector('#deleteRecordBtn').hidden), 'delete action is visible in edit mode');
check((await ev(() => document.querySelector('#weightInput').value)) === '62.10', 'edit form shows recorded weight');
check((await ev(() => document.querySelector('#bodyFatInput').value)) === '26.4' && (await ev(() => document.querySelector('#timeInput').value)) === '07:35', 'edit form restores body fat and exact time');
await click('[data-action="weight-down"]');
check((await ev(() => document.querySelector('#weightInput').value)) === '62.00', 'minus step decreases weight by 0.1 kg');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await sleep(380);
state = await getState();
let editedToday = state.records.find((r) => r.date === today);
check(editedToday.weight === 62.0, 'edited weight is saved');
check(editedToday.bodyFat === 26.4 && editedToday.time === '07:35' && editedToday.slot === 'morning', 'editing weight keeps body fat and exact time');
check((await text('.toast-text')) === '记录已更新', 'toast confirms record update');

/* ---------- Delete, cancel, undo ---------- */
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(200);
await click('[data-action="delete-record"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
check((await text('#confirmTitle')) === '删除这条记录？', 'delete opens a confirmation dialog');
await click('#confirmCancel');
await sleep(180);
check((await getState()).records.length === 38, 'cancelling dialog keeps the record');
check(await ev(() => document.querySelector('#recordSheet').classList.contains('is-open')), 'cancelling dialog returns to edit sheet');
await click('[data-action="delete-record"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
await click('#confirmOk');
await sleep(420);
state = await getState();
check(state.records.length === 37 && !state.records.some((r) => r.date === today), 'confirming delete removes the record');
check((await text('.toast-action')) === '撤销', 'delete toast offers undo');
await click('.toast-action');
await sleep(380);
state = await getState();
check(state.records.length === 38 && state.records.find((r) => r.date === today).weight === 62.0, 'undo restores the deleted record');
check(state.records.find((r) => r.date === today).bodyFat === 26.4 && state.records.find((r) => r.date === today).time === '07:35', 'undo restores body fat and weigh time too');
check((await text('.toast-text')) === '已撤销删除', 'undo confirmation toast is shown');

/* ---------- Hardware back contract ---------- */
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
let backResult = await ev(() => window.KiloApp.handleBack());
check(backResult === true && (await ev(() => !window.Kilo.ui.recordOpen)), 'handleBack closes open sheet and returns true');
backResult = await ev(() => window.KiloApp.handleBack());
check(backResult === false, 'handleBack returns false on root tab for native exit');

check(await count('.chart-preview') === 0 && await count('#previewTitle') === 0 && await count('#recentTitle') === 0, 'today has no recent-trend preview or recent-records section');

/* ---------- Trend tab ---------- */
await reloadFresh();
await click('.tab[data-tab="trend"]');
await waitFor(() => document.querySelector('#screen-trend').classList.contains('is-active'));
await sleep(420);
check((await text('.range-summary strong')) === MINUS + '1.20', '30-day change headline is −1.20 kg');
check((await text('.range-summary')).includes('20 条记录'), '30-day window contains 20 seeded records');
check((await text('.segmented button.is-active')) === '30天', '30-day range is selected by default');
check((await count('#trendChartWrap .chart-point')) === 20, 'chart plots one point per record in range');
check(await ev(() => document.querySelector('#trendChartWrap .chart-point.is-selected').getAttribute('data-point-id') === window.Kilo.state.records[window.Kilo.state.records.length - 1].id), 'latest point is highlighted by default');
check(await ev(() => document.querySelector('#trendTip').hidden === true), 'chart tooltip stays hidden until user interaction');
await waitFor(() => { const line = document.querySelector('#trendChartWrap .chart-line'); return !!line && parseFloat(getComputedStyle(line).strokeDashoffset) <= 0.001; }, [], 4000);
await checkNoOverflow('trend (30d)');
await screenshot('02-trend.png');
await ev(() => { const wrap = document.querySelector('#trendChartWrap'); wrap.focus(); wrap.dispatchEvent(new FocusEvent('focus')); return true; });
await sleep(220);
check((await text('#trendTipWeight')) === '62.40', 'focusing chart reveals tooltip with latest weight');
check((await text('#trendTipMeta')) === (await ev(() => { var K = window.Kilo; var r = K.state.records[K.state.records.length - 1]; return K.formatCn(r.date, false) + ' ' + r.time + ' · ' + K.SLOT_LABELS[r.slot]; })), 'tooltip shows selected date, exact time and period');
check(await count('.pace-card') === 0, 'pace card is removed from trend');
check(await count('.journey-card') === 0, 'START NOW journey card is removed from trend');
check(await count('.segmented button[data-range="365d"]') === 1, 'weight chart range includes the new 365-day option');
check((await text('.bmi-value')) === '22.9', 'BMI is 22.9 for 62.4 kg / 165 cm');
check((await text('.bmi-chip')) === '正常范围', 'BMI category is 正常范围');
check((await text('.fat-value')) === '26.7%', 'body fat insight shows latest 26.7%');
check((await text('.fat-chip')).includes('较首次') && (await text('.fat-chip')).includes(MINUS + '3.1') && (await text('.fat-chip')).includes('个百分点'), 'body fat card shows −3.1 percentage points since first log');
check((await text('.stat-triple')).includes('63.7'), 'range stats include the 30-day maximum 63.7');

await ev(() => {
  const wrap = document.querySelector('#trendChartWrap');
  wrap.focus();
  wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  return true;
});
await sleep(250);
check((await text('#trendTipWeight')) === '62.70', 'ArrowLeft moves chart selection to previous record 62.70 kg');
await ev(() => document.querySelector('#trendChartWrap').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
await sleep(220);
check((await text('#trendTipWeight')) === '62.40', 'ArrowRight moves chart selection back to latest record');

await ev(() => { window.__trendIntroRef = document.querySelector('#screen-trend .intro'); window.__trendContentRef = document.querySelector('#trendContent'); return true; });
await click('.segmented button[data-range="7d"]');
await sleep(400);
check(await ev(() => window.__trendIntroRef === document.querySelector('#screen-trend .intro') && window.__trendContentRef === document.querySelector('#trendContent')), 'range switch updates only the trend content without replacing the page intro');
check((await text('.range-summary strong')) === MINUS + '0.50' && (await text('.range-summary')).includes('6 条记录'), '7-day range shows −0.50 kg across 6 records');
check((await count('#trendChartWrap .chart-point')) === 6, '7-day chart plots 6 points');
check((await ev(() => document.querySelector('.segmented button[data-range="7d"]').getAttribute('aria-pressed'))) === 'true', '7-day range button is pressed');
await click('.segmented button[data-range="90d"]');
await sleep(420);
check((await text('.range-summary strong')) === MINUS + '3.00' && (await text('.range-summary')).includes('37 条记录'), '90-day range shows −3.00 kg across 37 records');
await click('.segmented button[data-range="all"]');
await sleep(380);
check((await text('.range-summary strong')) === MINUS + '3.00' && (await count('#trendChartWrap .chart-point')) === 37, 'all-time range shows every record');
await click('.segmented button[data-range="365d"]');
await sleep(380);
check((await text('.range-summary')).includes('37 条记录') && (await ev(() => document.querySelector('.segmented button[data-range="365d"]').getAttribute('aria-pressed'))) === 'true', '365-day range shows the 37-record year window and pressed state');
await click('.segmented button[data-range="30d"]');
await sleep(380);
await scrollToSelector('.bmi-card');
await screenshot('trend-insight.png', ART);
await ev(() => { window.scrollTo(0, 0); return true; });
await sleep(200);

/* ---------- History tab ---------- */
await click('.tab[data-tab="history"]');
await waitFor(() => document.querySelector('#screen-history').classList.contains('is-active'));
await sleep(320);
let monthHead = await text('.cal-title h2');
const nowForTitle = await ev(() => { const d = new Date(); return d.getFullYear() + '年' + (d.getMonth() + 1) + '月'; });
check(monthHead === nowForTitle, 'calendar opens on the current month');
check((await count('.cal-day.has-record')) > 0, 'calendar marks seeded weigh-in days');
check(await ev(() => !!document.querySelector('.cal-day.is-today') && !document.querySelector('.cal-day.is-today').classList.contains('has-record')), 'today is outlined and has no record in fresh demo');
check(await ev(() => /^\d{2}:\d{2} · (晨起|日间|睡前)$/.test(document.querySelector('.record-row .record-slot').textContent.trim())), 'history rows show exact time and derived period');
check(await ev(() => document.querySelectorAll('.record-row .record-fat').length > 0), 'history rows show recorded body fat');
check(await ev(() => document.querySelector('[data-action="cal-next"]').disabled === true), 'next-month button is disabled on current month');
await checkNoOverflow('history');
await screenshot('03-history.png');

await click('[data-action="cal-prev"]');
await sleep(280);
const previousHead = await text('.cal-title h2');
check(previousHead !== monthHead, 'previous-month navigation updates the calendar heading');
await click('[data-action="cal-next"]');
await sleep(280);
check((await text('.cal-title h2')) === monthHead, 'next-month navigation returns to current month');

const emptyDate = await ev(() => {
  const el = document.querySelector('.cal-day[data-action="open-day"]:not(.has-record):not(.is-today)');
  if (!el) return '';
  const date = el.getAttribute('data-date');
  el.click();
  return date;
});
check(!!emptyDate, 'an empty past day is available for backfill');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(260);
check((await text('#recordSheetTitle')).startsWith('补记'), 'tapping an empty day opens a backfill form');
check((await ev(() => document.querySelector('#dateInput').value)) === emptyDate, 'backfill form is prefilled with the tapped date');
check((await text('#dateHint')).includes('当天已有一条记录') === false, 'empty day shows no duplicate-date warning');
await ev(() => window.KiloApp.handleBack());
await sleep(300);
await click('.record-row');
await sleep(280);
check((await text('#recordSheetTitle')) === '编辑记录', 'row in month log opens edit sheet');
await click('#recordSheet .sheet-close');
await sleep(250);
check(!(await ev(() => window.Kilo.ui.recordOpen)), 'sheet close button dismisses the sheet');
check(await ev(() => window.KiloApp.handleBack() === true && window.Kilo.ui.activeTab === 'today'), 'hardware back from a non-root tab returns to Today');

/* ---------- Profile tab + goals ---------- */
await click('.tab[data-tab="profile"]');
await waitFor(() => document.querySelector('#screen-profile').classList.contains('is-active'));
await sleep(320);
check((await text('.profile-chip')) === '演示数据', 'profile labels the seeded data as demo data');
check((await text('.goal-grid')).includes('58.00') && (await text('.goal-grid')).includes('165'), 'goal card shows 58.00 kg / 165 cm');
check((await text('.goal-grid')).includes('21.3'), 'goal card shows target BMI 21.3');
await checkNoOverflow('profile');
await screenshot('04-profile.png');

/* Theme picker: apply, verify, persist across reload */
check((await count('.theme-option')) === 10, 'Profile offers nine preset color themes plus one custom slot');
check((await text('#currentThemeName')) === '奶油青柠', 'Profile labels the default theme 奶油青柠');
check((await count('.theme-option[data-theme-id="matcha"]')) === 1 && (await count('.theme-option[data-theme-id="custom"]')) === 1, 'new preset themes and the custom slot are rendered');
check(await ev(() => document.querySelector('.theme-option.is-active')?.getAttribute('data-theme-id') === 'cream' && document.querySelector('.theme-option[data-theme-id="cream"]').getAttribute('aria-pressed') === 'true'), 'cream option is active and aria-pressed');
check(await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--lime').trim() === '#D7F77E'), 'default cream/lime palette token is in effect');
for (const [id, name] of [['peach', '蜜桃乌龙'], ['mist', '雾紫']]) {
  await click('.theme-option[data-theme-id="' + id + '"]');
  await sleep(260);
  check((await getState()).appearance.themeId === id && await ev((value) => document.documentElement.dataset.theme === value, id), name + ' theme applies and persists');
  check((await text('#currentThemeName')) === name && await ev(() => document.querySelectorAll('.theme-option.is-active').length === 1), name + ' is the single active theme');
}
await click('.theme-option[data-theme-id="sea"]');
await sleep(450);
state = await getState();
check(state.appearance.themeId === 'sea', 'choosing 海盐蓝 persists the theme id in state');
check(await ev(() => document.documentElement.dataset.theme === 'sea'), 'sea palette is applied to the document');
check((await text('#currentThemeName')) === '海盐蓝', 'current theme label updates immediately');
check(await ev(() => document.querySelector('.theme-option.is-active')?.getAttribute('data-theme-id') === 'sea' && document.querySelector('.theme-option[data-theme-id="sea"]').getAttribute('aria-pressed') === 'true'), 'sea option becomes active and aria-pressed');
check((await text('.toast-text')).includes('海盐蓝'), 'theme switch is confirmed by toast');
check(await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--lime').trim() === '#9FE5DE'), 'sea accent token is applied');
check(await ev(() => getComputedStyle(document.querySelector('#trendChartWrap .chart-line')).stroke === 'rgb(18, 62, 74)'), 'trend chart line follows the selected palette');
check(await ev(() => !document.querySelector('#screen-profile').classList.contains('is-active')) === false, 'theme switch keeps Profile active');
await click('.tab[data-tab="today"]');
await sleep(300);
await checkNoOverflow('today (sea theme)');
await sleep(2400);
await screenshot('06-today-sea.png');
const seaReload = cdp.once('Page.loadEventFired');
await ev(() => { location.reload(); return true; });
await seaReload;
await waitBoot();
await sleep(300);
state = await getState();
check(state.appearance.themeId === 'sea' && await ev(() => document.documentElement.dataset.theme === 'sea'), 'sea theme survives a page reload');
check(await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--cream').trim() === '#EDF5F5'), 'reloaded page applies the sea background token');
await click('.tab[data-tab="profile"]');
await sleep(320);
check(await ev(() => document.querySelector('.theme-option.is-active')?.getAttribute('data-theme-id') === 'sea'), 'reloaded Profile shows sea as active');

/* Backup validation in-page */
const backupCheck = await ev(() => {
  const K = window.Kilo;
  const backup = K.buildBackup();
  const clone = () => JSON.parse(JSON.stringify(backup));
  const ok = K.validateBackup(JSON.stringify(backup));
  const bad = K.validateBackup(JSON.stringify(Object.assign({}, backup, { schema: 3 })));
  const badApp = K.validateBackup(JSON.stringify(Object.assign({}, backup, { app: 'Other' })));
  const v1 = clone();
  v1.schema = 1;
  delete v1.appearance;
  v1.records.forEach((r) => { delete r.bodyFat; delete r.time; delete r.bmi; });
  const old = K.validateBackup(JSON.stringify(v1));
  const fat = clone(); fat.records[0].bodyFat = 90;
  const badFat = K.validateBackup(JSON.stringify(fat));
  const time = clone(); time.records[0].time = '25:61';
  const badTime = K.validateBackup(JSON.stringify(time));
  const theme = clone(); theme.appearance = { themeId: 'neon' };
  const badTheme = K.validateBackup(JSON.stringify(theme));
  return {
    ok: ok.data.records.length, error: bad.error || '', appError: badApp.error || '', backup: backup,
    oldOk: old.data ? old.data.records.length : -1,
    oldFat: old.data ? old.data.records[0].bodyFat : 'missing',
    oldTime: old.data ? old.data.records[0].time : '',
    oldSlot: old.data ? old.data.records[0].slot : '',
    fatError: badFat.error || '', timeError: badTime.error || '', themeError: badTheme.error || ''
  };
});
check(backupCheck.ok === 37, 'backup builder round-trips 37 records through validation');
check(backupCheck.error.includes('版本'), 'unsupported backup schema is rejected');
check(backupCheck.appError.includes('KiloDiary'), 'foreign backup app marker is rejected');
check(backupCheck.backup.app === 'KiloDiary' && backupCheck.backup.schema === 2, 'backup payload has app and schema 2 markers');
check(backupCheck.backup.appearance.themeId === 'sea', 'backup carries the selected sea theme');
check(backupCheck.backup.profile.height === 165 && backupCheck.backup.profile.goal === 58, 'backup includes height and goal');
check(backupCheck.backup.records.every((r) => /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) && typeof r.bodyFat === 'number' && typeof r.bmi === 'number'), 'every backup row includes exact time, body fat and computed BMI');
check(backupCheck.backup.records[backupCheck.backup.records.length - 1].bodyFat === 26.7 && backupCheck.backup.records[backupCheck.backup.records.length - 1].bmi === 22.9, 'latest backup row carries body fat 26.7 and BMI 22.9');
check(backupCheck.oldOk === 37, 'schema 1 backups still validate');
check(backupCheck.oldFat === null, 'legacy records normalize without invented body fat');
check(/^([01]\d|2[0-3]):[0-5]\d$/.test(backupCheck.oldTime) && ['morning', 'afternoon', 'evening'].includes(backupCheck.oldSlot), 'legacy records receive a fallback time and matching period');
check(backupCheck.fatError.includes('体脂率'), 'out-of-range body fat in a backup is rejected');
check(backupCheck.timeError.includes('称重时间'), 'invalid backup weigh time is rejected');
check(backupCheck.themeError.includes('配色主题'), 'unknown appearance theme is rejected');

/* Export download (headless browser) */
await click('[data-action="export-backup"]');
await sleep(1200);
const downloadFiles = (await fs.readdir(DL)).filter((name) => name.endsWith('.json'));
if (downloadFiles.length) {
  const exported = JSON.parse(await fs.readFile(path.join(DL, downloadFiles[0]), 'utf8'));
  check(exported.app === 'KiloDiary' && exported.schema === 2 && exported.records.length === 37, 'export button downloads a valid schema 2, 37-record backup JSON');
  check(exported.appearance && exported.appearance.themeId === 'sea', 'exported backup remembers the sea theme');
  check(exported.records.every((r) => typeof r.weight === 'number' && typeof r.bmi === 'number' && typeof r.bodyFat === 'number' && /^\d{2}:\d{2}$/.test(r.time)), 'exported rows include weight, BMI, body fat and time');
} else {
  info('export download not captured in headless', await fs.readdir(DL));
}

/* Edit goals */
await click('[data-action="edit-profile"]');
await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open'));
await sleep(260);
check((await ev(() => document.querySelector('#goalInput').value)) === '58.00', 'profile sheet prefills goal');
await setInput('#goalInput', '56.5');
await setInput('#heightInput', '170');
check((await text('#goalPreview')).includes('目标 BMI'), 'goal preview updates live');
await ev(() => document.querySelector('#profileForm').requestSubmit());
await sleep(400);
state = await getState();
check(state.profile.goal === 56.5 && state.profile.height === 170, 'profile edits persist goal and height');
check((await text('.goal-grid')).includes('56.5') && (await text('.goal-grid')).includes('170'), 'profile card reflects edited goal and height');
check((await text('#bodyCard')).includes('170') && (await text('.body-cell:nth-child(1)')).includes('170'), 'Today body snapshot follows the edited height 170 cm');
check((await text('.body-cell:nth-child(3)')).includes('21.6'), 'Today BMI recomputes to 21.6 for 62.4 kg / 170 cm');
check((await text('.toast-text')) === '目标与身高已更新', 'profile save shows confirmation toast');

/* Restore demo from confirmation dialog */
await click('[data-action="reset-demo"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
check((await text('#confirmTitle')) === '恢复演示数据？', 'reset demo opens confirmation dialog');
await click('#confirmOk');
await sleep(420);
state = await getState();
check(state.records.length === 37 && state.profile.goal === 58 && state.profile.height === 165 && state.sample === true, 'reset demo restores canonical seed and profile');
check(state.appearance.themeId === 'cream' && await ev(() => document.documentElement.dataset.theme === 'cream'), 'reset demo returns to the default cream theme');
check(state.records[state.records.length - 1].bodyFat === 26.7 && state.records.every((r) => /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)), 'reset demo restores seeded body fat and times');
check(await ev(() => window.Kilo.ui.activeTab === 'today'), 'reset demo returns to Today tab');

/* Import through the real file input */
await click('.tab[data-tab="profile"]');
await sleep(260);
const importFileCount = await ev((dateA, dateB) => {
  const backup = {
    app: 'KiloDiary', schema: 2, exportedAt: new Date().toISOString(),
    profile: { goal: 65, height: 170 }, appearance: { themeId: 'mist' }, sample: false,
    records: [
      { id: 'imp-2', date: dateB, weight: 69.4, bodyFat: null, bmi: 24.0, time: '07:05', slot: 'morning', tags: [], note: '' },
      { id: 'imp-1', date: dateA, weight: 70, bodyFat: 24.2, bmi: 24.2, time: '21:15', slot: 'evening', tags: ['空腹'], note: 'imported' }
    ]
  };
  const dt = new DataTransfer();
  dt.items.add(new File([JSON.stringify(backup)], 'test-backup.json', { type: 'application/json' }));
  const input = document.querySelector('#importInput');
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return input.files.length;
}, yesterday, await ev(() => window.Kilo.addDays(window.Kilo.todayKey(), -5)));
check(importFileCount === 1, 'file input receives a synthetic backup file');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
check((await text('#confirmTitle')) === '导入这份备份？', 'valid import asks for confirmation');
check((await text('#confirmMessage')).includes('2 条记录'), 'import confirmation states record count');
await click('#confirmOk');
await sleep(450);
state = await getState();
check(state.records.length === 2 && state.profile.goal === 65 && state.profile.height === 170, 'import replaces state with backup data and profile');
check(state.appearance.themeId === 'mist' && await ev(() => document.documentElement.dataset.theme === 'mist'), 'import applies the saved mist theme');
const importedLatest = state.records.find((r) => r.id === 'imp-1');
const importedOldest = state.records.find((r) => r.id === 'imp-2');
check(importedLatest && importedLatest.bodyFat === 24.2 && importedLatest.time === '21:15' && importedLatest.slot === 'evening', 'import preserves body fat and exact evening time');
check(importedOldest && importedOldest.bodyFat === null && importedOldest.time === '07:05' && importedOldest.slot === 'morning', 'import preserves an empty body fat and exact morning time');
check(await ev(() => window.Kilo.ui.activeTab === 'today'), 'import returns to Today tab');
check((await text('.hero-number')) === '70.00', 'Today shows the latest imported weight');
check((await text('.body-cell:nth-child(1)')).includes('170') && (await text('.body-cell:nth-child(3)')).includes('24.2'), 'imported body snapshot uses new height and computes BMI 24.2');
check((await text('#bodyCard')).includes('24.2') && (await text('.fat-value')) === '24.2%', 'imported body fat 24.2% appears in Today and Trend insights');
check((await text('.profile-chip')) !== '演示数据', 'imported data is no longer flagged as demo');

/* Invalid import is rejected without confirmation */
await click('.tab[data-tab="profile"]');
await sleep(240);
await ev(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(['not valid json'], 'broken.json', { type: 'application/json' }));
  const input = document.querySelector('#importInput');
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
});
await sleep(300);
check(!(await ev(() => window.Kilo.ui.confirmOpen)), 'invalid import does not open confirmation');
check((await text('.toast-text')).includes('导入失败'), 'invalid import shows an error toast');
state = await getState();
check(state.records.length === 2 && state.appearance.themeId === 'mist', 'invalid import leaves current data and theme intact');

/* Restore demo again, then clear all and test empty states */
await click('[data-action="reset-demo"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
await click('#confirmOk');
await sleep(380);
await click('.tab[data-tab="profile"]');
await sleep(260);
check(await ev(() => window.Kilo.state.records.length === 37), 'reset demo works after import');
check((await getState()).appearance.themeId === 'cream' && await ev(() => document.documentElement.dataset.theme === 'cream'), 'reset after import restores the cream theme');
await click('[data-action="clear-all"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
check((await text('#confirmMessage')).includes('37 条'), 'clear dialog reports the number of records to delete');
await click('#confirmOk');
await sleep(420);
state = await getState();
check(state.records.length === 0 && state.profile.goal === 58 && state.appearance.themeId === 'cream', 'clear-all deletes records but keeps profile and theme');
check((await text('.hero-empty-title')).includes('第一笔记录'), 'Today shows a thoughtful empty hero after clear');
check((await count('.empty-guide')) === 1, 'Today empty state shows how-it-works guide');
await checkNoOverflow('today (empty)');
await screenshot('empty-today.png', ART);
await click('.tab[data-tab="trend"]');
await sleep(360);
check((await text('.empty-card h2')) === '还没有可以画出的曲线', 'Trend shows empty state with zero records');
await click('.tab[data-tab="history"]');
await sleep(340);
check((await count('.month-empty')) === 1, 'History keeps calendar and shows empty month note');
check((await count('.cal-day.has-record')) === 0, 'calendar has no marked records after clear');
await click('.tab[data-tab="profile"]');
await sleep(340);
check((await text('.profile-chip')) === '空手账', 'Profile labels the empty diary 空手账');
/* Restore canonical seed */
await click('[data-action="reset-demo"]');
await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open'));
await click('#confirmOk');
await sleep(420);
check((await getState()).records.length === 37, 'demo can be restored after clearing everything');

/* ---------- Responsive 360 px overflow sweep ---------- */
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true, screenWidth: 360, screenHeight: 800 });
for (const tab of ['today', 'trend', 'history', 'profile']) {
  await click('.tab[data-tab="' + tab + '"]');
  await sleep(360);
  await ev(() => { window.scrollTo(0, 0); return true; });
  await checkNoOverflow('360px ' + tab);
}
await click('.tab[data-tab="today"]');
await sleep(260);
await click('.hero-cta');
await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open'));
await sleep(300);
await checkNoOverflow('360px record sheet');
await ev(() => window.KiloApp.handleBack());
await sleep(260);
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });

/* Final canonical state + screenshots for any stale views */
await reloadFresh();
await screenshot('01-today.png');

console.log('');
info('checks passed', passed);
if (errors.length) {
  console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2));
} else {
  console.log('BROWSER_ERRORS none');
}
if (failures.length) {
  console.log('FAILURES ' + JSON.stringify(failures));
  process.exitCode = 1;
} else {
  check(errors.length === 0, 'no uncaught page exceptions or console errors');
  console.log('E2E_OK ' + passed + ' checks passed');
}
cdp.socket.close();
