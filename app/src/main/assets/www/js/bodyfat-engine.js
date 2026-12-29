(function (root) {
  'use strict';

  // KiloDiary 离线体脂估算引擎。所有参数是回测用工程初值，不是医学标准。
  var VERSION = 'kilo-bodyfat-2.0.0';
  var FORMULA_VERSION = 'kilo-bf-formulas-2.0.0';
  var PARAM_VERSION = 'kilo-bf-params-2026-12-29-a';
  var METRICS = ['height', 'waist', 'weight'];
  var DAY = 86400000;
  var MIN_BF = 3, MAX_BF = 75;
  var PARAMS = {
    physiologicalRange: [MIN_BF, MAX_BF],
    adultAgeAdjustment: [[30, -0.5], [40, 0], [50, 0.3], [60, 0.6], [121, 1.0]],
    calibration: {
      halfLifeDays: 90, minimumReferenceDates: 3, minimumDirectionAgreement: 0.75,
      maximumNormalizedMad: 3, globalClamp: 5,
      localTauDays: 35, minimumLocalReferences: 2,
      referenceConflictPp: 10
    },
    maxStalenessDays: { weight: 30, waist: 60, heightYouth: 365, heightAdult: 1825 },
    maxTrendExtrapolationDays: { weight: 14, waist: 30, height: 365 },
    maxInterpolationGapDays: { weight: 14, waist: 30, height: 365 },
    maxDailyDrift: { weight: 0.25, waist: 0.25, height: 0.2 },
    trendDecayDays: { weight: 14, waist: 30, height: 120 },
    dailyOutlierFloor: { weight: 1.2, waist: 3, height: 1 },
    windows: [7, 30, 90]
  };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function round(v, d) { var p = Math.pow(10, d == null ? 4 : d); return Math.round(v * p) / p; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pad2(v) { return String(v).padStart(2, '0'); }
  function validYmd(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var a = s.split('-').map(Number);
    var d = new Date(Date.UTC(a[0], a[1] - 1, a[2]));
    return !isNaN(d.getTime()) && d.getUTCFullYear() === a[0] && d.getUTCMonth() === a[1] - 1 && d.getUTCDate() === a[2];
  }
  function validTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function dayNum(s) { var a = s.split('-').map(Number); return Math.floor(Date.UTC(a[0], a[1] - 1, a[2]) / DAY); }
  function dateFromDay(n) { var d = new Date(n * DAY); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function dateOnly(v) {
    var s = typeof v === 'string' ? v.slice(0, 10) : '';
    return validYmd(s) ? s : null;
  }
  function median(values) {
    if (!values.length) return null;
    var s = values.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function mad(values, center) {
    if (!values.length) return null;
    var c = center == null ? median(values) : center;
    return median(values.map(function (v) { return Math.abs(v - c); }));
  }
  function mean(values) { return values.length ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null; }
  function hashString(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
  var PARAM_HASH = hashString(JSON.stringify(PARAMS));

  function ageInfo(birthDate, atDate) {
    if (!validYmd(birthDate) || !validYmd(atDate)) return null;
    var b = birthDate.split('-').map(Number), t = atDate.split('-').map(Number);
    var bt = Date.UTC(b[0], b[1] - 1, b[2]), tt = Date.UTC(t[0], t[1] - 1, t[2]);
    if (tt < bt) return null;
    var years = new Date(tt).getUTCFullYear() - b[0];
    var tm = new Date(tt).getUTCMonth(), td = new Date(tt).getUTCDate();
    if (tm < b[1] - 1 || (tm === b[1] - 1 && td < b[2])) years--;
    if (years < 0 || years > 120) return null;
    function anniversary(age) {
      var fullYear = b[0] + age;
      var dim = new Date(Date.UTC(fullYear, b[1], 0)).getUTCDate();
      return Date.UTC(fullYear, b[1] - 1, Math.min(b[2], dim));
    }
    var s = anniversary(years), e = anniversary(years + 1);
    var frac = (tt - s) / (e - s);
    if (!isFinite(frac)) frac = 0;
    frac = clamp(frac, 0, 1);
    return { completedYears: years, fraction: frac, ageYears: years + frac, elapsedDays: Math.round((tt - bt) / DAY) };
  }

  function requiredInputs(formulaId, sex) {
    if (formulaId === 'adult_female') return ['height', 'waist', 'weight'];
    if (formulaId === 'transition_17') return sex === 'female' ? ['age', 'sex', 'height', 'waist', 'weight'] : ['age', 'sex', 'height', 'waist'];
    if (formulaId === 'adult_male' || formulaId === 'rfm_15_17' || formulaId === 'rfmp_12_14') return ['age', 'sex', 'height', 'waist'];
    return [];
  }
  function confidenceRequiredInputs(formulaId, sex) {
    return requiredInputs(formulaId, sex).filter(function (m) { return m !== 'age' && m !== 'sex' && m !== 'height'; });
  }
  function formulaForAge(info, sex) {
    if (!info || (sex !== 'male' && sex !== 'female')) return null;
    var a = info.ageYears;
    if (a < 12 || a > 120) return null;
    if (a < 15) return 'rfmp_12_14';
    if (a < 17) return 'rfm_15_17';
    if (a < 18) return 'transition_17';
    return sex === 'male' ? 'adult_male' : 'adult_female';
  }
  function adultAdjustment(ageYears) {
    var a = Math.floor(ageYears + 1e-9);
    if (a < 30) return -0.5;
    if (a < 40) return 0;
    if (a < 50) return 0.3;
    if (a < 60) return 0.6;
    return 1.0;
  }
  function formulaValue(formulaId, d) {
    var sex = d && d.sex, h = d && d.height, w = d && d.weight, wa = d && d.waist, age = d && d.ageYears;
    if (sex !== 'male' && sex !== 'female') return { ok: false, missing: ['sex'] };
    if (!isNum(age)) return { ok: false, missing: ['age'] };
    var miss = [];
    function has(v) { return isNum(v) && isFinite(v) && v > 0; }
    if (!has(h)) miss.push('height');
    if (!has(wa)) miss.push('waist');
    if (formulaId === 'adult_female') { if (!has(w)) miss.push('weight'); }
    if (formulaId === 'transition_17' && sex === 'female') { if (!has(w)) miss.push('weight'); }
    if (!has(h) || !has(wa) || miss.length) return { ok: false, missing: miss };
    var raw = null, lambda = null, adj = 0, components = null;
    var female = sex === 'female';
    if (formulaId === 'rfmp_12_14') raw = 74 - 22 * (h / wa) + (female ? 5 : 0);
    else if (formulaId === 'rfm_15_17') raw = 64 - 20 * (h / wa) + (female ? 12 : 0);
    else if (formulaId === 'adult_male') { adj = adultAdjustment(age); raw = 10.14 + 0.52 * wa - 0.16 * h + adj; }
    else if (formulaId === 'adult_female') {
      var bmi = w / Math.pow(h / 100, 2);
      var base1 = 5.76 + 0.666 * bmi + 0.180 * wa;
      var base2 = 28.33 + 0.52 * wa - 0.19 * h;
      adj = adultAdjustment(age);
      raw = 0.65 * base1 + 0.35 * base2 + adj;
      components = { bmi: bmi, base1: base1, base2: base2, age_adjustment: adj };
    } else if (formulaId === 'transition_17') {
      lambda = clamp(0.5 + 0.5 * (age - 17), 0, 1);
      var teen = 64 - 20 * (h / wa) + (female ? 12 : 0);
      var adultPart;
      if (female) {
        var bmi2 = w / Math.pow(h / 100, 2);
        var a1 = 5.76 + 0.666 * bmi2 + 0.180 * wa;
        var a2 = 28.33 + 0.52 * wa - 0.19 * h;
        adj = adultAdjustment(age);
        adultPart = 0.65 * a1 + 0.35 * a2 + adj;
        components = { bmi: bmi2, base1: a1, base2: a2, teen: teen, adult: adultPart, lambda: lambda, age_adjustment: adj };
      } else {
        adj = adultAdjustment(age);
        adultPart = 10.14 + 0.52 * wa - 0.16 * h + adj;
        components = { teen: teen, adult: adultPart, lambda: lambda, age_adjustment: adj };
      }
      raw = (1 - lambda) * teen + lambda * adultPart;
    } else return { ok: false, missing: ['formula'] };
    if (!isNum(raw) || !isFinite(raw)) return { ok: false, missing: ['numeric'] };
    var out = { ok: true, formula_id: formulaId, raw_value: raw, age_adjustment: adj, lambda: lambda, components: components, clamped: false };
    if (raw < MIN_BF) { out.clamped = true; out.value = MIN_BF; }
    else if (raw > MAX_BF) { out.clamped = true; out.value = MAX_BF; }
    else out.value = raw;
    return out;
  }

  function eventId(prefix) { return (prefix || 'm') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
  function normalizeEvent(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    var kind = raw.kind || 'measurement';
    if (kind !== 'measurement' && kind !== 'correction' && kind !== 'retraction' && kind !== 'flag') return null;
    var id = typeof raw.id === 'string' && raw.id.length <= 100 ? raw.id : 'migrated-' + index + '-' + (raw.metric || kind);
    if (kind === 'retraction') {
      if (typeof raw.targetId !== 'string' || !raw.targetId) return null;
      return { id: id, kind: kind, targetId: raw.targetId, reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 240) : '', createdAt: raw.createdAt || null };
    }
    if (kind === 'flag') {
      if (typeof raw.targetId !== 'string' || !raw.targetId) return null;
      return { id: id, kind: kind, targetId: raw.targetId, quality: ['suspect', 'invalid', 'reported'].indexOf(raw.quality) >= 0 ? raw.quality : 'suspect', note: typeof raw.note === 'string' ? raw.note.slice(0, 240) : '', createdAt: raw.createdAt || null };
    }
    var metric = raw.metric;
    if (METRICS.indexOf(metric) < 0) return null;
    var value = Number(raw.value);
    if (!isFinite(value)) return null;
    if (metric === 'weight' && (value < 30 || value > 300)) return null;
    if (metric === 'waist' && (value < 30 || value > 300)) return null;
    if (metric === 'height' && (value < 80 || value > 250)) return null;
    if (!validYmd(raw.date)) return null;
    var time = validTime(raw.time) ? raw.time : null;
    var out = {
      id: id, kind: kind, metric: metric, value: round(value, 4), date: raw.date, time: time,
      measuredAt: typeof raw.measuredAt === 'string' ? raw.measuredAt : null,
      source: typeof raw.source === 'string' ? raw.source.slice(0, 60) : 'manual',
      method: typeof raw.method === 'string' ? raw.method.slice(0, 60) : 'manual_entry',
      quality: ['reported', 'valid', 'suspect', 'invalid'].indexOf(raw.quality) >= 0 ? raw.quality : 'reported',
      note: typeof raw.note === 'string' ? raw.note.slice(0, 240) : '',
      createdAt: raw.createdAt || null,
      recordId: typeof raw.recordId === 'string' ? raw.recordId : null
    };
    if (kind === 'correction') {
      if (typeof raw.supersedes !== 'string' || !raw.supersedes) return null;
      out.supersedes = raw.supersedes;
    }
    return out;
  }
  function normalizeLedger(events) {
    var out = [];
    if (!Array.isArray(events)) return { events: out, rejected: [] };
    var rejected = [], seen = {};
    for (var i = 0; i < events.length; i++) {
      var e = normalizeEvent(events[i], i);
      if (!e) { rejected.push(i); continue; }
      if (seen[e.id]) e.id = e.id + '-' + i;
      seen[e.id] = true;
      out.push(e);
    }
    return { events: out, rejected: rejected };
  }
  function resolveLedger(events) {
    var normalized = normalizeLedger(events);
    var active = {}, order = [], issues = [];
    function resolvedClone(e) { var c = Object.assign({}, e); Object.defineProperty(c, '__resolved', { value: true, enumerable: false }); return c; }
    normalized.events.forEach(function (e) {
      if (e.kind === 'measurement') {
        active[e.id] = resolvedClone(e); order.push(e.id);
      } else if (e.kind === 'correction') {
        if (!active[e.supersedes]) { issues.push('missing_correction_target:' + e.id); return; }
        delete active[e.supersedes];
        active[e.id] = resolvedClone(e); order.push(e.id);
      } else if (e.kind === 'retraction') {
        if (!active[e.targetId]) { issues.push('missing_retraction_target:' + e.id); return; }
        delete active[e.targetId];
      } else if (e.kind === 'flag') {
        if (!active[e.targetId]) { issues.push('missing_flag_target:' + e.id); return; }
        active[e.targetId].quality = e.quality;
        active[e.targetId].flag_note = e.note;
      }
    });
    var list = order.filter(function (id) { return !!active[id]; }).map(function (id) { return active[id]; });
    list.sort(function (a, b) { return a.date === b.date ? ((a.time || '00:00') < (b.time || '00:00') ? -1 : (a.time || '00:00') > (b.time || '00:00') ? 1 : 0) : (a.date < b.date ? -1 : 1); });
    return { active: list, byId: active, normalized: normalized.events, rejected: normalized.rejected, issues: issues };
  }

  function migrateLegacyRecords(records) {
    var out = [];
    (Array.isArray(records) ? records : []).forEach(function (r) {
      if (!r || !validYmd(r.date)) return;
      METRICS.forEach(function (metric) {
        if (!isNum(Number(r[metric])) || r[metric] == null || r[metric] === '') return;
        out.push({ id: 'legacy-' + r.id + '-' + metric, kind: 'measurement', metric: metric, value: Number(r[metric]), date: r.date,
          time: validTime(r.time) ? r.time : null, measuredAt: null, source: 'legacy_daily_record', method: 'legacy_record_migration',
          quality: 'reported', note: '', createdAt: 'migrated', recordId: r.id });
      });
    });
    return normalizeLedger(out).events;
  }
  function appendEvent(events, event) {
    var base = Array.isArray(events) ? events : [];
    var e = normalizeEvent(event, base.length);
    if (!e) return { ok: false, error: 'invalid_event', events: base.slice() };
    var list = base.slice(); list.push(e);
    return { ok: true, event: e, events: list };
  }
  function appendMeasurement(events, input) {
    var value = Object.assign({}, input || {}, { kind: 'measurement' });
    if (!value.id) value.id = eventId('m');
    if (!value.createdAt) value.createdAt = new Date().toISOString();
    return appendEvent(events, value);
  }
  function appendCorrection(events, targetId, patch, meta) {
    var r = resolveLedger(events);
    var old = r.byId[targetId];
    if (!old) return { ok: false, error: 'target_not_active', events: (events || []).slice() };
    var n = Object.assign({}, old, patch || {}, { id: (meta && meta.id) || eventId('c'), kind: 'correction', supersedes: targetId, createdAt: (meta && meta.createdAt) || new Date().toISOString() });
    if (patch && patch.metric && patch.metric !== old.metric) return { ok: false, error: 'metric_cannot_change', events: (events || []).slice() };
    var res = appendEvent(events, n);
    if (res.ok) res.superseded = targetId;
    return res;
  }
  function appendRetraction(events, targetId, meta) {
    return appendEvent(events, { id: (meta && meta.id) || eventId('x'), kind: 'retraction', targetId: targetId, reason: (meta && meta.reason) || '', createdAt: (meta && meta.createdAt) || new Date().toISOString() });
  }
  function appendFlag(events, targetId, quality, note, meta) {
    return appendEvent(events, { id: (meta && meta.id) || eventId('f'), kind: 'flag', targetId: targetId, quality: quality || 'suspect', note: note || '', createdAt: (meta && meta.createdAt) || new Date().toISOString() });
  }

  function emptyInput() { return { value: null, date: null, measured_at: null, age_days: null, source: 'none', method: 'none', estimated: true, time_span_days: null, quality: 'unavailable', aggregation: null, ids: [], count: 0 }; }
  function ensureActive(list) { if (!Array.isArray(list)) return []; if (list.some(function (x) { return x && x.__resolved; })) return list; return list.some(function (x) { return x && x.kind; }) ? resolveLedger(list).active : list; }
  function dailyAggregates(input, metric) {
    var active = ensureActive(input);
    var groups = {};
    active.forEach(function (m) {
      if (m.metric !== metric) return;
      if (m.quality === 'invalid') return;
      (groups[m.date] = groups[m.date] || []).push(m);
    });
    var keys = Object.keys(groups).sort();
    return keys.map(function (date) {
      var list = groups[date].slice().sort(function (a, b) { return (a.time || '00:00') < (b.time || '00:00') ? -1 : (a.time || '00:00') > (b.time || '00:00') ? 1 : 0; });
      var values = list.map(function (x) { return x.value; });
      var med = median(values), dev = mad(values, med);
      var threshold = Math.max(3 * 1.4826 * (dev || 0), PARAMS.dailyOutlierFloor[metric] || 1);
      var outliers = values.filter(function (v) { return Math.abs(v - med) > threshold; }).length;
      var times = list.map(function (x) { return x.time; }).filter(Boolean);
      return { metric: metric, date: date, count: list.length, validCount: list.length, median: round(med, 4), mean: round(mean(values), 4),
        min: Math.min.apply(null, values), max: Math.max.apply(null, values), mad: round(dev || 0, 4),
        firstTime: times.length ? times[0] : null, lastTime: times.length ? times[times.length - 1] : null,
        outlierCount: outliers, ids: list.map(function (x) { return x.id; }), suspectCount: list.filter(function (x) { return x.quality === 'suspect'; }).length };
    });
  }
  function theilSen(points) {
    if (!points || points.length < 2) return null;
    var slopes = [];
    for (var i = 0; i < points.length; i++) for (var j = i + 1; j < points.length; j++) {
      var dx = points[j].x - points[i].x;
      if (dx > 0) slopes.push((points[j].y - points[i].y) / dx);
    }
    return slopes.length ? median(slopes) : null;
  }
  function freshnessFor(metric, ageDays, age) {
    if (ageDays == null) return 'insufficient';
    if (ageDays === 0) return 'high';
    if (metric === 'weight') return ageDays <= 3 ? 'high' : ageDays <= 7 ? 'moderate' : 'low';
    if (metric === 'waist') return ageDays <= 7 ? 'high' : ageDays <= 14 ? 'moderate' : 'low';
    if (age && age.ageYears < 25) return ageDays <= 30 ? 'high' : ageDays <= 90 ? 'moderate' : 'low';
    return ageDays <= 90 ? 'high' : ageDays <= 365 ? 'moderate' : 'low';
  }
  function maxStaleness(metric, age, active, atDate) {
    if (metric === 'weight') return PARAMS.maxStalenessDays.weight;
    if (metric === 'waist') return PARAMS.maxStalenessDays.waist;
    if (age && age.ageYears < 25) return PARAMS.maxStalenessDays.heightYouth;
    // 成年人的旧身高只有近期历史稳定时才允许继续沿用。
    var hs = (active || []).filter(function (m) { return m.metric === 'height' && m.quality !== 'invalid' && m.date <= atDate; });
    var recent = hs.slice(-3).map(function (x) { return x.value; });
    return recent.length >= 2 && Math.max.apply(null, recent) - Math.min.apply(null, recent) <= 1 ? PARAMS.maxStalenessDays.heightAdult : PARAMS.maxStalenessDays.heightYouth;
  }
  function forwardValue(daily, atDate, metric, age, active) {
    if (!daily.length) return Object.assign(emptyInput(), { reason: 'no_' + metric + '_history' });
    var targetN = dayNum(atDate);
    var exact = daily.filter(function (d) { return d.date === atDate; })[0];
    if (exact) {
      return { value: exact.median, date: exact.date, measured_at: exact.date + (exact.lastTime ? 'T' + exact.lastTime : ''), age_days: 0,
        source: 'measured', method: 'daily_median', estimated: false, time_span_days: 0,
        quality: exact.outlierCount ? 'outlier_flagged' : 'reported', aggregation: 'daily_median', ids: exact.ids.slice(), count: exact.count,
        first_time: exact.firstTime, last_time: exact.lastTime, mad: exact.mad, outlier_count: exact.outlierCount, freshness: 'high' };
    }
    var before = null;
    for (var i = 0; i < daily.length; i++) { if (dayNum(daily[i].date) <= targetN) before = daily[i]; else break; }
    if (!before) return Object.assign(emptyInput(), { reason: 'no_prior_' + metric, target_date: atDate });
    var gap = targetN - dayNum(before.date);
    var limit = maxStaleness(metric, age, active, atDate);
    var out = { value: before.median, date: before.date, measured_at: before.date + (before.lastTime ? 'T' + before.lastTime : ''), age_days: gap,
      source: 'carried_forward', method: 'bounded_carry_forward', estimated: true, time_span_days: gap,
      quality: before.outlierCount ? 'outlier_flagged' : 'reported', aggregation: 'daily_median', ids: before.ids.slice(), count: before.count,
      first_time: before.firstTime, last_time: before.lastTime, mad: before.mad, outlier_count: before.outlierCount,
      freshness: freshnessFor(metric, gap, age), max_age_days: limit };
    if (gap > limit) return Object.assign(emptyInput(), { reason: 'stale_' + metric, age_days: gap, measured_at: out.measured_at, date: before.date, max_age_days: limit, freshness: 'insufficient' });
    var recent = daily.filter(function (d) { return d.date <= atDate && dayNum(d.date) >= dayNum(before.date) - 29; });
    var pts = recent.map(function (d) { return { x: dayNum(d.date), y: d.median }; });
    var span = pts.length && pts.length > 1 ? pts[pts.length - 1].x - pts[0].x : 0;
    var slope = pts.length >= 3 && span >= 7 ? theilSen(pts) : null;
    if (slope != null && gap <= PARAMS.maxTrendExtrapolationDays[metric] && isFinite(slope)) {
      var damp = Math.exp(-gap / (PARAMS.trendDecayDays[metric] || 30));
      var change = clamp(slope * gap * damp, -PARAMS.maxDailyDrift[metric] * gap, PARAMS.maxDailyDrift[metric] * gap);
      if (change !== 0) { out.value = round(before.median + change, 4); out.source = 'trend_extrapolation'; out.method = 'theil_sen_damped_extrapolation'; out.slope_per_day = round(slope, 4); }
    }
    return out;
  }
  function interpolateValue(daily, atDate, metric, age) {
    var targetN = dayNum(atDate), prev = null, next = null;
    for (var i = 0; i < daily.length; i++) {
      var n = dayNum(daily[i].date);
      if (n === targetN) return forwardValue(daily, atDate, metric, age);
      if (n < targetN) prev = daily[i]; else if (!next) next = daily[i];
    }
    if (prev && next) {
      var gap = next ? dayNum(next.date) - dayNum(prev.date) : Infinity;
      if (gap <= PARAMS.maxInterpolationGapDays[metric]) {
        var w = (targetN - dayNum(prev.date)) / gap;
        var val = prev.median + (next.median - prev.median) * w;
        return { value: round(val, 4), date: atDate, measured_at: null, age_days: null, source: 'interpolated', method: 'linear_between_bracketing_daily_medians',
          estimated: true, time_span_days: gap, quality: prev.outlierCount || next.outlierCount ? 'outlier_flagged' : 'reported', aggregation: 'daily_median',
          ids: prev.ids.concat(next.ids), count: prev.count + next.count, bracket: [prev.date, next.date], freshness: freshnessFor(metric, 0, age),
          warning: 'retrospective_interpolation_uses_future_bracketing_point' };
      }
    }
    return forwardValue(daily, atDate, metric, age);
  }
  function windowStats(daily, atDate, days) {
    var end = dayNum(atDate), start = end - days + 1;
    var list = daily.filter(function (d) { return dayNum(d.date) >= start && dayNum(d.date) <= end; });
    if (!list.length) return { days: days, available: false, reason: 'no_data', sampleCount: 0, rawCount: 0, coverageDays: 0, reliable: false, median: null, change: null, changePct: null, slopePerDay: null, dispersion: null };
    var vals = list.map(function (d) { return d.median; });
    var span = dayNum(list[list.length - 1].date) - dayNum(list[0].date);
    var reliable = list.length >= 3 && span >= Math.max(2, Math.ceil(days * 0.2)) && span >= days * 0.25;
    var p11 = theilSen(list.map(function (d) { return { x: dayNum(d.date), y: d.median }; }));
    var change = vals[vals.length - 1] - vals[0];
    return { days: days, available: true, sampleCount: list.length, rawCount: list.reduce(function (a, d) { return a + d.count; }, 0),
      coverageDays: span + 1, reliable: reliable, median: round(median(vals), 4), change: round(change, 4),
      changePct: vals[0] ? round(change / vals[0] * 100, 2) : null, slopePerDay: p11 == null ? null : round(p11, 5),
      dispersion: round(mad(vals) || 0, 4), from: list[0].date, to: list[list.length - 1].date };
  }
  function trendFeatures(active, atDate) {
    active = ensureActive(active);
    var out = {};
    METRICS.forEach(function (metric) {
      var daily = dailyAggregates(active, metric);
      var wins = {};
      PARAMS.windows.forEach(function (w) { wins[String(w)] = windowStats(daily, atDate, w); });
      out[metric] = wins;
    });
    return out;
  }
  function derivedFeatures(active, profile, atDate) {
    active = ensureActive(active);
    var age = ageInfo(profile && profile.birthDate, atDate);
    var daily = {}; METRICS.forEach(function (m) { daily[m] = dailyAggregates(active, m); });
    function val(m) {
      var v = forwardValue(daily[m], atDate, m, age, active);
      return v.value == null ? null : v.value;
    }
    var h = val('height'), w = val('weight'), wa = val('waist');
    var windows = trendFeatures(active, atDate);
    function pct(metric) { var s = windows[metric] && windows[metric]['30']; return s && s.reliable ? s.changePct : null; }
    var wp = pct('weight'), wap = pct('waist');
    var pattern = 'not_enough_trend_data';
    if (wp != null && wap != null) {
      var wUp = wp > 0.5, wDown = wp < -0.5, waUp = wap > 0.5, waDown = wap < -0.5;
      if (wUp && waUp) pattern = 'weight_up_waist_up';
      else if (wUp && !waUp && !waDown) pattern = 'weight_up_waist_stable';
      else if (wDown && waDown) pattern = 'weight_down_waist_down';
      else if (!wUp && !wDown && waDown) pattern = 'weight_stable_waist_down';
      else pattern = 'weight_waist_direction_mismatch';
    }
    return {
      at: atDate,
      bmi: w != null && h != null && h > 0 && w > 0 ? round(w / Math.pow(h / 100, 2), 2) : null,
      whtr: wa != null && h != null && h > 0 ? round(wa / h, 4) : null,
      waist_weight_ratio: wa != null && w != null && w > 0 ? round(wa / w, 4) : null,
      windows: windows,
      joint_change_30d: { pattern: pattern, weight_change_pct: wp, waist_change_pct: wap,
        note: 'descriptive_association_only_not_causal_not_body_composition' }
    };
  }

  function refContext(r) { return (r && (r.context || ((r.device || '') + '|' + (r.method || '')))) || 'default'; }
  function groupReferenceDays(refs) {
    var groups = {};
    (Array.isArray(refs) ? refs : []).forEach(function (r) {
      if (!r || !validYmd(r.date)) return;
      var v = Number(r.value != null ? r.value : r.bodyFat);
      if (!isFinite(v) || v < MIN_BF || v > MAX_BF) return;
      var ctx = refContext(r);
      var key = ctx + '|' + r.date;
      (groups[key] = groups[key] || []).push(Object.assign({}, r, { value: v, context: ctx }));
    });
    return Object.keys(groups).map(function (k) {
      var list = groups[k], vals = list.map(function (r) { return r.value; });
      return { date: list[0].date, context: list[0].context, value: round(median(vals), 4), count: list.length,
        ids: list.map(function (r) { return r.id || (r.date + ':' + r.context); }), qualities: list.map(function (r) { return r.quality || 'reported'; }) };
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  function rawInputs(active, daily, atDate, age) {
    var inputs = {}, used = [];
    METRICS.forEach(function (m) {
      var v = forwardValue(daily[m], atDate, m, age, active);
      inputs[m] = v; if (v.ids) used = used.concat(v.ids);
    });
    return { inputs: inputs, used_ids: used };
  }
  function weightedMedian(pairs) {
    if (!pairs.length) return null;
    var s = pairs.slice().sort(function (a, b) { return a.value - b.value; });
    var total = s.reduce(function (a, b) { return a + b.weight; }, 0);
    if (!total) return null;
    var cum = 0;
    for (var i = 0; i < s.length; i++) { cum += s[i].weight; if (cum >= total / 2) return s[i].value; }
    return s[s.length - 1].value;
  }
  function pchipSlopes(xs, ys) {
    var n = xs.length, h = [], d = [], m = [];
    for (var i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
    if (n === 2) return [d[0], d[0]];
    for (var j = 1; j < n - 1; j++) {
      if (d[j - 1] * d[j] <= 0) m[j] = 0;
      else { var w1 = 2 * h[j] + h[j - 1], w2 = h[j] + 2 * h[j - 1]; m[j] = (w1 + w2) / (w1 / d[j - 1] + w2 / d[j]); }
    }
    function edge(h0, h1, d0, d1) {
      var e = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (e * d0 <= 0) e = 0;
      else if (d0 * d1 <= 0 && Math.abs(e) > 3 * Math.abs(d0)) e = 3 * d0;
      return e;
    }
    m[0] = edge(h[0], h[1], d[0], d[1]);
    m[n - 1] = edge(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
    return m;
  }
  function pchipEval(xs, ys, m, x) {
    var n = xs.length;
    if (n === 1) return ys[0];
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    for (var i = 0; i < n - 1; i++) {
      if (x > xs[i + 1]) continue;
      var h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    }
    return ys[n - 1];
  }
  function localAdjustment(anchors, targetN) {
    if (!anchors || anchors.length < 2) return { enabled: false, adjustment: 0, reason: 'insufficient_local_references' };
    var xs = anchors.map(function (a) { return dayNum(a.date); }), ys = anchors.map(function (a) { return a.residual; });
    if (targetN < xs[0]) { var d0 = xs[0] - targetN; return { enabled: true, adjustment: ys[0] * Math.exp(-d0 / PARAMS.calibration.localTauDays), method: 'exponential_decay_before_boundary', distance_days: d0, inside: false }; }
    if (targetN > xs[xs.length - 1]) { var d1 = targetN - xs[xs.length - 1]; return { enabled: true, adjustment: ys[ys.length - 1] * Math.exp(-d1 / PARAMS.calibration.localTauDays), method: 'exponential_decay_after_boundary', distance_days: d1, inside: false }; }
    var slopes = pchipSlopes(xs, ys);
    return { enabled: true, adjustment: pchipEval(xs, ys, slopes, targetN), method: 'pchip_monotone_cubic', inside: true, distance_days: 0 };
  }

  function availabilityFromInputs(inputs, formulaId, age, sex) {
    var measured = [], estimated = [], missing = [];
    METRICS.forEach(function (m) { var i = inputs[m]; if (i && i.value != null) { if (i.estimated) estimated.push(m); else measured.push(m); } });
    var actualAtTarget = [];
    METRICS.forEach(function (m) { if (inputs[m] && inputs[m].source === 'measured' && inputs[m].age_days === 0) actualAtTarget.push(m); });
    var state = 'D';
    if (actualAtTarget.length === 3) state = 'A';
    else if (actualAtTarget.indexOf('height') >= 0 && actualAtTarget.indexOf('waist') >= 0 && actualAtTarget.indexOf('weight') < 0) state = 'B';
    else if (actualAtTarget.indexOf('waist') < 0 && actualAtTarget.indexOf('height') >= 0) state = 'C';
    else if (actualAtTarget.length === 0 && estimated.length > 0) state = 'E';
    return { level: state, measured_at_target: actualAtTarget, estimated, missing, formula_requirements: requiredInputs(formulaId, sex) };
  }
  function gradeMin(a, b) {
    var order = ['insufficient', 'low', 'moderate', 'high'];
    return order[Math.min(order.indexOf(a) < 0 ? 0 : order.indexOf(a), order.indexOf(b) < 0 ? 0 : order.indexOf(b))];
  }
  function freshnessRank(g) { return g === 'high' ? 3 : g === 'moderate' ? 2 : g === 'low' ? 1 : 0; }
  function buildConfidence(result, formulaId, inputs, age, calibration, flags, sampling) {
    var available = formulaId ? availabilityFromInputs(inputs, formulaId, age, result.sex) : { level: 'D', missing: [], estimated: [] };
    var confidenceInputs = formulaId ? confidenceRequiredInputs(formulaId, result.sex) : [];
    var completeness = 'insufficient';
    if (formulaId) {
      var absent = confidenceInputs.filter(function (m) { return !inputs[m] || inputs[m].value == null; });
      if (absent.length) completeness = 'insufficient';
      else if (confidenceInputs.some(function (m) { return inputs[m].estimated; })) completeness = 'moderate';
      else completeness = 'high';
    }
    var fresh = 'insufficient';
    if (formulaId) {
      var grades = confidenceInputs.map(function (m) { return inputs[m] ? inputs[m].freshness || 'insufficient' : 'insufficient'; });
      fresh = grades.length ? grades.reduce(gradeMin, 'high') : 'high';
    }
    var confidenceFlag = function (f) { return !f.metric || confidenceInputs.indexOf(f.metric) >= 0; };
    var confidenceFlags = (flags || []).filter(confidenceFlag);
    var quality = confidenceFlags.length ? 'low' : (confidenceInputs.some(function (m) { return inputs[m] && (inputs[m].quality === 'outlier_flagged' || inputs[m].quality === 'suspect'); }) ? 'moderate' : 'high');
    var applicability = !formulaId ? 'insufficient' : (formulaId === 'transition_17' || formulaId === 'rfm_15_17' || formulaId === 'rfmp_12_14') ? 'moderate' : 'high';
    var calibrationQuality = calibration && calibration.global_enabled ? (calibration.consistency && calibration.consistency.normalized_mad != null && calibration.consistency.normalized_mad <= 1.5 ? 'high' : 'moderate') : 'insufficient';
    var overall = 'high';
    [completeness, fresh, quality, applicability].forEach(function (g) { overall = gradeMin(overall, g); });
    if (formulaId) overall = gradeMin(overall, sampling || 'low');
    if (!calibration || !calibration.global_enabled) overall = gradeMin(overall, 'moderate');
    else overall = gradeMin(overall, calibrationQuality);
    if (confidenceInputs.some(function (m) { return inputs[m] && inputs[m].source === 'carried_forward'; })) overall = gradeMin(overall, 'low');
    if (!result.estimated) overall = 'insufficient';
    var hints = [];
    if (completeness === 'insufficient') hints.push('complete_missing_required_inputs');
    else if (completeness === 'moderate') hints.push('measure_required_inputs_on_target_day');
    if (fresh !== 'high' && freshnessRank(fresh) < freshnessRank('high')) hints.push('add_more_recent_measurements');
    if (sampling && sampling !== 'high') hints.push('measure_the_required_metrics_more_often_in_the_last_30_days');
    if (quality !== 'high') hints.push('review_quality_flags_and_measurement_conditions');
    if (applicability === 'moderate') hints.push('youth_or_transition_formula_needs_external_validation');
    if (!calibration || !calibration.global_enabled) {
      if (!calibration || !calibration.reference_count || calibration.reference_count < PARAMS.calibration.minimumReferenceDates) hints.push('add_at_least_three_reference_dates_in_same_formula_and_context');
      else hints.push('use_consistent_references_same_conditions_and_formula');
    } else {
      if (calibrationQuality !== 'high') hints.push('reduce_reference_bias_variation_for_better_calibration_confidence');
      if (!calibration.local_enabled) hints.push('add_more_reference_dates_for_local_adjustment');
    }
    hints = Array.from(new Set(hints));
    var notes = ['population_formula_is_not_a_personal_accuracy_guarantee', 'no_calibrated_personal_prediction_interval'];
    if (formulaId === 'transition_17') notes.push('age_transition_is_engineering_smoothing_not_validated_physiology');
    if (formulaId === 'rfmp_12_14' || formulaId === 'rfm_15_17') notes.push('youth_formula_external_validation_required');
    if (available.estimated.length) notes.push('estimated_inputs:' + available.estimated.join(','));
    if (!calibration || !calibration.global_enabled) notes.push('individual_calibration_not_enabled');
    if (confidenceFlags.length) notes.push('quality_flags_present');
    if (confidenceFlags.some(function (f) { return f.type === 'large_change' || f.type === 'within_day_dispersion'; })) notes.push('recent_measurement_variability_may_not_reflect_body_fat');
    return { level: overall, data_completeness: completeness, data_freshness: fresh, data_quality: quality,
      formula_applicability: applicability, calibration_quality: calibrationQuality,
      sampling_quality: sampling || 'unknown', uncertainty_notes: notes, improvement_hints: hints };
  }

  function chooseCalibrationContext(candidates, requested) {
    if (requested) return candidates.filter(function (c) { return c.context === requested; });
    var counts = {};
    candidates.forEach(function (c) { counts[c.context] = (counts[c.context] || 0) + 1; });
    var best = null;
    Object.keys(counts).forEach(function (k) { if (best == null || counts[k] > counts[best] || (counts[k] === counts[best] && k > best)) best = k; });
    return best == null ? [] : candidates.filter(function (c) { return c.context === best; });
  }

  function detectQuality(input) {
    var active = ensureActive(input);
    var flags = [];
    METRICS.forEach(function (metric) {
      var daily = dailyAggregates(active, metric);
      daily.forEach(function (d, i) {
        if (d.outlierCount > 0) flags.push({ type: 'within_day_dispersion', severity: 'warning', metric: metric, date: d.date, message: 'same_day_dispersion_above_robust_threshold', ids: d.ids.slice() });
        var raw = active.filter(function (a) { return a.metric === metric && a.date === d.date && a.quality !== 'invalid'; });
        var seen = {};
        raw.forEach(function (a) { var k = (a.time || '') + '|' + a.value; if (seen[k]) flags.push({ type: 'duplicate_record_suspected', severity: 'info', metric: metric, date: d.date, message: 'same_value_same_time_suspected_duplicate', ids: [seen[k], a.id] }); else seen[k] = a.id; });
        if (i > 0) {
          var prev = daily[i - 1], gap = dayNum(d.date) - dayNum(prev.date), delta = d.median - prev.median;
          var threshold = metric === 'weight' ? 2.5 : metric === 'waist' ? 10 : 2.5;
          var maxGap = metric === 'weight' ? 2 : metric === 'waist' ? 7 : 30;
          if (gap <= maxGap && Math.abs(delta) > threshold) flags.push({ type: metric === 'height' ? 'implausible_height_change' : 'large_change', severity: 'warning', metric: metric, date: d.date, previous_date: prev.date, delta: round(delta, 2), message: 'large_short_term_change_check_measurement_conditions', ids: d.ids.concat(prev.ids) });
        }
      });
      active.forEach(function (a) { if (a.metric !== metric || a.quality !== 'suspect') return; flags.push({ type: 'record_flagged_suspect', severity: 'info', metric: metric, date: a.date, message: 'user_or_quality_flag_suspect', ids: [a.id] }); });
    });
    return flags;
  }

  function refusal(base, code, notes) { return Object.assign(base, { estimated: false, bf_percent: null, reason: code, warnings: (base.warnings || []).concat(notes || []) }); }

  function estimate(params) {
    params = params || {};
    var events = params.events || params.measurements || [];
    var profile = params.profile || params.person || {};
    var atDate = dateOnly(params.at || params.date || params.estimatedAt);
    var opts = params.options || {};
    var resolved = resolveLedger(events);
    var active = resolved.active;
    var base = {
      estimated_at: atDate, estimated: false, bf_percent: null, raw_bf_percent: null, formula_id: null,
      algorithm_version: VERSION, formula_version: FORMULA_VERSION, parameter_version: PARAM_VERSION, parameter_hash: PARAM_HASH,
      inputs: { height: emptyInput(), waist: emptyInput(), weight: emptyInput() },
      time_series: { daily_aggregation: 'median', trend_method: 'theil_sen_window_robust_median', used_extrapolation: false },
      calibration: { global_enabled: false, local_enabled: false, reference_count: 0, global_adjustment: 0, local_adjustment: 0 },
      confidence: { level: 'insufficient', data_completeness: 'insufficient', data_freshness: 'insufficient', data_quality: 'insufficient', formula_applicability: 'insufficient', calibration_quality: 'insufficient', uncertainty_notes: [], improvement_hints: [] },
      warnings: [], used_record_ids: [], quality_flags: [], algorithm_version_map: { estimator: VERSION, formulas: FORMULA_VERSION, parameters: PARAM_VERSION, source: 'local-only' }
    };
    if (!atDate) return refusal(base, 'invalid_target_date', ['invalid_estimated_at']);
    var age = ageInfo(profile.birthDate, atDate);
    var sex = profile.sex === 'male' || profile.sex === 'female' ? profile.sex : null;
    if (!age || !sex) return refusal(base, !age ? 'missing_or_invalid_birth_date' : 'missing_sex', ['age_and_sex_required']);
    var formulaId = formulaForAge(age, sex);
    base.sex = sex; base.age_years = round(age.ageYears, 4); base.age_completed_years = age.completedYears;
    if (!formulaId) return refusal(base, 'age_outside_supported_formulas', ['no_validated_formula_for_this_age']);
    base.formula_id = formulaId;
    var daily = {}; METRICS.forEach(function (m) { daily[m] = dailyAggregates(active, m); });
    var ri = rawInputs(active, daily, atDate, age);
    var inputs = ri.inputs;
    if (inputs.height.value == null && isNum(Number(profile.height)) && Number(profile.height) > 0) {
      inputs.height = { value: Number(profile.height), date: null, measured_at: null, age_days: null, source: 'profile_baseline', method: 'profile_height_not_measurement', estimated: true, time_span_days: null, quality: 'profile_input', freshness: 'low', ids: [] };
      base.warnings.push('height_from_profile_baseline_not_measured');
    }
    base.inputs = inputs;
    var rawEval = formulaValue(formulaId, { sex: sex, ageYears: age.ageYears, height: inputs.height.value, waist: inputs.waist.value, weight: inputs.weight.value });
    if (!rawEval.ok) {
      base.missing_inputs = rawEval.missing || [];
      var flagList = detectQuality(active.filter(function (m) { return m.date <= atDate; }));
      base.quality_flags = flagList;
      base.confidence = buildConfidence(base, formulaId, inputs, age, base.calibration, flagList, 'unknown');
      return refusal(base, 'formula_requires_missing_input:' + (rawEval.missing || []).join(','), ['do_not_substitute_unvalidated_formula:' + formulaId]);
    }
    base.raw_bf_percent = round(rawEval.value, 1);
    base.raw_bf_unrounded = round(rawEval.raw_value, 4);
    base.formula_clamped = !!rawEval.clamped;
    if (rawEval.clamped) base.warnings.push('formula_result_outside_physiologic_guardrail');
    if (rawEval.components) base.formula_components = rawEval.components;

    var refs = Array.isArray(params.references) ? params.references : [];
    var grouped = groupReferenceDays(refs).filter(function (g) { return g.date < atDate; });
    var refCandidate = [];
    grouped.forEach(function (g) {
      var a = ageInfo(profile.birthDate, g.date); if (!a) return;
      var fid = formulaForAge(a, sex); if (fid !== formulaId) return;
      var d = {}; METRICS.forEach(function (m) { d[m] = daily[m]; });
      var x = rawInputs(active, d, g.date, a); var rawRef = formulaValue(formulaId, { sex: sex, ageYears: a.ageYears, height: x.inputs.height.value, waist: x.inputs.waist.value, weight: x.inputs.weight.value });
      if (!rawRef.ok) return;
      refCandidate.push({ id: g.ids[0], date: g.date, value: g.value, context: g.context, raw: rawRef.value, source_ids: x.used_ids });
    });
    var contextRefs = chooseCalibrationContext(refCandidate, opts.calibrationContext);
    var calibration = { global_enabled: false, local_enabled: false, reference_count: contextRefs.length, reference_ids: contextRefs.map(function (c) { return c.id; }), global_adjustment: 0, local_adjustment: 0, context: contextRefs.length ? contextRefs[0].context : (opts.calibrationContext || null), formula_id: formulaId, consistency: { normalized_mad: null, direction_agreement: null, weighted_median_before_clamp: null }, reasons: [] };
    if (opts.calibrate === false) calibration.reasons.push('calibration_disabled_by_option');
    else if (!contextRefs.length) calibration.reasons.push('no_reference_points_for_formula_and_context');
    else if (contextRefs.length < PARAMS.calibration.minimumReferenceDates) calibration.reasons.push('insufficient_reference_dates');
    else {
      var targetN = dayNum(atDate);
      var deltas = contextRefs.map(function (c) { return { value: c.value - c.raw, weight: Math.pow(0.5, (targetN - dayNum(c.date)) / PARAMS.calibration.halfLifeDays), context: c, raw: c.raw }; });
      var nonzeroDir = deltas.filter(function (d) { return Math.abs(d.value) > 1e-9; });
      var pos = nonzeroDir.filter(function (d) { return d.value > 0; }).length, neg = nonzeroDir.length - pos;
      var agreement = nonzeroDir.length ? Math.max(pos, neg) / nonzeroDir.length : 0;
      var normMad = 1.4826 * (mad(deltas.map(function (d) { return d.value; })) || 0);
      calibration.consistency.normalized_mad = round(normMad, 3);
      calibration.consistency.direction_agreement = round(agreement, 3);
      calibration.reference_count = contextRefs.length;
      var medianDelta = median(deltas.map(function (d) { return d.value; }));
      calibration.consistency.weighted_median_before_clamp = round(weightedMedian(deltas), 4);
      var condition = contextRefs.length >= PARAMS.calibration.minimumReferenceDates && agreement >= PARAMS.calibration.minimumDirectionAgreement && normMad <= PARAMS.calibration.maximumNormalizedMad;
      if (!condition) calibration.reasons.push('inconsistent_or_insufficient_references_for_global_calibration');
      else {
        var rawDelta = weightedMedian(deltas);
        calibration.global_adjustment = round(clamp(rawDelta, -PARAMS.calibration.globalClamp, PARAMS.calibration.globalClamp), 4);
        calibration.global_clamped = Math.abs(rawDelta) > PARAMS.calibration.globalClamp;
        calibration.global_enabled = true;
        calibration.reference_ids = contextRefs.map(function (c) { return c.id; });
        // 局部残差必须基于已经过全局偏移后的结果重新计算，不能重复补偿同一偏差。
        var anchors = contextRefs.map(function (c) {
          var calibrated = c.raw + calibration.global_adjustment;
          return { date: c.date, residual: c.value - calibrated, raw: c.raw, measured: c.value, id: c.id };
        });
        calibration.local_delta_count = anchors.length;
        if (anchors.length >= PARAMS.calibration.minimumLocalReferences) {
          var local = localAdjustment(anchors, targetN);
          calibration.local_enabled = !!local.enabled;
          calibration.local_adjustment = local.enabled ? round(local.adjustment, 4) : 0;
          calibration.local_method = local.method || null;
          calibration.local_inside_range = local.inside == null ? null : local.inside;
          calibration.local_distance_days = local.distance_days == null ? null : local.distance_days;
        } else calibration.reasons.push('insufficient_local_reference_points');
      }
    }
    base.calibration = calibration;
    var bf = rawEval.value + (calibration.global_enabled ? calibration.global_adjustment : 0) + (calibration.local_enabled ? calibration.local_adjustment : 0);

    // 目标日期有用户有效的实测体脂参考点时，保留原值，不用模型估计覆盖。
    var targetRefs = groupReferenceDays(refs).filter(function (g) { return g.date === atDate; });
    var targetRef = null;
    if (opts.calibrate !== false && targetRefs.length) {
      targetRef = targetRefs.filter(function (g) { return g.context === calibration.context; })[0] || targetRefs[0];
      if (targetRefs.length > 1) base.warnings.push('multiple_reference_contexts_on_target_date_use_single_primary_context');
    }
    if (targetRef) {
      base.reference_value = targetRef.value; base.bf_percent = round(targetRef.value, 1); base.is_reference_point = true;
      base.raw_difference_from_reference = round(rawEval.value - targetRef.value, 1);
      base.warnings.push('value_is_measured_reference_not_a_model_estimate');
      if (Math.abs(rawEval.raw_value - targetRef.value) > PARAMS.calibration.referenceConflictPp) base.warnings.push('reference_conflict_gt_10pp_review_measurement_conditions');
      bf = targetRef.value;
    } else {
      if (bf < MIN_BF) { bf = MIN_BF; base.warnings.push('estimate_clamped_lower_physiologic_guardrail'); }
      if (bf > MAX_BF) { bf = MAX_BF; base.warnings.push('estimate_clamped_upper_physiologic_guardrail'); }
      base.bf_percent = round(bf, 1);
      base.is_reference_point = false;
    }
    base.estimated = true;
    base.calibrated = !!(calibration.global_enabled || calibration.local_enabled) && !base.is_reference_point;
    base.bf_unrounded = round(bf, 4);
    var flags = detectQuality(active.filter(function (m) { return m.date <= atDate; })); base.quality_flags = flags;
    var usedSet = new Set(ri.used_ids);
    var relevantFlags = flags.filter(function (f) { return (f.ids || []).some(function (id) { return usedSet.has(id); }); });
    base.used_record_ids = Array.from(new Set(ri.used_ids));
    base.time_series = {
      sampling_quality: (function () {
        var requiredMetrics = confidenceRequiredInputs(formulaId, sex).filter(function (m) { return METRICS.indexOf(m) >= 0; });
        if (!requiredMetrics.length) return 'low';
        var recentCounts = requiredMetrics.map(function (m) {
          return (daily[m] || []).filter(function (d) { return dayNum(d.date) >= dayNum(atDate) - 29 && dayNum(d.date) <= dayNum(atDate); }).length;
        });
        var least = Math.min.apply(null, recentCounts);
        return least >= 8 ? 'high' : least >= 4 ? 'moderate' : 'low';
      })(),
      daily_aggregation: 'median', trend_method: 'theil_sen_window_robust_median',
      used_extrapolation: ['trend_extrapolation', 'carried_forward', 'profile_baseline'].some(function (s) { return ['height', 'waist', 'weight'].some(function (m) { return inputs[m].source === s; }); }),
      windows: {},
      intervals: { height: inputs.height.age_days, waist: inputs.waist.age_days, weight: inputs.weight.age_days }
    };
    PARAMS.windows.forEach(function (w) { base.time_series.windows[String(w)] = {}; METRICS.forEach(function (m) { base.time_series.windows[String(w)][m] = windowStats(daily[m], atDate, w); }); });
    var inputState = availabilityFromInputs(inputs, formulaId, age, sex); base.input_state = inputState.level;
    base.confidence = buildConfidence(base, formulaId, inputs, age, calibration, relevantFlags, base.time_series.sampling_quality);
    if (flagListNeeds(flags, inputs)) base.warnings.push('quality_flags_require_review_not_deletion');
    if (calibration.reasons.length) base.warnings = base.warnings.concat(calibration.reasons);
    if (base.time_series.used_extrapolation) base.warnings.push('one_or_more_inputs_are_estimated_not_measured');
    base.warnings = Array.from(new Set(base.warnings));
    return base;
  }
  function flagListNeeds(flags, inputs) {
    return flags.some(function (f) { return (inputs[f.metric] && inputs[f.metric].ids && inputs[f.metric].ids.indexOf(f.ids[0]) >= 0); });
  }

  function qualityMetrics(rows, pick) {
    var v = rows.map(pick).filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return { n: 0, mae: null, rmse: null, mean_bias: null };
    var err = v.map(function (x) { return x.error; });
    return { n: v.length, mae: round(mean(err.map(Math.abs)), 3), rmse: round(Math.sqrt(mean(err.map(function (e) { return e * e; }))), 3), mean_bias: round(mean(err), 3) };
  }
  function groupMetrics(rows, keyFn) {
    var g = {};
    rows.forEach(function (r) { var k = keyFn(r); (g[k] = g[k] || []).push(r); });
    var out = {};
    Object.keys(g).sort().forEach(function (k) { out[k] = qualityMetrics(g[k], function (r) { return r.error; }); });
    return out;
  }
  function backtest(params) {
    params = params || {};
    var events = params.events || []; var profile = params.profile || {}; var refs = Array.isArray(params.references) ? params.references : [];
    var grouped = groupReferenceDays(refs).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var rows = [];
    for (var i = 0; i < grouped.length; i++) {
      var target = grouped[i];
      var prior = grouped.slice(0, i);
      var est = estimate({ events: events, profile: profile, at: target.date, references: prior, options: { calibrate: true, calibrationContext: params.calibrationContext } });
      if (!est.estimated) { rows.push({ date: target.date, actual: target.value, predicted: null, error: null, skipped: est.reason }); continue; }
      rows.push({ date: target.date, actual: target.value, predicted: est.bf_percent, raw: est.raw_bf_percent, error: round(est.bf_percent - target.value, 4), raw_error: est.raw_bf_percent == null ? null : round(est.raw_bf_percent - target.value, 4), formula_id: est.formula_id, calibration_global: est.calibration.global_enabled, calibration_local: est.calibration.local_enabled, input_state: est.input_state, freshness: est.confidence.data_freshness, sampling: est.time_series.sampling_quality, age_years: est.age_years });
    }
    var valid = rows.filter(function (r) { return r.error != null; });
    function qm(pick) { var v = valid.map(pick).filter(function (x) { return x != null && isFinite(x); }); if (!v.length) return { n: 0, mae: null, rmse: null, mean_bias: null }; return { n: v.length, mae: round(mean(v.map(Math.abs)), 3), rmse: round(Math.sqrt(mean(v.map(function (e) { return e * e; }))), 3), mean_bias: round(mean(v), 3) }; }
    var before = qm(function (r) { return r.raw_error; }), after = qm(function (r) { return r.error; });
    return { algorithm_version: VERSION, formula_version: FORMULA_VERSION, parameter_version: PARAM_VERSION, parameter_hash: PARAM_HASH,
      methodology: 'chronological_rolling_origin', reference_points: grouped.length, evaluated: valid.length, skipped: rows.length - valid.length,
      all: after, before_calibration: before, after_calibration: after,
      calibration_delta: { mae: before.mae == null || after.mae == null ? null : round(after.mae - before.mae, 3), rmse: before.rmse == null || after.rmse == null ? null : round(after.rmse - before.rmse, 3), mean_bias: before.mean_bias == null || after.mean_bias == null ? null : round(after.mean_bias - before.mean_bias, 3) },
      by_formula: groupMetrics(valid, function (r) { return r.formula_id; }),
      by_input_state: groupMetrics(valid, function (r) { return r.input_state; }),
      by_age_band: groupMetrics(valid, function (r) { return r.formula_id; }),
      by_freshness: groupMetrics(valid, function (r) { return r.freshness; }),
      by_sampling: groupMetrics(valid, function (r) { return r.sampling; }),
      calibration_before_after: { before: before, after: after },
      rows: rows, limitations: ['observational_reanalysis_not_clinical_validation', 'calibration_improvement_must_be_judged_on_withheld_future_points', 'small_or_zero_sample_groups_are_not_evidence_of_accuracy'] };
  }

  var api = {
    VERSION: VERSION, FORMULA_VERSION: FORMULA_VERSION, PARAM_VERSION: PARAM_VERSION, PARAM_HASH: PARAM_HASH, PARAMS: PARAMS, METRICS: METRICS,
    ageInfo: ageInfo, formulaForAge: formulaForAge, formulaValue: formulaValue, requiredInputs: requiredInputs, adultAdjustment: adultAdjustment,
    normalizeLedger: normalizeLedger, resolveLedger: resolveLedger, migrateLegacyRecords: migrateLegacyRecords,
    appendMeasurement: appendMeasurement, appendCorrection: appendCorrection, appendRetraction: appendRetraction, appendFlag: appendFlag,
    dailyAggregates: dailyAggregates, trendFeatures: trendFeatures, windowStats: windowStats, derivedFeatures: derivedFeatures,
    forwardValue: forwardValue, interpolateValue: interpolateValue, detectQuality: detectQuality,
    estimate: estimate, backtest: backtest, groupReferenceDays: groupReferenceDays,
    localAdjustment: localAdjustment, pchipSlopes: pchipSlopes, pchipEval: pchipEval, weightedMedian: weightedMedian,
    compareBacktests: function (a, b) { return { a: a && a.algorithm_version, b: b && b.algorithm_version, before: a && a.all, after: b && b.all }; }
  };
  root.KiloBodyFat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
