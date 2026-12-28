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

/* ---------- v1.1 feedback: peer-level metrics, animation gating, themes, birth info, curve safety ---------- */
let st = await getState();
check(st.records.length === 37, 'feedback flow starts from clean demo state');
check(!(await text('#screen-today')).includes('已向目标前进') && (await text('.hero-progress-labels')).includes('还差'), 'home shows only the remaining-goal label, not the removed toward-goal wording');
await sleep(700);

/* ---------- no replay when click active tab or rerender on a button ---------- */
check(await ev(() => !document.querySelector('#screen-today').classList.contains('is-entering')), 'entry motion class is removed once the initial animation finishes');
await ev(() => { window.__sameTabTitle = document.querySelector('#todayTitle'); return true; });
await click('.tab[data-tab="today"]'); await sleep(160);
check(await ev(() => window.__sameTabTitle === document.querySelector('#todayTitle')), 'clicking the already-active tab does not re-render the page');
check(await ev(() => document.getAnimations().filter((a) => a.animationName && a.animationName.indexOf('kd') === 0).length === 0), 'clicking the already-active tab starts no page text animation');
await click('.tab[data-tab="profile"]'); await waitFor(() => document.querySelector('#screen-profile').classList.contains('is-active')); await sleep(950);
check(await ev(() => !document.querySelector('#screen-profile').classList.contains('is-entering')), 'switching to another tab plays and then clears the page-entry motion');

