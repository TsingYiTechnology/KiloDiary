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

/* ---------- Chinese is still the default ---------- */
let state = await getState();
check(state.language === 'zh' && (await ev(() => document.documentElement.lang)) === 'zh-CN', 'default UI language is Chinese');
check((await ev(() => document.title)) === 'KiloDiary · 体重手账', 'default document title is Chinese');
check(JSON.stringify(await ev(() => Array.from(document.querySelectorAll('.tab-label')).map((x) => x.textContent))) === JSON.stringify(['今天', '趋势', '记录', '我的']), 'default tab labels remain Chinese');
await click('.tab[data-tab="profile"]'); await sleep(320);
check((await count('.language-card .lang-option')) === 2, 'Profile has a language card with two options');
check((await text('#currentLanguageName')) === '中文' && (await text('#languageHeading')) === '语言', 'Chinese mode labels the language card in Chinese');
check(await ev(() => document.querySelector('.lang-option.is-active')?.getAttribute('data-lang') === 'zh' && document.querySelector('.lang-option[data-lang="zh"]').getAttribute('aria-pressed') === 'true'), 'Chinese option is active and aria-pressed');
const repoUrl = 'https://github.com/TsingYiTechnology/KiloDiary';
check(await ev((u) => { const a = document.querySelector('.source-url'); return !!a && a.getAttribute('href') === u && a.textContent.trim() === u; }, repoUrl), 'Chinese Profile marks the source GitHub repository URL');
check((await text('.source-label')) === '源代码', 'Chinese Profile labels the repository as source code');
await scrollToSelector('.source-note', 0); await screenshot('10-profile-source.png');
await scrollToSelector('.language-card', -16); await screenshot('07-profile-language.png');

/* ---------- Switch to English ---------- */
await click('.lang-option[data-lang="en"]'); await sleep(450);
state = await getState();
check(state.language === 'en' && (await ev(() => document.documentElement.lang)) === 'en', 'English option updates state and document language');
check((await ev(() => document.title)) === 'KiloDiary · Weight Journal', 'document title switches to English');
check(JSON.stringify(await ev(() => Array.from(document.querySelectorAll('.tab-label')).map((x) => x.textContent))) === JSON.stringify(['Today', 'Trends', 'History', 'Profile']), 'tab labels switch to English');
check((await text('#currentLanguageName')) === 'English' && (await text('#languageHeading')) === 'Language', 'language card heading and current label switch to English');
check(await ev(() => document.querySelector('.lang-option.is-active')?.getAttribute('data-lang') === 'en' && document.querySelector('.lang-option[data-lang="en"]').getAttribute('aria-pressed') === 'true' && document.activeElement?.getAttribute('data-lang') === 'en'), 'English option becomes active, pressed and focused');
check((await text('.toast-text')) === 'Language switched', 'language switch toast is in English');
check((await text('.theme-option[data-theme-id="cream"] strong')) === 'Cream Lime' && (await text('.theme-option[data-theme-id="cream"] small')) === 'Warm · Bright', 'theme names and moods are localized in English');
check((await text('#themeHeading')) === 'Color theme' && (await text('.theme-current')) === 'Cream Lime', 'theme card heading and current theme switch to English');
check((await text('.source-label')) === 'Source code', 'English Profile translates the source-code label');
check(await ev((u) => { const a = document.querySelector('.source-url'); return !!a && a.getAttribute('href') === u && a.getAttribute('aria-label') === 'Open the KiloDiary GitHub repository in your browser' && a.textContent.trim() === u; }, repoUrl), 'English Profile keeps the source GitHub URL and localizes its accessible label');
await checkNoCjk('English profile', '#screen-profile', '.lang-option[data-lang="zh"]');
await checkNoCjk('English tab bar', '.tabbar');
await waitToastGone(); await scrollToSelector('.language-card', -16); await screenshot('08-profile-english.png');

