(function () {
  'use strict';
  var K = window.Kilo;

  K.ui.actions.range = function (el) {
    K.ui.trendRange = el.getAttribute('data-range') || '30d';
    K.ui.trendSelectedId = null;
    K.renderTrend();
  };
  K.ui.actions['range-all'] = function () {
    K.ui.trendRange = 'all';
    K.ui.trendSelectedId = null;
    K.renderTrend();
  };

  function trendAria(model, selected) {
    if (!selected) return K.t('体重趋势图，') + K.t(model.spec.label) + K.t('，暂无记录。');
    return K.t('体重趋势图，') + K.t(model.spec.label) + K.t('，共 ') + model.points.length + K.t(' 条记录。当前：') +
      K.formatCn(selected.date, false) + ' ' + (selected.time || '') + K.t('，') + K.formatWeight(selected.weight) + K.t(' 公斤，') +
      K.slotLabel(selected.slot) + K.t('。使用左右方向键可切换记录。');
  }
  K.trendAria = trendAria;

  function findPoint(model, id) {
    if (!model || !model.points) return null;
    for (var i = 0; i < model.points.length; i++) {
      if (model.points[i].id === id) return model.points[i];
    }
    return null;
  }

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
      if (tm) tm.textContent = K.formatCn(target.date, false) + ' ' + (target.time || '') + ' · ' + K.slotLabel(target.slot);
    }
    wrap.setAttribute('data-selected-id', id);
    wrap.setAttribute('aria-label', trendAria(model, target));
  };

  function bindTrendChart(model) {
    var wrap = K.$('#trendChartWrap');
    if (!wrap || !model.points.length) return;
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
    var deltaText = sum.totalChange == null ? '0.0' : K.signed(sum.totalChange, 1);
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
    var rangeChange = pts.length >= 2 ? K.round1(pts[pts.length - 1].weight - pts[0].weight) : null;
    var rangeText = rangeChange == null ? '—' : K.signed(rangeChange, 1);
    var rangeClass = rangeChange == null ? '' : rangeChange < 0 ? ' is-good' : rangeChange > 0 ? ' is-warm' : '';
    var tabs = K.RANGES.map(function (r) {
      var on = r.id === spec.id;
      return '<button type="button" data-action="range" data-range="' + r.id + '" class="' + (on ? 'is-active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + K.t(r.short) + '</button>';
    }).join('');
    var summary = '<div class="range-summary"><strong class="' + rangeClass.trim() + '">' + rangeText + '</strong><small>kg</small><span>' + K.t(spec.label) + '</span><span class="dot-sep" aria-hidden="true">·</span><span>' + pts.length + K.t(' 条记录</span></div>');

    var chartBlock;
    if (pts.length) {
      var selected = findPoint(model, selectedId) || pts[pts.length - 1];
      var hint = pts.length === 1 ? K.t('再记一笔，曲线就会慢慢出现') : K.t('轻点或左右拖动，查看每一次记录');
      chartBlock = '' +
        '<div id="trendChartWrap" class="chart-plot" tabindex="0" role="group" data-selected-id="' + K.esc(selected.id) + '" aria-label="' + K.esc(trendAria(model, selected)) + '">' +
          K.chartSvg(model, { prefix: 'trend', selectedId: selected.id }) +
          '<div id="trendTip" class="chart-tip" hidden>' +
            '<strong><span id="trendTipWeight"></span><small>kg</small></strong>' +
            '<span id="trendTipMeta"></span>' +
          '</div>' +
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
    var weekly = pace.enough ? K.signed(pace.weekly, 1) : '—';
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
      K.t('<div class="fat-card card" aria-label="体脂率 ') + K.formatWeight(fat.latest.bodyFat) + '%">' +
        '<div class="fat-top">' +
          K.t('<div><span class="bmi-label">体脂率 · BODY FAT</span><div class="fat-value">') + K.formatWeight(fat.latest.bodyFat) + '<span>%</span></div></div>' +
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

    var sum = K.summary();
    var spec = K.getRangeSpec(K.ui.trendRange);
    var model = K.chartModel(spec.id);
    var selected = findPoint(model, K.ui.trendSelectedId) || (model.points.length ? model.points[model.points.length - 1] : null);
    if (selected) { K.ui.trendSelectedId = selected.id; model.selectedId = selected.id; }
    var pace = K.paceInfo();
    var latest = sum.latest;

    var html = top + intro + journeyHtml(sum) + chartCardHtml(model, spec, selected ? selected.id : null) + paceHtml(pace) +
      K.t('<section class="section" aria-label="时段统计">') + statsTripleHtml(model) + '</section>' + insightsHtml(K.bmiInfo(latest.weight, K.state.profile.height), latest.weight) + K.footerHtml(K.t('看见变化，也接纳波动'));
    screen.innerHTML = html;

    if (model.points.length) {
      bindTrendChart(model);
    }
  };
})();
