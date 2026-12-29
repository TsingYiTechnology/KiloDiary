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
      preview.textContent = K.t('输入有效的目标体重和身高后，这里会显示目标 BMI。');
      return;
    }
    var bmi = K.bmiInfo(goal, height);
    if (!bmi) { preview.textContent = K.t('输入有效的目标体重和身高后，这里会显示目标 BMI。'); return; }
    var copy = K.t('目标 BMI ') + bmi.value.toFixed(1) + ' · ' + bmi.category + K.t('。');
    var weightRecords = K.weightRecords();
    if (weightRecords.length) {
      var latest = weightRecords[weightRecords.length - 1];
      var diff = K.round4(Math.abs(goal - latest.weight));
      copy += diff < 0.005 ? K.t('已经到达现在设定的目标。') : K.t('距离当前体重还有 ') + diff.toFixed(2) + K.t(' kg。');
    }
    preview.textContent = copy;
  }

  K.openProfileSheet = function (options) {
    options = options || {};
    var setupPending = K.IS_CLEAN && !K.state.setupDone;
    K.ui.lastFocused = document.activeElement;
    var eyebrow = K.$('#profileSheetEyebrow');
    var title = K.$('#profileSheetTitle');
    var submit = K.$('#profileSubmitBtn');
    var hint = K.$('#profileFieldHint');
    if (eyebrow) eyebrow.textContent = setupPending ? 'FIRST THINGS FIRST' : 'YOUR GOALS';
    if (title) title.textContent = setupPending ? K.t('先设置你的起点') : K.t('调整目标与身体资料');
    if (submit) submit.textContent = setupPending ? K.t('开始使用') : K.t('保存设置');
    if (hint) hint.textContent = setupPending ? K.t('先填写真实的身高和目标体重；之后随时可以调整。') : K.t('身高只用来估算 BMI；目标体重决定首页的进度条。之后随时可以调整。');
    K.$('#goalInput').value = setupPending ? '' : K.formatWeightInput(K.state.profile.goal);
    K.$('#heightInput').value = setupPending ? '' : String(K.state.profile.height);
    var bdInput = K.$('#birthDateInput');
    if (bdInput) { bdInput.max = K.todayKey(); bdInput.value = K.state.profile.birthDate || ''; }
    var sexSel = K.$('#sexSelect');
    if (sexSel) sexSel.value = K.state.profile.sex || '';
    clearProfileError();
    updateGoalPreview();
    K.ui.profileOpen = true;
    K.ui.recordOpen = false;
    K.syncModalState();
    window.setTimeout(function () {
      var input = K.$(options.focus === 'birth' ? '#birthDateInput' : '#goalInput');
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
      showProfileError(K.t('目标体重需要在 30–300 kg 之间。'));
      K.$('#goalInput').focus();
      return;
    }
    if (heightRaw === '' || !isFinite(height) || height < 120 || height > 220) {
      showProfileError(K.t('身高需要在 120–220 cm 之间。'));
      K.$('#heightInput').focus();
      return;
    }
    var bdInput = K.$('#birthDateInput');
    var bdVal = bdInput ? String(bdInput.value || '').trim() : '';
    var birthDate = K.state.profile.birthDate || null;
    if (bdVal !== '') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(bdVal) || bdVal > K.todayKey() || K.toYmd(K.parseYmd(bdVal)) !== bdVal || Number(bdVal.slice(0, 4)) < 1900) {
        showProfileError(K.t('请输入有效且不晚于今天的出生日期。'));
        if (bdInput) bdInput.focus();
        return;
      }
      birthDate = bdVal;
    } else birthDate = null;
    var sexSel = K.$('#sexSelect');
    var sexVal = sexSel ? String(sexSel.value || '') : '';
    if (sexVal !== '' && sexVal !== 'male' && sexVal !== 'female') sexVal = '';
    var wasSetup = K.IS_CLEAN && !K.state.setupDone;
    K.state.profile = { goal: K.round4(goal), height: Math.round(height), birthDate: birthDate, sex: sexVal || null };
    K.state.setupDone = true;
    K.persist();
    K.closeProfileSheet(false);
    K.renderAll();
    K.toast(wasSetup ? K.t('设置完成，开始记录吧') : K.t('目标与身高已更新'));
  }

  function buildBackup() {
    var height = K.state.profile.height;
    return {
      app: 'KiloDiary',
      schema: 2,
      exportedAt: new Date().toISOString(),
      profile: { goal: K.state.profile.goal, height: height, birthDate: K.state.profile.birthDate || null, sex: K.state.profile.sex || null },
      appearance: { themeId: K.state.appearance.themeId, custom: K.state.appearance.custom || null },
      language: K.state.language,
      sample: Boolean(K.state.sample),
      records: K.state.records.map(function (r) {
        var bmi = K.bmiInfo(r.weight, height);
        return {
          id: r.id, date: r.date, weight: r.weight, time: K.recordHasTime(r) ? r.time : null,
          bodyFat: r.bodyFat == null ? null : r.bodyFat,
          height: r.height == null ? null : r.height,
          waist: r.waist == null ? null : r.waist,
          bmiManual: r.bmiManual == null ? null : r.bmiManual,
          bmi: K.bmiForRecord(r),
          slot: r.slot, tags: r.tags.slice(), note: r.note
        };
      }),
      measurements: (K.measurements || []).map(function (m) { return JSON.parse(JSON.stringify(m)); })
    };
  }
  K.buildBackup = buildBackup;

  function parseBackup(text) {
    var payload;
    try { payload = JSON.parse(text); }
    catch (error) { return { error: K.t('文件不是有效的 JSON。') }; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { error: K.t('备份结构不正确。') };
    if (payload.app !== 'KiloDiary') return { error: K.t('这不是 KiloDiary 的备份文件。') };
    if (payload.schema !== 1 && payload.schema !== 2) return { error: K.t('这份备份的版本暂不支持。') };
    if (!payload.profile || typeof payload.profile !== 'object') return { error: K.t('备份中缺少个人目标信息。') };
    var goal = Number(payload.profile.goal), height = Number(payload.profile.height);
    if (!isFinite(goal) || goal < 30 || goal > 300) return { error: K.t('备份中的目标体重超出有效范围。') };
    if (!isFinite(height) || height < 120 || height > 220) return { error: K.t('备份中的身高超出有效范围。') };
    if (!Array.isArray(payload.records)) return { error: K.t('备份中缺少记录列表。') };
    if (payload.records.length > 2000) return { error: K.t('备份中的记录超过 2000 条，无法导入。') };
    var records = [], seenDates = {}, seenIds = {};
    for (var i = 0; i < payload.records.length; i++) {
      var raw = payload.records[i];
      if (!raw || typeof raw !== 'object') return { error: K.t('第 ') + (i + 1) + K.t(' 条记录格式不正确。') };
      if (raw.slot != null && !K.SLOT_LABELS[raw.slot]) return { error: K.t('第 ') + (i + 1) + K.t(' 条记录的称重时段无效。') };
      if (raw.time !== undefined && raw.time !== null && raw.time !== '' && !K.isValidTime(raw.time)) return { error: K.t('第 ') + (i + 1) + K.t(' 条记录的称重时间无效。') };
      if (raw.bodyFat !== undefined && raw.bodyFat !== null) {
        if (typeof raw.bodyFat !== 'number' || !isFinite(raw.bodyFat) || raw.bodyFat < 3 || raw.bodyFat > 75) {
          return { error: K.t('第 ') + (i + 1) + K.t(' 条记录的体脂率无效。') };
        }
      }
      if (!Array.isArray(raw.tags) || raw.tags.some(function (t) { return typeof t !== 'string' || K.TAGS.indexOf(t) === -1; })) {
        return { error: K.t('第 ') + (i + 1) + K.t(' 条记录的标签无效。') };
      }
      var normalized = K.normalizeRecord(raw);
      if (!normalized) return { error: K.t('第 ') + (i + 1) + K.t(' 条记录的身体数据无效。') };
      if (seenDates[normalized.date]) return { error: K.t('备份中出现了重复的日期：') + normalized.date + K.t('。') };
      seenDates[normalized.date] = true;
      if (seenIds[normalized.id]) normalized.id = K.makeId();
      seenIds[normalized.id] = true;
      records.push(normalized);
    }
    records.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var measurementEvents = null;
    if (payload.measurements !== undefined) {
      if (!Array.isArray(payload.measurements) || payload.measurements.length > 20000) return { error: K.t('备份中的测量记录格式不正确。') };
      var normalizedLedger = window.KiloBodyFat.normalizeLedger(payload.measurements);
      if (normalizedLedger.rejected.length) return { error: K.t('备份中的测量记录格式不正确。') };
      measurementEvents = normalizedLedger.events;
    }
    var appearance = null;
    if (payload.appearance !== undefined && payload.appearance !== null) {
      if (typeof payload.appearance !== 'object' || typeof payload.appearance.themeId !== 'string' || !K.THEMES.some(function (t) { return t.id === payload.appearance.themeId; })) {
        return { error: K.t('备份中的配色主题无效。') };
      }
      var customTheme = null;
      if (payload.appearance.custom !== undefined && payload.appearance.custom !== null) {
        customTheme = K.normalizeCustomTheme(payload.appearance.custom);
        if (!customTheme) return { error: K.t('备份中的自定义配色无效。') };
      }
      if (payload.appearance.themeId === 'custom' && !customTheme) return { error: K.t('备份中的自定义配色无效。') };
      appearance = { themeId: payload.appearance.themeId };
      if (customTheme) appearance.custom = customTheme;
    }
    var language = null;
    if (payload.language !== undefined && payload.language !== null) {
      if (!K.isSupportedLanguage(payload.language)) return { error: K.t('备份的语言设置无效。') };
      language = payload.language;
    }
    var normProfile = K.normalizeProfile({ goal: goal, height: height, birthDate: payload.profile.birthDate, sex: payload.profile.sex });
    return { data: { schema: 2, records: records, profile: normProfile, sample: false, appearance: appearance, language: language, measurements: measurementEvents } };
  }
  K.validateBackup = parseBackup;

  function exportBackup() {
    var payload = buildBackup();
    var filename = 'KiloDiary-backup-' + K.todayKey() + '.json';
    var content = JSON.stringify(payload, null, 2);
    if (window.KiloNative && typeof window.KiloNative.exportBackup === 'function') {
      var path = '';
      try { path = window.KiloNative.exportBackup(filename, content); } catch (error) { path = ''; }
      if (path) K.toast(K.t('备份已保存到：') + path, { duration: 4400 });
      else K.toast(K.t('导出失败，请检查存储空间后重试。'));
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
      K.toast(K.t('备份文件已开始下载'));
    } catch (error) {
      K.toast(K.t('导出失败，当前环境无法保存文件。'));
    }
  }

  function applyImport(data) {
    K.state.records = data.records;
    K.measurements = Array.isArray(data.measurements) && data.measurements.length ? data.measurements : K.BodyFat.migrateLegacyRecords(data.records);
    K.state.profile = data.profile;
    if (data.appearance && data.appearance.themeId) {
      K.state.appearance = { themeId: data.appearance.themeId };
      if (data.appearance.custom) K.state.appearance.custom = data.appearance.custom;
    }
    if (data.language && K.isSupportedLanguage(data.language)) K.state.language = data.language;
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
    K.toast(K.t('已导入 ') + data.records.length + K.t(' 条记录'));
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { K.toast(K.t('导入失败：备份文件不能超过 2 MB。')); return; }
    file.text().then(function (text) {
      var result = parseBackup(text);
      if (result.error) { K.toast(K.t('导入失败：') + result.error, { duration: 4400 }); return; }
      var count = result.data.records.length;
      K.openConfirm({
        title: K.t('导入这份备份？'),
        message: K.t('包含 ') + count + K.t(' 条记录。导入后会替换当前全部数据、目标') + (result.data.appearance ? K.t('与配色设置') : K.t('设置')) + K.t('。'),
        confirmText: K.t('导入并替换'),
        cancelText: K.t('取消'),
        tone: 'primary',
        icon: 'upload',
        onConfirm: function () { applyImport(result.data); }
      });
    }).catch(function () {
      K.toast(K.t('导入失败：无法读取这个文件。'));
    });
  }

  K.renderProfile = function () {
    var screen = K.$('#screen-profile');
    var sum = K.summary();
    var profile = K.state.profile;
    var targetBmi = K.bmiInfo(profile.goal, profile.height);
    var count = K.state.records.length;
    var setupPending = K.IS_CLEAN && !K.state.setupDone;
    var chip = count === 0 ? K.t('空手账') : (K.state.sample ? K.t('演示数据') : K.t('本地数据'));
    var profileCopy = setupPending ? K.t('先设置身高和目标体重，再记下第一笔。') : (count === 0 ? K.t('还没有记录，等你写下第一笔。') : K.t('已记录 ') + count + K.t(' 天，慢慢来就好。'));
    var goalCopy;
    if (setupPending) goalCopy = K.t('还没设置身高和目标体重。花一分钟填好，BMI 和目标进度才会按你的数据计算。');
    else if (!count) goalCopy = K.t('记下第一笔体重后，就能看到目标进度。');
    else if (sum.goalReached) goalCopy = K.t('你已经到达目标体重，今天也值得小小庆祝一下。');
    else if (sum.toward >= 0) goalCopy = K.t('已向目标前进 ') + Math.abs(sum.toward).toFixed(2) + K.t(' kg，继续按自己的节奏走。');
    else goalCopy = K.t('目标还在前方，不急，我们慢慢来。');
    var targetBmiText = setupPending ? '—' : (targetBmi ? targetBmi.value.toFixed(1) : '—');
    var currentTheme = K.getTheme(K.state.appearance.themeId);
    var customColors = K.normalizeCustomTheme(K.state.appearance.custom) || K.CUSTOM_THEME_DEFAULT;
    var themeList = K.THEMES.map(function (t) { return t.id === 'custom' ? K.getTheme('custom') : t; });
    var themeOptions = themeList.map(function (t) {
      var on = t.id === currentTheme.id;
      return '<button class="theme-option' + (on ? ' is-active' : '') + '" type="button" data-action="set-theme" data-theme-id="' + t.id + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + K.esc(K.t('使用') + K.themeName(t) + K.t('配色') + (on ? K.t('（当前）') : '')) + '" style="--tp-bg:' + t.preview.bg + ';--tp-brand:' + t.preview.brand + ';--tp-accent:' + t.preview.accent + ';">' +
        '<span class="theme-preview" aria-hidden="true"></span>' +
        '<span class="theme-info"><strong>' + K.themeName(t) + '</strong><small>' + K.themeMood(t) + '</small></span>' +
        '<span class="theme-check" aria-hidden="true">' + K.icon('check', 13) + '</span>' +
      '</button>';
    }).join('');
    var languageOptions = K.getLanguages().map(function (item) {
      item = { id: item.id, native: item.native, sub: K.t(item.sub || item.native) };
      var on = (K.state.language || 'zh') === item.id;
      return '<button class="lang-option' + (on ? ' is-active' : '') + '" type="button" data-action="set-language" data-lang="' + item.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="lang-code">' + K.esc((K.getLanguage(item.id) || {}).short || item.id.toUpperCase()) + '</span>' +
        '<span class="lang-info"><strong>' + item.native + '</strong><small>' + item.sub + '</small></span>' +
        '<span class="lang-check" aria-hidden="true">' + K.icon('check', 13) + '</span>' +
      '</button>';
    }).join('');
    var languageCard = '<section class="card language-card" aria-labelledby="languageHeading">' +
      '<div class="section-heading">' +
        '<div><p class="eyebrow">LANGUAGE</p><h2 id="languageHeading">' + K.t('语言') + '</h2></div>' +
        '<span class="lang-current" id="currentLanguageName">' + K.esc((K.getLanguage(K.state.language) || K.getLanguage('zh')).native) + '</span>' +
      '</div>' +
      '<p class="theme-copy">' + K.t('选择界面语言，立即生效并自动保存。') + '</p>' +
      '<div class="lang-grid" role="group" aria-label="' + K.esc(K.t('选择语言')) + '">' + languageOptions + '</div>' +
    '</section>';
    var resetDemoRow = K.IS_CLEAN ? '' : '' +
      '<button class="menu-row" type="button" data-action="reset-demo">' +
        '<span class="menu-icon">' + K.icon('refresh', 19) + '</span>' +
        K.t('<span class="menu-copy"><strong>恢复演示数据</strong><span>重新载入 ') + K.SEED_POINTS.length + K.t(' 条示例记录</span></span>') + K.icon('chevronRight', 17) +
      '</button>';

    var birthLabel = profile.birthDate ? profile.birthDate : K.t('未填写');
    var sexLabel = profile.sex === 'male' ? K.t('男') : profile.sex === 'female' ? K.t('女') : K.t('未填写');
    var birthCard = '<section class="card birth-card" id="birthProfileCard" aria-labelledby="birthProfileHeading">' +
      '<div class="section-heading">' +
        '<div><p class="eyebrow">BODY ESTIMATE</p><h2 id="birthProfileHeading">' + K.t('体脂估算资料') + '</h2></div>' +
        '<button class="text-link" type="button" data-action="edit-birth-profile">' + K.icon('edit', 14) + K.t('修改') + '</button>' +
      '</div>' +
      '<p class="theme-copy">' + K.t('填写出生日期和性别后会显示体脂率估算曲线，修改后立即更新。') + '</p>' +
      '<div class="birth-summary">' +
        K.t('<div><span>出生日期</span><strong>') + K.esc(birthLabel) + '</strong></div>' +
        K.t('<div><span>性别</span><strong>') + K.esc(sexLabel) + '</strong></div>' +
      '</div>' +
    '</section>';
    var html = K.topbarHtml() +
      '<section class="intro" aria-labelledby="profileTitle">' +
        K.t('<p class="overline">我的 · PROFILE</p>') +
        K.t('<h1 id="profileTitle">你的节奏，<br><span class="h1-soft">由你来定。</span></h1>') +
        K.t('<p class="lede">目标、数据与隐私，都在这里。</p>') +
      '</section>' +
      K.t('<section class="profile-card" aria-label="本地档案">') +
        '<div class="profile-avatar">' + K.icon('leaf', 23) + '</div>' +
        '<div class="profile-copy"><p class="eyebrow">LOCAL PROFILE</p><h2>' + (K.IS_CLEAN ? K.t('我的本地档案') : K.t('KiloDiary 体验档案')) + '</h2><p>' + profileCopy + '</p></div>' +
        '<span class="profile-chip">' + chip + '</span>' +
      '</section>' +
      birthCard +
      '<section class="card theme-card" aria-labelledby="themeHeading">' +
        '<div class="section-heading">' +
          K.t('<div><p class="eyebrow">APPEARANCE</p><h2 id="themeHeading">配色主题</h2></div>') +
          '<span class="theme-current" id="currentThemeName">' + K.themeName(currentTheme) + '</span>' +
        '</div>' +
        K.t('<p class="theme-copy">选一套喜欢的颜色，立即生效，并记为你的默认配色。</p>') +
        K.t('<div class="theme-grid" role="group" aria-label="选择配色主题">') + themeOptions + '</div>' +
        '<div class="theme-custom" id="themeCustomEditor">' +
          K.t('<div class="theme-custom-head"><strong>自定义配色</strong><small>背景、主色与强调色，自动生成整套配色</small></div>') +
          '<div class="theme-custom-grid">' +
            K.t('<label class="theme-color-field" for="customBgColor"><span>背景色</span><input id="customBgColor" type="color" value="') + K.esc(customColors.bg) + '"></label>' +
            K.t('<label class="theme-color-field" for="customBrandColor"><span>主色</span><input id="customBrandColor" type="color" value="') + K.esc(customColors.brand) + '"></label>' +
            K.t('<label class="theme-color-field" for="customAccentColor"><span>强调色</span><input id="customAccentColor" type="color" value="') + K.esc(customColors.accent) + '"></label>' +
          '</div>' +
          K.t('<button type="button" class="btn btn-primary btn-small theme-custom-apply" data-action="apply-custom-theme">应用自定义配色</button>') +
        '</div>' +
      '</section>' +
      languageCard +
      '<section class="card goal-card" aria-labelledby="goalHeading">' +
        '<div class="section-heading">' +
          K.t('<div><p class="eyebrow">YOUR NORTH STAR</p><h2 id="goalHeading">我的目标</h2></div>') +
          '<button class="text-link" type="button" data-action="edit-profile">' + K.icon('edit', 14) + (setupPending ? K.t('去设置') : K.t('调整')) + '</button>' +
        '</div>' +
        '<div class="goal-grid">' +
          K.t('<div><span>目标体重</span><strong>') + (setupPending ? '—' : K.formatWeight(profile.goal) + '<small>kg</small>') + '</strong></div>' +
          K.t('<div><span>身高</span><strong>') + (setupPending ? '—' : profile.height + '<small>cm</small>') + '</strong></div>' +
          K.t('<div><span>目标 BMI</span><strong>') + targetBmiText + '</strong></div>' +
        '</div>' +
        '<p class="goal-copy">' + goalCopy + '</p>' +
      '</section>' +
      K.t('<section class="card menu-card" aria-label="数据管理">') +
        '<button class="menu-row" type="button" data-action="export-backup">' +
          '<span class="menu-icon">' + K.icon('download', 19) + '</span>' +
          K.t('<span class="menu-copy"><strong>导出备份</strong><span>保存为 JSON 文件，放进下载目录</span></span>') + K.icon('chevronRight', 17) +
        '</button>' +
        '<button class="menu-row" type="button" data-action="import-backup">' +
          '<span class="menu-icon">' + K.icon('upload', 19) + '</span>' +
          K.t('<span class="menu-copy"><strong>导入备份</strong><span>从 KiloDiary 备份文件恢复</span></span>') + K.icon('chevronRight', 17) +
        '</button>' +
        resetDemoRow +
        '<button class="menu-row is-danger" type="button" data-action="clear-all">' +
          '<span class="menu-icon">' + K.icon('trash', 19) + '</span>' +
          K.t('<span class="menu-copy"><strong>清空全部记录</strong><span>删除本机上的全部体重记录</span></span>') + K.icon('chevronRight', 17) +
        '</button>' +
      '</section>' +
      K.t('<section class="privacy-card" aria-label="隐私说明">') +
        '<span class="privacy-icon">' + K.icon('lock', 19) + '</span>' +
        K.t('<div><strong>只属于你的记录</strong><p>无需账号，页面与数据全部离线保存在这台设备，不会上传云端；应用也不申请联网权限。</p></div>') +
      '</section>' +
      '<div class="source-note">' +
        '<span class="source-label">' + K.t('源代码') + '</span>' +
        '<a class="source-url" href="' + K.REPO_URL + '" rel="noopener noreferrer" aria-label="' + K.esc(K.t('在浏览器中打开 KiloDiary 的 GitHub 仓库')) + '">' + K.REPO_URL + '</a>' +
      '</div>' +
      K.t('<p class="disclaimer center">KiloDiary 仅用于日常体重管理记录，不构成医疗建议。</p>') +
      K.footerHtml(K.t('记录是给自己的，不是给别人的'));

    screen.innerHTML = html;
  };

  K.ui.actions['edit-profile'] = function () { K.openProfileSheet(); };
  K.ui.actions['edit-birth-profile'] = function () { K.openProfileSheet({ focus: 'birth' }); };
  K.ui.actions['apply-custom-theme'] = function () {
    var bg = K.$('#customBgColor'), brand = K.$('#customBrandColor'), accent = K.$('#customAccentColor');
    var custom = K.normalizeCustomTheme({ bg: bg ? bg.value : '', brand: brand ? brand.value : '', accent: accent ? accent.value : '' });
    if (!custom) { K.toast(K.t('请选择有效的自定义颜色')); return; }
    K.state.appearance.custom = custom;
    K.state.appearance.themeId = 'custom';
    K.persist(); K.applyTheme('custom'); K.renderProfile();
    var active = K.$('.theme-option.is-active'); if (active) { try { active.focus({ preventScroll: true }); } catch (error) {} }
    K.toast(K.t('已应用自定义配色'));
  };
  K.ui.actions['set-theme'] = function (el) {
    var id = el.getAttribute('data-theme-id');
    var theme = K.getTheme(id);
    if (!theme || theme.id !== id) return;
    if (K.state.appearance.themeId === id) { K.toast(K.t('正在使用「') + K.themeName(theme) + K.t('」配色')); return; }
    K.state.appearance.themeId = id;
    K.persist();
    K.applyTheme(id);
    K.renderProfile();
    var active = K.$('.theme-option.is-active');
    if (active) { try { active.focus({ preventScroll: true }); } catch (error) { active.focus(); } }
    K.toast(K.t('已切换配色：') + K.themeName(theme));
  };
  K.ui.actions['set-language'] = function (el) {
    var lang = el.getAttribute('data-lang');
    if (!K.isSupportedLanguage(lang)) return;
    if (K.state.language === lang) { K.toast(K.t('已是当前语言')); return; }
    K.state.language = lang;
    K.persist();
    K.applyLanguage(lang);
    K.renderAll();
    var active = K.$('.lang-option.is-active');
    if (active) { try { active.focus({ preventScroll: true }); } catch (error) { active.focus(); } }
    K.toast(K.t('已切换语言'));
  };
  K.ui.actions['export-backup'] = function () { exportBackup(); };
  K.ui.actions['import-backup'] = function () {
    var input = K.$('#importInput');
    if (input) { input.value = ''; input.click(); }
  };
  K.ui.actions['reset-demo'] = function () {
    if (K.IS_CLEAN) return;
    K.openConfirm({
      title: K.t('恢复演示数据？'),
      message: K.t('当前全部记录、目标、身高与配色都会被内置的 ') + K.SEED_POINTS.length + K.t(' 条示例记录替换。'),
      confirmText: K.t('恢复演示数据'),
      cancelText: K.t('取消'),
      tone: 'primary',
      icon: 'refresh',
      onConfirm: function () {
        var keepLanguage = K.state.language;
        K.state = K.createDefaultState();
        K.state.language = keepLanguage;
        K.persist();
        K.ui.trendRange = '30d';
        K.ui.trendSelectedId = null;
        K.ui.activeTab = 'today';
        K.setCalendarToRelevant();
        K.syncChrome();
        K.renderAll();
        window.scrollTo(0, 0);
        K.toast(K.t('演示数据已恢复'));
      }
    });
  };
  K.ui.actions['clear-all'] = function () {
    var count = K.state.records.length;
    if (!count) { K.toast(K.t('还没有可以清空的记录')); return; }
    K.openConfirm({
      title: K.t('清空全部记录？'),
      message: K.t('这会删除本机上的 ') + count + K.t(' 条体重记录，且无法恢复。身高、目标与配色会保留；建议先导出备份。'),
      confirmText: K.t('清空全部记录'),
      cancelText: K.t('取消'),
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
        K.toast(K.t('已清空全部记录，随时可以重新开始'));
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
