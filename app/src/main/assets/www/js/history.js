(function () {
  'use strict';
  var K = window.Kilo;

  function canGoNext() {
    var now = new Date();
    return K.ui.calendarYear * 12 + K.ui.calendarMonth < now.getFullYear() * 12 + now.getMonth();
  }

  K.ui.actions['cal-prev'] = function () {
    var m = K.ui.calendarMonth - 1, y = K.ui.calendarYear;
    if (m < 0) { m = 11; y -= 1; }
    K.ui.calendarYear = y;
    K.ui.calendarMonth = m;
    K.renderHistory();
    var btn = K.$('[data-action="cal-prev"]');
    if (btn) btn.focus();
  };

  K.ui.actions['cal-next'] = function () {
    if (!canGoNext()) return;
    var m = K.ui.calendarMonth + 1, y = K.ui.calendarYear;
    if (m > 11) { m = 0; y += 1; }
    K.ui.calendarYear = y;
    K.ui.calendarMonth = m;
    K.renderHistory();
    var btn = K.$('[data-action="cal-next"]');
    if (btn) btn.focus();
  };

  K.ui.actions['open-day'] = function (el) {
    var date = el.getAttribute('data-date');
    if (!date) return;
    var existing = K.findByDate(date);
    if (existing) K.openRecordSheet({ recordId: existing.id });
    else K.openRecordSheet({ date: date });
  };

  K.ui.actions['new-for-month'] = function () {
    var today = K.todayKey();
    var now = new Date();
    var date = today;
    if (K.ui.calendarYear !== now.getFullYear() || K.ui.calendarMonth !== now.getMonth()) {
      var last = new Date(K.ui.calendarYear, K.ui.calendarMonth + 1, 0).getDate();
      date = K.ui.calendarYear + '-' + K.pad2(K.ui.calendarMonth + 1) + '-' + K.pad2(last);
      if (date > today) date = today;
    }
    K.openRecordSheet({ date: date });
  };

  function calendarHtml(monthRecordsByDate, today) {
    var year = K.ui.calendarYear, month = K.ui.calendarMonth;
    var first = new Date(year, month, 1, 12);
    var startOffset = (first.getDay() + 6) % 7;
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var cellCount = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    var weekdays = [K.t('一'), K.t('二'), K.t('三'), K.t('四'), K.t('五'), K.t('六'), K.t('日')];
    var cells = [];

    weekdays.forEach(function (w) { cells.push('<span aria-hidden="true">' + w + '</span>'); });
    for (var i = 0; i < cellCount; i++) {
      var day = i - startOffset + 1;
      if (day < 1 || day > daysInMonth) {
        cells.push('<span class="cal-day is-outside" aria-hidden="true"></span>');
        continue;
      }
      var date = year + '-' + K.pad2(month + 1) + '-' + K.pad2(day);
      if (date > today) {
        cells.push('<span class="cal-day is-future" aria-hidden="true"><span class="cal-num">' + day + '</span></span>');
        continue;
      }
      var rec = monthRecordsByDate[date];
      var isToday = date === today;
      var recLabel = rec ? (rec.weight != null ? K.t('，体重 ') + K.formatWeight(rec.weight) + K.t(' 公斤，点击查看') : K.t('，身体数据，点击查看')) : '';
      var label = K.formatCn(date) + (rec ? recLabel : isToday ? K.t('，今天，还没有记录，点击记录') : K.t('，没有记录，点击补记'));
      var cls = 'cal-day' + (rec ? ' has-record' : '') + (isToday ? ' is-today' : '');
      var sub;
      if (rec) {
        if (rec.weight != null) sub = '<span class="cal-weight">' + K.formatWeight(rec.weight) + '</span>';
        else if (rec.bmiManual != null) sub = '<span class="cal-weight">BMI ' + Number(rec.bmiManual).toFixed(1) + '</span>';
        else if (rec.bodyFat != null) sub = '<span class="cal-weight">' + K.formatPercent(rec.bodyFat) + '%</span>';
        else if (rec.waist != null) sub = '<span class="cal-weight">' + rec.waist + 'cm</span>';
        else sub = '<span class="cal-weight">' + rec.height + 'cm</span>';
      } else sub = isToday ? K.t('<span class="cal-weight">今天</span>') : '<span class="cal-weight" aria-hidden="true"></span>';
      cells.push('<button type="button" class="' + cls + '" data-action="open-day" data-date="' + date + '" aria-label="' + K.esc(label) + '"><span class="cal-num">' + day + '</span>' + sub + '</button>');
    }

    return '' +
      '<section class="calendar-card card" aria-labelledby="calendarHeading">' +
        '<div class="cal-head">' +
          K.t('<button type="button" class="cal-nav" data-action="cal-prev" aria-label="上个月">') + K.icon('chevronLeft', 18) + '</button>' +
          '<div class="cal-title"><p class="eyebrow">CALENDAR</p><h2 id="calendarHeading">' + K.formatMonthTitle(year, month) + '</h2></div>' +
          K.t('<button type="button" class="cal-nav" data-action="cal-next" aria-label="下个月"') + (canGoNext() ? '' : ' disabled') + '>' + K.icon('chevronRight', 18) + '</button>' +
        '</div>' +
        '<div class="weekdays" aria-hidden="true">' + cells.slice(0, 7).join('') + '</div>' +
        '<div class="calendar-grid">' + cells.slice(7).join('') + '</div>' +
        K.t('<div class="cal-foot"><span><i class="legend-dot"></i>已记录</span><span><i class="legend-ring"></i>今天</span><span class="cal-foot-note">点选日期即可补记或回看</span></div>') +
      '</section>';
  }

  function monthStripHtml(monthRecords) {
    if (!monthRecords.length) return '';
    var weightMonth = monthRecords.filter(function (r) { return r.weight != null; });
    var first = weightMonth[0], last = weightMonth[weightMonth.length - 1];
    var change = weightMonth.length >= 2 ? K.round4(last.weight - first.weight) : null;
    var avg = weightMonth.length ? weightMonth.reduce(function (sum, r) { return sum + r.weight; }, 0) / weightMonth.length : null;
    return '' +
      K.t('<div class="month-strip" aria-label="本月小结">') +
        K.t('<div><span>本月记录</span><strong>') + monthRecords.length + K.t('<small>天</small></strong></div>') +
        K.t('<div><span>本月变化</span><strong>') + (change == null ? '—' : K.signed(change, 2)) + '<small>kg</small></strong></div>' +
        K.t('<div><span>本月平均</span><strong>') + (avg == null ? '—' : K.formatWeight(avg)) + '<small>kg</small></strong></div>' +
      '</div>';
  }

  K.renderHistory = function () {
    var screen = K.$('#screen-history');
    var today = K.todayKey();
    var year = K.ui.calendarYear, month = K.ui.calendarMonth;
    var records = K.state.records;
    var monthKey = year + '-' + K.pad2(month + 1);
    var monthRecords = records.filter(function (r) { return K.ym(r.date) === monthKey; });
    var byDate = {};
    monthRecords.forEach(function (r) { byDate[r.date] = r; });

    var top = K.topbarHtml();
    var intro = '' +
      '<section class="intro" aria-labelledby="historyTitle">' +
        K.t('<p class="overline">记录 · HISTORY</p>') +
        K.t('<h1 id="historyTitle">每一天，<br><span class="h1-soft">都算数。</span></h1>') +
        K.t('<p class="lede">点选日历里的日期，补记或回看那一天。</p>') +
      '</section>';

    var html = top + intro + calendarHtml(byDate, today) + monthStripHtml(monthRecords);

    html += '' +
      '<section class="section month-logs" aria-labelledby="monthLogsTitle">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">THIS MONTH</p><h2 id="monthLogsTitle">' + K.monthLogTitle(month) + '</h2></div>' +
          '<button class="pill-btn" type="button" data-action="new-for-month">' + K.icon('plus', 15) + K.t('补记</button>') +
        '</div>';

    if (!monthRecords.length) {
      html += '' +
        '<div class="month-empty">' +
          '<span class="month-empty-icon">' + K.icon('calendar', 25) + '</span>' +
          K.t('<strong>这个月还没有记录</strong>') +
          K.t('<p>点一下日历里的日期，给那天补上一笔。</p>') +
          K.t('<button class="inline-link" type="button" data-action="new-for-month">补记一笔 ') + K.icon('arrowRight', 14) + '</button>' +
        '</div>';
    } else {
      html += '<div class="record-list">';
      for (var i = monthRecords.length - 1; i >= 0; i--) html += K.recordRowHtml(monthRecords[i]);
      html += '</div>';
    }
    html += '</section>' + K.footerHtml(K.t('认真生活的痕迹，都值得被留下'));

    screen.innerHTML = html;
  };
})();
