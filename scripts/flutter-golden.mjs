// Regenerates the Dart data-layer golden fixtures from the legacy web core.
// Run from the repository root (or via flutter-migration worktree): node scripts/flutter-golden.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreRel = 'app/src/main/assets/www/js/core.js';
const corePath = path.join(root, coreRel);
const source = fs.readFileSync(corePath, 'utf8');

function loadLegacy() {
  const storage = new Map();
  const windowObj = {
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => { storage.set(key, String(value)); },
    },
  };
  const sandbox = { window: windowObj, console, Date, Math, JSON, Number, Object, Array, String, isFinite };
  vm.runInContext(source, vm.createContext(sandbox), { filename: coreRel });
  return windowObj.Kilo;
}

const K = loadLegacy();
// The Flutter target is the official clean build only: no demo data is bundled.
K.IS_CLEAN = true;
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const rec = (overrides = {}) => ({
  id: 'r-1', date: '2026-12-20', weight: 62.1, bodyFat: 26.4, time: '07:35', slot: 'morning',
  tags: ['空腹'], note: '', ...overrides,
});

// normalizeRecord: field validation, coercion, rounding and the legacy-slot fallback.
const recordInputs = [
  ['full record rounds weight and body fat', rec({ id: 'r-full', weight: '62.12345', bodyFat: 26.44, time: '07:35', tags: ['空腹', '运动后', '不存在', '空腹'], note: '睡眠不错' })],
  ['unknown time stays null even when legacy slot exists', rec({ id: 'r-unknown', time: null, slot: 'evening' })],
  ['empty time stays null', rec({ id: 'r-empty-time', time: '', slot: 'afternoon' })],
  ['missing time falls back to the legacy slot', { id: 'r-legacy', date: '2025-01-02', weight: 64.2, slot: 'evening' }],
  ['invalid non-empty time falls back to the legacy slot', rec({ id: 'r-bad-time', time: '25:99', slot: 'afternoon' })],
  ['invalid body fat is dropped but record remains', rec({ id: 'r-fat', bodyFat: 80 })],
  ['body fat below range is dropped', rec({ id: 'r-fat-low', bodyFat: 2.9 })],
  ['body fat boundaries are kept', rec({ id: 'r-fat-edge', bodyFat: 75 })],
  ['invalid date is rejected', rec({ id: 'r-date', date: '2026-02-30' })],
  ['weight below 30 is rejected', rec({ id: 'r-light', weight: 29.9999 })],
  ['weight above 300 is rejected', rec({ id: 'r-heavy', weight: 300.0001 })],
  ['weight boundaries are kept', rec({ id: 'r-weight-edge', weight: 300 })],
  ['numeric strings are coerced', rec({ id: 'r-coerce', weight: ' 62.4000 ' })],
  ['note is truncated to 60 code units', rec({ id: 'r-note', note: '字'.repeat(61) })],
  ['tags are filtered and capped at five', rec({ id: 'r-tags', tags: ['空腹', 'bad', '运动后', '大餐后', '正常饮食', '状态不错', '空腹'] })],
  ['half-way weight rounds up', rec({ id: 'r-half', weight: 62.12345 })],
  ['weight just below half-way rounds down', rec({ id: 'r-below-half', weight: 62.12344 })],
  ['time minute boundary maps to morning', rec({ id: 'r-t1', time: '09:59' })],
  ['time at 10:00 maps to afternoon', rec({ id: 'r-t2', time: '10:00' })],
  ['time at 17:59 maps to afternoon', rec({ id: 'r-t3', time: '17:59' })],
  ['time at 18:00 maps to evening', rec({ id: 'r-t4', time: '18:00' })],
];
const normalizeRecordCases = recordInputs.map(([name, input]) => ({ name, input, expected: K.normalizeRecord(clone(input)) }));