/* ---------- nine preset themes plus custom color palette ---------- */
check((await count('.theme-option')) === 10, 'Profile shows nine preset themes and one custom theme slot');
for (const id of ['matcha', 'sunrise', 'sakura', 'oat', 'glacier']) {
  await click('.theme-option[data-theme-id="' + id + '"]'); await sleep(120);
  check((await getState()).appearance.themeId === id && await ev((v) => document.documentElement.dataset.theme === v, id), 'new preset ' + id + ' applies');
}
check((await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--lime').trim().toLowerCase())) === '#a9cfff', 'new glacier palette accents the whole app');
const motionAfterTheme = await ev(() => ({ title: getComputedStyle(document.querySelector('#profileTitle')).animationName, kd: document.getAnimations().filter((a) => a.animationName && a.animationName.indexOf('kd') === 0).length, entering: document.querySelector('#screen-profile').classList.contains('is-entering') }));
check(motionAfterTheme.title === 'none' && motionAfterTheme.kd === 0 && !motionAfterTheme.entering, 'changing a theme re-renders Profile without replaying page motion: ' + JSON.stringify(motionAfterTheme));
await ev(() => { window.__sameTabProfile = document.querySelector('#profileTitle'); return true; });
await click('.tab[data-tab="profile"]'); await sleep(100);
check(await ev(() => window.__sameTabProfile === document.querySelector('#profileTitle')), 'same-tab click after a button rerender also does not replace the DOM');
await setInput('#customBgColor', '#eaf2ff'); await setInput('#customBrandColor', '#243b6b'); await setInput('#customAccentColor', '#ffcf70');
await click('[data-action="apply-custom-theme"]'); await sleep(250);
st = await getState();
check(st.appearance.themeId === 'custom' && st.appearance.custom && st.appearance.custom.bg === '#eaf2ff' && st.appearance.custom.brand === '#243b6b' && st.appearance.custom.accent === '#ffcf70', 'custom palette colors are stored in state');
check(await ev(() => document.documentElement.dataset.theme === 'custom' && document.querySelectorAll('.theme-option.is-active').length === 1 && document.querySelector('.theme-option.is-active').getAttribute('data-theme-id') === 'custom'), 'custom theme becomes the single active theme');
const customTokens = await ev(() => { const s = getComputedStyle(document.documentElement); return { bg: s.getPropertyValue('--cream').trim().toLowerCase(), ink: s.getPropertyValue('--ink').trim().toLowerCase(), accent: s.getPropertyValue('--lime').trim().toLowerCase() }; });
check(customTokens.bg === '#eaf2ff' && customTokens.ink === '#243b6b' && customTokens.accent === '#ffcf70', 'custom background/primary/accent tokens drive the app palette: ' + JSON.stringify(customTokens));
check((await text('#currentThemeName')) === '自定义' && (await text('.toast-text')).includes('已应用自定义配色'), 'custom theme label and toast confirm the change');
await scrollToSelector('#themeCustomEditor', -120); await screenshot('15-profile-custom-theme.png');
const customBackup = await ev(() => { const K = window.Kilo, b = K.buildBackup(), ok = K.validateBackup(JSON.stringify(b)), bad = JSON.parse(JSON.stringify(b)); bad.appearance.custom.bg = 'red'; const badV = K.validateBackup(JSON.stringify(bad)); return { theme: b.appearance.themeId, colors: b.appearance.custom, ok: !!(ok.data && ok.data.appearance && ok.data.appearance.custom), bad: badV.error || '' }; });
check(customBackup.theme === 'custom' && customBackup.colors.bg === '#eaf2ff' && customBackup.ok && customBackup.bad.includes('自定义配色'), 'backup round-trips custom colors and rejects malformed custom colors');
await reloadKeep(); await sleep(380);
st = await getState();
check(st.appearance.themeId === 'custom' && st.appearance.custom && st.appearance.custom.accent === '#ffcf70' && await ev(() => document.documentElement.dataset.theme === 'custom' && getComputedStyle(document.documentElement).getPropertyValue('--cream').trim().toLowerCase() === '#eaf2ff'), 'custom theme survives a full reload');
const customRound = await ev(() => { const K = window.Kilo, e = K.encodeStoredState(K.state); const raw = JSON.parse(e); return { c: raw.c, theme: raw.t, n: raw.p.length }; });
check(Array.isArray(customRound.c) && customRound.c.length === 3 && customRound.theme === 'custom', 'compact v2 storage includes optional custom palette without changing its version');
await click('.tab[data-tab="profile"]'); await sleep(300);

/* ---------- birth date and sex are now easy to find in settings ---------- */
check((await count('#birthProfileCard')) === 1 && (await text('#birthProfileCard')).includes('体脂估算资料') && (await text('#birthProfileCard')).includes('未填写'), 'Profile has a visible body-fat estimate details card');
check(await ev(() => { const a = document.querySelector('#birthProfileCard'), b = document.querySelector('.theme-card'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'birth details card is placed before appearance settings');
await click('[data-action="edit-birth-profile"]'); await waitFor(() => document.querySelector('#profileSheet').classList.contains('is-open')); await sleep(280);
check(await ev(() => document.activeElement && document.activeElement.id === 'birthDateInput'), 'edit button opens settings focused on birth date');
check(await ev(() => { const b = document.querySelector('#birthDateInput').getBoundingClientRect(), g = document.querySelector('#goalInput').getBoundingClientRect(); return b.top < g.top; }), 'birth date and sex fields now sit above goals in the sheet');
await click('#profileSheet .sheet-close'); await sleep(220);

/* ---------- all five metrics are same-level inputs ---------- */
await click('.tab[data-tab="today"]'); await sleep(280);
await click('.hero-cta'); await waitFor(() => document.querySelector('#recordSheet').classList.contains('is-open')); await sleep(280);
const peer = await ev(() => {
  const fields = Array.from(document.querySelectorAll('#recordSheet .record-metric-field'));
  const widths = fields.map((f) => f.getBoundingClientRect().width);
  const labels = fields.map((f) => f.textContent.replace(/\s+/g, ' ').trim());
  return { count: fields.length, widths, sameWidth: Math.max.apply(null, widths) - Math.min.apply(null, widths) < 1, labels, outlineNone: fields.every((f) => f.querySelector('input')), weightSteps: document.querySelectorAll('.record-metric-weight .weight-step').length, legacy: document.querySelectorAll('.weight-field').length, vals: ['#weightInput', '#bodyFatInput', '#recordBmiInput', '#recordHeightInput', '#recordWaistInput'].map((s) => document.querySelector(s).value) };
});
check(peer.count === 5 && peer.sameWidth && peer.outlineNone, 'record sheet has five equal-width peer-level metric fields: ' + JSON.stringify(peer.widths));
check(peer.labels[0].includes('体重') && peer.labels[1].includes('体脂率') && peer.labels[2].includes('BMI') && peer.labels[3].includes('身高') && peer.labels[4].includes('腰围'), 'all five body metrics are presented in the same form grid');
check(peer.weightSteps === 2 && peer.legacy === 0, 'weight adjustment is a small in-field convenience inside the peer card, not a separate hero block');
check(peer.vals.every((v) => v === ''), 'a new record starts with every metric blank, including weight');
await screenshot('16-record-peers.png');
await ev(() => window.Kilo.closeRecordSheet(false)); await sleep(260);

/* ---------- chart ordering, card padding, range click lock, smooth-path overshoot safety ---------- */
await click('.tab[data-tab="trend"]'); await sleep(500);
check(await ev(() => { const i = document.querySelector('#screen-trend .bmi-card'); const m = document.querySelector('#bodyMetricsSection'); return i && m && !!(i.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'body-metrics snapshot is now above the body-metric curves');
const spacing = await ev(() => { const c = document.querySelector('#metric-height-card'); const cs = getComputedStyle(c); const r = c.getBoundingClientRect(); const m = c.querySelector('.metric-chart-meta').getBoundingClientRect(); return { top: parseFloat(cs.paddingTop), left: parseFloat(cs.paddingLeft), gap: m.left - r.left }; });
check(spacing.top >= 16 && spacing.left >= 14 && spacing.gap >= 14, 'metric curve card text has real padding away from its border: ' + JSON.stringify(spacing));
const clickable30 = await ev(() => { const w = document.querySelector('#trendChartWrap'); return { tab: w.getAttribute('tabindex'), tip: !!document.querySelector('#trendTip'), cls: w.classList.contains('is-static'), hint: document.querySelector('.chart-hint').textContent }; });
check(clickable30.tab === '0' && clickable30.tip && !clickable30.cls, '30-day chart allows point inspection');
for (const range of ['90d', '365d', 'all']) {
  await click('.segmented button[data-range="' + range + '"]'); await sleep(180);
  const before = await ev(() => window.Kilo.ui.trendSelectedId);
  const r = await ev(() => {
    const w = document.querySelector('#trendChartWrap'); const rr = w.getBoundingClientRect();
    w.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: rr.left + rr.width / 2, clientY: rr.top + rr.height / 2 }));
    w.focus();
    return { tab: w.getAttribute('tabindex'), tip: !!document.querySelector('#trendTip'), cls: w.classList.contains('is-static'), active: document.activeElement === w, hint: document.querySelector('.chart-hint').textContent, sheet: window.Kilo.ui.recordOpen };
  });
  await sleep(120);
  const after = await ev(() => window.Kilo.ui.trendSelectedId);
  check(r.cls && r.tab === null && !r.tip && !r.active && r.sheet === false && before === after && r.hint.includes('已关闭点选查看'), range + ' chart blocks point inspection and record selection: ' + JSON.stringify(r));
}
await click('.segmented button[data-range="7d"]'); await sleep(220);
check(await ev(() => document.querySelector('#trendChartWrap').getAttribute('tabindex') === '0' && !document.querySelector('#trendChartWrap').classList.contains('is-static') && !!document.querySelector('#trendTip')), '7-day chart restores point inspection');
await click('.segmented button[data-range="90d"]'); await sleep(220); await screenshot('17-trend-wide-static.png');
const smooth = await ev(() => {
  const pts = [87, 9, 2, 70].map((y, i) => ({ x: i * 10, y }));
  const d = window.Kilo.smoothPath(pts); const nums = d.match(/-?\d+(?:\.\d+)?/g).map(Number); let i = 2, startY = nums[1], violations = 0, segments = 0;
  while (i + 5 < nums.length) { const c1y = nums[i + 1], c2y = nums[i + 3], endY = nums[i + 5], lo = Math.min(startY, endY), hi = Math.max(startY, endY); if (c1y < lo - 0.011 || c1y > hi + 0.011 || c2y < lo - 0.011 || c2y > hi + 0.011) violations += 1; startY = endY; i += 6; segments += 1; }
  return { d, violations, segments };
});
check(smooth.segments === 3 && smooth.violations === 0, 'clamped smoothing keeps every Bezier control point inside its neighbouring data range (no overshoot at sharp turns): ' + JSON.stringify(smooth));
await click('.segmented button[data-range="30d"]'); await sleep(220);

/* ---------- registered display-language interface ---------- */
const langTest = await ev(() => {
  const K = window.Kilo, before = K.getLanguages().length;
  const entry = K.registerLanguage('eo', { native: 'Esperanto', sub: 'Esperanto', short: 'EO', htmlLang: 'eo' }, { '语言': 'Lingvo', '语言。': 'Lingvo.' });
  const old = K.state.language; K.state.language = 'eo'; K.persist(); K.applyLanguage('eo'); K.renderAll();
  return { before, entry, after: K.getLanguages().length, htmlLang: document.documentElement.lang, title: K.t('语言'), option: !!document.querySelector('.lang-option[data-lang="eo"]'), active: K.state.language, stored: JSON.parse(localStorage.getItem(K.STORE_KEY)).l, backupLanguage: K.buildBackup().language, validLanguage: K.validateBackup(JSON.stringify(K.buildBackup())).data && K.validateBackup(JSON.stringify(K.buildBackup())).data.language, date: K.formatDateLong(K.todayKey()), old: old };
});
check(langTest.before === 2 && langTest.after === 3 && langTest.entry && langTest.entry.id === 'eo', 'K.registerLanguage adds a display language to the registry');
check(langTest.htmlLang === 'eo' && langTest.title === 'Lingvo' && langTest.option && langTest.active === 'eo', 'a registered language can drive document lang, translation lookup and Profile options');
check(langTest.stored === 'eo' && langTest.backupLanguage === 'eo' && langTest.validLanguage === 'eo', 'registered language codes persist in compact storage and pass backup validation');
check(langTest.date.includes(',') && !langTest.date.includes('年'), 'registered non-Chinese languages get English date-name fallback instead of mixed Chinese dates: ' + langTest.date);
await ev(() => { const K = window.Kilo; K.state.language = 'zh'; K.persist(); K.applyLanguage('zh'); K.renderAll(); return true; });
await reloadFresh(); await sleep(300);

console.log('');
if (errors.length) console.log('BROWSER_ERRORS ' + JSON.stringify(errors, null, 2)); else console.log('BROWSER_ERRORS none');
check(errors.length === 0, 'no uncaught errors or console errors in the feedback flow');
console.log('FEEDBACK_E2E_OK ' + passed + ' checks passed');
cdp.close();
