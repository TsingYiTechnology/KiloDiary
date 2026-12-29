(function () {
  'use strict';
  var K = window.Kilo;

  K.ui.actions.range = function (el) {
    K.ui.trendRange = el.getAttribute('data-range') || '30d';
    K.ui.trendSelectedId = null;
    K.refreshTrendRange();
  };
  K.ui.actions['range-all'] = function () {
    K.ui.trendRange = 'all';
    K.ui.trendSelectedId = null;
    K.refreshTrendRange();
  };

  function trendAria(model, selected) {
    if (!selected) return K.t('体重趋势图，') + K.t(model.spec.label) + K.t('，暂无记录。');
    return K.t('体重趋势图，') + K.t(model.spec.label) + K.t('，共 ') + model.points.length + K.t(' 条记录。当前：') +
      K.formatCn(selected.date, false) + K.t('，') + K.recordWhenText(selected) + K.t('，') + K.formatWeight(selected.weight) + K.t(' 公斤') +
      K.t('。使用左右方向键可切换记录。');
  }
  K.trendAria = trendAria;

  function findPoint(model, id) {
    if (!model || !model.points) return null;
    for (var i = 0; i < model.points.length; i++) {
      if (model.points[i].id === id) return model.points[i];
    }
    return null;
  }

  K.trendInspectable = function (rangeId) { return rangeId === '7d' || rangeId === '30d'; };

  K.updateTrendSelection = function (id, model) {
    var wrap = K.$('#trendChartWrap');
    if (!wrap) return;
    model = model || K.chartModel(K.ui.trendRange);
    var target = findPoint(model, id);
    if (!target) return;
    K.ui.trendSelectedId = id;
    var dense = model.points.length > 26;
    K.$$('.chart-point', wrap).forEach(function (dot) {
      var on = dot.getAttribute('data-point-id') === id;
      dot.classList.toggle('is-selected', on);
      dot.setAttribute('r', on ? '5.2' : (dense ? '2.4' : '3.1'));
      if (dot.parentNode) dot.parentNode.appendChild(dot);
    });
    var cross = K.$('#trend-crosshair');
    if (cross) {
      cross.setAttribute('x1', target.x.toFixed(2));
      cross.setAttribute('x2', target.x.toFixed(2));
    }
    var tip = K.$('#trendTip');
    if (tip) {
      tip.hidden = false;
      tip.style.left = 'clamp(66px, ' + ((target.x / model.W) * 100).toFixed(2) + '%, calc(100% - 66px))';
      tip.style.top = ((target.y / model.H) * 100).toFixed(2) + '%';
      var tw = K.$('#trendTipWeight');
      var tm = K.$('#trendTipMeta');
      if (tw) tw.textContent = K.formatWeight(target.weight);
      if (tm) tm.textContent = K.formatCn(target.date, false) + (K.recordHasTime(target) ? ' ' : ' · ') + K.recordWhenText(target);
    }
    wrap.setAttribute('data-selected-id', id);
    wrap.setAttribute('aria-label', trendAria(model, target));
  };

  function bindTrendChart(model) {
    var wrap = K.$('#trendChartWrap');
    if (!wrap || !model.points.length) return;
    if (!K.trendInspectable(K.ui.trendRange)) return;
    var current = K.ui.trendSelectedId || model.selectedId;

    function pick(clientX) {
      var rect = wrap.getBoundingClientRect();
      if (!rect.width) return;
      var sx = (clientX - rect.left) / rect.width * model.W;
      var best = model.points[0], bestDist = Infinity;
      model.points.forEach(function (p) {
        var dist = Math.abs(p.x - sx);
        if (dist < bestDist) { bestDist = dist; best = p; }
      });
      var tip = K.$('#trendTip');
      if (best && (best.id !== current || (tip && tip.hidden))) {
        current = best.id;
        K.updateTrendSelection(current, model);
      }
    }

    wrap.addEventListener('pointermove', function (event) { pick(event.clientX); });
    wrap.addEventListener('pointerdown', function (event) { pick(event.clientX); });
    wrap.addEventListener('keydown', function (event) {
      var idx = -1;
      for (var i = 0; i < model.points.length; i++) { if (model.points[i].id === current) idx = i; }
      if (idx === -1) idx = model.points.length - 1;
      if (event.key === 'ArrowLeft') idx = Math.max(0, idx - 1);
      else if (event.key === 'ArrowRight') idx = Math.min(model.points.length - 1, idx + 1);
      else if (event.key === 'Home') idx = 0;
      else if (event.key === 'End') idx = model.points.length - 1;
      else return;
      event.preventDefault();
      current = model.points[idx].id;
      K.updateTrendSelection(current, model);
    });
    wrap.addEventListener('focus', function () {
      K.updateTrendSelection(current, model);
    });
  }

  function emptyChartBlock() {
    return '' +
      '<div class="chart-empty">' +
        '<span class="chart-empty-icon">' + K.icon('calendar', 24) + '</span>' +
        K.t('<p>这段时间还没有称重记录</p>') +
        K.t('<button class="inline-link" type="button" data-action="range-all">查看全部记录 ') + K.icon('arrowRight', 14) + '</button>' +
      '</div>';
  }

  function journeyHtml(sum) {
    var first = sum.first, latest = sum.latest;
    var deltaText = sum.totalChange == null ? '0.00' : K.signed(sum.totalChange, 2);
    return '' +
      K.t('<div class="journey-card card" aria-label="从 ') + K.formatWeight(first.weight) + K.t(' 公斤到 ') + K.formatWeight(latest.weight) + K.t(' 公斤">') +
        '<div class="journey-cell">' +
          '<span class="eyebrow">START</span>' +
          '<strong>' + K.formatWeight(first.weight) + '<small>kg</small></strong>' +
          '<span class="journey-date">' + K.formatMD(first.date) + '</span>' +
        '</div>' +
        '<div class="journey-mid" aria-hidden="true">' +
          '<span class="journey-rule"></span>' +
          '<span class="journey-delta">' + deltaText + ' kg</span>' +
          '<span class="journey-rule"></span>' +
        '</div>' +
        '<div class="journey-cell is-end">' +
          '<span class="eyebrow">NOW</span>' +
          '<strong>' + K.formatWeight(latest.weight) + '<small>kg</small></strong>' +
          '<span class="journey-date">' + K.formatMD(latest.date) + '</span>' +
        '</div>' +
      '</div>';
  }

  function chartCardHtml(model, spec, selectedId) {
    var pts = model.points;
    var rangeChange = pts.length >= 2 ? K.round4(pts[pts.length - 1].weight - pts[0].weight) : null;
    var rangeText = rangeChange == null ? '—' : K.signed(rangeChange, 2);
    var rangeClass = rangeChange == null ? '' : rangeChange < 0 ? ' is-good' : rangeChange > 0 ? ' is-warm' : '';
    var tabs = K.RANGES.map(function (r) {
      var on = r.id === spec.id;
      return '<button type="button" data-action="range" data-range="' + r.id + '" class="' + (on ? 'is-active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + K.t(r.short) + '</button>';
    }).join('');
    var summary = '<div class="range-summary"><strong class="' + rangeClass.trim() + '">' + rangeText + '</strong><small>kg</small><span>' + K.t(spec.label) + '</span><span class="dot-sep" aria-hidden="true">·</span><span>' + pts.length + K.t(' 条记录</span></div>');

    var chartBlock;
    if (pts.length) {
      var selected = findPoint(model, selectedId) || pts[pts.length - 1];
      var inspectable = K.trendInspectable(spec.id);
      var hint = !inspectable ? K.t('大范围已关闭点选查看；切到 7天 或 30天 可逐条查看。') : pts.length === 1 ? K.t('再记一笔，曲线就会慢慢出现') : K.t('轻点或左右拖动，查看每一次记录');
      var chartAria = inspectable ? trendAria(model, selected) : K.t('体重趋势图，') + K.t(spec.label) + K.t('，共 ') + pts.length + K.t(' 条记录。');
      chartBlock = '' +
        '<div id="trendChartWrap" class="chart-plot' + (inspectable ? '' : ' is-static') + '"' + (inspectable ? ' tabindex="0" role="group"' : '') + ' data-selected-id="' + K.esc(selected.id) + '" aria-label="' + K.esc(chartAria) + '">' +
          K.chartSvg(model, { prefix: 'trend', selectedId: selected.id }) +
          (inspectable ? '<div id="trendTip" class="chart-tip" hidden>' +
            '<strong><span id="trendTipWeight"></span><small>kg</small></strong>' +
            '<span id="trendTipMeta"></span>' +
          '</div>' : '') +
        '</div>' +
        '<div class="chart-foot"><span class="chart-hint"><span class="hint-dot"></span>' + hint + '</span><span>' + pts.length + K.t(' 次称重</span></div>');
    } else {
      chartBlock = emptyChartBlock();
    }

    return '' +
      '<section class="chart-card card" aria-labelledby="chartHeading">' +
        '<div class="chart-head">' +
          K.t('<div><p class="eyebrow">WEIGHT TREND</p><h2 id="chartHeading">体重曲线</h2></div>') +
          K.t('<div class="segmented" role="group" aria-label="选择趋势时间范围">') + tabs + '</div>' +
        '</div>' +
        summary +
        chartBlock +
      '</section>';
  }

  function paceHtml(pace) {
    var weekly = pace.enough ? K.signed(pace.weekly, 2) : '—';
    return '' +
      K.t('<article class="pace-card" aria-label="近 30 天节奏：') + K.esc(pace.title) + '">' +
        '<div class="pace-head">' +
          '<span class="pace-icon">' + K.icon('leaf', 21) + '</span>' +
          '<div class="pace-title"><p class="eyebrow">YOUR PACE</p><h2>' + K.esc(pace.title) + '</h2></div>' +
          '<div class="pace-stat"><strong>' + weekly + K.t('</strong><span>kg / 周</span></div>') +
        '</div>' +
        '<p class="pace-body">' + K.esc(pace.body) + '</p>' +
      '</article>';
  }

  function statsTripleHtml(model) {
    var pts = model.points;
    if (!pts.length) {
      return K.t('<div class="stat-triple card"><div><span>最低</span><strong>—</strong></div><div><span>最高</span><strong>—</strong></div><div><span>平均</span><strong>—</strong></div></div>');
    }
    var vals = pts.map(function (p) { return p.weight; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
    return '' +
      '<div class="stat-triple card" aria-label="' + K.esc(K.t(model.spec.label)) + K.t('体重统计">') +
        K.t('<div><span>最低</span><strong>') + K.formatWeight(min) + '<small>kg</small></strong></div>' +
        K.t('<div><span>最高</span><strong>') + K.formatWeight(max) + '<small>kg</small></strong></div>' +
        K.t('<div><span>平均</span><strong>') + K.formatWeight(avg) + '<small>kg</small></strong></div>' +
      '</div>';
  }

  function confidenceLevelText(level) {
    var names = { high: '高', moderate: '中等', low: '低', insufficient: '不足' };
    return K.t(names[level] || '不足');
  }

  function displayBodyFat() {
    var today = K.todayKey();
    var estimate = K.bodyFatAssessment(today);
    if (estimate && estimate.estimated && estimate.bf_percent != null) {
      return { source: 'estimate', value: estimate.bf_percent, date: today, assessment: estimate };
    }
    var manual = K.latestBodyFatRecord();
    return manual ? { source: 'manual', value: manual.bodyFat, date: manual.date, assessment: null } : null;
  }

  function fatCardHtml() {
    var display = displayBodyFat();
    if (!display) {
      return '' +
        '<div class="fat-card card is-empty">' +
          K.t('<div class="fat-top">') +
            K.t('<div><span class="bmi-label">体脂率 · BODY FAT</span><div class="fat-value"><span class="fat-missing">—</span></div></div>') +
            K.t('<span class="fat-chip">暂无估算</span>') +
          K.t('</div>') +
        '</div>';
    }
    var fat = K.bodyFatSummary();
    var chipText;
    if (display.source === 'estimate') {
      chipText = K.t('可信度：') + confidenceLevelText(display.assessment.confidence && display.assessment.confidence.level);
    } else {
      chipText = fat.enough ? (fat.change === 0 ? K.t('与首次持平') : K.t('较首次 ') + K.signed(fat.change, 1) + K.t(' 个百分点')) : K.t('首次记录');
    }
    return '' +
      K.t('<div class="fat-card card" aria-label="体脂率 ') + K.formatPercent(display.value) + '%" data-fat-source="' + display.source + '">' +
        '<div class="fat-top">' +
          K.t('<div><span class="bmi-label">体脂率 · BODY FAT</span><div class="fat-value">') + K.formatPercent(display.value) + '<span>%</span></div></div>' +
          '<span class="fat-chip">' + chipText + '</span>' +
        '</div>' +
      '</div>';
  }

  function insightsHtml(bmi, weight) {
    if (!bmi) return '';
    return '' +
      '<section class="section" aria-labelledby="bmiHeading">' +
        K.t('<div class="section-heading"><div><p class="eyebrow">BODY INSIGHT</p><h2 id="bmiHeading">身体指标</h2></div></div>') +
        '<div class="bmi-card card">' +
          '<div class="bmi-top">' +
            K.t('<div><span class="bmi-label">BMI · 身体质量指数</span><div class="bmi-value">') + bmi.value.toFixed(1) + '</div></div>' +
            '<span class="bmi-chip is-' + bmi.tone + '">' + bmi.category + '</span>' +
          '</div>' +
          '<div class="bmi-scale" aria-hidden="true">' +
            '<div class="bmi-bar"><span></span><span></span><span></span><span></span></div>' +
            '<div class="bmi-marker" style="left:' + Math.max(2, Math.min(98, bmi.pct)).toFixed(1) + '%"><i></i></div>' +
          '</div>' +
          K.t('<div class="bmi-zones" aria-hidden="true"><span>偏轻<small>&lt;18.5</small></span><span>正常<small>18.5–23.9</small></span><span>超重<small>24–27.9</small></span><span>肥胖<small>≥28</small></span></div>') +
        '</div>' +
        fatCardHtml() +
      '</section>';
  }

  function inTrendRange(date, rangeId) {
    if (rangeId === 'all') return true;
    var spec = K.getRangeSpec(rangeId);
    return date >= K.addDays(K.todayKey(), -(spec.days - 1)) && date <= K.todayKey();
  }

  function targetDatesFor(rangeId) {
    var dates = [];
    K.state.records.forEach(function (r) { if (inTrendRange(r.date, rangeId)) dates.push(r.date); });
    dates.sort();
    return dates;
  }

  function rawMetricPoints(field) {
    var out = [];
    K.state.records.forEach(function (r) {
      var v = r[field];
      if (v != null && isFinite(v)) out.push({ date: r.date, value: Number(v) });
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return out;
  }

  function interpolatedValue(raw, date) {
    if (!raw.length) return null;
    var n = K.dayNum(date);
    var firstN = K.dayNum(raw[0].date), last = raw[raw.length - 1], lastN = K.dayNum(last.date);
    if (n <= firstN) return { value: raw[0].value, actual: n === firstN };
    if (n >= lastN) return { value: last.value, actual: n === lastN };
    for (var i = 0; i < raw.length; i++) {
      var current = raw[i], cn = K.dayNum(current.date);
      if (n === cn) return { value: current.value, actual: true };
      if (n < cn) {
        var prev = raw[i - 1], pn = K.dayNum(prev.date);
        var t = (n - pn) / Math.max(1, cn - pn);
        return { value: prev.value + (current.value - prev.value) * t, actual: false };
      }
    }
    return null;
  }

  function dynamicSeries(raw, dates, field) {
    var out = [];
    dates.forEach(function (date) {
      var hit = interpolatedValue(raw, date);
      if (!hit) return;
      out.push({ id: 'metric-' + field + '-' + date, date: date, value: K.round1(hit.value), manual: hit.actual });
    });
    return out;
  }

  function bmiSeries(rangeId) {
    var dates = targetDatesFor(rangeId);
    var weights = rawMetricPoints('weight');
    var heights = rawMetricPoints('height');
    var manual = rawMetricPoints('bmiManual');
    var fallbackHeight = K.state.profile.height != null ? K.state.profile.height : null;
    var out = [];
    dates.forEach(function (date) {
      var man = interpolatedValue(manual, date);
      if (man && man.actual) { out.push({ id: 'metric-bmi-' + date, date: date, value: K.round1(man.value), manual: true }); return; }
      var w = interpolatedValue(weights, date);
      var h = heights.length ? interpolatedValue(heights, date) : (fallbackHeight ? { value: fallbackHeight, actual: false } : null);
      if (w && h && h.value > 0 && w.value > 0) {
        out.push({ id: 'metric-bmi-' + date, date: date, value: K.round1(w.value / Math.pow(h.value / 100, 2)), manual: false });
      } else if (man) {
        out.push({ id: 'metric-bmi-' + date, date: date, value: K.round1(man.value), manual: false });
      }
    });
    return out;
  }

  function metricSeries(metric, rangeId) {
    var dates = targetDatesFor(rangeId);
    if (metric === 'bmi') return bmiSeries(rangeId);
    if (metric === 'height') {
      var heights = rawMetricPoints('height');
      if (!heights.length && K.state.profile.height != null) {
        var baseline = K.state.profile.height;
        return dates.map(function (date) { return { id: 'metric-height-' + date, date: date, value: baseline, manual: false }; });
      }
      return dynamicSeries(heights, dates, 'height');
    }
    if (metric === 'waist') return dynamicSeries(rawMetricPoints('waist'), dates, 'waist');
    return dynamicSeries(rawMetricPoints(metric), dates, metric);
  }

  function metricTitle(metric) {
    return metric === 'bmi' ? K.t('BMI 曲线') : metric === 'height' ? K.t('身高曲线') : metric === 'waist' ? K.t('腰围曲线') : K.t('体脂率曲线');
  }

  function metricUnit(metric) {
    return metric === 'bmi' ? '' : metric === 'bodyFat' ? '%' : metric === 'height' || metric === 'waist' ? 'cm' : '';
  }

  function metricValueText(metric, v) { return metric === 'bmi' ? Number(v).toFixed(1) : metric === 'bodyFat' ? K.formatPercent(v) : Number(v).toFixed(1); }

  function metricChartSvg(series, rangeId, ariaLabel) {
    var all = [];
    series.forEach(function (s) { all = all.concat(s.points); });
    if (!all.length) return '';
    var vals = all.map(function (p) { return p.value; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var span = max - min;
    var pad = span > 0 ? span * 0.15 : 1;
    var yMin = min - pad, yMax = max + pad;
    var W = 360, H = 170, left = 38, right = 10, top = 12, bottom = 28;
    var plotW = W - left - right, plotH = H - top - bottom;
    var startDate, endDate;
    if (rangeId === 'all') {
      var dates = all.map(function (p) { return p.date; }).sort();
      startDate = dates[0]; endDate = dates[dates.length - 1];
      if (startDate === endDate) startDate = K.addDays(endDate, -1);
    } else {
      var spec = K.getRangeSpec(rangeId), today = K.todayKey();
      endDate = today; startDate = K.addDays(today, -(spec.days - 1));
    }
    var startN = K.dayNum(startDate), endN = K.dayNum(endDate), spanDays = Math.max(1, endN - startN);
    function px(date) { return left + ((K.dayNum(date) - startN) / spanDays) * plotW; }
    function py(value) { return top + ((yMax - value) / (yMax - yMin)) * plotH; }
    var parts = [];
    parts.push('<svg class="metric-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + K.esc(ariaLabel) + '">');
    for (var ti = 0; ti < 3; ti++) {
      var tv = ti === 0 ? yMax : ti === 1 ? (yMax + yMin) / 2 : yMin;
      var ty = py(tv);
      parts.push('<line class="m-grid" x1="' + left + '" y1="' + ty.toFixed(2) + '" x2="' + (left + plotW) + '" y2="' + ty.toFixed(2) + '"/>');
      parts.push('<text class="m-tick" x="' + (left - 7) + '" y="' + (ty + 3).toFixed(2) + '" text-anchor="end">' + tv.toFixed(1) + '</text>');
    }
    parts.push('<text class="m-tick" x="' + left + '" y="' + (H - 8) + '" text-anchor="start">' + K.formatMD(startDate) + '</text>');
    parts.push('<text class="m-tick" x="' + (left + plotW) + '" y="' + (H - 8) + '" text-anchor="end">' + K.formatMD(endDate) + '</text>');
    series.forEach(function (s) {
      if (!s.points.length) return;
      var pts = s.points.map(function (p) { return { x: px(p.date), y: py(p.value), id: p.id, date: p.date, value: p.value, manual: p.manual, confidence: p.confidence || null, formulaId: p.formulaId || null, inputState: p.inputState || null, calibrated: p.calibrated }; });
      if (pts.length >= 2) parts.push('<path class="mline" d="' + K.smoothPath(pts) + '" style="stroke:' + s.color + '"/>');
      pts.forEach(function (pt) {
        parts.push('<circle class="mdot' + (pt.manual ? ' is-manual' : ' is-estimated') + '" data-metric="' + K.esc(s.metric || '') + '" data-date="' + K.esc(pt.date) + '" data-value="' + pt.value + '"' + (pt.manual ? ' data-manual="1"' : ' data-estimated="1"') + (pt.confidence ? ' data-confidence="' + K.esc(pt.confidence) + '"' : '') + (pt.formulaId ? ' data-formula="' + K.esc(pt.formulaId) + '"' : '') + (pt.inputState ? ' data-input-state="' + K.esc(pt.inputState) + '"' : '') + ' cx="' + pt.x.toFixed(2) + '" cy="' + pt.y.toFixed(2) + '" r="' + (pt.manual ? 4.2 : 2.4) + '" fill="' + s.color + '"/>');
      });
    });
    parts.push('</svg>');
    return parts.join('');
  }

  function metricChartCard(metric, rangeId) {
    var pts = metricSeries(metric, rangeId);
    var series = [{ metric: metric, color: metric === 'bmi' ? '#3E7C78' : metric === 'height' ? '#2F6F9E' : '#B97A42', points: pts }];
    var recorded = pts.filter(function (p) { return p.manual; }).length;
    var estimated = pts.length - recorded;
    var aria = metricTitle(metric) + ' · ' + K.t(K.getRangeSpec(rangeId).label) + ' · ' + pts.length + K.t(' 个数据点');
    var body = pts.length ? metricChartSvg(series, rangeId, aria) : K.t('<div class="metric-empty">还没有这项数据。在「记录」里单独填写或编辑任意记录即可补上。</div>');
    var meta = pts.length ? '<span>' + K.t('实记 ') + recorded + K.t(' 条') + (estimated ? ' · ' + K.t('估算 ') + estimated + K.t(' 条') : '') + '</span>' : '<span>' + K.t('暂无数据') + '</span>';
    return '<article class="card metric-chart-card" id="metric-' + metric + '-card">' +
      '<div class="metric-chart-meta"><h2>' + metricTitle(metric) + '</h2>' + meta + '</div>' +
      body + '</article>';
  }

  function bodyFatV2DisplayValue(raw, date) {
    if (!raw.length) return null;
    var hit = interpolatedValue(raw, date);
    return hit && hit.value != null && isFinite(hit.value) ? hit.value : null;
  }

  function bodyFatV2DisplayEvents(dates) {
    var weights = rawMetricPoints('weight'), heights = rawMetricPoints('height'), waists = rawMetricPoints('waist');
    var baselineHeight = K.state.profile.height != null ? Number(K.state.profile.height) : null;
    var events = [];
    dates.forEach(function (date) {
      var values = {
        height: heights.length ? bodyFatV2DisplayValue(heights, date) : baselineHeight,
        waist: bodyFatV2DisplayValue(waists, date),
        weight: bodyFatV2DisplayValue(weights, date)
      };
      ['height', 'waist', 'weight'].forEach(function (metric) {
        var value = values[metric];
        if (value == null || !isFinite(value)) return;
        events.push({ id: 'bf-curve-' + date + '-' + metric, kind: 'measurement', metric: metric, value: value, date: date,
          time: '12:00', measuredAt: null, source: 'curve_interpolation', method: 'curve_display_interpolation',
          quality: 'valid', recordId: null, createdAt: 'display' });
      });
    });
    return events;
  }

  function bodyFatV2PointAt(date, displayEvents, references) {
    var actual = K.BodyFat.estimate({ events: K.measurements, profile: K.state.profile, at: date, references: references });
    var display = K.BodyFat.estimate({ events: displayEvents, profile: K.state.profile, at: date, references: references });
    var chosen = actual && actual.estimated ? actual : display;
    if (!chosen || !chosen.estimated || chosen.bf_percent == null) return null;
    return { id: 'bf-v2-' + date, date: date, value: chosen.bf_percent, manual: !!chosen.is_reference_point,
      confidence: actual && actual.estimated ? (actual.confidence && actual.confidence.level || 'insufficient') : 'insufficient',
      formulaId: chosen.formula_id, inputState: actual && actual.estimated ? actual.input_state : 'interpolated_display',
      calibrated: !!chosen.calibrated };
  }

  function bodyFatV2Curve(rangeId) {
    var dates = targetDatesFor(rangeId).slice();
    var today = K.todayKey();
    if (inTrendRange(today, rangeId) && dates.indexOf(today) === -1) dates.push(today);
    dates.sort();
    var displayEvents = bodyFatV2DisplayEvents(dates);
    var references = K.bodyFatReferences();
    return dates.map(function (date) { return bodyFatV2PointAt(date, displayEvents, references); });
  }

  function bodyFatV2Card(rangeId) {
    var res = K.bodyFatAssessment(K.todayKey());
    if (!res) return '';
    var levelText = confidenceLevelText(res.confidence && res.confidence.level);
    var points = bodyFatV2Curve(rangeId);
    var validPoints = points.filter(Boolean);
    var runs = [], run = [];
    points.forEach(function (point) { if (point) run.push(point); else if (run.length) { runs.push(run); run = []; } });
    if (run.length) runs.push(run);
    var chartHtml;
    if (validPoints.length) {
      var series = runs.map(function (pointsInRun) { return { metric: 'bf-v2', color: '#237A64', points: pointsInRun }; });
      var aria = K.t('体脂率估算') + ' · ' + K.t(K.getRangeSpec(rangeId).label) + ' · ' + validPoints.length + K.t(' 个数据点');
      chartHtml = '<div id="bodyFatV2Chart" data-v2-chart="1">' + metricChartSvg(series, rangeId, aria) + '</div>';
    } else {
      chartHtml = '<div class="metric-empty">' + K.t('当前日期范围内暂无体脂率估算。') + '</div>';
    }
    var body;
    if (res.estimated) {
      var calibrationText = res.calibration.global_enabled ? K.t('已校准') : K.t('未校准');
      calibrationText += ' · ' + res.calibration.reference_count + ' ' + K.t('个参考点');
      body = '<div class="bf-v2-headline"><strong>' + res.bf_percent.toFixed(1) + '</strong><small>%</small></div>' +
        '<div class="bf-v2-sub"><span>' + K.t('可信度：') + levelText + '</span><span>' + calibrationText + '</span></div>' + chartHtml;
    } else {
      body = '<div class="metric-empty">' + K.t('当前资料不足，暂不给出体脂率估算。') + '</div>' + chartHtml;
    }
    return '<article class="card metric-chart-card" id="bodyFatV2Card" data-bf-v2="1" data-formula="' + K.esc(res.formula_id || '') + '" data-confidence="' + K.esc(res.confidence.level) + '">' +
      '<div class="metric-chart-meta"><h2>' + K.t('体脂率估算') + '</h2></div>' + body + '</article>';
  }

  function metricsPanelsHtml(rangeId) {
    var cards = metricChartCard('height', rangeId) + metricChartCard('bmi', rangeId) + metricChartCard('waist', rangeId) + bodyFatV2Card(rangeId);
    return '<section class="section" aria-labelledby="bodyMetricsTitle" id="bodyMetricsSection">' +
      '<div class="section-heading"><div><p class="eyebrow">BODY CURVES</p><h2 id="bodyMetricsTitle">' + K.t('身体指标曲线') + '</h2></div></div>' +
      cards +
    '</section>';
  }

  function trendBodyHtml() {
    var sum = K.summary();
    var spec = K.getRangeSpec(K.ui.trendRange);
    var model = K.chartModel(spec.id);
    var selected = findPoint(model, K.ui.trendSelectedId) || (model.points.length ? model.points[model.points.length - 1] : null);
    if (selected) { K.ui.trendSelectedId = selected.id; model.selectedId = selected.id; } else K.ui.trendSelectedId = null;
    var latest = sum.latest;
    var insight = latest ? insightsHtml(K.bmiInfoForRecord(latest), latest.weight) : '';
    return '<div id="weightTrendArea">' + chartCardHtml(model, spec, selected ? selected.id : null) + K.t('<section class="section" aria-label="时段统计">') + statsTripleHtml(model) + '</section></div>' +
      insight + metricsPanelsHtml(spec.id);
  }

  function bindTrendBody() {
    var model = K.chartModel(K.ui.trendRange);
    if (model.points.length) bindTrendChart(model);
  }

  K.refreshTrendRange = function () {
    var host = K.$('#trendContent');
    if (!host) return;
    host.innerHTML = trendBodyHtml();
    bindTrendBody();
  };

  K.renderTrend = function () {
    var screen = K.$('#screen-trend');
    var top = K.topbarHtml();
    var intro = '' +
      '<section class="intro" aria-labelledby="trendTitle">' +
        K.t('<p class="overline">趋势 · INSIGHTS</p>') +
        K.t('<h1 id="trendTitle">看见，<br><span class="h1-soft">慢慢变化的痕迹。</span></h1>') +
        K.t('<p class="lede">每一次记录，都在留下线索。</p>') +
      '</section>';

    if (!K.state.records.length) {
      var empty = '' +
        K.t('<section class="empty-card card" aria-label="暂无趋势数据">') +
          '<div class="empty-art" aria-hidden="true"><span class="empty-ring"></span><span class="empty-icon">' + K.icon('trend', 38) + '</span></div>' +
          '<p class="eyebrow">YOUR FIRST CURVE</p>' +
          K.t('<h2>还没有可以画出的曲线</h2>') +
          K.t('<p class="empty-copy">记录第一笔体重，趋势就会从这里开始。之后每一次称重，都会慢慢连成你的节奏。</p>') +
          K.t('<button class="btn btn-primary btn-block" type="button" data-action="log-today">记录第一笔体重 ') + K.icon('arrowRight', 17) + '</button>' +
        '</section>';
      screen.innerHTML = top + intro + empty + K.footerHtml(K.t('看见变化，也接纳波动'));
      return;
    }

    screen.innerHTML = top + intro + '<div id="trendContent">' + trendBodyHtml() + '</div>' + K.footerHtml(K.t('看见变化，也接纳波动'));
    bindTrendBody();
  };
})();