/* ---------- Today in English ---------- */
await click('.tab[data-tab="today"]'); await sleep(420);
check((await text('.hero-label')) === 'Current weight' && (await text('.hero-goal')) === 'Goal 58.00 kg', 'Today hero is in English');
check((await text('.hero-status')) === 'Not logged today' && (await text('.hero-cta')).includes("Log today's body data"), 'Today status and CTA are in English');
check((await text('.body-label')) === 'Height' && (await text('.body-cell:nth-child(3) .body-label')) === 'BMI' && (await text('.body-cell:nth-child(4) .body-label')) === 'Body fat', 'body snapshot labels are in English');
check((await text('.record-row .tag-mini')) === 'Fasting' && (await text('.record-row .record-slot')).includes('Morning'), 'record tags and time periods are localized');
await checkNoCjk('English Today', '#screen-today');
await checkNoCjk('English Today tab bar', '.tabbar');
await screenshot('09-today-english.png');

/* ---------- Record sheet: validation, tags, time and confirmations in English ---------- */
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(300);
check((await text('#recordSheetTitle')) === 'Log body data', 'record sheet title is Log body data');
check((await text('.tag-chip[data-tag="空腹"]')) === 'Fasting' && (await ev(() => document.querySelector('.tag-chip[data-tag="空腹"]').getAttribute('data-tag'))) === '空腹', 'tag labels translate while stored data-tag stays stable');
await setInput('#weightInput', '20'); await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(160);
check((await text('#recordFormError')).includes('30 and 300'), 'weight validation message is English');
await setInput('#weightInput', '62.3'); await setInput('#bodyFatInput', '80'); await ev(() => document.querySelector('#recordForm').requestSubmit()); await sleep(160);
check((await text('#recordFormError')).includes('Body fat'), 'body-fat validation message is English');
await setInput('#bodyFatInput', '26.2'); await setInput('#timeInput', '21:07'); await sleep(80);
check((await text('#timePeriodLabel')) === 'Evening', 'time 21:07 derives the English period Evening');
await setInput('#timeInput', '07:35'); await sleep(80);
check((await text('#timePeriodLabel')) === 'Morning', 'time 07:35 derives the English period Morning');
await click('.tag-chip[data-tag="空腹"]'); await setInput('#noteInput', 'Hello from the English UI');
check((await text('#saveRecordBtn')) === 'Save entry', 'record save button is English');
await checkNoCjk('open English record sheet', '#recordSheet');
await ev(() => document.querySelector('#recordForm').requestSubmit());
await waitFor(() => !window.Kilo.ui.recordOpen && window.Kilo.state.records.some((r) => r.weight === 62.3 && r.note === 'Hello from the English UI')); await sleep(350);
state = await getState(); let todayRec = state.records.find((r) => r.weight === 62.3);
check(todayRec.bodyFat === 26.2 && todayRec.time === '07:35' && todayRec.slot === 'morning' && todayRec.tags[0] === '空腹', 'English UI saves the same canonical data values');
check((await text('.hero-status')).includes('Logged today · 07:35') && (await text('.toast-text')).includes('Logged 62.30'), 'English Today status and toast confirm the saved entry');
check((await text('.record-row .record-note')) === 'Hello from the English UI' && (await text('.record-row .record-fat')).includes('Body fat'), 'user note is untouched and the body-fat chip is English');
await checkNoCjk('English Today after save', '#screen-today');
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(280);
check((await text('#recordSheetTitle')) === 'Edit entry' && (await text('#saveRecordBtn')) === 'Save changes' && (await text('#deleteRecordBtn')) === 'Delete', 'edit-mode title, save and delete labels are English');
await click('[data-action="delete-record"]'); await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open')); await sleep(200);
check((await text('#confirmTitle')) === 'Delete this entry?' && (await text('#confirmCancel')) === 'Keep it' && (await text('#confirmOk')) === 'Delete', 'delete confirmation is fully English');
check((await text('#confirmMessage')).includes('. You can undo this from the toast.'), 'delete confirmation message is English');
await checkNoCjk('English confirm dialog', '#confirmOverlay');
await click('#confirmCancel'); await sleep(200); await ev(() => window.Kilo.closeRecordSheet(false)); await sleep(220);

