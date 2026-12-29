(function () {
  'use strict';
  var K = window.Kilo;

  function isTimeUnknown() {
    var toggle = K.$('#timeUnknownToggle');
    return !!toggle && toggle.getAttribute('aria-pressed') === 'true';
  }

  function showTimePeriod(time) {
    var label = K.$('#timePeriodLabel');
    var badge = K.$('#timePeriodBadge');
    if (!label) return;
    if (isTimeUnknown() || !K.isValidTime(time)) {
      label.textContent = K.t('时间未记');
      if (badge) badge.classList.add('is-unknown');
    } else {
      label.textContent = K.slotLabel(K.slotForTime(time));
      if (badge) badge.classList.remove('is-unknown');
    }
  }

  function setTimeUnknown(on) {
    var toggle = K.$('#timeUnknownToggle');
    var input = K.$('#timeInput');
    var hint = K.$('#timeUnknownHint');
    if (!toggle || !input) return;
    if (on) {
      if (toggle.getAttribute('aria-pressed') !== 'true') {
        toggle.setAttribute('data-restore', input.value || (K.$('#dateInput').value === K.todayKey() ? K.nowTime() : '07:30'));
      }
      toggle.setAttribute('aria-pressed', 'true');
      toggle.classList.add('is-active');
      input.value = '';
      input.disabled = true;
      if (hint) hint.hidden = false;
    } else {
      var restore = toggle.getAttribute('data-restore') || (K.$('#dateInput').value === K.todayKey() ? K.nowTime() : '07:30');
      toggle.setAttribute('aria-pressed', 'false');
      toggle.classList.remove('is-active');
      toggle.removeAttribute('data-restore');
      input.disabled = false;
      input.value = restore;
      if (hint) hint.hidden = true;
    }
    showTimePeriod(input.value);
  }

  function showRecordError(message) {
    var box = K.$('#recordFormError');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
  }

  function clearRecordError() {
    var box = K.$('#recordFormError');
    if (!box) return;
    box.hidden = true;
    box.textContent = '';
  }

  function updateNoteCount() {
    var note = K.$('#noteInput');
    var count = K.$('#noteCount');
    if (note && count) count.textContent = note.value.length + '/60';
  }

  K.updateRecordFormMeta = function () {
    var dateInput = K.$('#dateInput');
    var title = K.$('#recordSheetTitle');
    var eyebrow = K.$('#recordSheetEyebrow');
    var saveBtn = K.$('#saveRecordBtn');
    var dateHint = K.$('#dateHint');
    var hiddenId = K.$('#recordId');
    var today = K.todayKey();
    var date = dateInput.value;
    var editingId = hiddenId.value || null;
    var adding = !editingId;

    var triggerMain = K.$('#dateTriggerMain');
    var triggerSub = K.$('#dateTriggerSub');
    if (triggerMain) triggerMain.textContent = date ? K.formatDateLong(date) : K.t('选择日期');
    if (triggerSub) triggerSub.textContent = date ? K.weekdayFull(K.parseYmd(date).getDay()) : '';

    if (title) title.textContent = adding ? (date === today ? K.t('记录身体数据') : (date ? K.t('补记 ') + K.formatCn(date, false) : K.t('记录身体数据'))) : K.t('编辑记录');
    if (eyebrow) eyebrow.textContent = adding ? (date === today ? 'DAILY LOG' : 'BACKFILL') : 'EDIT LOG';
    if (saveBtn) saveBtn.textContent = adding ? (date === today ? K.t('保存记录') : K.t('保存补记')) : K.t('保存修改');

    K.$$('[data-action="quick-date"]', K.$('#recordForm')).forEach(function (btn) {
      var offset = Number(btn.getAttribute('data-quick'));
      var active = date === K.addDays(today, -offset);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (dateHint) {
      var other = date ? K.findByDateExcluding(date, editingId) : null;
      if (other && adding) {
        dateHint.hidden = false;
        dateHint.className = 'field-hint is-warning';
        dateHint.textContent = K.t('当天已有一条记录，保存后会更新为这次填写的数据。');
      } else if (other && !adding) {
        dateHint.hidden = false;
        dateHint.className = 'field-hint is-warning';
        dateHint.textContent = K.t('这一天已有一条记录。要更改日期，请先处理当天已有的记录。');
      } else {
        dateHint.hidden = true;
        dateHint.textContent = '';
      }
    }
  };

  var pickerView = { year: 0, month: 0 };
  var DATE_MIN_YEAR = 1900;

  function syncDatePickerView(date) {
    var d = K.parseYmd(date || K.todayKey());
    pickerView.year = d.getFullYear();
    pickerView.month = d.getMonth();
  }

  function syncDatePickerControls() {
    var yearSel = K.$('#datePickerYear');
    var monthSel = K.$('#datePickerMonth');
    if (!yearSel || !monthSel) return;
    var now = new Date();
    var options = '';
    for (var y = now.getFullYear(); y >= DATE_MIN_YEAR; y--) options += '<option value="' + y + '">' + y + '</option>';
    yearSel.innerHTML = options;
    options = '';
    for (var m = 0; m < 12; m++) options += '<option value="' + m + '">' + K.esc(K.monthName(m)) + '</option>';
    monthSel.innerHTML = options;
    yearSel.value = String(pickerView.year);
    monthSel.value = String(pickerView.month);
    var next = K.$('.date-picker [data-action="date-picker-next"]');
    if (next) next.disabled = pickerView.year >= now.getFullYear() && pickerView.month >= now.getMonth();
    var prev = K.$('.date-picker [data-action="date-picker-prev"]');
    if (prev) prev.disabled = pickerView.year <= DATE_MIN_YEAR && pickerView.month === 0;
  }

  function renderDatePickerGrid() {
    var grid = K.$('#datePickerGrid');
    if (!grid) return;
    var y = pickerView.year, m = pickerView.month;
    var today = K.todayKey();
    var selected = K.$('#dateInput').value;
    var first = new Date(y, m, 1, 12);
    var offset = (first.getDay() + 6) % 7;
    var total = new Date(y, m + 1, 0).getDate();
    var cells = '';
    for (var i = 0; i < offset; i++) cells += '<span class="dp-day is-empty" aria-hidden="true"></span>';
    for (var d = 1; d <= total; d++) {
      var date = y + '-' + K.pad2(m + 1) + '-' + K.pad2(d);
      if (date > today) {
        cells += '<span class="dp-day is-future" aria-hidden="true"><span>' + d + '</span></span>';
        continue;
      }
      var cls = 'dp-day' + (date === today ? ' is-today' : '') + (date === selected ? ' is-selected' : '') + (K.findByDate(date) ? ' has-record' : '');
      cells += '<button type="button" class="' + cls + '" data-action="date-picker-day" data-date="' + date + '" aria-label="' + K.esc(K.formatDateLong(date)) + '"' + (date === selected ? ' aria-current="date"' : '') + '><span>' + d + '</span></button>';
    }
    var trail = (7 - ((offset + total) % 7)) % 7;
    for (var j = 0; j < trail; j++) cells += '<span class="dp-day is-empty" aria-hidden="true"></span>';
    grid.innerHTML = cells;
  }

  function moveDatePicker(delta) {
    var m = pickerView.month + delta, y = pickerView.year;
    if (m < 0) { m = 11; y -= 1; } else if (m > 11) { m = 0; y += 1; }
    var now = new Date();
    if (y < DATE_MIN_YEAR || y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth())) return;
    pickerView.year = y; pickerView.month = m;
    syncDatePickerControls();
    renderDatePickerGrid();
  }

  K.openDatePicker = function () {
    var input = K.$('#dateInput');
    if (!input) return;
    syncDatePickerView(input.value || K.todayKey());
    syncDatePickerControls();
    renderDatePickerGrid();
    var picker = K.$('#datePicker');
    if (!picker) return;
    picker.hidden = false;
    K.ui.datePickerOpen = true;
    var trigger = K.$('#dateTrigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    var selected = K.$('#datePickerGrid .is-selected');
    if (selected) { try { selected.focus({ preventScroll: true }); } catch (error) { selected.focus(); } }
  };

  K.closeDatePicker = function (returnFocus) {
    var picker = K.$('#datePicker');
    if (!picker) return;
    picker.hidden = true;
    K.ui.datePickerOpen = false;
    var trigger = K.$('#dateTrigger');
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus === true) { try { trigger.focus({ preventScroll: true }); } catch (error) { trigger.focus(); } }
    }
  };

  function pickDate(date) {
    if (!date || date > K.todayKey()) return;
    K.$('#dateInput').value = date;
    clearRecordError();
    K.closeDatePicker(true);
    K.updateRecordFormMeta();
  }

  function fillWeight(value) {
    var input = K.$('#weightInput');
    if (!input) return;
    input.value = value === '' || value == null ? '' : K.formatWeightInput(value);
  }

  function fillOptional(selector, value) {
    var input = K.$(selector);
    if (!input) return;
    input.value = value === '' || value == null ? '' : String(value);
  }

  K.openRecordSheet = function (options) {
    options = options || {};
    if (K.IS_CLEAN && !K.state.setupDone) { K.openProfileSheet(); return; }
    var sourceRecord = options.recordId ? K.findById(options.recordId) : null;
    if (options.recordId && !sourceRecord) return;
    var appendMode = !!(options.append && sourceRecord);
    var record = appendMode ? null : sourceRecord;
    K.ui.lastFocused = document.activeElement;
    K.ui.editingId = record ? record.id : null;
    K.ui.appendBaseId = appendMode ? sourceRecord.id : null;
    var today = K.todayKey();
    var date = appendMode ? sourceRecord.date : record ? record.date : (options.date || today);
    if (date > today) date = today;

    K.$('#recordId').value = record ? record.id : '';
    fillWeight(record ? record.weight : '');
    var bodyFatInput = K.$('#bodyFatInput');
    if (bodyFatInput) bodyFatInput.value = record && record.bodyFat != null ? K.formatPercent(record.bodyFat) : '';
    fillOptional('#recordHeightInput', record && record.height != null ? record.height : '');
    fillOptional('#recordWaistInput', record && record.waist != null ? record.waist : '');
    fillOptional('#recordBmiInput', record && record.bmiManual != null ? record.bmiManual : '');
    var dateInput = K.$('#dateInput');
    dateInput.value = date;
    if (K.ui.datePickerOpen) K.closeDatePicker(false);

    var timeInput = K.$('#timeInput');
    var unknownToggle = K.$('#timeUnknownToggle');
    var unknownHint = K.$('#timeUnknownHint');
    if (timeInput) timeInput.disabled = false;
    if (unknownHint) unknownHint.hidden = true;
    if (unknownToggle) {
      unknownToggle.setAttribute('aria-pressed', 'false');
      unknownToggle.classList.remove('is-active');
      unknownToggle.removeAttribute('data-restore');
    }
    var defaultTime = date === today ? K.nowTime() : '07:30';
    if (record && !K.recordHasTime(record)) {
      if (timeInput) timeInput.value = defaultTime;
      setTimeUnknown(true);
    } else {
      var knownTime = record ? record.time : defaultTime;
      if (timeInput) timeInput.value = knownTime;
      showTimePeriod(knownTime);
    }

    var selectedTags = record ? record.tags : [];
    K.$$('.tag-chip', K.$('#recordForm')).forEach(function (btn) {
      var on = selectedTags.indexOf(btn.getAttribute('data-tag')) !== -1;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var note = K.$('#noteInput');
    note.value = record ? K.t(record.note) : '';
    updateNoteCount();
    clearRecordError();
    var del = K.$('#deleteRecordBtn');
    if (del) del.hidden = !record;
    var another = K.$('#addAnotherMeasureBtn');
    if (another) another.hidden = !record;

    K.updateRecordFormMeta();
    K.ui.recordOpen = true;
    K.ui.profileOpen = false;
    K.syncModalState();
    window.setTimeout(function () {
      var input = K.$('#weightInput');
      if (input) {
        input.focus();
        try { input.select(); } catch (error) {}
      }
    }, 120);
  };

  K.closeRecordSheet = function (restoreFocus) {
    if (!K.ui.recordOpen) return;
    if (K.ui.datePickerOpen) K.closeDatePicker(false);
    K.ui.recordOpen = false;
    K.ui.editingId = null;
    K.ui.appendBaseId = null;
    K.syncModalState();
    var target = K.ui.lastFocused;
    K.ui.lastFocused = null;
    if (restoreFocus !== false && target && document.contains(target)) {
      window.setTimeout(function () { try { target.focus(); } catch (error) {} }, 40);
    }
  };

  K.ui.actions['log-today'] = function () {
    var today = K.todayKey();
    var existing = K.findByDate(today);
    if (existing) K.openRecordSheet({ recordId: existing.id });
    else K.openRecordSheet({ date: today });
  };

  K.ui.actions['open-record'] = function (el) {
    var id = el.getAttribute('data-record-id');
    if (id) K.openRecordSheet({ recordId: id });
  };

  K.ui.actions['quick-date'] = function (el) {
    var offset = Number(el.getAttribute('data-quick') || 0);
    var input = K.$('#dateInput');
    input.value = K.addDays(K.todayKey(), -offset);
    if (K.ui.datePickerOpen) K.closeDatePicker(false);
    clearRecordError();
    K.updateRecordFormMeta();
  };

  K.ui.actions['toggle-date-picker'] = function () {
    if (K.ui.datePickerOpen) K.closeDatePicker(true); else K.openDatePicker();
  };
  K.ui.actions['close-date-picker'] = function () { K.closeDatePicker(true); };
  K.ui.actions['date-picker-prev'] = function () { moveDatePicker(-1); };
  K.ui.actions['date-picker-next'] = function () { moveDatePicker(1); };
  K.ui.actions['date-picker-day'] = function (el) { pickDate(el.getAttribute('data-date')); };
  K.ui.actions['date-picker-today'] = function () { pickDate(K.todayKey()); };
  K.ui.actions['toggle-unknown-time'] = function (el) {
    setTimeUnknown(el.getAttribute('aria-pressed') !== 'true');
    clearRecordError();
  };

  K.ui.actions['toggle-tag'] = function (el) {
    var on = !el.classList.contains('is-selected');
    el.classList.toggle('is-selected', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  K.ui.actions['weight-down'] = function () { adjustWeight(-0.1); };
  K.ui.actions['weight-up'] = function () { adjustWeight(0.1); };

  function adjustWeight(delta) {
    var input = K.$('#weightInput');
    if (!input) return;
    var raw = String(input.value).replace(',', '.').trim();
    var current = Number(raw);
    if (raw === '' || !isFinite(current)) {
      var weightListAdjust = K.weightRecords();
      current = weightListAdjust.length ? weightListAdjust[weightListAdjust.length - 1].weight : 60.0;
    }
    current = Math.min(300, Math.max(30, K.round4(current + delta)));
    input.value = K.formatWeightInput(current);
    clearRecordError();
  }

  K.ui.actions['add-another-measure'] = function () {
    var id = K.ui.editingId || K.$('#recordId').value;
    var rec = id ? K.findById(id) : null;
    if (rec) K.openRecordSheet({ recordId: rec.id, append: true });
  };

  K.ui.actions['delete-record'] = function () {
    var id = K.ui.editingId || K.$('#recordId').value;
    var rec = id ? K.findById(id) : null;
    if (!rec) return;
    K.openConfirm({
      title: K.t('删除这条记录？'),
      message: K.formatCn(rec.date, false) + ' · ' + (rec.weight != null ? K.formatWeight(rec.weight) + K.t(' kg') : K.t('身体数据记录')) + K.t('。删除后可以在提示条中撤销。'),
      confirmText: K.t('删除'),
      cancelText: K.t('再想想'),
      tone: 'danger',
      icon: 'trash',
      onConfirm: function () { deleteRecordWithUndo(rec.id); }
    });
  };

  function deleteRecordWithUndo(id) {
    var rec = K.findById(id);
    if (!rec) return;
    var snapshot = { id: rec.id, date: rec.date, weight: rec.weight, bodyFat: rec.bodyFat, height: rec.height, waist: rec.waist, bmiManual: rec.bmiManual, time: rec.time, slot: rec.slot, tags: rec.tags.slice(), note: rec.note };
    var ledgerBefore = JSON.parse(JSON.stringify(K.BodyFat.resolveLedger(K.measurements).active.filter(function (m) { return m.recordId === id; })));
    var index = K.indexOfId(id);
    K.retractRecordMeasurements(id);
    K.state.records.splice(index, 1);
    K.state.sample = false;
    K.persist();
    K.closeRecordSheet(false);
    K.renderAll();
    K.toast(K.t('已删除 ') + K.formatCn(snapshot.date, false) + K.t(' 的记录'), {
      actionLabel: K.t('撤销'),
      duration: 6000,
      onAction: function () {
        var conflict = K.findByDate(snapshot.date);
        if (conflict) K.state.records.splice(K.indexOfId(conflict.id), 1);
        K.state.records.push(snapshot);
        if (ledgerBefore.length) K.restoreRecordMeasurements(ledgerBefore); else K.appendRecordMeasurements(snapshot);
        K.sortRecords();
        K.state.sample = false;
        K.persist();
        K.renderAll();
        K.toast(K.t('已撤销删除'));
      }
    });
  }

  function saveRecord() {
    if (K.IS_CLEAN && !K.state.setupDone) { K.closeRecordSheet(false); K.openProfileSheet(); return; }
    clearRecordError();
    var hiddenId = K.$('#recordId');
    var editingId = hiddenId.value || null;
    var weightInput = K.$('#weightInput');
    var rawWeight = String(weightInput.value).replace(',', '.').trim();
    var weight = null;
    if (rawWeight !== '') {
      weight = Number(rawWeight);
      if (!isFinite(weight)) {
        showRecordError(K.t('请输入体重，支持 30–300 kg，最多四位小数。'));
        weightInput.focus();
        return;
      }
      if (weight < 30 || weight > 300) {
        showRecordError(K.t('体重需要在 30–300 kg 之间，请检查后再保存。'));
        weightInput.focus();
        return;
      }
      weight = K.round4(weight);
    }

    var bodyFatInput = K.$('#bodyFatInput');
    var rawBodyFat = bodyFatInput ? String(bodyFatInput.value).replace(',', '.').trim() : '';
    var bodyFat = null;
    if (rawBodyFat !== '') {
      bodyFat = Number(rawBodyFat);
      if (!isFinite(bodyFat) || bodyFat < 3 || bodyFat > 75) {
        showRecordError(K.t('体脂率需要在 3–75% 之间，或留空不填。'));
        if (bodyFatInput) bodyFatInput.focus();
        return;
      }
      bodyFat = K.round1(bodyFat);
    }

    var heightInput = K.$('#recordHeightInput');
    var rawHeight = heightInput ? String(heightInput.value).replace(',', '.').trim() : '';
    var height = null;
    if (rawHeight !== '') {
      height = Number(rawHeight);
      if (!isFinite(height) || height < 80 || height > 250) {
        showRecordError(K.t('身高需要在 80–250 cm 之间，或留空不填。'));
        if (heightInput) heightInput.focus();
        return;
      }
      height = K.round1(height);
    }
    var waistInput = K.$('#recordWaistInput');
    var rawWaist = waistInput ? String(waistInput.value).replace(',', '.').trim() : '';
    var waist = null;
    if (rawWaist !== '') {
      waist = Number(rawWaist);
      if (!isFinite(waist) || waist < 30 || waist > 300) {
        showRecordError(K.t('腰围需要在 30–300 cm 之间，或留空不填。'));
        if (waistInput) waistInput.focus();
        return;
      }
      waist = K.round1(waist);
    }
    var bmiInput = K.$('#recordBmiInput');
    var rawBmi = bmiInput ? String(bmiInput.value).replace(',', '.').trim() : '';
    var bmiManual = null;
    if (rawBmi !== '') {
      bmiManual = Number(rawBmi);
      if (!isFinite(bmiManual) || bmiManual < 8 || bmiManual > 80) {
        showRecordError(K.t('BMI 需要在 8–80 之间，或留空不填。'));
        if (bmiInput) bmiInput.focus();
        return;
      }
      bmiManual = K.round1(bmiManual);
    }
    if (weight == null && bodyFat == null && height == null && waist == null && bmiManual == null) {
      showRecordError(K.t('请至少填写体重、身高、BMI、体脂率或腰围中的一项。'));
      weightInput.focus();
      return;
    }

    var dateInput = K.$('#dateInput');
    var date = dateInput.value;
    var today = K.todayKey();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(K.parseYmd(date).getTime()) || K.toYmd(K.parseYmd(date)) !== date) {
      showRecordError(K.t('请选择一个有效的日期。'));
      K.$('#dateTrigger').focus();
      return;
    }
    if (date > today) {
      showRecordError(K.t('还不能记录未来的日期，请选择今天或更早的一天。'));
      K.$('#dateTrigger').focus();
      return;
    }

    var other = K.findByDateExcluding(date, editingId);
    if (editingId && other) {
      showRecordError(K.t('该日期已有记录。请先处理原有记录，再更改日期。'));
      K.$('#dateTrigger').focus();
      return;
    }

    var timeInput = K.$('#timeInput');
    var unknownTime = isTimeUnknown();
    var time = null;
    var slot = null;
    if (!unknownTime) {
      time = timeInput ? timeInput.value : '';
      if (!K.isValidTime(time)) {
        showRecordError(K.t('请选择称重时间，或点选「不知道具体时间」。'));
        if (timeInput) timeInput.focus();
        return;
      }
      slot = K.slotForTime(time);
    }
    var tags = K.$$('.tag-chip.is-selected', K.$('#recordForm')).map(function (btn) { return btn.getAttribute('data-tag'); });
    var note = K.$('#noteInput').value.trim().slice(0, 60);
    var message;

    if (K.ui.appendBaseId) {
      var appendBase = K.findById(K.ui.appendBaseId);
      if (!appendBase) { showRecordError(K.t('没有找到这条记录，请关闭后重试。')); return; }
      var appended = 0;
      K.BodyFat.METRICS.forEach(function (metric) {
        var value = metric === 'weight' ? weight : metric === 'height' ? height : waist;
        if (value == null) return;
        var result = K.BodyFat.appendMeasurement(K.measurements, { metric: metric, value: value, date: appendBase.date, time: K.isValidTime(time) ? time : null, source: 'manual', method: 'same_day_additional', quality: 'reported', recordId: appendBase.id });
        if (result.ok) { K.measurements = result.events; appended += 1; }
      });
      if (!appended) { showRecordError(K.t('请在体重、身高或腰围中至少填写一项，用于追加测量。')); return; }
      message = K.t('已保留原记录，并追加一次测量');
    } else if (editingId) {
      var rec = K.findById(editingId);
      if (!rec) { showRecordError(K.t('没有找到这条记录，请关闭后重试。')); return; }
      var recBefore = JSON.parse(JSON.stringify(rec));
      rec.date = date; rec.weight = weight; rec.bodyFat = bodyFat; rec.height = height; rec.waist = waist; rec.bmiManual = bmiManual; rec.time = time; rec.slot = slot; rec.tags = tags; rec.note = note;
      K.syncRecordMeasurements(rec, recBefore);
      message = K.t('记录已更新');
    } else if (other) {
      var otherBefore = JSON.parse(JSON.stringify(other));
      other.weight = weight; other.bodyFat = bodyFat; other.height = height; other.waist = waist; other.bmiManual = bmiManual; other.time = time; other.slot = slot; other.tags = tags; other.note = note;
      K.syncRecordMeasurements(other, otherBefore);
      message = K.t('已更新当天的记录');
    } else {
      var newRecord = { id: K.makeId(), date: date, weight: weight, bodyFat: bodyFat, height: height, waist: waist, bmiManual: bmiManual, time: time, slot: slot, tags: tags, note: note };
      K.state.records.push(newRecord);
      K.appendRecordMeasurements(newRecord);
      if (weight != null) message = date === today ? K.t('已记下 ') + K.formatWeight(weight) + K.t(' kg · 今天') : K.t('已补记 ') + K.formatCn(date, false) + K.t(' 的记录');
      else message = date === today ? K.t('已记下今日身体数据') : K.t('已补记 ') + K.formatCn(date, false) + K.t(' 的身体数据');
    }

    K.state.sample = false;
    K.sortRecords();
    K.syncProfileHeightFromRecords();
    K.persist();
    K.closeRecordSheet(false);
    K.renderAll();
    K.toast(message);
  }

  K.ui.initHooks.push(function () {
    var form = K.$('#recordForm');
    if (!form) return;
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      saveRecord();
    });
    K.$('#weightInput').addEventListener('input', clearRecordError);
    ['#bodyFatInput', '#recordHeightInput', '#recordWaistInput', '#recordBmiInput'].forEach(function (sel) {
      var input = K.$(sel);
      if (input) input.addEventListener('input', clearRecordError);
    });
    K.$('#dateInput').addEventListener('change', function () {
      clearRecordError();
      K.updateRecordFormMeta();
    });
    K.$('#noteInput').addEventListener('input', function () {
      updateNoteCount();
      clearRecordError();
    });
    var timeInit = K.$('#timeInput');
    if (timeInit) timeInit.addEventListener('input', function () { showTimePeriod(this.value); clearRecordError(); });
    var yearSel = K.$('#datePickerYear');
    var monthSel = K.$('#datePickerMonth');
    function syncPickerFromSelects() {
      var y = Number(yearSel.value), m = Number(monthSel.value);
      if (!isFinite(y) || !isFinite(m)) return;
      var now = new Date();
      if (y > now.getFullYear()) y = now.getFullYear();
      if (y === now.getFullYear() && m > now.getMonth()) m = now.getMonth();
      pickerView.year = y; pickerView.month = m;
      syncDatePickerControls();
      renderDatePickerGrid();
    }
    if (yearSel) yearSel.addEventListener('change', syncPickerFromSelects);
    if (monthSel) monthSel.addEventListener('change', syncPickerFromSelects);
    document.addEventListener('click', function (event) {
      if (!K.ui.datePickerOpen) return;
      var picker = K.$('#datePicker'), trigger = K.$('#dateTrigger');
      if (picker && !picker.contains(event.target) && trigger && !trigger.contains(event.target)) K.closeDatePicker(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && K.ui.datePickerOpen && typeof K.closeDatePicker === 'function') {
        event.preventDefault();
        event.stopPropagation();
        K.closeDatePicker(true);
      }
    }, true);
  });
})();
