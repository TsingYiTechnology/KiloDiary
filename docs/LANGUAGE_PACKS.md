# KiloDiary 界面语言扩展约定

KiloDiary 默认提供简体中文和 English。新增界面语言的入口位于 `window.Kilo.registerLanguage`（实现于 `app/src/main/assets/www/js/core.js`，元数据表在 `js/i18n.js` 的 `window.KILO_LANGUAGES`）。这是一个同步注册接口，不新增网络请求或存储权限。

## 注册调用

在页面初始化前加载语言包脚本（`core.js` 之后、`init.js` 之前），调用：

```js
(function () {
  var K = window.Kilo;
  if (!K || typeof K.registerLanguage !== "function") return;
  K.registerLanguage("eo", {
    native: "Esperanto",
    sub: "Esperanto",
    short: "EO",
    htmlLang: "eo"
  }, {
    "语言": "Lingvo",
    "记录身体数据": "Registri korpajn datumojn"
  });
})();
```

- 字典 key 是中文原始文案，value 是该语言的显示字符串。支持纯字符串；动态拼接的 HTML 片段（与现有 `i18n.js` 相同）需整串翻译。
- 未提供的翻译回退到 English；非中文语言的日期、星期、月名也回退 English，避免中英混排。中文页永远使用中文原文。
- `K.getLanguages()` 返回注册表；`K.isSupportedLanguage(code)` 与 `K.normalizeLanguage(code)` 供状态/备份校验使用。语言卡根据注册表自动生成选项。
- `K.state.language`、紧凑存储的 `l` 字段、备份的 `language` 字段会保存注册语言代码；备份导入只接受当前已注册的语言。

## 重新注册

语言注册表是启动时重建的内存数据。页面刷新或应用重启后，把同一个语言包脚本按上面的顺序再次加载即可；已保存的语言代码会自动重新生效，不需要用户重新选择。

## 验收

`node scripts/feedback-e2e.mjs` 会在测试页面临时注册 `eo`，检查语言列表、翻译查找、`document.lang`、日期回退、存储与备份校验，然后恢复中文并重载。