/* ---------- Trend and History in English ---------- */
await click('.tab[data-tab="trend"]'); await waitFor(() => !!document.querySelector('#trendChartWrap .chart-point')); await sleep(500);
check(JSON.stringify(await ev(() => Array.from(document.querySelectorAll('.segmented button')).map((b) => b.textContent.trim()))) === JSON.stringify(['7d', '30d', '90d', '365d', 'All']), 'trend range labels switch to English');
check((await text('.segmented button.is-active')) === '30d', '30-day range remains selected in English');
check((await text('.range-summary')).includes('Last 30 days') && (await text('.range-summary')).includes('entries'), 'trend summary uses English range and entries wording');
check((await count('.chart-goal-label')) === 0 || (await text('.chart-goal-label')).startsWith('Goal '), 'chart goal label, when present, is English');
check(await count('.pace-card') === 0, 'pace card is removed from the English trend page');
check((await text('.fat-chip')).includes('Since first') && (await text('.bmi-chip')) === 'Normal range', 'body insight chips are English');
await ev(() => { const wrap = document.querySelector('#trendChartWrap'); wrap.focus(); wrap.dispatchEvent(new FocusEvent('focus')); return true; }); await sleep(220);
const tipMeta = await text('#trendTipMeta');
check(tipMeta === await ev(() => { const K = window.Kilo; const r = K.findById(K.ui.trendSelectedId); return K.formatCn(r.date, false) + ' ' + r.time + ' · ' + K.slotLabel(r.slot); }), 'trend tooltip uses the English date and period label');
await checkNoCjk('English Trend', '#screen-trend');
await scrollToSelector('.bmi-card', -20);
const trendAfter = await ev(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
check(trendAfter.sw <= trendAfter.iw + 1, 'English Trend has no horizontal overflow');
await ev(() => { window.scrollTo(0, 0); return true; }); await sleep(200);
await click('.tab[data-tab="history"]'); await waitFor(() => document.querySelector('#screen-history').classList.contains('is-active')); await sleep(350);
const calTitle = await text('.cal-title h2');
check(calTitle.includes(String(new Date().getFullYear())) && !/[年]/.test(calTitle), 'calendar month title uses English month name and year');
check((await text('.weekdays')).includes('Mon') && !(await text('.weekdays')).includes('周一'), 'calendar weekday headers switch to English');
check((await text('#monthLogsTitle')).includes('log') && (await text('.record-row .record-note')) === 'Hello from the English UI', 'month log heading and newest note render in English');
check(await ev(() => /^\d{2}:\d{2} · (Morning|Daytime|Evening)$/.test(document.querySelector('.record-row .record-slot').textContent.trim())), 'history rows show the English time period');
await checkNoCjk('English History', '#screen-history');
await checkNoCjk('English History tab bar', '.tabbar');

/* ---------- Profile sheet, confirmations and backup language ---------- */
await click('.tab[data-tab="profile"]'); await sleep(300);
await click('[data-action="edit-profile"]'); await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open')); await sleep(280);
check((await text('#profileSheetTitle')) === 'Adjust goals & body info' && (await text('#profileSubmitBtn')) === 'Save settings', 'profile settings sheet title and submit are English');
check((await text('#goalPreview')).includes('Target BMI') && (await text('#goalPreview')).includes('away from your current weight'), 'goal preview is natural English');
check((await text('#profileFieldHint')).startsWith('Height is only used'), 'profile field hint is English');
await checkNoCjk('open English profile sheet', '#profileSheet');
await click('#profileSheet .sheet-close'); await sleep(250);
await click('[data-action="reset-demo"]'); await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open')); await sleep(180);
check((await text('#confirmTitle')) === 'Restore sample data?' && (await text('#confirmMessage')).includes('37') && (await text('#confirmMessage')).includes('built-in sample entries'), 'reset demo confirmation is English');
await checkNoCjk('English reset demo confirmation', '#confirmOverlay');
await click('#confirmCancel'); await sleep(200);
await click('[data-action="clear-all"]'); await waitFor(() => document.querySelector('#confirmOverlay').classList.contains('is-open')); await sleep(180);
check((await text('#confirmTitle')) === 'Clear all entries?' && (await text('#confirmMessage')).includes('weight records on this device'), 'clear-all confirmation is English');
await checkNoCjk('English clear-all confirmation', '#confirmOverlay');
await click('#confirmCancel'); await sleep(200);
const backupLanguage = await ev(() => { const K = window.Kilo; const b = K.buildBackup(); const v = K.validateBackup(JSON.stringify(b)); const bad = JSON.parse(JSON.stringify(b)); bad.language = 'fr'; const badV = K.validateBackup(JSON.stringify(bad)); return { lang: b.language, roundTrip: v.data ? v.data.language : null, bad: badV.error || '' }; });
check(backupLanguage.lang === 'en' && backupLanguage.roundTrip === 'en', 'backup carries and round-trips the selected language');
check(backupLanguage.bad.includes('language setting is invalid'), 'invalid backup language is rejected in English');

/* ---------- 360 px English layout sweep ---------- */
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true, screenWidth: 360, screenHeight: 800 });
for (const tab of ['today', 'trend', 'history', 'profile']) { await click('.tab[data-tab="' + tab + '"]'); await sleep(360); await ev(() => { window.scrollTo(0, 0); return true; }); await checkNoOverflow('360px English ' + tab); }
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await click('.tab[data-tab="today"]'); await sleep(250);