const profileInputs = [
  ['rounds goal to four decimals and height to integer', { goal: 58.98765, height: 165.4 }],
  ['non numeric strings fall back to defaults', { goal: 'abc', height: 'nope' }],
  ['values are clamped to the lower bounds', { goal: 10, height: 100 }],
  ['values are clamped to the upper bounds', { goal: 500, height: 300 }],
  ['null profile falls back to defaults', null],
  ['rounds height half up', { goal: 58.12344, height: 123.5 }],
  ['null goal and height clamp to lower bounds', { goal: null, height: null }],
];
const normalizeProfileCases = profileInputs.map(([name, input]) => ({ name, input, expected: K.normalizeProfile(input) }));

const stateInputs = [
  ['records are sorted and appearance and language survive', {
    records: [rec({ id: 'r-b', date: '2026-01-02', weight: 62.2 }), rec({ id: 'r-a', date: '2026-01-01', weight: 62.4 })],
    profile: { goal: 58.5, height: 168 }, appearance: { themeId: 'sea' }, language: 'en', sample: false, setupDone: true,
  }],
  ['invalid records are ignored and unknown appearance falls back to cream', {
    records: [null, rec({ id: 'r-bad-date', date: 'not-a-date' }), rec({ id: 'r-ok', date: '2026-01-03' }), rec({ id: 'r-bad-weight', date: '2026-01-04', weight: 10 })],
    profile: { goal: 60, height: 170 }, appearance: { themeId: 'neon' }, language: 'fr', sample: true, setupDone: false,
  }],
  ['duplicate dates keep the last input record', {
    records: [rec({ id: 'r-first', date: '2026-01-05', weight: 70 }), rec({ id: 'r-second', date: '2026-01-05', weight: 61 })],
    profile: { goal: 58, height: 165 }, sample: false, setupDone: true,
  }],
  ['legacy theme field is used when appearance is missing', {
    records: [], profile: { goal: 58, height: 165 }, theme: 'mist', sample: false, setupDone: true,
  }],
  ['absent profile falls back to defaults', { records: [], sample: false, setupDone: false }],
  ['clean build with sample records is not setup done', {
    records: [rec({})], profile: { goal: 58, height: 165 }, sample: true,
  }],
  ['clean build with untouched demo state discards setup done', {
    records: [], profile: { goal: 58, height: 165 }, sample: true, setupDone: true,
  }],
  ['missing records is not a valid state', { profile: { goal: 58, height: 165 } }],
  ['more than 2000 records is rejected', { records: Array.from({ length: 2001 }, (_, i) => rec({ id: 'r-' + i, date: '2026-01-01' })) }],
];
const normalizeStateCases = stateInputs.map(([name, input]) => ({
  name, input, isClean: true, expected: K.normalizeState(clone(input)),
}));

// encodeStoredState: exact localStorage v2 JSON produced from a normalized state.
const encodeInputs = [
  ['state with timed and unknown-time records', {
    records: [
      rec({ id: 'r-1', date: '2026-01-01', weight: 62.1234, bodyFat: 26.44, time: '07:35', tags: ['空腹', '运动后'], note: '第一条' }),
      rec({ id: 'r-2', date: '2026-01-02', weight: 62.4, bodyFat: null, time: null, slot: null, tags: [], note: '' }),
      rec({ id: 'r-3', date: '2026-01-03', weight: 61.9876, bodyFat: 25.5, time: '21:07', tags: ['正常饮食', '状态不错'], note: 'ok' }),
    ],
    profile: { goal: 58.9876, height: 168 }, appearance: { themeId: 'sea' }, language: 'en', sample: false, setupDone: true,
  }],
  ['clean empty state', K.createCleanState()],
];
const encodeCases = encodeInputs.map(([name, input]) => {
  const state = K.normalizeState(clone(input));
  return { name, input, expected: K.encodeStoredState(state), normalized: state };
});

