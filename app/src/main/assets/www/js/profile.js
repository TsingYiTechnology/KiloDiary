(function () {
  'use strict';
  var K = window.Kilo;

  function showProfileError(message) {
    var box = K.$('#profileFormError');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
  }

  function clearProfileError() {
    var box = K.$('#profileFormError');
    if (box) { box.hidden = true; box.textContent = ''; }
  }

  function updateGoalPreview() {
    var preview = K.$('#goalPreview');
    if (!preview) return;
    var goal = Number(K.$('#goalInput').value);
    var height = Number(K.$('#heightInput').value);
    if (!isFinite(goal) || goal < 30 || goal > 300 || !isFinite(height) || height < 120 || height > 220) {
      preview.textContent = '输入有效的目标体重和身高后，这里会显示目标 BMI。';
      return;
    }
    var bmi = K.bmiInfo(goal, height);
    if (!bmi) { preview.textContent = '输入有效的目标体重和身高后，这里会显示目标 BMI。'; return; }
    var copy = '目标 BMI ' + bmi.value.toFixed(1) + ' · ' + bmi.category + '。';
    if (K.state.records.length) {
      var latest = K.state.records[K.state.records.length - 1];
      var diff = K.round1(Math.abs(goal - latest.weight));
      copy += diff < 0.05 ? '已经到达现在设定的目标。' : '距离当前体重还有 ' + diff.toFixed(1) + ' kg。';
    }
    preview.textContent = copy;
  }

  K.openProfileSheet = function () {
    var setupPending = K.IS_CLEAN && !K.state.setupDone;
    K.ui.lastFocused = document.activeElement;
    var eyebrow = K.$('#profileSheetEyebrow');
    var title = K.$('#profileSheetTitle');
    var submit = K.$('#profileSubmitBtn');
    var hint = K.$('#profileFieldHint');
    if (eyebrow) eyebrow.textContent = setupPending ? 'FIRST THINGS FIRST' : 'YOUR GOALS';
    if (title) title.textContent = setupPending ? '先设置你的起点' : '调整目标与身高';
    if (submit) submit.textContent = setupPending ? '开始使用' : '保存设置';
    if (hint) hint.textContent = setupPending ? '先填写真实的身高和目标体重；之后随时可以调整。' : '身高只用来估算 BMI；目标体重决定首页的进度条。之后随时可以调整。';
    K.$('#goalInput').value = setupPending ? '' : K.formatWeight(K.state.profile.goal);
    K.$('#heightInput').value = setupPending ? '' : String(K.state.profile.height);
    clearProfileError();
    updateGoalPreview();
    K.ui.profileOpen = true;
    K.ui.recordOpen = false;
    K.syncModalState();
    window.setTimeout(function () {
      var input = K.$('#goalInput');
      if (input) { input.focus(); try { input.select(); } catch (error) {} }
    }, 120);
  };

  K.closeProfileSheet = function (restoreFocus) {
    if (!K.ui.profileOpen) return;
    K.ui.profileOpen = false;
    K.syncModalState();
    var target = K.ui.lastFocused;
    K.ui.lastFocused = null;
    if (restoreFocus !== false && target && document.contains(target)) {
      window.setTimeout(function () { try { target.focus(); } catch (error) {} }, 40);
    }
  };

  function saveProfile() {
    clearProfileError();
    var goalRaw = String(K.$('#goalInput').value).replace(',', '.').trim();
    var heightRaw = String(K.$('#heightInput').value).trim();
    var goal = Number(goalRaw), height = Number(heightRaw);
    if (goalRaw === '' || !isFinite(goal) || goal < 30 || goal > 300) {
      showProfileError('目标体重需要在 30–300 kg 之间。');
      K.$('#goalInput').focus();
      return;
    }
    if (heightRaw === '' || !isFinite(height) || height < 120 || height > 220) {
      showProfileError('身高需要在 120–220 cm 之间。');
      K.$('#heightInput').focus();
      return;
    }
    var wasSetup = K.IS_CLEAN && !K.state.setupDone;
    K.state.profile = { goal: K.round1(goal), height: Math.round(height) };
    K.state.setupDone = true;
    K.persist();
    K.closeProfileSheet(false);
    K.renderAll();
    K.toast(wasSetup ? '设置完成，开始记录吧' : '目标与身高已更新');
  }

  function buildBackup() {
    var height = K.state.profile.height;
    return {
      app: 'KiloDiary',
      schema: 2,
      exportedAt: new Date().toISOString(),
      profile: { goal: K.state.profile.goal, height: height },
      appearance: { themeId: K.state.appearance.themeId },
      sample: Boolean(K.state.sample),
      records: K.state.records.map(function (r) {
        var bmi = K.bmiInfo(r.weight, height);
        return {
          id: r.id, date: r.date, weight: r.weight, time: K.recordTime(r),
          bodyFat: r.bodyFat == null ? null : r.bodyFat,
          bmi: bmi ? bmi.value : null,
          slot: r.slot, tags: r.tags.slice(), note: r.note
        };
      })
    };
  }
  K.buildBackup = buildBackup;

  function parseBackup(text) {
    var payload;
    try { payload = JSON.parse(text); }
    catch (error) { return { error: '文件不是有效的 JSON。' }; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { error: '备份结构不正确。' };
    if (payload.app !== 'KiloDiary') return { error: '这不是 KiloDiary 的备份文件。' };
    if (payload.schema !== 1 && payload.schema !== 2) return { error: '这份备份的版本暂不支持。' };
    if (!payload.profile || typeof payload.profile !== 'object') return { error: '备份中缺少个人目标信息。' };
    var goal = Number(payload.profile.goal), height = Number(payload.profile.height);
    if (!isFinite(goal) || goal < 30 || goal > 300) return { error: '备份中的目标体重超出有效范围。' };
    if (!isFinite(height) || height < 120 || height > 220) return { error: '备份中的身高超出有效范围。' };
    if (!Array.isArray(payload.records)) return { error: '备份中缺少记录列表。' };
    if (payload.records.length > 2000) return { error: '备份中的记录超过 2000 条，无法导入。' };
    var records = [], seenDates = {}, seenIds = {};
    for (var i = 0; i < payload.records.length; i++) {
      var raw = payload.records[i];
      if (!raw || typeof raw !== 'object') return { error: '第 ' + (i + 1) + ' 条记录格式不正确。' };
      if (raw.slot != null && !K.SLOT_LABELS[raw.slot]) return { error: '第 ' + (i + 1) + ' 条记录的称重时段无效。' };
      if (raw.time !== undefined && raw.time !== null && !K.isValidTime(raw.time)) return { error: '第 ' + (i + 1) + ' 条记录的称重时间无效。' };
      if (raw.bodyFat !== undefined && raw.bodyFat !== null) {
        if (typeof raw.bodyFat !== 'number' || !isFinite(raw.bodyFat) || raw.bodyFat < 3 || raw.bodyFat > 75) {
          return { error: '第 ' + (i + 1) + ' 条记录的体脂率无效。' };
        }
      }
      if (!Array.isArray(raw.tags) || raw.tags.some(function (t) { return typeof t !== 'string' || K.TAGS.indexOf(t) === -1; })) {
        return { error: '第 ' + (i + 1) + ' 条记录的标签无效。' };
      }
      var normalized = K.normalizeRecord(raw);
      if (!normalized) return { error: '第 ' + (i + 1) + ' 条记录的日期或体重无效。' };
      if (seenDates[normalized.date]) return { error: '备份中出现了重复的日期：' + normalized.date + '。' };
      seenDates[normalized.date] = true;
      if (seenIds[normalized.id]) normalized.id = K.makeId();
      seenIds[normalized.id] = true;
      records.push(normalized);
    }
    records.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var themeId = null;
    if (payload.appearance !== undefined && payload.appearance !== null) {
      if (typeof payload.appearance !== 'object' || typeof payload.appearance.themeId !== 'string' || !K.THEMES.some(function (t) { return t.id === payload.appearance.themeId; })) {
        return { error: '备份中的配色主题无效。' };
      }
      themeId = payload.appearance.themeId;
    }
    return { data: { schema: 2, records: records, profile: { goal: K.round1(goal), height: Math.round(height) }, sample: false, appearance: themeId ? { themeId: themeId } : null } };
  }
  K.validateBackup = parseBackup;

  function exportBackup() {
    var payload = buildBackup();
    var filename = 'KiloDiary-backup-' + K.todayKey() + '.json';
    var content = JSON.stringify(payload, null, 2);
    if (window.KiloNative && typeof window.KiloNative.exportBackup === 'function') {
      var path = '';
      try { path = window.KiloNative.exportBackup(filename, content); } catch (error) { path = ''; }
      if (path) K.toast('备份已保存到：' + path, { duration: 4400 });
      else K.toast('导出失败，请检查存储空间后重试。');
      return;
    }
    try {
      var blob = new Blob([content], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      K.toast('备份文件已开始下载');
    } catch (error) {
      K.toast('导出失败，当前环境无法保存文件。');
    }
  }

  function applyImport(data) {
    K.state.records = data.records;
    K.state.profile = data.profile;
    if (data.appearance && data.appearance.themeId) K.state.appearance = { themeId: data.appearance.themeId };
    K.state.sample = false;
    K.state.setupDone = true;
    K.sortRecords();
    K.persist();
    K.ui.trendRange = '30d';
    K.ui.trendSelectedId = null;
    K.ui.activeTab = 'today';
    K.setCalendarToRelevant();
    K.syncChrome();
    K.renderAll();
    window.scrollTo(0, 0);
    K.toast('已导入 ' + data.records.length + ' 条记录');
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { K.toast('导入失败：备份文件不能超过 2 MB。'); return; }
    file.text().then(function (text) {
      var result = parseBackup(text);
      if (result.error) { K.toast('导入失败：' + result.error, { duration: 4400 }); return; }
      var count = result.data.records.length;
      K.openConfirm({
        title: '导入这份备份？',
        message: '包含 ' + count + ' 条记录。导入后会替换当前全部数据、目标' + (result.data.appearance ? '与配色设置' : '设置') + '。',
        confirmText: '导入并替换',
        cancelText: '取消',
        tone: 'primary',
        icon: 'upload',
        onConfirm: function () { applyImport(result.data); }
      });
    }).catch(function () {
      K.toast('导入失败：无法读取这个文件。');
    });
  }

  K.renderProfile = function () {
    var screen = K.$('#screen-profile');
    var sum = K.summary();
    var profile = K.state.profile;
    var targetBmi = K.bmiInfo(profile.goal, profile.height);
    var count = K.state.records.length;
    var setupPending = K.IS_CLEAN && !K.state.setupDone;
    var chip = count === 0 ? '空手账' : (K.state.sample ? '演示数据' : '本地数据');
    var profileCopy = setupPending ? '先设置身高和目标体重，再记下第一笔。' : (count === 0 ? '还没有记录，等你写下第一笔。' : '已记录 ' + count + ' 天，慢慢来就好。');
    var goalCopy;
    if (setupPending) goalCopy = '还没设置身高和目标体重。花一分钟填好，BMI 和目标进度才会按你的数据计算。';
    else if (!count) goalCopy = '记下第一笔体重后，就能看到目标进度。';
    else if (sum.goalReached) goalCopy = '你已经到达目标体重，今天也值得小小庆祝一下。';
    else if (sum.toward >= 0) goalCopy = '已向目标前进 ' + Math.abs(sum.toward).toFixed(1) + ' kg，继续按自己的节奏走。';
    else goalCopy = '目标还在前方，不急，我们慢慢来。';
    var targetBmiText = setupPending ? '—' : (targetBmi ? targetBmi.value.toFixed(1) : '—');
    var currentTheme = K.getTheme(K.state.appearance.themeId);
    var themeOptions = K.THEMES.map(function (t) {
      var on = t.id === currentTheme.id;
      return '<button class="theme-option' + (on ? ' is-active' : '') + '" type="button" data-action="set-theme" data-theme-id="' + t.id + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + K.esc('使用' + t.name + '配色' + (on ? '（当前）' : '')) + '" style="--tp-bg:' + t.preview.bg + ';--tp-brand:' + t.preview.brand + ';--tp-accent:' + t.preview.accent + ';">' +
        '<span class="theme-preview" aria-hidden="true"></span>' +
        '<span class="theme-info"><strong>' + t.name + '</strong><small>' + t.mood + '</small></span>' +
        '<span class="theme-check" aria-hidden="true">' + K.icon('check', 13) + '</span>' +
      '</button>';
    }).join('');
    var resetDemoRow = K.IS_CLEAN ? '' : '' +
      '<button class="menu-row" type="button" data-action="reset-demo">' +
        '<span class="menu-icon">' + K.icon('refresh', 19) + '</span>' +
        '<span class="menu-copy"><strong>恢复演示数据</strong><span>重新载入 ' + K.SEED_POINTS.length + ' 条示例记录</span></span>' + K.icon('chevronRight', 17) +
      '</button>';

    var html = K.topbarHtml() +
      '<section class="intro" aria-labelledby="profileTitle">' +
        '<p class="overline">我的 · PROFILE</p>' +
        '<h1 id="profileTitle">你的节奏，<br><span class="h1-soft">由你来定。</span></h1>' +
        '<p class="lede">目标、数据与隐私，都在这里。</p>' +
      '</section>' +
      '<section class="profile-card" aria-label="本地档案">' +
        '<div class="profile-avatar">' + K.icon('leaf', 23) + '</div>' +
        '<div class="profile-copy"><p class="eyebrow">LOCAL PROFILE</p><h2>' + (K.IS_CLEAN ? '我的本地档案' : 'KiloDiary 体验档案') + '</h2><p>' + profileCopy + '</p></div>' +
        '<span class="profile-chip">' + chip + '</span>' +
      '</section>' +
      '<section class="card theme-card" aria-labelledby="themeHeading">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">APPEARANCE</p><h2 id="themeHeading">配色主题</h2></div>' +
          '<span class="theme-current" id="currentThemeName">' + currentTheme.name + '</span>' +
        '</div>' +
        '<p class="theme-copy">选一套喜欢的颜色，立即生效，并记为你的默认配色。</p>' +
        '<div class="theme-grid" role="group" aria-label="选择配色主题">' + themeOptions + '</div>' +
      '</section>' +
      '<section class="card goal-card" aria-labelledby="goalHeading">' +
        '<div class="section-heading">' +
          '<div><p class="eyebrow">YOUR NORTH STAR</p><h2 id="goalHeading">我的目标</h2></div>' +
          '<button class="text-link" type="button" data-action="edit-profile">' + K.icon('edit', 14) + (setupPending ? '去设置' : '调整') + '</button>' +
        '</div>' +
        '<div class="goal-grid">' +
          '<div><span>目标体重</span><strong>' + (setupPending ? '—' : K.formatWeight(profile.goal) + '<small>kg</small>') + '</strong></div>' +
          '<div><span>身高</span><strong>' + (setupPending ? '—' : profile.height + '<small>cm</small>') + '</strong></div>' +
          '<div><span>目标 BMI</span><strong>' + targetBmiText + '</strong></div>' +
        '</div>' +
        '<p class="goal-copy">' + goalCopy + '</p>' +
      '</section>' +
      '<section class="card menu-card" aria-label="数据管理">' +
        '<button class="menu-row" type="button" data-action="export-backup">' +
          '<span class="menu-icon">' + K.icon('download', 19) + '</span>' +
          '<span class="menu-copy"><strong>导出备份</strong><span>保存为 JSON 文件，放进下载目录</span></span>' + K.icon('chevronRight', 17) +
        '</button>' +
        '<button class="menu-row" type="button" data-action="import-backup">' +
          '<span class="menu-icon">' + K.icon('upload', 19) + '</span>' +
          '<span class="menu-copy"><strong>导入备份</strong><span>从 KiloDiary 备份文件恢复</span></span>' + K.icon('chevronRight', 17) +
        '</button>' +
        resetDemoRow +
        '<button class="menu-row is-danger" type="button" data-action="clear-all">' +
          '<span class="menu-icon">' + K.icon('trash', 19) + '</span>' +
          '<span class="menu-copy"><strong>清空全部记录</strong><span>删除本机上的全部体重记录</span></span>' + K.icon('chevronRight', 17) +
        '</button>' +
      '</section>' +
      '<section class="privacy-card" aria-label="隐私说明">' +
        '<span class="privacy-icon">' + K.icon('lock', 19) + '</span>' +
        '<div><strong>只属于你的记录</strong><p>无需账号，页面与数据全部离线保存在这台设备，不会上传云端；应用也不申请联网权限。</p></div>' +
      '</section>' +
      '<p class="disclaimer center">KiloDiary 仅用于日常体重管理记录，不构成医疗建议。</p>' +
      K.footerHtml('记录是给自己的，不是给别人的');

    screen.innerHTML = html;
  };

  K.ui.actions['edit-profile'] = function () { K.openProfileSheet(); };
  K.ui.actions['set-theme'] = function (el) {
    var id = el.getAttribute('data-theme-id');
    var theme = K.getTheme(id);
    if (!theme || theme.id !== id) return;
    if (K.state.appearance.themeId === id) { K.toast('正在使用「' + theme.name + '」配色'); return; }
    K.state.appearance.themeId = id;
    K.persist();
    K.applyTheme(id);
    K.renderProfile();
    var active = K.$('.theme-option.is-active');
    if (active) { try { active.focus({ preventScroll: true }); } catch (error) { active.focus(); } }
    K.toast('已切换配色：' + theme.name);
  };
  K.ui.actions['export-backup'] = function () { exportBackup(); };
  K.ui.actions['import-backup'] = function () {
    var input = K.$('#importInput');
    if (input) { input.value = ''; input.click(); }
  };
  K.ui.actions['reset-demo'] = function () {
    if (K.IS_CLEAN) return;
    K.openConfirm({
      title: '恢复演示数据？',
      message: '当前全部记录、目标、身高与配色都会被内置的 ' + K.SEED_POINTS.length + ' 条示例记录替换。',
      confirmText: '恢复演示数据',
      cancelText: '取消',
      tone: 'primary',
      icon: 'refresh',
      onConfirm: function () {
        K.state = K.createDefaultState();
        K.persist();
        K.ui.trendRange = '30d';
        K.ui.trendSelectedId = null;
        K.ui.activeTab = 'today';
        K.setCalendarToRelevant();
        K.syncChrome();
        K.renderAll();
        window.scrollTo(0, 0);
        K.toast('演示数据已恢复');
      }
    });
  };
  K.ui.actions['clear-all'] = function () {
    var count = K.state.records.length;
    if (!count) { K.toast('还没有可以清空的记录'); return; }
    K.openConfirm({
      title: '清空全部记录？',
      message: '这会删除本机上的 ' + count + ' 条体重记录，且无法恢复。身高、目标与配色会保留；建议先导出备份。',
      confirmText: '清空全部记录',
      cancelText: '取消',
      tone: 'danger',
      icon: 'trash',
      onConfirm: function () {
        K.state.records = [];
        K.state.sample = false;
        K.persist();
        K.ui.trendRange = '30d';
        K.ui.trendSelectedId = null;
        K.ui.activeTab = 'today';
        K.setCalendarToRelevant();
        K.syncChrome();
        K.renderAll();
        window.scrollTo(0, 0);
        K.toast('已清空全部记录，随时可以重新开始');
      }
    });
  };

  K.ui.initHooks.push(function () {
    var form = K.$('#profileForm');
    if (form) {
      form.addEventListener('submit', function (event) { event.preventDefault(); saveProfile(); });
      K.$('#goalInput').addEventListener('input', function () { clearProfileError(); updateGoalPreview(); });
      K.$('#heightInput').addEventListener('input', function () { clearProfileError(); updateGoalPreview(); });
    }
    var importInput = K.$('#importInput');
    if (importInput) {
      importInput.addEventListener('change', function () {
        var file = importInput.files && importInput.files[0] ? importInput.files[0] : null;
        if (file) handleImportFile(file);
      });
    }
  });
})();