/* ---------- English survives reload; switching back restores Chinese ---------- */
await reloadKeep();
state = await getState();
check(state.language === 'en' && (await ev(() => document.documentElement.lang)) === 'en' && (await ev(() => document.title)) === 'KiloDiary · Weight Journal', 'English language and document metadata persist across reload');
check((await text('.hero-label')) === 'Current weight' && (await text('.hero-number')) === '62.30' && (await text('.record-row .tag-mini')) === 'Fasting', 'reloaded English Today shows the saved record with localized labels');
await click('.tab[data-tab="profile"]'); await sleep(320);
check(await ev(() => document.querySelector('.lang-option.is-active')?.getAttribute('data-lang') === 'en' && document.querySelector('#currentLanguageName').textContent === 'English'), 'reloaded Profile shows English as the active language');
await click('.lang-option[data-lang="zh"]'); await sleep(450);
state = await getState();
check(state.language === 'zh' && (await ev(() => document.documentElement.lang)) === 'zh-CN' && (await ev(() => document.title)) === 'KiloDiary · 体重手账', 'switching back restores Chinese state and metadata');
check(JSON.stringify(await ev(() => Array.from(document.querySelectorAll('.tab-label')).map((x) => x.textContent))) === JSON.stringify(['今天', '趋势', '记录', '我的']), 'switching back restores Chinese tab labels');
check((await text('.toast-text')) === '已切换语言' && (await text('#currentLanguageName')) === '中文' && (await text('#languageHeading')) === '语言', 'Chinese switch toast and language card are restored');
check(await ev(() => document.querySelector('.lang-option.is-active')?.getAttribute('data-lang') === 'zh'), 'Chinese option is active again');
await click('.tab[data-tab="today"]'); await sleep(300);
check((await text('.hero-label')) === '当前体重' && (await text('.hero-status')).includes('今天已记录 · 07:35'), 'Chinese Today content is restored after switching back');
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(250);
check((await text('#recordSheetTitle')) === '编辑记录' && (await text('#saveRecordBtn')) === '保存修改', 'static record sheet text is restored to Chinese');
await click('#recordSheet .sheet-close'); await sleep(250);

await reloadFresh();
console.log('');
info('checks passed', passed);
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
if (failures.length) { console.log('FAILURES ' + JSON.stringify(failures)); process.exitCode = 1; }
else { check(errors.length === 0, 'no uncaught page exceptions or console errors'); console.log('I18N_E2E_OK ' + passed + ' checks passed'); }
cdp.close();