// decodeStoredState followed by normalizeState: the effective state after reading localStorage v2.
const decodePayloads = [
  ['valid compact payload with mixed records', {
    v: 2,
    r: [
      ['r-1', '2026-01-01', 62.1234, 26.44, '07:35', 3, '第一条'],
      ['r-2', '2026-01-02', 62.4, 0, '', 0],
      ['r-3', '2026-01-03', 61.9876, 25.5, '23:59', 24, 'ok'],
      ['r-4', '2026-01-03', 61.1, 0, '', 0],
    ],
    p: [58.9876, 168], t: 'sea', s: 0, d: 1, l: 'en',
  }],
  ['invalid time in the compact row becomes unknown time', { v: 2, r: [['r-1', '2026-01-01', 62.1, 0, '25:00', 0]], p: [58, 165], t: 'cream', s: 0, d: 1, l: 'zh' }],
  ['short rows are skipped', { v: 2, r: [['r-short', '2026-01-01', 62.1, 0, ''], ['r-ok', '2026-01-02', 62.2, 0, '', 0]], p: [58, 165], t: 'cream', s: 0, d: 0, l: 'zh' }],
  ['unknown mask bits are ignored', { v: 2, r: [['r-1', '2026-01-01', 62.1, 0, '', 63]], p: [58, 165], t: 'cream', s: 0, d: 0, l: 'zh' }],
  ['missing profile and appearance fall back through normalization', { v: 2, r: [], s: 0, d: 0, l: 'zh' }],
  ['old schema number is not a compact payload', { v: 1, r: [], p: [58, 165], t: 'cream', s: 0, d: 1, l: 'zh' }],
];
const decodeCases = decodePayloads.map(([name, payload]) => {
  const decoded = K.decodeStoredState(clone(payload));
  return { name, payload, expected: decoded ? K.normalizeState(decoded) : null };
});

const helper = (fn, inputs) => inputs.map((input) => [input, fn(input)]);
const helpers = {
  round4: helper(K.round4, [62.12345, 62.12344, 62.1, 58, 0.30004, 300, -1.23445]),
  round1: helper(K.round1, [26.44, 26.45, 26.55, 75]),
  formatWeight: helper(K.formatWeight, [62.1, 62.1234, 62.4, 300]),
  formatWeightInput: helper(K.formatWeightInput, [62.1, 62.1234, 62.12345, 62, 58.9876]),
  signed: [[0, 2, K.signed(0, 2)], [0.004, 2, K.signed(0.004, 2)], [1.234, 2, K.signed(1.234, 2)], [-1.234, 2, K.signed(-1.234, 2)]],
  isValidTime: helper(K.isValidTime, ['00:00', '07:35', '23:59', '24:00', '7:35', '07:60', '', null]),
  slotForTime: helper(K.slotForTime, ['00:00', '07:35', '09:59', '10:00', '17:59', '18:00', '23:59']),
  timeForSlot: helper(K.timeForSlot, ['morning', 'afternoon', 'evening', 'other']),
  minutesToTime: helper(K.minutesToTime, [0, 455, 1439, 1440, -1]),
};

const fixtures = {
  source: { coreSha256: crypto.createHash('sha256').update(source).digest('hex'), core: coreRel },
  constants: {
    storeKey: K.STORE_KEY, tags: K.TAGS, slotLabels: K.SLOT_LABELS,
    defaultProfile: K.DEFAULT_PROFILE, themes: K.THEMES.map((t) => t.id),
  },
  normalizeRecord: normalizeRecordCases,
  normalizeProfile: normalizeProfileCases,
  normalizeState: normalizeStateCases,
  encode: encodeCases,
  decode: decodeCases,
  helpers,
};

const outPath = path.join(root, 'flutter/test/fixtures/state_codec_golden.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(fixtures, null, 2) + '\n', 'utf8');
console.log('Wrote ' + path.relative(root, outPath));
console.log('normalizeRecord=' + normalizeRecordCases.length + ' normalizeProfile=' + normalizeProfileCases.length + ' normalizeState=' + normalizeStateCases.length + ' encode=' + encodeCases.length + ' decode=' + decodeCases.length);
