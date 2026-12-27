(function () {
  'use strict';
  var K = window.Kilo;

  function showTimePeriod(time) {
    var label = K.$('#timePeriodLabel');
    if (label) label.textContent = K.slotLabel(K.slotForTime(time));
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

    if (title) title.textContent = adding ? (date === today ? K.t('记录体重') : (date ? K.t('补记 ') + K.formatCn(date, false) : K.t('记录体重'))) : K.t('编辑记录');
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

  function fillWeight(value) {
    var input = K.$('#weightInput');
    if (!input) return;
    input.value = value === '' || value == null ? '' : K.formatWeight(value);
  }

  K.openRecordSheet = function (options) {
    options = options || {};
    if (K.IS_CLEAN && !K.state.setupDone) { K.openProfileSheet(); return; }
    var record = options.recordId ? K.findById(options.recordId) : null;
    if (options.recordId && !record) return;
    K.ui.lastFocused = document.activeElement;
    K.ui.editingId = record ? record.id : null;
    var today = K.todayKey();
    var date = record ? record.date : (options.date || today);
    if (date > today) date = today;

    K.$('#recordId').value = record ? record.id : '';
    fillWeight(record ? record.weight : (K.state.records.length ? K.state.records[K.state.records.length - 1].weight : ''));
    var bodyFatInput = K.$('#bodyFatInput');
    if (bodyFatInput) bodyFatInput.value = record && record.bodyFat != null ? K.formatWeight(record.bodyFat) : '';
    var dateInput = K.$('#dateInput');
    dateInput.max = today;
    dateInput.value = date;

    var timeInput = K.$('#timeInput');
    if (timeInput) timeInput.value = record ? K.recordTime(record) : (date === today ? K.nowTime() : '07:30');
    showTimePeriod(timeInput ? timeInput.value : '07:30');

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
    K.ui.recordOpen = false;
    K.ui.editingId = null;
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
    clearRecordError();
    K.updateRecordFormMeta();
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
      current = K.state.records.length ? K.state.records[K.state.records.length - 1].weight : 60.0;
    }
    current = Math.min(300, Math.max(30, K.round1(current + delta)));
    input.value = current.toFixed(1);
    clearRecordError();
  }

  K.ui.actions['delete-record'] = function () {
    var id = K.ui.editingId || K.$('#recordId').value;
    var rec = id ? K.findById(id) : null;
    if (!rec) return;
    K.openConfirm({
      title: K.t('删除这条记录？'),
      message: K.formatCn(rec.date, false) + ' · ' + K.formatWeight(rec.weight) + K.t(' kg。删除后可以在提示条中撤销。'),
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
    var snapshot = { id: rec.id, date: rec.date, weight: rec.weight, bodyFat: rec.bodyFat, time: K.recordTime(rec), slot: rec.slot, tags: rec.tags.slice(), note: rec.note };
    var index = K.indexOfId(id);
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
    var weight = Number(rawWeight);
    if (rawWeight === '' || !isFinite(weight)) {
      showRecordError(K.t('请输入体重，支持 30–300 kg，最多一位小数。'));
      weightInput.focus();
      return;
    }
    if (weight < 30 || weight > 300) {
      showRecordError(K.t('体重需要在 30–300 kg 之间，请检查后再保存。'));
      weightInput.focus();
      return;
    }
    weight = K.round1(weight);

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

    var dateInput = K.$('#dateInput');
    var date = dateInput.value;
    var today = K.todayKey();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(K.parseYmd(date).getTime()) || K.toYmd(K.parseYmd(date)) !== date) {
      showRecordError(K.t('请选择一个有效的日期。'));
      dateInput.focus();
      return;
    }
    if (date > today) {
      showRecordError(K.t('还不能记录未来的日期，请选择今天或更早的一天。'));
      dateInput.focus();
      return;
    }

    var other = K.findByDateExcluding(date, editingId);
    if (editingId && other) {
      showRecordError(K.t('该日期已有记录。请先处理原有记录，再更改日期。'));
      dateInput.focus();
      return;
    }

    var timeInput = K.$('#timeInput');
    var time = timeInput ? timeInput.value : '';
    if (!K.isValidTime(time)) {
      showRecordError(K.t('请选择称重时间，格式为小时 : 分钟。'));
      if (timeInput) timeInput.focus();
      return;
    }
    var slot = K.slotForTime(time);
    var tags = K.$$('.tag-chip.is-selected', K.$('#recordForm')).map(function (btn) { return btn.getAttribute('data-tag'); });
    var note = K.$('#noteInput').value.trim().slice(0, 60);
    var message;

    if (editingId) {
      var rec = K.findById(editingId);
      if (!rec) { showRecordError(K.t('没有找到这条记录，请关闭后重试。')); return; }
      rec.date = date; rec.weight = weight; rec.bodyFat = bodyFat; rec.time = time; rec.slot = slot; rec.tags = tags; rec.note = note;
      message = K.t('记录已更新');
    } else if (other) {
      other.weight = weight; other.bodyFat = bodyFat; other.time = time; other.slot = slot; other.tags = tags; other.note = note;
      message = K.t('已更新当天的记录');
    } else {
      K.state.records.push({ id: K.makeId(), date: date, weight: weight, bodyFat: bodyFat, time: time, slot: slot, tags: tags, note: note });
      message = date === today ? K.t('已记下 ') + K.formatWeight(weight) + K.t(' kg · 今天') : K.t('已补记 ') + K.formatCn(date, false) + K.t(' 的记录');
    }

    K.state.sample = false;
    K.sortRecords();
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
    var bodyFatInputInit = K.$('#bodyFatInput');
    if (bodyFatInputInit) bodyFatInputInit.addEventListener('input', clearRecordError);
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
  });
})();
