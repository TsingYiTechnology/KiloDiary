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

  function fatCardHtml() {
    var fat = K.bodyFatSummary();
    if (!fat.count) {
      return '' +
        '<div class="fat-card card is-empty">' +
          '<div class="fat-top">' +
            K.t('<div><span class="bmi-label">体脂率 · BODY FAT</span><div class="fat-value"><span class="fat-missing">—</span></div></div>') +
            K.t('<span class="fat-chip">暂无记录</span>') +
          '</div>' +
          K.t('<p class="fat-note">还没有体脂率记录。编辑任意体重记录即可补填；没有测量时也可以留空。</p>') +
        '</div>';
    }
    var chipText = fat.enough ? (fat.change === 0 ? K.t('与首次持平') : K.t('较首次 ') + K.signed(fat.change, 1) + K.t(' 个百分点')) : K.t('首次记录');
    return '' +
      K.t('<div class="fat-card card" aria-label="体脂率 ') + K.formatPercent(fat.latest.bodyFat) + '%">' +
        '<div class="fat-top">' +
          K.t('<div><span class="bmi-label">体脂率 · BODY FAT</span><div class="fat-value">') + K.formatPercent(fat.latest.bodyFat) + '<span>%</span></div></div>' +
          '<span class="fat-chip">' + chipText + '</span>' +
        '</div>' +
        K.t('<p class="fat-note">来自 ') + K.formatCn(fat.latest.date, false) + K.t(' 的记录。体脂率受测量设备与时间影响，建议在相同条件下测量。</p>') +
      '</div>';
  }

  function insightsHtml(bmi, weight) {
    if (!bmi) return '';
    var height = K.state.profile.height;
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
          K.t('<p class="bmi-note">按身高 ') + height + K.t(' cm、体重 ') + K.formatWeight(weight) + K.t(' kg 计算，仅作一般参考。</p>') +
        '</div>' +
        fatCardHtml() +
        K.t('<p class="disclaimer">BMI 与体脂率仅作日常记录参考，不能代替专业医疗建议。体重会因水分、作息与饮食而波动，请结合长期趋势温柔地看待变化。</p>') +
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
      var pts = s.points.map(function (p) { return { x: px(p.date), y: py(p.value), id: p.id, date: p.date, value: p.value, manual: p.manual }; });
      if (pts.length >= 2) parts.push('<path class="mline" d="' + K.smoothPath(pts) + '" style="stroke:' + s.color + '"/>');
      pts.forEach(function (pt) {
        parts.push('<circle class="mdot' + (pt.manual ? ' is-manual' : ' is-estimated') + '" data-metric="' + K.esc(s.metric || '') + '" data-date="' + K.esc(pt.date) + '" data-value="' + pt.value + '"' + (pt.manual ? ' data-manual="1"' : ' data-estimated="1"') + ' cx="' + pt.x.toFixed(2) + '" cy="' + pt.y.toFixed(2) + '" r="' + (pt.manual ? 4.2 : 2.4) + '" fill="' + s.color + '"/>');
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
    var hint = metric === 'bmi' ? K.t('实心点是你手动填写的 BMI；小点按体重和身高动态计算，缺少当天数据时使用相邻记录的估算值。') : metric === 'height' ? K.t('实心点是手动记录的身高；其他日期按相邻身高动态估算，资料中的身高仍会用于 BMI 计算。') : K.t('实心点是手动记录的腰围；其他日期按相邻记录动态估算。');
    var meta = pts.length ? '<span>' + K.t('实记 ') + recorded + K.t(' 条') + (estimated ? ' · ' + K.t('估算 ') + estimated + K.t(' 条') : '') + '</span>' : '<span>' + K.t('暂无数据') + '</span>';
    return '<article class="card metric-chart-card" id="metric-' + metric + '-card">' +
      '<div class="metric-chart-meta"><h2>' + metricTitle(metric) + '</h2>' + meta + '</div>' +
      body + '<p class="metric-card-note">' + hint + '</p></article>';
  }

  function bodyFatInputSeries(rangeId) {
    return dynamicSeries(rawMetricPoints('bodyFat'), targetDatesFor(rangeId), 'bodyFat');
  }

  function bodyFatEstimateSeries(rangeId, method) {
    var p = K.state.profile;
    if (!p.birthDate || !p.sex) return [];
    var dates = targetDatesFor(rangeId);
    var weights = rawMetricPoints('weight'), heights = rawMetricPoints('height'), waists = rawMetricPoints('waist'), manualBmis = rawMetricPoints('bmiManual');
    var fallbackHeight = p.height != null ? p.height : null;
    var out = [];
    dates.forEach(function (date) {
      var w = interpolatedValue(weights, date);
      var h = heights.length ? interpolatedValue(heights, date) : (fallbackHeight ? { value: fallbackHeight, actual: false } : null);
      var wa = interpolatedValue(waists, date);
      var man = interpolatedValue(manualBmis, date);
      var bmi = null;
      if (man && man.actual) bmi = K.round1(man.value);
      else if (w && h && h.value > 0 && w.value > 0) bmi = K.round1(w.value / Math.pow(h.value / 100, 2));
      else if (man) bmi = K.round1(man.value);
      var val = K.bodyFatFromValues({ age: K.ageAt(date), sex: p.sex, height: h ? h.value : null, weight: w ? w.value : null, waist: wa ? wa.value : null, bmi: bmi }, method);
      if (val != null) out.push({ id: 'bf-' + method + '-' + date, date: date, value: val, manual: false });
    });
    return out;
  }

  function bodyFatCombinedCard(rangeId) {
    var p = K.state.profile;
    var hasProfile = !!(p.birthDate && p.sex);
    var inputPoints = bodyFatInputSeries(rangeId);
    var series = [{ id: 'input', label: K.t('输入体脂率'), color: '#237A64', metric: 'bf-input', points: inputPoints }];
    var methods = [
      { id: 'bmi', label: K.t('BMI 换算法'), color: '#2F6F9E' },
      { id: 'waist', label: K.t('腰围法'), color: '#B97A42' },
      { id: 'waistSlim', label: K.t('腰围瘦身公式'), color: '#8B6BAE' }
    ];
    if (hasProfile) methods.forEach(function (m) { series.push({ id: m.id, label: m.label, color: m.color, metric: 'bf-' + m.id, points: bodyFatEstimateSeries(rangeId, m.id) }); });
    var available = series.filter(function (s) { return s.points.length; });
    var legend = series.map(function (s) { return '<span class="' + (s.points.length ? '' : 'is-unavailable') + '"><i style="background:' + s.color + '"></i>' + s.label + '</span>'; }).join('');
    var body;
    if (!inputPoints.length && !hasProfile) body = K.t('<div class="metric-empty">填写出生日期与性别后，可查看 BMI 换算法、腰围法、腰围瘦身公式三条体脂率估算曲线；手动输入体脂率会单独成为第四条曲线。</div>');
    else if (!available.length) body = K.t('<div class="metric-empty">还需要体重、身高或腰围的测量数据，才能画出估算曲线。</div>');
    else body = metricChartSvg(available, rangeId, K.t('体脂率曲线与估算：') + series.map(function (s) { return s.label; }).join(', '));
    var missing = '';
    if (hasProfile && inputPoints.length) {
      if (!series[1].points.length) missing += K.t(' BMI 换算法还需要体重或手动 BMI。');
      if (!series[2].points.length) missing += K.t(' 腰围法和腰围瘦身公式还需要至少一条腰围记录（其余日期会动态估算）。');
    }
    return '<article class="card metric-chart-card" id="bodyFatEstimateCard" data-bodyfat-combined="1">' +
      '<div class="metric-chart-meta"><h2>' + K.t('体脂率曲线与估算') + '</h2><span>' + (hasProfile ? K.t('已启用 ') + available.length + K.t(' 条曲线') : K.t('待填写资料')) + '</span></div>' +
      K.t('<p class="metric-card-note">手动输入的体脂率单独成一条曲线；另外三条根据出生日期、性别与动态补全的身体数据估算。实心点为手动记录，小点为动态估算；结果仅作日常参考。</p>') +
      body + '<div class="metric-legend" id="bodyFatLegend">' + legend + '</div>' + (missing ? '<p class="metric-card-note">' + missing + '</p>' : '') +
      '<p class="metric-card-note">' + K.t('旧算法 v1：保留旧版三公式和双向补点曲线，仅用于历史回放对照，不用于下方新版估算。') + '</p>' +
    '</article>';
  }

  function bodyFatV2Card() {
    var res = K.bodyFatAssessment(K.todayKey());
    if (!res) return '';
    var levelNames = { high: '高', moderate: '中等', low: '低', insufficient: '不足' };
    var levelText = K.t(levelNames[res.confidence && res.confidence.level] || '不足');
    var body;
    if (res.estimated) {
      var labels = { height: '身高', waist: '腰围', weight: '体重' };
      var tags = '';
      ['height', 'waist', 'weight'].forEach(function (m) {
        var input = res.inputs[m];
        if (input && input.value != null) {
          var source = input.source === 'measured' ? K.t('实测') : K.t('推算');
          if (input.source !== 'measured' && input.age_days != null) source += ' · ' + input.age_days + ' ' + K.t('天前');
          tags += '<span data-v2-input="' + m + '" data-source="' + K.esc(input.source) + '">' + K.t(labels[m]) + ' · ' + source + '</span>';
        } else {
          tags += '<span data-v2-input="' + m + '" data-source="none">' + K.t(labels[m]) + ' · ' + K.t('缺失') + '</span>';
        }
      });
      var calibrationText = res.calibration.global_enabled ? K.t('已校准') : K.t('未校准');
      calibrationText += ' · ' + res.calibration.reference_count + ' ' + K.t('个参考点');
      body = '<div class="bf-v2-headline"><strong>' + res.bf_percent.toFixed(1) + '</strong><small>%</small></div>' +
        '<div class="bf-v2-sub"><span>' + K.t('可信度：') + levelText + '</span><span>' + calibrationText + '</span></div>' +
        '<div class="bf-v2-tags">' + tags + '</div>' +
        '<p class="metric-card-note">' + K.t('质量提醒：') + res.warnings.length + '</p>';
    } else {
      body = '<div class="metric-empty">' + K.t('当前资料不足，暂不给出新算法估算。') + '</div>';
    }
    return '<article class="card metric-chart-card" id="bodyFatV2Card" data-bf-v2="1" data-formula="' + K.esc(res.formula_id || '') + '" data-confidence="' + K.esc(res.confidence.level) + '">' +
      '<div class="metric-chart-meta"><h2>' + K.t('新版体脂估算') + '</h2><span>' + K.t('异步时序 v2') + '</span></div>' + body +
      '<p class="metric-card-note">' + K.t('使用独立的异步身高、腰围、体重序列和年龄分段公式；未当天实测的输入标为推算，结果仅供参考。') + '</p></article>';
  }

  function metricsPanelsHtml(rangeId) {
    var cards = metricChartCard('height', rangeId) + metricChartCard('bmi', rangeId) + metricChartCard('waist', rangeId) + bodyFatCombinedCard(rangeId) + bodyFatV2Card();
    return '<section class="section" aria-labelledby="bodyMetricsTitle" id="bodyMetricsSection">' +
      '<div class="section-heading"><div><p class="eyebrow">BODY CURVES</p><h2 id="bodyMetricsTitle">' + K.t('身体指标曲线') + '</h2></div></div>' +
      cards +
      '<p class="disclaimer">' + K.t('实心点为手动记录，小点与连线为动态估算；BMI 和三种体脂率估算仅作日常参考，不能替代专业医疗建议。') + '</p>' +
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
