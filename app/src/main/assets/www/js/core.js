(function () {
  'use strict';

  var K = window.Kilo = {};
  K.BUILD = window.KILO_BUILD || { variant: 'demo', clean: false };
  K.IS_CLEAN = Boolean(K.BUILD.clean);
  K.LANG = 'zh';
  K.LANGUAGES = (window.KILO_LANGUAGES || [{ id: 'zh', native: '中文', sub: '简体中文', short: '中', htmlLang: 'zh-CN' }, { id: 'en', native: 'English', sub: 'English', short: 'EN', htmlLang: 'en' }]).slice();
  K.getLanguage = function (code) {
    for (var i = 0; i < K.LANGUAGES.length; i++) if (K.LANGUAGES[i].id === code) return K.LANGUAGES[i];
    return null;
  };
  K.getLanguages = function () { return K.LANGUAGES.slice(); };
  K.isSupportedLanguage = function (code) { return !!K.getLanguage(code); };
  K.normalizeLanguage = function (code) { return K.isSupportedLanguage(code) ? code : 'zh'; };
  K.registerLanguage = function (code, meta, phrases) {
    if (typeof code !== 'string' || !/^[a-z]{2,3}(?:-[A-Za-z0-9]+)?$/.test(code) || !meta || typeof meta !== 'object') return null;
    window.KILO_I18N = window.KILO_I18N || {};
    window.KILO_I18N[code] = Object.assign({}, window.KILO_I18N[code] || {}, phrases && typeof phrases === 'object' ? phrases : {});
    var existing = K.getLanguage(code);
    if (existing) return existing;
    var entry = { id: code, native: String(meta.native || code), sub: String(meta.sub || meta.native || code), short: String(meta.short || code.toUpperCase().slice(0, 3)), htmlLang: String(meta.htmlLang || code) };
    K.LANGUAGES.push(entry);
    if (window.KILO_LANGUAGES) window.KILO_LANGUAGES.push(entry);
    return entry;
  };
  K.t = function (text, vars) {
    if (K.LANG === 'zh') return text;
    var dict = (window.KILO_I18N && window.KILO_I18N[K.LANG]) || {};
    var base = (window.KILO_I18N && window.KILO_I18N.en) || {};
    var out = Object.prototype.hasOwnProperty.call(dict, text) ? dict[text] : (Object.prototype.hasOwnProperty.call(base, text) ? base[text] : text);
    if (vars) out = out.replace(/\{(\w+)\}/g, function (match, key) { return vars[key] != null ? vars[key] : match; });
    return out;
  };
  K.STORE_KEY = 'kilodiary.state.v1';
  K.REPO_URL = 'https://github.com/TsingYiTechnology/KiloDiary';
  K.SLOT_LABELS = { morning: '晨起', afternoon: '日间', evening: '睡前' };
  K.TAGS = ['空腹', '运动后', '大餐后', '正常饮食', '状态不错'];
  K.WEEKDAY_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  K.WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  K.MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  K.WEEKDAY_FULL_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  K.WEEKDAY_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  K.RANGES = [
    { id: '7d', short: '7天', label: '近 7 天', days: 7 },
    { id: '30d', short: '30天', label: '近 30 天', days: 30 },
    { id: '90d', short: '90天', label: '近 90 天', days: 90 },
    { id: '365d', short: '365天', label: '近 365 天', days: 365 },
    { id: 'all', short: '全部', label: '全部记录', days: null }
  ];
  K.DEFAULT_PROFILE = { goal: 58.0, height: 165, birthDate: null, sex: null };

  K.THEMES = [
    { id: 'cream', name: '奶油青柠', mood: '温暖 · 元气', bg: '#F6F4EC', preview: { bg: '#F6F4EC', brand: '#173F2F', accent: '#D7F77E' } },
    { id: 'sea', name: '海盐蓝', mood: '清爽 · 安静', bg: '#EDF5F5', preview: { bg: '#EDF5F5', brand: '#123E4A', accent: '#9FE5DE' } },
    { id: 'peach', name: '蜜桃乌龙', mood: '柔和 · 甜暖', bg: '#FAF0E8', preview: { bg: '#FAF0E8', brand: '#5B2D2A', accent: '#F7C6AC' } },
    { id: 'mist', name: '雾紫', mood: '松弛 · 浪漫', bg: '#F3EFF8', preview: { bg: '#F3EFF8', brand: '#3E2C64', accent: '#DCC9FF' } },
    { id: 'matcha', name: '抹茶云', mood: '清新 · 自然', bg: '#F1F5E8', preview: { bg: '#F1F5E8', brand: '#2D4A30', accent: '#C2E28E' } },
    { id: 'sunrise', name: '晨曦杏', mood: '明亮 · 温暖', bg: '#FFF3E4', preview: { bg: '#FFF3E4', brand: '#5C3524', accent: '#FFD08C' } },
    { id: 'sakura', name: '樱花奶霜', mood: '轻柔 · 甜美', bg: '#FFF1F4', preview: { bg: '#FFF1F4', brand: '#5C2D40', accent: '#FFC5D5' } },
    { id: 'oat', name: '燕麦拿铁', mood: '静稳 · 醇厚', bg: '#F5EFE4', preview: { bg: '#F5EFE4', brand: '#4A3827', accent: '#E8C99C' } },
    { id: 'glacier', name: '冰川蓝调', mood: '透亮 · 冷静', bg: '#EEF5FF', preview: { bg: '#EEF5FF', brand: '#223E65', accent: '#A9CFFF' } },
    { id: 'custom', name: '自定义', mood: '我的专属配色', bg: '#F6F4EC', preview: { bg: '#F6F4EC', brand: '#173F2F', accent: '#D7F77E' } }
  ];
  K.CUSTOM_THEME_DEFAULT = { bg: '#F6F4EC', brand: '#173F2F', accent: '#D7F77E' };
  K.normalizeCustomTheme = function (raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = {};
    ['bg', 'brand', 'accent'].forEach(function (key) {
      var value = typeof raw[key] === 'string' ? raw[key].trim().toLowerCase() : '';
      if (!/^#[0-9a-f]{6}$/.test(value)) out = null; else if (out) out[key] = value;
    });
    return out;
  };
  function themeHex(hex) { var v = String(hex || '').replace('#', ''); if (v.length === 3) v = v.replace(/./g, '$&$&'); return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; }
  function themeMix(a, b, t) { var x = themeHex(a), y = themeHex(b); function ch(i) { return Math.round(x[i] + (y[i] - x[i]) * t); } return '#' + [ch(0), ch(1), ch(2)].map(function (n) { return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'); }).join(''); }
  function themeRgba(hex, alpha) { var c = themeHex(hex); return 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', ' + alpha + ')'; }
  K.themePalette = function (theme) {
    var pv = theme.preview || K.CUSTOM_THEME_DEFAULT;
    var bg = pv.bg, brand = pv.brand, accent = pv.accent;
    return {
      '--cream': bg, '--paper': themeMix(bg, '#FFFFFF', 0.72), '--ink': brand,
      '--ink-soft': themeMix(brand, bg, 0.2), '--muted': themeMix(brand, bg, 0.53), '--faint': themeMix(brand, bg, 0.68),
      '--line': themeMix(brand, bg, 0.88), '--line-strong': themeMix(brand, bg, 0.77),
      '--forest': brand, '--forest-2': themeMix(brand, '#FFFFFF', 0.16), '--lime': accent, '--lime-soft': themeMix(accent, bg, 0.58),
      '--hero-a': themeMix(brand, '#FFFFFF', 0.12), '--hero-b': brand, '--hero-c': themeMix(brand, '#000000', 0.28),
      '--hero-ring': themeRgba(accent, 0.22), '--hero-ring-soft': themeRgba(accent, 0.05), '--hero-ring-faint': themeRgba(accent, 0.028),
      '--hero-glow': themeRgba(accent, 0.06), '--hero-chip-bg': themeRgba(accent, 0.115), '--hero-chip-border': themeRgba(accent, 0.16),
      '--lime-hover': themeMix(accent, '#FFFFFF', 0.18), '--lime-deep': themeMix(accent, brand, 0.18),
      '--ambient-a': themeRgba(accent, 0.26), '--ambient-b': themeRgba(themeMix(accent, '#F4B99F', 0.35), 0.16),
      '--nav-bg': themeRgba(themeMix(bg, '#FFFFFF', 0.4), 0.93), '--sheet-bg': themeMix(bg, '#FFFFFF', 0.62), '--outer-bg': themeMix(bg, brand, 0.12),
      '--good': brand, '--warm': '#B2553D', '--accent-soft': themeMix(accent, bg, 0.58), '--accent-soft-2': themeMix(accent, bg, 0.44), '--accent-border': themeMix(accent, bg, 0.32),
      '--wash-1': themeMix(bg, brand, 0.035), '--wash-2': themeMix(bg, brand, 0.06), '--chart-grid': themeMix(brand, bg, 0.88), '--chart-axis': themeMix(brand, bg, 0.55),
      '--chart-area': themeMix(accent, brand, 0.22), '--chart-goal': themeMix(brand, bg, 0.12)
    };
  };
  K._themePaletteKeys = Object.keys(K.themePalette(K.THEMES[0]));
  K.getTheme = function (id) {
    var found = null;
    for (var i = 0; i < K.THEMES.length; i++) { if (K.THEMES[i].id === id) found = K.THEMES[i]; }
    if (!found) found = K.THEMES[0];
    if (found.id === 'custom') {
      var custom = (K.state && K.state.appearance && K.state.appearance.custom) || K.CUSTOM_THEME_DEFAULT;
      return { id: 'custom', name: found.name, mood: found.mood, bg: custom.bg, preview: { bg: custom.bg, brand: custom.brand, accent: custom.accent } };
    }
    return found;
  };
  K.applyTheme = function (themeId) {
    var theme = K.getTheme(themeId);
    document.documentElement.setAttribute('data-theme', theme.id);
    var root = document.documentElement.style;
    K._themePaletteKeys.forEach(function (key) { root.removeProperty(key); });
    if (['cream', 'sea', 'peach', 'mist'].indexOf(theme.id) === -1) {
      var vars = K.themePalette(theme);
      Object.keys(vars).forEach(function (key) { root.setProperty(key, vars[key]); });
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.preview.bg);
    if (window.KiloNative && typeof window.KiloNative.setSystemBars === 'function') {
      try { window.KiloNative.setSystemBars(theme.preview.bg, true); } catch (error) {}
    }
    return theme;
  };

  var staticTextOriginals = typeof WeakMap === 'function' ? new WeakMap() : null;
  function hasEnglishPhrase(value) {
    var all = window.KILO_I18N || {};
    var codes = Object.keys(all);
    for (var i = 0; i < codes.length; i++) if (Object.prototype.hasOwnProperty.call(all[codes[i]], value)) return true;
    return false;
  }
  K.translateStaticDom = function () {
    if (!staticTextOriginals) return;
    var roots = document.querySelectorAll('.tabbar, #recordSheet, #profileSheet, #confirmOverlay, noscript');
    Array.prototype.forEach.call(roots, function (root) {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
      var node;
      while ((node = walker.nextNode())) {
        var raw = node.nodeValue;
        var trimmed = raw.trim();
        if (!trimmed) continue;
        var original = staticTextOriginals.get(node);
        if (original === undefined) {
          if (!hasEnglishPhrase(trimmed)) continue;
          original = trimmed;
          staticTextOriginals.set(node, original);
        }
        var lead = raw.match(/^\s*/)[0];
        var trail = raw.match(/\s*$/)[0];
        node.nodeValue = lead + K.t(original) + trail;
      }
      var attrs = ['aria-label', 'placeholder', 'title'];
      var elements = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
      elements.forEach(function (el) {
        if (!el.getAttribute) return;
        attrs.forEach(function (attr) {
          if (!el.hasAttribute(attr)) return;
          var rawAttr = el.getAttribute(attr);
          var trimmedAttr = rawAttr.trim();
          if (!trimmedAttr) return;
          var store = staticTextOriginals.get(el);
          if (!store || store.nodeType) { store = {}; staticTextOriginals.set(el, store); }
          var key = store[attr];
          if (key === undefined) {
            if (!hasEnglishPhrase(trimmedAttr)) return;
            key = trimmedAttr;
            store[attr] = key;
          }
          el.setAttribute(attr, K.t(key));
        });
      });
    });
  };
  K.applyLanguage = function (language) {
    K.LANG = K.normalizeLanguage(language);
    if (K.state) K.state.language = K.LANG;
    var langMeta = K.getLanguage(K.LANG) || {};
    document.documentElement.setAttribute('lang', langMeta.htmlLang || K.LANG);
    document.title = K.t('KiloDiary · 体重手账');
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', K.t('KiloDiary — 一款把体重记录、趋势与目标装进手账里的安卓应用。'));
    if (typeof K.translateStaticDom === 'function') K.translateStaticDom();
  };

  /* Historical sample weighing points: [days ago, kg, slot, tags, note]. */
  K.SEED_POINTS = [
    [60, 65.4, 'morning', ['空腹'], '开始记录的第一天，慢慢来。'],
    [58, 65.3, 'evening', ['正常饮食'], ''],
    [56, 65.5, 'morning', ['空腹'], ''],
    [54, 65.1, 'morning', ['空腹'], ''],
    [52, 65.0, 'evening', ['运动后'], ''],
    [50, 64.8, 'morning', ['空腹'], ''],
    [48, 64.9, 'morning', ['空腹'], ''],
    [46, 64.6, 'evening', ['正常饮食'], ''],
    [44, 64.8, 'morning', ['大餐后'], ''],
    [42, 64.4, 'morning', ['空腹'], ''],
    [40, 64.3, 'morning', ['空腹'], ''],
    [39, 64.5, 'evening', ['运动后'], ''],
    [37, 64.0, 'morning', ['空腹'], ''],
    [35, 64.1, 'evening', ['正常饮食'], ''],
    [34, 63.9, 'morning', ['空腹'], ''],
    [32, 63.7, 'evening', ['大餐后'], ''],
    [30, 63.8, 'morning', ['空腹'], '满一个月啦，继续保持。'],
    [28, 63.6, 'morning', ['空腹'], ''],
    [27, 63.7, 'evening', ['运动后'], ''],
    [25, 63.5, 'morning', ['空腹'], ''],
    [23, 63.6, 'evening', ['正常饮食'], ''],
    [22, 63.3, 'morning', ['空腹'], ''],
    [20, 63.4, 'evening', ['大餐后'], ''],
    [18, 63.1, 'morning', ['空腹'], ''],
    [16, 63.0, 'morning', ['空腹'], ''],
    [15, 63.2, 'evening', ['运动后'], ''],
    [13, 62.8, 'morning', ['空腹'], ''],
    [11, 63.0, 'evening', ['大餐后'], ''],
    [10, 62.7, 'morning', ['空腹'], ''],
    [8, 62.8, 'morning', ['空腹'], ''],
    [7, 62.6, 'morning', ['空腹'], '这周稳稳的。'],
    [6, 62.9, 'evening', ['运动后'], ''],
    [5, 62.7, 'morning', ['空腹'], ''],
    [4, 62.8, 'evening', ['大餐后'], ''],
    [3, 62.6, 'morning', ['空腹'], ''],
    [2, 62.7, 'evening', ['正常饮食'], ''],
    [1, 62.4, 'morning', ['空腹'], '']
  ];

  var ICONS = {
    home: ['<path d="M3.5 10.8 12 3.8l8.5 7"/>', '<path d="M5.5 9.5V20h13V9.5"/>', '<path d="M9.5 20v-5.5h5V20"/>'],
    trend: ['<path d="M4 17.5 9.2 12l3.4 3 6.8-7"/>', '<path d="M14 8h5.4v5.4"/>'],
    calendar: ['<rect x="3.5" y="5" width="17" height="15" rx="3"/>', '<path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17"/>', '<path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01"/>'],
    sliders: ['<path d="M4 7h7M15 7h5M4 17h5M13 17h7"/>', '<circle cx="13" cy="7" r="2.2"/>', '<circle cx="11" cy="17" r="2.2"/>'],
    arrowRight: ['<path d="M5 12h14M13 6l6 6-6 6"/>'],
    arrowUpRight: ['<path d="M7 17 17 7M9 7h8v8"/>'],
    arrowDown: ['<path d="M12 4v15M6.5 13.5 12 19l5.5-5.5"/>'],
    arrowUp: ['<path d="M12 20V5M6.5 10.5 12 5l5.5 5.5"/>'],
    chevronLeft: ['<path d="m15 5-7 7 7 7"/>'],
    chevronRight: ['<path d="m9 5 7 7-7 7"/>'],
    chevronDown: ['<path d="m6 9 6 6 6-6"/>'],
    plus: ['<path d="M12 5v14M5 12h14"/>'],
    close: ['<path d="m6 6 12 12M18 6 6 18"/>'],
    leaf: ['<path d="M12 3c.7 4.4 2.8 6.6 7.2 7.3-4.4.7-6.5 2.8-7.2 7.2-.7-4.4-2.8-6.5-7.2-7.2C9.2 9.6 11.3 7.4 12 3Z"/>', '<path d="M19 16.5c.2 1.5 1 2.2 2.5 2.5-1.5.2-2.3 1-2.5 2.5-.2-1.5-1-2.3-2.5-2.5 1.5-.3 2.3-1 2.5-2.5Z"/>'],
    sparkle: ['<path fill="currentColor" stroke="none" d="M11 2.5c.6 4.2 2.7 6.3 6.9 6.9-4.2.6-6.3 2.7-6.9 6.9-.6-4.2-2.7-6.3-6.9-6.9 4.2-.6 6.3-2.7 6.9-6.9Z"/>', '<path fill="currentColor" stroke="none" d="M18.5 15c.2 1.5.9 2.2 2.4 2.4-1.5.2-2.2.9-2.4 2.4-.2-1.5-.9-2.2-2.4-2.4 1.5-.2 2.2-.9 2.4-2.4Z"/>'],
    download: ['<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>'],
    upload: ['<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 20h14"/>'],
    refresh: ['<path d="M20 5v5h-5"/>', '<path d="M19 10a8 8 0 1 0 .4 5"/>'],
    trash: ['<path d="M4 7h16M9 7V4.5h6V7M7 7l.8 12h8.4L17 7M10 11v4M14 11v4"/>'],
    lock: ['<rect x="5" y="10" width="14" height="10.5" rx="2.5"/>', '<path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>', '<path d="M12 14v3"/>'],
    info: ['<circle cx="12" cy="12" r="8.5"/>', '<path d="M12 11v5M12 7.8h.01"/>'],
    edit: ['<path d="m4 20 4.5-1 10-10a2.2 2.2 0 0 0-3.1-3.1l-10 10L4 20Z"/>', '<path d="m13.8 7.4 3 3"/>'],
    check: ['<path d="m5 12.5 4.5 4.5L19 7.5"/>'],
    target: ['<circle cx="12" cy="12" r="8.5"/>', '<circle cx="12" cy="12" r="4.5"/>', '<circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>'],
    scale: ['<rect x="4.5" y="3.5" width="15" height="17" rx="4"/>', '<path d="M8.2 8.5h7.6M8.2 12.5h4.6M8.2 16.5h2.5"/>'],
    heart: ['<path d="M12 20s-7.2-4.4-7.2-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.2 10c0 5.6-7.2 10-7.2 10Z"/>']
  };

  K.$ = function (selector, root) { return (root || document).querySelector(selector); };
  K.$$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  K.esc = function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  K.icon = function (name, size) {
    var s = size || 20;
    return '<svg class="icon" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || []).join('') + '</svg>';
  };

  K.pad2 = function (n) { return String(n).padStart(2, '0'); };
  K.toYmd = function (d) { return d.getFullYear() + '-' + K.pad2(d.getMonth() + 1) + '-' + K.pad2(d.getDate()); };
  K.todayKey = function () { return K.toYmd(new Date()); };
  K.parseYmd = function (s) { var a = String(s).split('-').map(Number); return new Date(a[0], a[1] - 1, a[2], 12, 0, 0, 0); };
  K.addDays = function (s, n) { var d = K.parseYmd(s); d.setDate(d.getDate() + n); return K.toYmd(d); };
  K.dayNum = function (s) { var a = s.split('-').map(Number); return Math.floor(Date.UTC(a[0], a[1] - 1, a[2]) / 86400000); };
  K.fromDayNum = function (n) { var d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + K.pad2(d.getUTCMonth() + 1) + '-' + K.pad2(d.getUTCDate()); };
  K.formatMD = function (s) { var d = K.parseYmd(s); return (d.getMonth() + 1) + '.' + d.getDate(); };
  K.formatCn = function (s, withWeekday) {
    var d = K.parseYmd(s);
    if (K.LANG !== 'zh') return K.MONTHS_EN[d.getMonth()] + ' ' + d.getDate() + (withWeekday ? ' · ' + K.WEEKDAY_FULL_EN[d.getDay()] : '');
    return (d.getMonth() + 1) + '月' + d.getDate() + '日' + (withWeekday ? ' · ' + K.WEEKDAY_FULL[d.getDay()] : '');
  };
  K.weekdayFull = function (index) { return K.LANG !== 'zh' ? K.WEEKDAY_FULL_EN[index] : K.WEEKDAY_FULL[index]; };
  K.formatMonthTitle = function (year, monthIndex) { return K.LANG !== 'zh' ? K.MONTHS_EN[monthIndex] + ' ' + year : year + '年' + (monthIndex + 1) + '月'; };
  K.monthLogTitle = function (monthIndex) { return K.LANG !== 'zh' ? K.MONTHS_EN[monthIndex] + ' log' : (monthIndex + 1) + '月记录'; };
  K.monthName = function (monthIndex) { return K.LANG !== 'zh' ? K.MONTHS_EN[monthIndex] : (monthIndex + 1) + '月'; };
  K.formatDateLong = function (s) { var d = K.parseYmd(s); return K.LANG !== 'zh' ? K.MONTHS_EN[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() : d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'; };
  K.weekdayShort = function (s) { var day = K.parseYmd(s).getDay(); return K.LANG !== 'zh' ? K.WEEKDAY_SHORT_EN[day] : K.WEEKDAY_SHORT[day]; };
  K.slotLabel = function (slot) { return K.t(K.SLOT_LABELS[slot] || K.SLOT_LABELS.morning); };
  K.themeName = function (theme) { return K.t(theme.name); };
  K.themeMood = function (theme) { return K.t(theme.mood); };
  K.ym = function (s) { return s.slice(0, 7); };
  K.formatWeight = function (v) { return Number(v).toFixed(2); };
  K.formatPercent = function (v) { return Number(v).toFixed(1); };
  K.formatWeightInput = function (v) {
    var m = K.round4(v).toFixed(4).match(/^(\d+)\.(\d{2})(\d{2})$/);
    if (!m) return String(v);
    return m[1] + '.' + m[2] + m[3].replace(/0+$/, '');
  };
  K.signed = function (v, digits) {
    var d = digits == null ? 1 : digits;
    var eps = 0.5 * Math.pow(10, -d);
    var rounded = Math.abs(v) < eps ? 0 : v;
    if (rounded > 0) return '+' + rounded.toFixed(d);
    if (rounded < 0) return '−' + Math.abs(rounded).toFixed(d);
    return (0).toFixed(d);
  };
  K.round1 = function (v) { return Math.round(v * 10) / 10; };
  K.round4 = function (v) {
    var n = Number(v);
    if (!isFinite(n)) return n;
    var abs = Math.round((Math.abs(n) + Number.EPSILON) * 10000) / 10000;
    return n < 0 ? -abs : abs;
  };
  K.isValidTime = function (time) { return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time); };
  K.minutesToTime = function (total) {
    var mins = ((Math.round(total) % 1440) + 1440) % 1440;
    return K.pad2(Math.floor(mins / 60)) + ':' + K.pad2(mins % 60);
  };
  K.timeForSlot = function (slot) { return slot === 'morning' ? '07:30' : slot === 'afternoon' ? '13:30' : '21:30'; };
  K.slotForTime = function (time) {
    var hour = Number(String(time).split(':')[0]);
    return hour < 10 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  };
  K.nowTime = function () { var d = new Date(); return K.pad2(d.getHours()) + ':' + K.pad2(d.getMinutes()); };
  K.recordHasTime = function (record) { return Boolean(record) && K.isValidTime(record.time); };
  K.recordTime = function (record) { return K.recordHasTime(record) ? record.time : ''; };
  K.recordTimeText = function (record) { return K.recordHasTime(record) ? record.time : K.t('时间未记'); };
  K.recordWhenText = function (record) { return K.recordHasTime(record) ? record.time + ' · ' + K.slotLabel(record.slot) : K.t('时间未记'); };
  K.seedTime = function (slot, index) {
    var base = slot === 'morning' ? 7 * 60 + 10 : slot === 'afternoon' ? 13 * 60 + 15 : 21 * 60 + 5;
    var step = slot === 'morning' ? 7 : slot === 'afternoon' ? 11 : 13;
    var span = slot === 'morning' ? 35 : slot === 'afternoon' ? 55 : 49;
    return K.minutesToTime(base + ((index * step) % span));
  };
  K.sortRecords = function () {
    K.state.records.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  };
  K.makeId = function () { return 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); };
  K.findByDate = function (date) { var list = K.state.records; for (var i = 0; i < list.length; i++) { if (list[i].date === date) return list[i]; } return null; };
  K.findByDateExcluding = function (date, excludeId) { var list = K.state.records; for (var i = 0; i < list.length; i++) { if (list[i].date === date && list[i].id !== excludeId) return list[i]; } return null; };
  K.findById = function (id) { var list = K.state.records; for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; } return null; };
  K.indexOfId = function (id) { var list = K.state.records; for (var i = 0; i < list.length; i++) { if (list[i].id === id) return i; } return -1; };

  K.weightRecords = function () { return K.state ? K.state.records.filter(function (r) { return r.weight != null; }) : []; };
  K.metricRecords = function (metric) { if (!K.state) return []; return K.state.records.filter(function (r) { return r[metric] != null; }); };

  K.normalizeRecord = function (raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
    var parsed = K.parseYmd(raw.date);
    if (isNaN(parsed.getTime()) || K.toYmd(parsed) !== raw.date) return null;
    var weight = null;
    if (raw.weight !== undefined && raw.weight !== null && raw.weight !== '') {
      var w = Number(raw.weight);
      if (!isFinite(w) || w < 30 || w > 300) return null;
      weight = K.round4(w);
    }
    var bodyFat = null;
    if (raw.bodyFat !== undefined && raw.bodyFat !== null && raw.bodyFat !== '') {
      var fat = Number(raw.bodyFat);
      if (isFinite(fat)) { fat = K.round1(fat); if (fat >= 3 && fat <= 75) bodyFat = fat; }
    }
    var height = null;
    if (raw.height !== undefined && raw.height !== null && raw.height !== '') {
      var h = Number(raw.height);
      if (isFinite(h)) { h = K.round1(h); if (h >= 80 && h <= 250) height = h; }
    }
    var waist = null;
    if (raw.waist !== undefined && raw.waist !== null && raw.waist !== '') {
      var wa = Number(raw.waist);
      if (isFinite(wa)) { wa = K.round1(wa); if (wa >= 30 && wa <= 300) waist = wa; }
    }
    var bmiManual = null;
    if (raw.bmiManual !== undefined && raw.bmiManual !== null && raw.bmiManual !== '') {
      var bm = Number(raw.bmiManual);
      if (isFinite(bm)) { bm = K.round1(bm); if (bm >= 8 && bm <= 80) bmiManual = bm; }
    }
    if (weight == null && bodyFat == null && height == null && waist == null && bmiManual == null) return null;
    var legacySlot = K.SLOT_LABELS[raw.slot] ? raw.slot : 'morning';
    var time = null, slot = null;
    if (K.isValidTime(raw.time)) {
      time = raw.time;
      slot = K.slotForTime(time);
    } else if (raw.time !== null && raw.time !== '') {
      // Old schema-1 backups had no time field: keep the legacy slot fallback.
      // An explicit null/empty time means the user chose not to record a time.
      time = K.timeForSlot(legacySlot);
      slot = K.slotForTime(time);
    }
    var tags = Array.isArray(raw.tags) ? raw.tags.filter(function (t) { return typeof t === 'string' && K.TAGS.indexOf(t) !== -1; }).slice(0, 5) : [];
    var note = typeof raw.note === 'string' ? raw.note.slice(0, 60) : '';
    var id = typeof raw.id === 'string' && raw.id.length >= 1 && raw.id.length <= 80 ? raw.id : K.makeId();
    return { id: id, date: raw.date, weight: weight, bodyFat: bodyFat, height: height, waist: waist, bmiManual: bmiManual, time: time, slot: slot, tags: tags, note: note };
  };

  K.normalizeProfile = function (raw) {
    var goal = raw && isFinite(Number(raw.goal)) ? Number(raw.goal) : K.DEFAULT_PROFILE.goal;
    var height = raw && isFinite(Number(raw.height)) ? Number(raw.height) : K.DEFAULT_PROFILE.height;
    goal = Math.min(300, Math.max(30, K.round4(goal)));
    height = Math.min(220, Math.max(120, Math.round(height)));
    var birthDate = null;
    if (raw && typeof raw.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.birthDate)) {
      var bd = K.parseYmd(raw.birthDate);
      if (!isNaN(bd.getTime()) && K.toYmd(bd) === raw.birthDate && raw.birthDate <= K.todayKey() && bd.getFullYear() >= 1900) birthDate = raw.birthDate;
    }
    var sex = raw && (raw.sex === 'male' || raw.sex === 'female') ? raw.sex : null;
    return { goal: goal, height: height, birthDate: birthDate, sex: sex };
  };

  K.normalizeState = function (raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records)) return null;
    if (raw.records.length > 2000) return null;
    var byDate = {};
    raw.records.forEach(function (item) {
      var r = K.normalizeRecord(item);
      if (r) byDate[r.date] = r;
    });
    var records = Object.keys(byDate).sort().map(function (d) { return byDate[d]; });
    var seen = {};
    records.forEach(function (r) {
      if (seen[r.id]) r.id = K.makeId();
      seen[r.id] = true;
    });
    var appearanceRaw = raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {};
    var themeId = appearanceRaw.themeId;
    if (!themeId && typeof raw.theme === 'string') themeId = raw.theme;
    if (!K.THEMES.some(function (t) { return t.id === themeId; })) themeId = 'cream';
    var customColors = K.normalizeCustomTheme(appearanceRaw.custom);
    if (themeId === 'custom' && !customColors) themeId = 'cream';
    var appearanceOut = { themeId: themeId };
    if (customColors) appearanceOut.custom = customColors;
    var sample = Boolean(raw.sample);
    var setupDone = !K.IS_CLEAN || raw.setupDone === true || (!sample && records.length > 0);
    return { schema: 2, records: records, profile: K.normalizeProfile(raw.profile), appearance: appearanceOut, sample: sample, setupDone: setupDone, language: K.normalizeLanguage(raw.language) };
  };

  K.seedBodyFat = function (daysAgo, index) {
    var start = 29.8, end = 26.7;
    var progress = Math.max(0, Math.min(1, (60 - daysAgo) / 59));
    var wobble = [0, 0.1, -0.1, 0.1, -0.1, 0.1][index % 6];
    return K.round1(start - (start - end) * progress + wobble);
  };

  K.createSeedRecords = function () {
    var today = K.todayKey();
    return K.SEED_POINTS.map(function (p, i) {
      var time = K.seedTime(p[2], i);
      return {
        id: 'seed-' + K.pad2(i + 1),
        date: K.addDays(today, -p[0]),
        weight: p[1],
        bodyFat: K.seedBodyFat(p[0], i),
        time: time,
        slot: K.slotForTime(time),
        tags: p[3].slice(),
        note: p[4] || ''
      };
    });
  };

  K.createCleanState = function () {
    return { schema: 2, records: [], profile: { goal: K.DEFAULT_PROFILE.goal, height: K.DEFAULT_PROFILE.height, birthDate: null, sex: null }, appearance: { themeId: 'cream' }, sample: false, setupDone: false, language: 'zh' };
  };

  K.createDefaultState = function () {
    if (K.IS_CLEAN) return K.createCleanState();
    return { schema: 2, records: K.createSeedRecords(), profile: { goal: K.DEFAULT_PROFILE.goal, height: K.DEFAULT_PROFILE.height, birthDate: null, sex: null }, appearance: { themeId: 'cream' }, sample: true, setupDone: true, language: 'zh' };
  };

  K.encodeStoredState = function (state) {
    var records = state.records.map(function (r) {
      var mask = 0;
      for (var i = 0; i < K.TAGS.length; i++) {
        if (r.tags && r.tags.indexOf(K.TAGS[i]) !== -1) mask |= (1 << i);
      }
      var row = [r.id, r.date, r.weight == null ? 0 : r.weight, r.bodyFat == null ? 0 : r.bodyFat, K.recordHasTime(r) ? r.time : '', mask];
      var extra = r.height != null || r.waist != null || r.bmiManual != null;
      if (r.note || extra) row.push(r.note || '');
      if (extra) {
        row.push(r.height == null ? 0 : r.height);
        row.push(r.waist == null ? 0 : r.waist);
        row.push(r.bmiManual == null ? 0 : r.bmiManual);
      }
      return row;
    });
    var packed = {
      v: 2, r: records, p: [state.profile.goal, state.profile.height, state.profile.birthDate || '', state.profile.sex || ''],
      t: state.appearance.themeId, s: state.sample ? 1 : 0,
      d: state.setupDone ? 1 : 0, l: K.normalizeLanguage(state.language)
    };
    var packedCustom = K.normalizeCustomTheme(state.appearance.custom);
    if (packedCustom) packed.c = [packedCustom.bg, packedCustom.brand, packedCustom.accent];
    return JSON.stringify(packed);
  };
  K.decodeStoredState = function (payload) {
    if (!payload || payload.v !== 2 || !Array.isArray(payload.r)) return null;
    var records = payload.r.map(function (row) {
      if (!Array.isArray(row) || row.length < 6) return null;
      var time = K.isValidTime(row[4]) ? row[4] : null;
      var mask = Number(row[5]) || 0;
      var tags = [];
      for (var i = 0; i < K.TAGS.length; i++) {
        if (mask & (1 << i)) tags.push(K.TAGS[i]);
      }
      return {
        id: row[0], date: row[1], weight: row[2] ? Number(row[2]) : null,
        bodyFat: row[3] ? row[3] : null,
        height: row[7] ? Number(row[7]) : null,
        waist: row[8] ? Number(row[8]) : null,
        bmiManual: row[9] ? Number(row[9]) : null,
        time: time, slot: time ? K.slotForTime(time) : null,
        tags: tags, note: typeof row[6] === 'string' ? row[6] : ''
      };
    }).filter(Boolean);
    return {
      schema: 2, records: records,
      profile: { goal: payload.p ? payload.p[0] : null, height: payload.p ? payload.p[1] : null, birthDate: payload.p ? payload.p[2] : null, sex: payload.p ? payload.p[3] : null },
      appearance: { themeId: payload.t, custom: Array.isArray(payload.c) && payload.c.length === 3 ? { bg: payload.c[0], brand: payload.c[1], accent: payload.c[2] } : null }, sample: Boolean(payload.s),
      setupDone: Boolean(payload.d), language: K.normalizeLanguage(payload.l)
    };
  };
  K.loadState = function () {
    try {
      var raw = window.localStorage.getItem(K.STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var source = parsed && parsed.v === 2 ? K.decodeStoredState(parsed) : parsed;
        var normalized = source ? K.normalizeState(source) : null;
        // Pristine demo data from before body-fat/time existed is upgraded in place.
        // Any user edit sets sample=false, so personal records are never rewritten.
        var legacySample = normalized && normalized.sample && normalized.records.some(function (r) { return r.bodyFat == null; });
        // The clean build treats untouched demo records (same package storage) as
        // sample data and discards them, so installing it over a demo starts blank.
        var demoInClean = K.IS_CLEAN && normalized && normalized.sample;
        if (normalized && !legacySample && !demoInClean) {
          var compact = K.encodeStoredState(normalized);
          if (compact !== raw) { try { window.localStorage.setItem(K.STORE_KEY, compact); } catch (error) {} }
          return normalized;
        }
      }
    } catch (error) { /* First run or storage disabled: fall through to the build's initial state. */ }
    var fresh = K.createDefaultState();
    try { window.localStorage.setItem(K.STORE_KEY, K.encodeStoredState(fresh)); } catch (error) {}
    return fresh;
  };

  K.persist = function () {
    try { window.localStorage.setItem(K.STORE_KEY, K.encodeStoredState(K.state)); } catch (error) { console.warn('KiloDiary: could not persist to localStorage', error); }
  };

  K.state = K.loadState();
  K.LANG = K.normalizeLanguage(K.state.language);

  K.BodyFat = window.KiloBodyFat;
  K.MEASURE_KEY = 'kilodiary.measurements.v1';
  K.measurementToken = function () {
    var text = JSON.stringify({ records: K.state.records, profile: K.state.profile, sample: K.state.sample });
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  };
  K.loadMeasurementLedger = function () {
    var stored = null;
    try {
      var raw = window.localStorage.getItem(K.MEASURE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch (error) { stored = null; }
    if (stored && stored.v === 1 && stored.token === K.measurementToken() && Array.isArray(stored.events)) {
      var normalized = K.BodyFat.normalizeLedger(stored.events);
      if (!normalized.rejected.length && normalized.events.length) return normalized.events;
    }
    return K.BodyFat.migrateLegacyRecords(K.state.records);
  };
  K.saveMeasurementLedger = function () {
    try {
      if (!K.measurements) return;
      window.localStorage.setItem(K.MEASURE_KEY, JSON.stringify({ v: 1, token: K.measurementToken(), events: K.measurements }));
    } catch (error) { console.warn('KiloDiary: could not persist measurement ledger', error); }
  };
  K.measurements = K.loadMeasurementLedger();
  var persistStateOnly = K.persist;
  K.persist = function () { persistStateOnly(); K.saveMeasurementLedger(); };
  K.saveMeasurementLedger();

  K.bodyFatReferences = function () {
    var out = [];
    K.state.records.forEach(function (r) {
      if (r.bodyFat != null) out.push({ id: 'bodyfat-ref-' + r.id, date: r.date, value: r.bodyFat, context: 'user_reported_body_fat', quality: 'reported', method: 'manual_bf_entry' });
    });
    return out;
  };
  K.bodyFatAssessment = function (atDate) {
    if (!window.KiloBodyFat) return null;
    return K.BodyFat.estimate({ events: K.measurements, profile: K.state.profile, at: atDate || K.todayKey(), references: K.bodyFatReferences() });
  };
  K.appendRecordMeasurements = function (record) {
    if (!record || !window.KiloBodyFat) return;
    K.BodyFat.METRICS.forEach(function (metric) {
      if (record[metric] == null || !isFinite(Number(record[metric]))) return;
      var res = K.BodyFat.appendMeasurement(K.measurements, { metric: metric, value: Number(record[metric]), date: record.date, time: K.recordHasTime(record) ? record.time : null, source: 'manual', method: 'record_form', quality: 'reported', recordId: record.id });
      if (res.ok) K.measurements = res.events;
    });
  };
  K.syncRecordMeasurements = function (record, before) {
    if (!record || !before || !window.KiloBodyFat) return;
    var active = K.BodyFat.resolveLedger(K.measurements).active;
    var timeChanged = before.date !== record.date || before.time !== record.time;
    K.BodyFat.METRICS.forEach(function (metric) {
      var oldValue = before[metric] == null ? null : Number(before[metric]);
      var newValue = record[metric] == null ? null : Number(record[metric]);
      var targets = active.filter(function (m) { return m.recordId === record.id && m.metric === metric && m.method !== 'same_day_additional'; });
      if (oldValue == null && newValue == null) return;
      if (oldValue != null && newValue == null) {
        targets.forEach(function (t) { var r = K.BodyFat.appendRetraction(K.measurements, t.id, { reason: 'record_field_cleared' }); if (r.ok) K.measurements = r.events; });
        return;
      }
      if (oldValue == null && newValue != null) {
        var add = K.BodyFat.appendMeasurement(K.measurements, { metric: metric, value: newValue, date: record.date, time: K.recordHasTime(record) ? record.time : null, source: 'manual', method: 'record_form', quality: 'reported', recordId: record.id });
        if (add.ok) K.measurements = add.events;
        return;
      }
      if (oldValue === newValue && !timeChanged) return;
      var target = targets[targets.length - 1];
      if (target) {
        var fix = K.BodyFat.appendCorrection(K.measurements, target.id, { value: newValue, date: record.date, time: K.recordHasTime(record) ? record.time : null, recordId: record.id }, { createdAt: new Date().toISOString() });
        if (fix.ok) K.measurements = fix.events;
      } else {
        var fresh = K.BodyFat.appendMeasurement(K.measurements, { metric: metric, value: newValue, date: record.date, time: K.recordHasTime(record) ? record.time : null, source: 'manual', method: 'record_form', quality: 'reported', recordId: record.id });
        if (fresh.ok) K.measurements = fresh.events;
      }
    });
  };
  K.restoreRecordMeasurements = function (items) {
    if (!Array.isArray(items)) return;
    items.forEach(function (m) {
      if (!m || m.value == null) return;
      var res = K.BodyFat.appendMeasurement(K.measurements, { metric: m.metric, value: m.value, date: m.date, time: m.time || null, source: m.source || 'manual', method: m.method || 'record_undo', quality: m.quality || 'reported', note: m.note || '', recordId: m.recordId || null });
      if (res.ok) K.measurements = res.events;
    });
  };
  K.retractRecordMeasurements = function (recordId) {
    if (!window.KiloBodyFat) return;
    var active = K.BodyFat.resolveLedger(K.measurements).active.filter(function (m) { return m.recordId === recordId; });
    active.forEach(function (m) { var r = K.BodyFat.appendRetraction(K.measurements, m.id, { reason: 'record_deleted' }); if (r.ok) K.measurements = r.events; });
  };

  K.ui = {
    activeTab: 'today',
    trendRange: '30d',
    trendSelectedId: null,
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    editingId: null,
    recordOpen: false,
    profileOpen: false,
    confirmOpen: false,
    confirmAction: null,
    confirmReturnFocus: null,
    lastFocused: null,
    toastTimer: null,
    initHooks: [],
    actions: {}
  };

  K.setCalendarToRelevant = function () {
    var records = K.state.records;
    var now = new Date();
    var cy = now.getFullYear();
    var cm = now.getMonth();
    var curYm = cy + '-' + K.pad2(cm + 1);
    var hasCurrent = records.some(function (r) { return K.ym(r.date) === curYm; });
    if (records.length > 0 && !hasCurrent) {
      var d = K.parseYmd(records[records.length - 1].date);
      cy = d.getFullYear();
      cm = d.getMonth();
    }
    K.ui.calendarYear = cy;
    K.ui.calendarMonth = cm;
  };
  K.setCalendarToRelevant();

  K.getRangeSpec = function (id) {
    for (var i = 0; i < K.RANGES.length; i++) { if (K.RANGES[i].id === id) return K.RANGES[i]; }
    return K.RANGES[1];
  };

  K.rangePoints = function (rangeId) {
    var records = K.weightRecords();
    if (rangeId === 'all') return records.slice();
    var spec = K.getRangeSpec(rangeId);
    var today = K.todayKey();
    var start = K.addDays(today, -(spec.days - 1));
    return records.filter(function (r) { return r.date >= start && r.date <= today; });
  };

  K.summary = function () {
    var records = K.weightRecords();
    var first = records.length ? records[0] : null;
    var latest = records.length ? records[records.length - 1] : null;
    var previous = records.length > 1 ? records[records.length - 2] : null;
    var goal = K.state.profile.goal;
    var result = {
      first: first, latest: latest, previous: previous, goal: goal,
      totalChange: first && latest ? K.round4(latest.weight - first.weight) : null,
      latestChange: previous && latest ? K.round4(latest.weight - previous.weight) : null,
      goalReached: false, toward: 0, remaining: null, totalNeed: 0, progress: 0, progressPct: 0,
      todayRecord: K.findByDate(K.todayKey())
    };
    if (first && latest) {
      var direction = goal >= first.weight ? 1 : -1;
      result.totalNeed = K.round4(Math.abs(goal - first.weight));
      result.toward = K.round4((latest.weight - first.weight) * direction);
      result.remaining = K.round4(Math.abs(goal - latest.weight));
      result.goalReached = Math.abs(goal - latest.weight) < 0.005;
      if (result.goalReached) result.progress = 1;
      else if (result.totalNeed < 0.005) result.progress = 0;
      else result.progress = Math.max(0, Math.min(1, result.toward / result.totalNeed));
      result.progressPct = Math.round(result.progress * 100);
    }
    return result;
  };

  K.bmiInfo = function (weight, height) {
    if (!weight || !height) return null;
    var value = weight / Math.pow(height / 100, 2);
    if (!isFinite(value)) return null;
    var rounded = Math.round(value * 10) / 10;
    var category = K.t('正常范围');
    var tone = 'normal';
    if (rounded < 18.5) { category = K.t('偏轻'); tone = 'low'; }
    else if (rounded < 24) { category = K.t('正常范围'); tone = 'normal'; }
    else if (rounded < 28) { category = K.t('超重'); tone = 'high'; }
    else { category = K.t('肥胖'); tone = 'high'; }
    return { value: rounded, category: category, tone: tone, pct: Math.max(0, Math.min(100, (rounded - 16) / 16 * 100)) };
  };

  K.latestBodyFatRecord = function () {
    var list = K.state.records;
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i].bodyFat != null) return list[i];
    }
    return null;
  };

  K.bodyFatSummary = function () {
    var list = K.state.records.filter(function (r) { return r.bodyFat != null; });
    if (!list.length) return { enough: false, latest: null, first: null, change: null, count: 0 };
    var first = list[0], latest = list[list.length - 1];
    return { enough: list.length >= 2, latest: latest, first: first, change: K.round1(latest.bodyFat - first.bodyFat), count: list.length };
  };

  K.paceInfo = function () {
    var records = K.weightRecords();
    var today = K.todayKey();
    var start = K.addDays(today, -29);
    var pts = records.filter(function (r) { return r.date >= start && r.date <= today; });
    if (pts.length < 2) {
      return { enough: false, weekly: 0, title: K.t('多记录几天'), body: K.t('再记几笔，就能看清自己的节奏。'), level: 'calm' };
    }
    var base = K.dayNum(today);
    var xs = pts.map(function (r) { return K.dayNum(r.date) - base; });
    var ys = pts.map(function (r) { return r.weight; });
    var mx = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
    var my = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length;
    var num = 0, den = 0;
    for (var i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) * (xs[i] - mx); }
    if (den === 0) return { enough: false, weekly: 0, title: K.t('多记录几天'), body: K.t('再记几笔，就能看清自己的节奏。'), level: 'calm' };
    var weekly = K.round4((num / den) * 7);
    var goalDir = records.length && K.state.profile.goal >= records[0].weight ? 1 : -1;
    var aligned = weekly * goalDir > 0;
    var absW = Math.abs(weekly);
    var sum = K.summary();
    if (sum.goalReached) {
      return { enough: true, weekly: weekly, title: K.t('目标已达成'), body: K.t('你已经到达目标体重，接下来就享受保持的节奏吧。'), level: 'steady' };
    }
    if (absW < 0.08 || !aligned) {
      return { enough: true, weekly: weekly, title: absW < 0.08 ? K.t('步调很轻') : K.t('最近有一点波动'), body: K.t('体重会受水分、作息影响，继续记录，让趋势更清楚。'), level: 'calm' };
    }
    if (weekly * goalDir <= 0.75) {
      return { enough: true, weekly: weekly, title: K.t('节奏刚刚好'), body: K.t('近 30 天平均每周变化 ') + K.signed(weekly, 2) + K.t(' kg，稳稳地朝目标前进。'), level: 'steady' };
    }
    return { enough: true, weekly: weekly, title: K.t('慢一点，也没关系'), body: K.t('近 30 天平均每周变化 ') + K.signed(weekly, 2) + K.t(' kg，记得好好吃饭，不必着急。'), level: 'calm' };
  };

  K.smoothPath = function (points) {
    function f(n) { return (Math.round(n * 100) / 100).toFixed(2); }
    if (!points.length) return '';
    var d = 'M' + f(points[0].x) + ' ' + f(points[0].y);
    if (points.length === 1) return d;
    if (points.length === 2) {
      return d + ' L' + f(points[1].x) + ' ' + f(points[1].y);
    }
    for (var i = 0; i < points.length - 1; i++) {
      var p0 = points[i - 1] || points[i];
      var p1 = points[i];
      var p2 = points[i + 1];
      var p3 = points[i + 2] || p2;
      var c1x = p1.x + (p2.x - p0.x) / 6;
      var c1y = p1.y + (p2.y - p0.y) / 6;
      var c2x = p2.x - (p3.x - p1.x) / 6;
      var c2y = p2.y - (p3.y - p1.y) / 6;
      var loX = Math.min(p1.x, p2.x), hiX = Math.max(p1.x, p2.x);
      var loY = Math.min(p1.y, p2.y), hiY = Math.max(p1.y, p2.y);
      c1x = Math.max(loX, Math.min(hiX, c1x)); c1y = Math.max(loY, Math.min(hiY, c1y));
      c2x = Math.max(loX, Math.min(hiX, c2x)); c2y = Math.max(loY, Math.min(hiY, c2y));
      d += ' C' + f(c1x) + ' ' + f(c1y) + ',' + f(c2x) + ' ' + f(c2y) + ',' + f(p2.x) + ' ' + f(p2.y);
    }
    return d;
  };

  K.ageAt = function (date) {
    var birth = K.state.profile.birthDate;
    if (!birth) return null;
    var b = K.parseYmd(birth), d = K.parseYmd(date);
    if (isNaN(b.getTime()) || isNaN(d.getTime()) || d < b) return null;
    var age = d.getFullYear() - b.getFullYear();
    var m = d.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && d.getDate() < b.getDate())) age--;
    return age >= 0 && age <= 120 ? age : null;
  };

  K.heightAt = function (date) {
    var h = null;
    var recs = K.state.records;
    for (var i = 0; i < recs.length; i++) {
      if (recs[i].date > date) break;
      if (recs[i].height != null) h = recs[i].height;
    }
    return h != null ? h : (K.state.profile && K.state.profile.height ? K.state.profile.height : null);
  };

  K.syncProfileHeightFromRecords = function () {
    var recs = K.state.records;
    for (var i = recs.length - 1; i >= 0; i--) {
      if (recs[i].height != null) { K.state.profile.height = Math.min(220, Math.max(120, Math.round(recs[i].height))); return true; }
    }
    return false;
  };

  K.bmiForRecord = function (record) {
    if (!record) return null;
    if (record.bmiManual != null) return record.bmiManual;
    if (record.weight == null) return null;
    var h = K.heightAt(record.date);
    if (!h) return null;
    var val = record.weight / Math.pow(h / 100, 2);
    return isFinite(val) ? K.round1(val) : null;
  };

  K.bmiInfoForRecord = function (record) {
    var val = K.bmiForRecord(record);
    if (val == null) return null;
    var b = K.bmiInfo(100, 100);
    b.value = Math.round(val * 10) / 10;
    if (b.value < 18.5) { b.category = K.t('偏轻'); b.tone = 'low'; }
    else if (b.value < 24) { b.category = K.t('正常范围'); b.tone = 'normal'; }
    else if (b.value < 28) { b.category = K.t('超重'); b.tone = 'high'; }
    else { b.category = K.t('肥胖'); b.tone = 'high'; }
    b.pct = Math.max(0, Math.min(100, (b.value - 16) / 16 * 100));
    return b;
  };

  K.bodyFatFromValues = function (values, method) {
    if (!values || (values.sex !== 'male' && values.sex !== 'female')) return null;
    var age = values.age, sex = values.sex === 'male' ? 1 : 0, val = null;
    if (age == null || age < 0 || age > 120) return null;
    var h = values.height, w = values.weight, wa = values.waist;
    if (method === 'bmi' && values.bmi != null) val = 1.2 * values.bmi + 0.23 * age - 5.4 - 10.8 * sex;
    else if (method === 'waist' && h != null && wa != null && wa > 0) val = 64 - 20 * (h / wa) + 12 * sex;
    else if (method === 'waistSlim' && w != null && wa != null && w > 0) val = (wa * 0.74 - (w * 0.082 + (sex ? 44.74 : 34.89))) / w * 100;
    if (val == null || !isFinite(val) || val < 1 || val > 80) return null;
    return K.round1(val);
  };

  K.estimateBodyFat = function (record, method) {
    if (!record) return null;
    var p = K.state.profile;
    if (!p.birthDate || !p.sex) return null;
    return K.bodyFatFromValues({ age: K.ageAt(record.date), sex: p.sex, height: K.heightAt(record.date), weight: record.weight, waist: record.waist, bmi: K.bmiForRecord(record) }, method);
  };

  K.chartModel = function (rangeId) {
    var spec = K.getRangeSpec(rangeId);
    var today = K.todayKey();
    var pts = K.rangePoints(rangeId);
    var W = 360, H = 254, left = 38, right = 12, top = 18, bottom = 38;
    var plotW = W - left - right;
    var plotH = H - top - bottom;
    var plotBottom = top + plotH;
    var domainEnd = today;
    var domainStart;
    if (rangeId === 'all') {
      domainStart = pts.length ? pts[0].date : K.addDays(today, -29);
    } else {
      domainStart = K.addDays(today, -(spec.days - 1));
    }
    if (K.dayNum(domainStart) >= K.dayNum(domainEnd)) domainStart = K.addDays(domainEnd, -1);
    var startN = K.dayNum(domainStart), endN = K.dayNum(domainEnd), span = Math.max(1, endN - startN);
    var model = {
      id: rangeId, spec: spec, points: [], W: W, H: H, left: left, right: right, top: top,
      plotW: plotW, plotH: plotH, plotBottom: plotBottom, yMin: null, yMax: null,
      ticks: [], xTicks: [], linePath: '', areaPath: '', goalY: null, goal: null, selectedId: null
    };
    var xDates = [domainStart, K.fromDayNum(Math.round((startN + endN) / 2)), domainEnd];
    model.xTicks = xDates.map(function (d, i) {
      return { x: left + plotW * (i / 2), label: K.formatMD(d), anchor: i === 0 ? 'start' : (i === 2 ? 'end' : 'middle') };
    });
    if (!pts.length) return model;

    var weights = pts.map(function (p) { return p.weight; });
    var min = Math.min.apply(null, weights), max = Math.max.apply(null, weights);
    var rawSpan = max - min;
    var pad = Math.max(0.12, rawSpan * 0.12);
    var paddedMin = min - pad, paddedMax = max + pad;
    var steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10];
    var best = null;
    for (var si = 0; si < steps.length; si++) {
      var st = steps[si];
      var lo = Math.floor(paddedMin / st + 1e-9) * st;
      var hi = Math.ceil(paddedMax / st - 1e-9) * st;
      var cnt = Math.round((hi - lo) / st) + 1;
      if (cnt >= 3 && cnt <= 5) { best = { step: st, min: lo, max: hi }; break; }
    }
    if (!best) {
      var fallbackStep = rawSpan > 8 ? 2 : 1;
      var lo2 = Math.floor(paddedMin / fallbackStep) * fallbackStep;
      var hi2 = Math.ceil(paddedMax / fallbackStep) * fallbackStep;
      if (hi2 - lo2 < fallbackStep * 2) hi2 = lo2 + fallbackStep * 2;
      best = { step: fallbackStep, min: lo2, max: hi2 };
    }
    best.min = Math.round(best.min * 100) / 100;
    best.max = Math.round(best.max * 100) / 100;
    model.yMin = best.min;
    model.yMax = best.max;
    for (var v = best.min; v <= best.max + 1e-9; v += best.step) {
      var val = Math.round(v * 100) / 100;
      var yy = top + ((best.max - val) / (best.max - best.min)) * plotH;
      model.ticks.push({ value: val, y: yy, label: val.toFixed(2) });
    }
    model.points = pts.map(function (r) {
      var n = K.dayNum(r.date);
      return {
        id: r.id, date: r.date, weight: r.weight, time: r.time, slot: r.slot,
        x: left + ((n - startN) / span) * plotW,
        y: top + ((best.max - r.weight) / (best.max - best.min)) * plotH
      };
    });
    model.selectedId = model.points[model.points.length - 1].id;
    model.linePath = K.smoothPath(model.points);
    if (model.points.length >= 2) {
      var first = model.points[0], last = model.points[model.points.length - 1];
      model.areaPath = model.linePath + ' L' + last.x.toFixed(2) + ' ' + plotBottom + ' L' + first.x.toFixed(2) + ' ' + plotBottom + ' Z';
    }
    var goal = Number(K.state.profile.goal);
    if (isFinite(goal) && goal >= best.min && goal <= best.max) {
      model.goalY = top + ((best.max - goal) / (best.max - best.min)) * plotH;
      model.goal = goal;
    }
    return model;
  };

  K.chartSvg = function (model, opts) {
    opts = opts || {};
    var prefix = opts.prefix || 'trend';
    if (!model || !model.points.length) return '';
    var selectedId = opts.selectedId || model.selectedId;
    var selected = null;
    for (var i = 0; i < model.points.length; i++) { if (model.points[i].id === selectedId) selected = model.points[i]; }
    if (!selected) selected = model.points[model.points.length - 1];
    var dense = model.points.length > 26;
    var parts = [];
    parts.push('<svg viewBox="0 0 ' + model.W + ' ' + model.H + '" aria-hidden="true" focusable="false">');
    parts.push('<defs><linearGradient id="' + prefix + '-area" x1="0" y1="' + model.top + '" x2="0" y2="' + model.plotBottom + '" gradientUnits="userSpaceOnUse"><stop offset="0" class="chart-area-stop"/><stop offset="1" class="chart-area-stop is-end"/></linearGradient></defs>');
    model.ticks.forEach(function (t) {
      parts.push('<line x1="' + model.left + '" y1="' + t.y.toFixed(2) + '" x2="' + (model.left + model.plotW) + '" y2="' + t.y.toFixed(2) + '" class="chart-gridline" stroke-width="1"/>');
      parts.push('<text x="' + (model.left - 9) + '" y="' + (t.y + 3.5).toFixed(2) + '" text-anchor="end" font-size="10.5" class="chart-tick">' + t.label + '</text>');
    });
    if (model.goalY != null) {
      parts.push('<line x1="' + model.left + '" y1="' + model.goalY.toFixed(2) + '" x2="' + (model.left + model.plotW) + '" y2="' + model.goalY.toFixed(2) + '" class="chart-goal-line" stroke-width="1.2" stroke-dasharray="4 5"/>');
      parts.push('<text x="' + (model.left + model.plotW) + '" y="' + (model.goalY - 6).toFixed(2) + K.t('" text-anchor="end" font-size="10" class="chart-goal-label">目标 ') + K.formatWeight(model.goal) + '</text>');
    }
    if (model.areaPath) parts.push('<path d="' + model.areaPath + '" fill="url(#' + prefix + '-area)"/>');
    if (model.points.length >= 2) {
      parts.push('<path class="chart-line" d="' + model.linePath + '" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>');
    }
    parts.push('<line id="' + prefix + '-crosshair" x1="' + selected.x.toFixed(2) + '" y1="' + (model.top + 2) + '" x2="' + selected.x.toFixed(2) + '" y2="' + model.plotBottom + '" class="chart-crosshair" stroke-width="1" stroke-dasharray="3 4"/>');
    model.xTicks.forEach(function (t) {
      parts.push('<text x="' + t.x.toFixed(2) + '" y="' + (model.H - 9) + '" text-anchor="' + t.anchor + '" font-size="10.5" class="chart-tick">' + t.label + '</text>');
    });
    model.points.forEach(function (p) {
      if (p.id === selected.id) return;
      parts.push('<circle class="chart-point" data-point-id="' + K.esc(p.id) + '" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="' + (dense ? 2.4 : 3.1) + '"/>');
    });
    parts.push('<circle class="chart-point is-selected" data-point-id="' + K.esc(selected.id) + '" cx="' + selected.x.toFixed(2) + '" cy="' + selected.y.toFixed(2) + '" r="5.2"/>');
    parts.push('</svg>');
    return parts.join('');
  };

  K.miniChartSvg = function (points) {
    if (!points || !points.length) return '';
    var W = 360, H = 132, left = 8, right = 8, top = 14, bottom = 10;
    var plotW = W - left - right, plotH = H - top - bottom;
    var today = K.todayKey();
    var start = K.addDays(today, -29);
    var span = Math.max(1, K.dayNum(today) - K.dayNum(start));
    var weights = points.map(function (p) { return p.weight; });
    var min = Math.min.apply(null, weights), max = Math.max.apply(null, weights);
    var pad = Math.max(0.2, (max - min) * 0.25);
    var yMin = min - pad, yMax = max + pad;
    var pts = points.map(function (r) {
      return {
        x: left + ((K.dayNum(r.date) - K.dayNum(start)) / span) * plotW,
        y: top + ((yMax - r.weight) / (yMax - yMin)) * plotH
      };
    });
    var line = K.smoothPath(pts);
    var area = pts.length >= 2 ? line + ' L' + pts[pts.length - 1].x.toFixed(2) + ' ' + (top + plotH) + ' L' + pts[0].x.toFixed(2) + ' ' + (top + plotH) + ' Z' : '';
    var last = pts[pts.length - 1];
    var out = [];
    out.push('<svg class="mini-chart" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" focusable="false">');
    out.push('<defs><linearGradient id="mini-area" x1="0" y1="' + top + '" x2="0" y2="' + (top + plotH) + '" gradientUnits="userSpaceOnUse"><stop offset="0" class="chart-area-stop"/><stop offset="1" class="chart-area-stop is-end"/></linearGradient></defs>');
    if (area) out.push('<path d="' + area + '" fill="url(#mini-area)"/>');
    if (pts.length >= 2) out.push('<path class="chart-line" d="' + line + '" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>');
    out.push('<circle class="mini-halo" cx="' + last.x.toFixed(2) + '" cy="' + last.y.toFixed(2) + '" r="9"/>');
    out.push('<circle class="mini-dot" cx="' + last.x.toFixed(2) + '" cy="' + last.y.toFixed(2) + '" r="4.6"/>');
    out.push('</svg>');
    return out.join('');
  };

  K.setInert = function (el, on) {
    if (!el) return;
    if (on) { el.setAttribute('inert', ''); try { el.inert = true; } catch (e) {} }
    else { el.removeAttribute('inert'); try { el.inert = false; } catch (e) {} }
  };

  K.syncModalState = function () {
    var ui = K.ui;
    var sheetOpen = ui.recordOpen || ui.profileOpen;
    var anyOpen = sheetOpen || ui.confirmOpen;
    var appMain = K.$('#appMain');
    var tabbar = K.$('.tabbar');
    var backdrop = K.$('#sheetBackdrop');
    var recordSheet = K.$('#recordSheet');
    var profileSheet = K.$('#profileSheet');
    var confirmOverlay = K.$('#confirmOverlay');

    document.documentElement.classList.toggle('is-locked', anyOpen);
    if (backdrop) backdrop.classList.toggle('is-open', sheetOpen && !ui.confirmOpen);
    if (recordSheet) {
      recordSheet.classList.toggle('is-open', ui.recordOpen);
      recordSheet.setAttribute('aria-hidden', ui.recordOpen ? 'false' : 'true');
      K.setInert(recordSheet, !ui.recordOpen || ui.confirmOpen);
    }
    if (profileSheet) {
      profileSheet.classList.toggle('is-open', ui.profileOpen);
      profileSheet.setAttribute('aria-hidden', ui.profileOpen ? 'false' : 'true');
      K.setInert(profileSheet, !ui.profileOpen || ui.confirmOpen);
    }
    if (confirmOverlay) {
      confirmOverlay.classList.toggle('is-open', ui.confirmOpen);
      confirmOverlay.setAttribute('aria-hidden', ui.confirmOpen ? 'false' : 'true');
      K.setInert(confirmOverlay, !ui.confirmOpen);
    }
    K.setInert(appMain, anyOpen);
    K.setInert(tabbar, anyOpen);
    K.setInert(backdrop, !sheetOpen || ui.confirmOpen);
  };

  K.activeLayer = function () {
    if (K.ui.confirmOpen) return K.$('#confirmCard');
    if (K.ui.recordOpen) return K.$('#recordSheet');
    if (K.ui.profileOpen) return K.$('#profileSheet');
    return null;
  };

  K.focusables = function (container) {
    if (!container) return [];
    var nodes = K.$$('button, [href], input, select, textarea, [tabindex]', container);
    return nodes.filter(function (el) {
      if (el.disabled) return false;
      if (el.getAttribute('tabindex') === '-1') return false;
      if (el.type === 'hidden') return false;
      if (el.closest('[hidden]')) return false;
      if (el.getClientRects().length === 0) return false;
      return true;
    });
  };

  K.toast = function (message, options) {
    options = options || {};
    var el = K.$('#toast');
    if (!el) return;
    if (K.ui.toastTimer) { window.clearTimeout(K.ui.toastTimer); K.ui.toastTimer = null; }
    el.innerHTML = '';
    var text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = message;
    el.appendChild(text);
    if (options.actionLabel && typeof options.onAction === 'function') {
      var action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast-action';
      action.textContent = options.actionLabel;
      action.addEventListener('click', function () {
        K.toast('', { duration: 20 });
        options.onAction();
      });
      el.appendChild(action);
    }
    el.classList.add('is-visible');
    K.ui.toastTimer = window.setTimeout(function () { el.classList.remove('is-visible'); }, options.duration || 3400);
  };

  K.openConfirm = function (options) {
    var overlay = K.$('#confirmOverlay');
    if (!overlay) return;
    K.ui.confirmReturnFocus = document.activeElement;
    K.ui.confirmAction = options.onConfirm || null;
    K.$('#confirmIcon').innerHTML = K.icon(options.icon || 'info', 22);
    K.$('#confirmIcon').className = 'confirm-icon' + (options.tone === 'danger' ? ' is-danger' : '');
    K.$('#confirmTitle').textContent = options.title || K.t('请确认');
    K.$('#confirmMessage').textContent = options.message || '';
    var ok = K.$('#confirmOk');
    var cancel = K.$('#confirmCancel');
    ok.textContent = options.confirmText || K.t('确认');
    cancel.textContent = options.cancelText || K.t('取消');
    ok.className = 'btn ' + (options.tone === 'danger' ? 'btn-danger' : 'btn-primary');
    overlay.dataset.tone = options.tone || 'primary';
    K.ui.confirmOpen = true;
    K.syncModalState();
    window.setTimeout(function () { cancel.focus(); }, 30);
  };

  K.closeConfirm = function (restoreFocus) {
    if (!K.ui.confirmOpen) return;
    K.ui.confirmOpen = false;
    K.ui.confirmAction = null;
    K.syncModalState();
    if (restoreFocus !== false && K.ui.confirmReturnFocus && document.contains(K.ui.confirmReturnFocus)) {
      var target = K.ui.confirmReturnFocus;
      window.setTimeout(function () { try { target.focus(); } catch (e) {} }, 30);
    }
    K.ui.confirmReturnFocus = null;
  };

  K.openSheetBackdropClose = function () {
    var backdrop = K.$('#sheetBackdrop');
    if (backdrop) backdrop.addEventListener('click', function () { K.closeAllSheets(); });
  };

  K.closeAllSheets = function () {
    if (K.ui.confirmOpen) K.closeConfirm(false);
    if (K.ui.recordOpen && typeof K.closeRecordSheet === 'function') K.closeRecordSheet(true);
    if (K.ui.profileOpen && typeof K.closeProfileSheet === 'function') K.closeProfileSheet(true);
  };

  K.syncChrome = function () {
    var active = K.ui.activeTab;
    K.$$('.screen').forEach(function (screen) {
      var on = screen.getAttribute('data-screen') === active;
      screen.classList.toggle('is-active', on);
      screen.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    K.$$('.tab').forEach(function (tab) {
      var on = tab.getAttribute('data-tab') === active;
      tab.classList.toggle('is-active', on);
      if (on) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
  };

  K.renderTab = function (tab) {
    if (tab === 'today' && typeof K.renderToday === 'function') K.renderToday();
    else if (tab === 'trend' && typeof K.renderTrend === 'function') K.renderTrend();
    else if (tab === 'history' && typeof K.renderHistory === 'function') K.renderHistory();
    else if (tab === 'profile' && typeof K.renderProfile === 'function') K.renderProfile();
  };

  K.renderAll = function () {
    K.applyLanguage(K.state.language || 'zh');
    K.applyTheme(K.state.appearance && K.state.appearance.themeId);
    K.renderTab('today');
    K.renderTab('trend');
    K.renderTab('history');
    K.renderTab('profile');
    K.syncChrome();
  };

  K.animateActiveScreen = function () {
    K.$$('.screen').forEach(function (screen) { screen.classList.remove('is-entering'); });
    var screen = K.$('#screen-' + K.ui.activeTab);
    if (!screen) return;
    void screen.offsetWidth;
    screen.classList.add('is-entering');
    if (K.ui._screenEnterTimer) window.clearTimeout(K.ui._screenEnterTimer);
    K.ui._screenEnterTimer = window.setTimeout(function () {
      K.$$('.screen.is-entering').forEach(function (item) { item.classList.remove('is-entering'); });
      K.ui._screenEnterTimer = null;
    }, 820);
  };

  K.switchTab = function (tab) {
    if (['today', 'trend', 'history', 'profile'].indexOf(tab) === -1) return;
    if (tab === K.ui.activeTab) return;
    if (K.ui.confirmOpen) K.closeConfirm(false);
    if (K.ui.recordOpen && typeof K.closeRecordSheet === 'function') K.closeRecordSheet(false);
    if (K.ui.profileOpen && typeof K.closeProfileSheet === 'function') K.closeProfileSheet(false);
    K.ui.activeTab = tab;
    K.syncChrome();
    K.renderTab(tab);
    K.animateActiveScreen();
    window.scrollTo(0, 0);
  };

  K.handleBack = function () {
    if (K.ui.confirmOpen) { K.closeConfirm(true); return true; }
    if (K.ui.recordOpen) { if (typeof K.closeRecordSheet === 'function') K.closeRecordSheet(true); return true; }
    if (K.ui.profileOpen) { if (typeof K.closeProfileSheet === 'function') K.closeProfileSheet(true); return true; }
    if (K.ui.activeTab !== 'today') { K.switchTab('today'); return true; }
    return false;
  };

  K.onResume = function () {
    var today = K.todayKey();
    if (K._lastRenderedDay !== today) {
      K._lastRenderedDay = today;
      if (!K.ui.recordOpen && !K.ui.profileOpen && !K.ui.confirmOpen) K.renderAll();
    }
  };

  K.topbarHtml = function () {
    return '' +
      '<header class="topbar">' +
        K.t('<button class="brand" type="button" data-tab="today" aria-label="KiloDiary 首页">') +
          '<span class="brand-mark">' + K.icon('trend', 19) + '</span>' +
          '<span class="brand-word">Kilo<span>Diary</span></span>' +
        '</button>' +
      '</header>';
  };

  K.footerHtml = function (note) {
    return '<footer class="page-footer">KiloDiary <span aria-hidden="true">·</span> ' + K.esc(note || K.t('每天一点点，就很好')) + '</footer>';
  };

  K.recordMetricsText = function (record) {
    var bits = [];
    if (record.weight != null) bits.push(K.formatWeight(record.weight) + K.t(' kg'));
    if (record.bodyFat != null) bits.push(K.t('体脂 ') + K.formatPercent(record.bodyFat) + '%');
    if (record.bmiManual != null) bits.push('BMI ' + Number(record.bmiManual).toFixed(1));
    if (record.height != null) bits.push(K.t('身高 ') + record.height + ' cm');
    if (record.waist != null) bits.push(K.t('腰围 ') + record.waist + ' cm');
    return bits.join(' · ');
  };

  K.recordRowHtml = function (record) {
    var weightList = K.weightRecords();
    var wi = -1;
    for (var wj = 0; wj < weightList.length; wj++) { if (weightList[wj].id === record.id) { wi = wj; break; } }
    var prev = wi > 0 ? weightList[wi - 1] : null;
    var hasWeight = record.weight != null;
    var delta = hasWeight && prev ? K.round4(record.weight - prev.weight) : null;
    var deltaClass = delta == null ? 'is-flat' : delta < 0 ? 'is-down' : delta > 0 ? 'is-up' : 'is-flat';
    var deltaText = delta == null ? K.t('首条') : delta === 0 ? K.t('持平') : (delta < 0 ? '↓' : '↑') + ' ' + Math.abs(delta).toFixed(2);
    var tags = record.tags.slice(0, 2).map(function (t) { return '<span class="tag-mini">' + K.esc(K.t(t)) + '</span>'; }).join('');
    var chips = '';
    if (record.bodyFat != null) chips += K.t('<span class="record-fat">体脂 ') + K.formatPercent(record.bodyFat) + '%</span>';
    if (record.bmiManual != null) chips += '<span class="record-fat">BMI ' + Number(record.bmiManual).toFixed(1) + '</span>';
    if (record.height != null) chips += K.t('<span class="record-fat">身高 ') + record.height + ' cm</span>';
    if (record.waist != null) chips += K.t('<span class="record-fat">腰围 ') + record.waist + ' cm</span>';
    var d = K.parseYmd(record.date);
    var note = record.note ? '<span class="record-note">' + K.esc(K.t(record.note)) + '</span>' : '';
    var ariaBits = [];
    if (record.weight != null) ariaBits.push(K.formatWeight(record.weight) + K.t(' 公斤'));
    if (record.bodyFat != null) ariaBits.push(K.t('体脂率 ') + K.formatPercent(record.bodyFat) + '%');
    if (record.bmiManual != null) ariaBits.push('BMI ' + Number(record.bmiManual).toFixed(1));
    if (record.height != null) ariaBits.push(K.t('身高 ') + record.height + ' ' + K.t('厘米'));
    if (record.waist != null) ariaBits.push(K.t('腰围 ') + record.waist + ' ' + K.t('厘米'));
    var aria = K.formatCn(record.date) + K.t('，') + K.recordWhenText(record) + K.t('，') + ariaBits.join(K.t('，')) + (delta == null ? '' : K.t('，较上次') + (delta === 0 ? K.t('持平') : (delta < 0 ? K.t('下降 ') : K.t('上升 ')) + Math.abs(delta).toFixed(2) + K.t(' 公斤'))) + K.t('，点击编辑');
    var right;
    if (hasWeight) {
      right = '<span class="record-weight"><strong>' + K.formatWeight(record.weight) + '<small>kg</small></strong><span class="row-delta ' + deltaClass + '">' + deltaText + '</span></span>';
    } else if (record.bmiManual != null) {
      right = '<span class="record-weight"><strong>' + Number(record.bmiManual).toFixed(1) + '</strong><span class="row-delta is-flat">BMI</span></span>';
    } else if (record.bodyFat != null) {
      right = '<span class="record-weight"><strong>' + K.formatPercent(record.bodyFat) + '<small>%</small></strong><span class="row-delta is-flat">' + K.t('体脂') + '</span></span>';
    } else if (record.waist != null) {
      right = '<span class="record-weight"><strong>' + record.waist + '<small>cm</small></strong><span class="row-delta is-flat">' + K.t('腰围') + '</span></span>';
    } else {
      right = '<span class="record-weight"><strong>' + record.height + '<small>cm</small></strong><span class="row-delta is-flat">' + K.t('身高') + '</span></span>';
    }
    return '' +
      '<button type="button" class="record-row" data-action="open-record" data-record-id="' + K.esc(record.id) + '" aria-label="' + K.esc(aria) + '">' +
        '<span class="record-date"><strong>' + d.getDate() + '</strong><small>' + K.weekdayShort(record.date) + '</small></span>' +
        '<span class="record-body">' +
          '<span class="record-meta"><span class="record-slot' + (K.recordHasTime(record) ? '' : ' is-unknown') + '">' + K.esc(K.recordWhenText(record)) + '</span>' + chips + tags + '</span>' +
          note +
        '</span>' +
        right +
      '</button>';
  };

  K.bindGlobalEvents = function () {
    document.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      var tab = target.closest('[data-tab]');
      if (tab) { K.switchTab(tab.getAttribute('data-tab')); return; }
      var el = target.closest('[data-action]');
      if (!el) return;
      var action = el.getAttribute('data-action');
      if (action === 'close-sheets') { K.closeAllSheets(); return; }
      if (action === 'confirm-cancel') { K.closeConfirm(true); return; }
      if (action === 'confirm-ok') {
        var fn = K.ui.confirmAction;
        K.closeConfirm(false);
        if (typeof fn === 'function') fn();
        return;
      }
      var handler = K.ui.actions[action];
      if (typeof handler === 'function') handler(el, event);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (K.ui.confirmOpen) { event.preventDefault(); K.closeConfirm(true); }
        else if (K.ui.recordOpen && typeof K.closeRecordSheet === 'function') { event.preventDefault(); K.closeRecordSheet(true); }
        else if (K.ui.profileOpen && typeof K.closeProfileSheet === 'function') { event.preventDefault(); K.closeProfileSheet(true); }
        return;
      }
      if (event.key === 'Tab') {
        var layer = K.activeLayer();
        if (!layer) return;
        var items = K.focusables(layer);
        if (!items.length) { event.preventDefault(); return; }
        var first = items[0], last = items[items.length - 1];
        if (!layer.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });

    var backdrop = K.$('#sheetBackdrop');
    if (backdrop) backdrop.addEventListener('click', function () { if (!K.ui.confirmOpen) K.closeAllSheets(); });
  };

  K.init = function () {
    K._lastRenderedDay = K.todayKey();
    K.bindGlobalEvents();
    K.ui.initHooks.forEach(function (fn) { try { fn(); } catch (error) { console.error(error); } });
    K.syncChrome();
    K.renderAll();
    K.animateActiveScreen();
    K.syncModalState();
  };
})();
