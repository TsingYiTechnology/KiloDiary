(function () {
  'use strict';
  var K = window.Kilo;

  function heroHtml(sum) {
    var profile = K.state.profile;
    var setupPending = K.IS_CLEAN && !K.state.setupDone;
    var goalText = K.formatWeight(profile.goal);
    if (!sum.latest) {
      return '' +
        '<article class="hero-card hero-empty">' +
          '<div class="hero-top">' +
            K.t('<span class="hero-status"><span class="dot"></span>从今天开始</span>') +
            '<span class="hero-goal">' + (setupPending ? K.t('尚未设置目标') : K.t('目标 ') + goalText + ' kg') + '</span>' +
          '</div>' +
          K.t('<h2 class="hero-empty-title">第一笔记录，<br>是看见变化的开始。</h2>') +
          K.t('<p class="hero-empty-copy">不用完美，记下此刻就好。</p>') +
          '<button class="hero-cta" type="button" data-action="log-today"><span>' + (setupPending ? K.t('设置身高与目标') : K.t('记录第一笔体重')) + '</span><span class="cta-arrow">' + K.icon('arrowRight', 20) + '</span></button>' +
        '</article>';
    }

    var latest = sum.latest;
    var todayRec = sum.todayRecord;
    var status = todayRec ? K.t('今天已记录 · ') + K.recordTimeText(todayRec) : K.t('今天还未记录');
    var cta = todayRec ? K.t('更新今日记录') : K.t('记录今日身体数据');

    var deltaBlock;
    if (sum.previous && sum.latestChange != null) {
      var d = sum.latestChange;
      var cls = d < 0 ? 'is-down' : d > 0 ? 'is-up' : 'is-flat';
      var arrow = d < 0 ? K.icon('arrowDown', 14) : d > 0 ? K.icon('arrowUp', 14) : '';
      var deltaValue = d === 0 ? K.t('持平') : (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2) + ' kg';
      deltaBlock = '<div class="hero-delta ' + cls + K.t('"><span>较上次</span><strong>') + arrow + deltaValue + '</strong></div>';
    } else {
      deltaBlock = K.t('<div class="hero-delta is-flat"><span>新的开始</span><strong>第一笔</strong></div>');
    }

    var leftLabel, rightLabel;
    if (sum.goalReached) {
      leftLabel = K.t('已达到目标体重');
      rightLabel = K.t('太棒了');
    } else if (sum.toward >= 0) {
      leftLabel = '';
      rightLabel = K.t('还差 ') + Math.abs(profile.goal - latest.weight).toFixed(2) + ' kg';
    } else {
      leftLabel = '';
      rightLabel = K.t('还差 ') + Math.abs(profile.goal - latest.weight).toFixed(2) + ' kg';
    }

    return '' +
      K.t('<article class="hero-card" aria-label="当前体重 ') + K.formatWeight(latest.weight) + K.t(' 公斤') + (setupPending ? '' : K.t('，目标 ') + goalText + K.t(' 公斤')) + '">' +
        '<div class="hero-top">' +
          '<span class="hero-status"><span class="dot"></span>' + status + '</span>' +
          '<span class="hero-goal">' + (setupPending ? K.t('尚未设置目标') : K.t('目标 ') + goalText + ' kg') + '</span>' +
        '</div>' +
        '<div class="hero-weight-row">' +
          '<div>' +
            K.t('<div class="hero-label">当前体重</div>') +
            '<div class="hero-weight"><span class="hero-number">' + K.formatWeight(latest.weight) + '</span><span class="hero-unit">kg</span></div>' +
          '</div>' +
          deltaBlock +
        '</div>' +
        '<div class="hero-progress">' +
          '<div class="hero-progress-labels' + (leftLabel ? '' : ' is-single') + '"><span>' + (leftLabel ? leftLabel + '</span><span>' : '') + rightLabel + '</span></div>' +
          K.t('<div class="progress-track" role="progressbar" aria-label="目标进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="') + sum.progressPct + '"><span style="width:' + sum.progressPct + '%"></span></div>' +
          K.t('<div class="hero-progress-foot"><span>起点 ') + K.formatWeight(sum.first.weight) + ' kg</span><span>' + sum.progressPct + '%</span></div>' +
        '</div>' +
        '<button class="hero-cta" type="button" data-action="log-today"><span>' + cta + '</span><span class="cta-arrow">' + K.icon('arrowRight', 20) + '</span></button>' +
      '</article>';
  }

  function bodySnapshotHtml() {
    var records = K.weightRecords();
    var latest = records[records.length - 1];
    var previous = records.length > 1 ? records[records.length - 2] : null;
    var profile = K.state.profile;
    var bmi = K.bmiInfoForRecord(latest);
    var fatAssessment = K.bodyFatAssessment(K.todayKey());
    var hasFatEstimate = fatAssessment && fatAssessment.estimated && fatAssessment.bf_percent != null;
    var fat = K.latestBodyFatRecord();
    var fatInfo = K.bodyFatSummary();
    var fatNumber = hasFatEstimate ? fatAssessment.bf_percent : (fat ? fat.bodyFat : null);
    var weightChange = previous ? K.round4(latest.weight - previous.weight) : null;
    var weightNote = weightChange == null ? K.t('第一笔记录') : weightChange === 0 ? K.t('与上次持平') : K.t('较上次 ') + K.signed(weightChange, 2) + K.t(' kg');
    var bmiChip = bmi ? '<span class="bmi-chip is-' + bmi.tone + '">' + bmi.category + '</span>' : '';
    var fatValue = fatNumber != null ? K.formatPercent(fatNumber) + '<small>%</small>' : '<span class="body-missing">—</span>';
    var confidenceLabels = { high: '高', moderate: '中等', low: '低', insufficient: '不足' };
    var fatSub = hasFatEstimate ? K.t('可信度：') + K.t(confidenceLabels[fatAssessment.confidence && fatAssessment.confidence.level] || '不足') : fatInfo.enough ? K.t('共 ') + fatInfo.count + K.t(' 次记录') : fat ? K.t('首次记录') : K.t('编辑记录时可补填');
    return '' +
      '<section class="section" aria-labelledby="bodyTitle">' +
        '<div class="section-heading">' +
          K.t('<div><p class="eyebrow">BODY SNAPSHOT</p><h2 id="bodyTitle">身体数据</h2></div>') +
          K.t('<button class="text-link" type="button" data-tab="profile">管理资料 ') + K.icon('arrowUpRight', 14) + '</button>' +
        '</div>' +
        K.t('<div class="body-card card" id="bodyCard" aria-label="身体数据">') +
          '<div class="body-grid">' +
            '<div class="body-cell">' +
              K.t('<div class="body-cell-head"><span class="body-label">身高</span><span class="body-hint">个人资料</span></div>') +
              '<strong>' + profile.height + '<small>cm</small></strong>' +
              K.t('<span class="body-sub">在「我的」里调整</span>') +
            '</div>' +
            '<div class="body-cell">' +
              K.t('<div class="body-cell-head"><span class="body-label">体重</span></div>') +
              '<strong>' + K.formatWeight(latest.weight) + '<small>kg</small></strong>' +
              '<span class="body-sub">' + weightNote + '</span>' +
            '</div>' +
            '<div class="body-cell">' +
              '<div class="body-cell-head"><span class="body-label">BMI</span>' + bmiChip + '</div>' +
              '<strong>' + (bmi ? bmi.value.toFixed(1) : '—') + '</strong>' +
              (latest.bmiManual != null ? K.t('<span class="body-sub">手动录入</span>') : K.t('<span class="body-sub">按身高 ') + profile.height + K.t(' cm 计算</span>')) +
            '</div>' +
            '<div class="body-cell" data-bodyfat-source="' + (hasFatEstimate ? 'estimate' : fat ? 'manual' : 'none') + '">' +
              K.t('<div class="body-cell-head"><span class="body-label">体脂率</span>') + (!hasFatEstimate && fat ? '<span class="body-hint">' + K.formatMD(fat.date) + '</span>' : '') + '</div>' +
              '<strong' + (fat ? '' : ' class="is-missing"') + '>' + fatValue + '</strong>' +
              '<span class="body-sub">' + fatSub + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  function previewHtml() {
    var pts = K.rangePoints('30d');
    if (!pts.length) return '';
    var change = pts.length >= 2 ? K.round4(pts[pts.length - 1].weight - pts[0].weight) : null;
    var value = change == null ? '—' : K.signed(change, 2);
    return '' +
      '<section class="section" aria-labelledby="previewTitle">' +
        '<div class="section-heading">' +
          K.t('<div><p class="eyebrow">LAST 30 DAYS</p><h2 id="previewTitle">最近的走势</h2></div>') +
        '</div>' +
        K.t('<button class="chart-preview" type="button" data-tab="trend" aria-label="查看趋势详情，近 30 天变化 ') + value + K.t(' 公斤">') +
          '<span class="preview-head">' +
            K.t('<span><strong>慢慢来，比较快。</strong><small>按实际记录连接</small></span>') +
            K.t('<span class="preview-more">完整趋势 ') + K.icon('chevronRight', 14) + '</span>' +
          '</span>' +
          K.miniChartSvg(pts) +
          K.t('<span class="preview-foot"><span><i class="legend-dot"></i>30 天变化</span><strong>') + value + ' <small>kg</small></strong></span>' +
        '</button>' +
      '</section>';
  }

  function recentHtml() {
    var records = K.state.records;
    var html = '' +
      '<section class="section" aria-labelledby="recentTitle">' +
        '<div class="section-heading">' +
          K.t('<div><p class="eyebrow">RECENT LOGS</p><h2 id="recentTitle">最近记录</h2></div>') +
          K.t('<button class="text-link" type="button" data-tab="history">全部记录 ') + K.icon('chevronRight', 14) + '</button>' +
        '</div>' +
        '<div class="record-list">';
    var start = Math.max(0, records.length - 3);
    for (var i = records.length - 1; i >= start; i--) {
      html += K.recordRowHtml(records[i]);
    }
    html += '</div></section>';
    return html;
  }

  function guideHtml() {
    return '' +
      '<section class="section" aria-labelledby="guideTitle">' +
        '<div class="empty-guide card">' +
          '<p class="eyebrow">HOW IT WORKS</p>' +
          K.t('<h2 id="guideTitle">从一笔记录开始</h2>') +
          '<ul class="guide-list">' +
            K.t('<li><span class="guide-num">01</span><div><strong>记下体重</strong><p>每天同一时间称重，数据会更有参考性。</p></div></li>') +
            K.t('<li><span class="guide-num">02</span><div><strong>看见趋势</strong><p>曲线会记住每一次微小的变化。</p></div></li>') +
            K.t('<li><span class="guide-num">03</span><div><strong>靠近目标</strong><p>设定一个目标，按自己的节奏慢慢靠近。</p></div></li>') +
          '</ul>' +
        '</div>' +
      '</section>';
  }

  K.renderToday = function () {
    var now = new Date();
    var top = K.topbarHtml();
    var intro = '' +
      '<section class="intro today-intro" aria-labelledby="todayTitle">' +
        '<p class="overline">' + K.formatCn(K.toYmd(now), true) + '</p>' +
        K.t('<h1 id="todayTitle">今天，也好好<br><span class="h1-soft">照顾自己。</span></h1>') +
      '</section>';
    var sum = K.summary();
    var body = heroHtml(sum);
    if (!sum.latest) body += guideHtml();
    else body += bodySnapshotHtml();
    K.$('#screen-today').innerHTML = top + intro + body + K.footerHtml(K.t('每天一点点，就很好'));
  };
})();
