# KiloDiary 跨平台移植性评估

> **路线更新（2026-12-27）**：所有者已指定筹备向 Flutter 迁移，当前方案见 [FLUTTER_MIGRATION.md](FLUTTER_MIGRATION.md)，对等清单见 [FLUTTER_PARITY.md](FLUTTER_PARITY.md)。本文件保留为决定前的技术评估，下面“不建议 Flutter”的结论不再代表当前路线。

> 当时的结论先行：**本轮只评估，不做移植**。KiloDiary 的主要界面、数据模型和业务逻辑都在无框架的 HTML / CSS / JavaScript 中，复用成本低；Android 专属的部分集中在一层很薄的 WebView 原生壳。若未来要跨平台，优先顺序建议是：**PWA → Capacitor（iOS / Android）→ Tauri（桌面）**；不建议用 Flutter / React Native 重写现有界面。

评估基线：`1.0.1`，四页界面、中文 / English、可选称重时间、自定义日期选择器、紧凑本地存储与文字动效（2026-12-27）。

## 1. 当前架构与可复用比例

| 层 | 现状 | 可复用性 | 跨平台时要做的事 |
| --- | --- | --- | --- |
| 界面与交互 | `app/src/main/assets/www` 下的原生 HTML / CSS / JS；无框架、无构建步骤、无外部字体和 CDN | 高（约 85–95%） | 主要为安全区、滚动、浏览器差异和触摸焦点做适配 |
| 数据模型与业务逻辑 | `core.js` 中的记录、BMI、趋势、备份、i18n；`localStorage` 键 `kilodiary.state.v1` | 高 | 保留同一 schema 与迁移逻辑；WebKit 上评估存储持久性 |
| 本地持久化 | 单键紧凑数组 JSON（`v:2`，37 条开发样例约 1.8 KB），旧完整 JSON 自动迁移 | 高 | 轻量 WebView / PWA 可直接用；若目标浏览器会清 `localStorage`，增加 IndexedDB 适配层 |
| 备份导出 | 浏览器走 Blob + `<a download>`；Android 优先 `KiloNative.exportBackup()` 写 MediaStore Downloads | 中高 | PWA 用 File System Access / 下载；iOS 用分享面板或 Files 插件 |
| 备份导入 | 共用 `<input type=file>`；Android WebView 用 `onShowFileChooser` 接系统文件选择器 | 中高 | 各平台实现文件选取；校验、schema 1/2 兼容可原样复用 |
| 系统栏配色 | JS 调 `KiloNative.setSystemBars(...)`，有存在性检测 | 低（仅外观） | 浏览器忽略；iOS / Capacitor 用状态栏插件或接受系统默认色 |
| 返回键 / 生命周期 | Android `MainActivity.onBackPressed()` 调 `KiloApp.handleBack()`；`onResume()` 调 `KiloApp.onResume()` | 中 | Web / PWA 接 `popstate` / `visibilitychange`；iOS 用导航返回手势或页内返回 |
| 外部链接 | 页面 `target` 无，https 链接由 `shouldOverrideUrlLoading` 交给系统浏览器 | 高 | 浏览器默认行为即可；移动壳确认系统浏览器 / 应用内 Safari 的降级体验 |
| 构建与签名 | Windows PowerShell + Android SDK / aapt2 / javac / d8 / apksigner；无 Gradle | Android 可复现 | iOS 必须用 macOS + Xcode；Web 可引入零依赖静态托管 |
| 日期 / 时间输入 | 日期已改为自定义年 / 月 / 日选择器；时间仍用原生 `<input type='time'>`，移动端 12 / 24 小时显示可能随区域变化 | 高 | 若要求完全一致的时间选择，再实现跨平台自定义时间选择器 |
| 动效与可访问性 | CSS 文字入场动效，`prefers-reduced-motion: no-preference` 下才启用 | 高 | 各 WebKit / Blink 支持一致；移植后保留 reduced-motion 与焦点管理 |

**关键判断**：没有业务逻辑写在 Java 里。`MainActivity` 的职责是提供浏览器环境（WebView）、文件选择器、导出、系统栏、返回键与生命周期桥接。这是很薄的平台胶水，不需要为了跨平台重写界面。

## 2. 方案对比

| 方案 | 主要收益 | 新增技术栈 / 代价 | 适用目标 | 粗略工作量* |
| --- | --- | --- | --- | --- |
| **PWA** | 现有静态资源可直接托管；桌面浏览器和 Android Chrome 立即访问；可安装、离线缓存 | 需要 HTTPS 托管、manifest、service worker；iOS Safari 的安装与通知限制需验收 | 桌面 + Android 浏览器 | 1–2 人日 |
| **Capacitor** | 保留几乎全部前端；用 iOS / Android 原生容器和插件替代 MediaStore / 文件 / 分享 / 状态栏 | 引入 Node/Gradle/Xcode 工程；Android 构建从当前纯 SDK 流程转到 Gradle；依赖版本要锁定 | Android + iOS | 3–5 人日** |
| **Tauri 2** | 轻量桌面壳，Rust 后端；可保留这套 Web 界面 | Rust 工具链；移动端生态/插件比 Capacitor 新；签名与 CI 要分别处理 | 桌面优先（Windows/macOS/Linux） | 3–6 人日 |
| **Flutter** | 跨平台一致的原生渲染与手势 | 重写全部页面、图表、i18n、动效和状态逻辑；现有 HTML/CSS 不能直接复用 | 全平台原生体验优先 | 2–4 人周 |
| **React Native / Expo** | JS 生态、原生模块较多 | 同样要重写 UI、图表、弹层；WebView 路径被放弃 | 已有 RN 团队 | 2–4 人周 |

\* 工作量均为 **估算**，不含 App Store / 上架审核、真机兼容矩阵与设计返工；必须先做 PoC 校准。\** iOS 需要 macOS / Xcode、Apple 开发者签名与真机验证。

### 结论

1. **短期最低成本的跨平台能力：PWA。** 不需要改业务代码；主要补 manifest、service worker、浏览器返回键与文件导出降级。
2. **如果要 iOS 原生 App：Capacitor。** 现在的 HTML / CSS / JS 与 `KiloApp` 回退能力几乎可以直接搬过去，只重写薄平台层。
3. **如果要桌面 App：Tauri。** 适合之后有桌面需求时做快速外壳，不影响现有 Android 构建。
4. **不建议 Flutter / React Native 横迁现有项目。** 界面重写成本远高于它带来的跨平台收益。

## 3. 主要移植风险与建议

| 风险 | 影响 | 建议 |
| --- | --- | --- |
| `localStorage` 的持久性与配额差异 | iOS WebKit 在存储紧张时可能清理站点数据；不同浏览器配额不同 | 继续保留紧凑 JSON；增加 IndexedDB 或备份提醒；重要数据可导出备份 |
| 原生 `input[type=time]` 表现差异 | iOS / 桌面 / 不同语言区可能显示 12 小时制或不同的键盘 | 数据始终按 `HH:mm` 存储；若 UI 要一致，增加自定义时间选择器（可复用本次日期选择器的模式） |
| 返回键 / 浏览器历史 | Android 用 `KiloApp.handleBack()` 分层关闭；浏览器后退会直接离开页面 | PWA 用 `history.pushState` 接 `popstate`；Capacitor 接 `backButton` 事件 |
| 文件导入导出 | Blob 下载在 iOS 主屏幕 Web App 里会受限；分享与文件选择器 API 不同 | 平台层分别实现 `exportBackup` / `pickImportFile`；保留当前业务校验不变 |
| 原生 UI 依赖 | 主题色同步、状态栏、安全区是 Android 专用集成 | 用可选能力接口包装（当前已用存在性检测）；各平台实现或忽略 |
| `100dvh`、`env(safe-area-inset-*)`、`backdrop-filter` | 旧 WebView / 非常旧浏览器可能不支持 | 目标平台最低版本纳入验收；准备 `vh` 与纯色降级 |
| 动效与触摸 | iOS Safari 的滚动回弹、长按菜单、双击缩放与 Android WebView 不同 | 移植后保留 `prefers-reduced-motion`，暗色/亮色对比度单独验收 |
| 时区与日期 | 日期以本地 `YYYY-MM-DD` 保存；跨时区设备不应改写历史 | 继续使用本地日期字符串；不要用 UTC 时间戳替代日期 |
| 旧数据兼容 | schema 1 与旧完整状态 JSON 已有迁移逻辑，新未知时间为 `time:null` / `slot:null` | 任何移植都复用同一 `normalizeRecord` / 备份校验；不能重新定义导入兼容 |

## 4. 建议的移植台阶（只列路线，不执行）

1. **抽清平台边界**：在现有存在性检测的基础上，明确 `storage` / `export` / `pickImport` / `setSystemBars` / `back` / `resume` 六个接口的输入输出；业务代码只依赖这些接口。当前已经把 Android 桥接放在可选项，PWA 可以直接跳过。
2. **先做 PWA PoC**：加 `manifest.webmanifest`、离线缓存、`popstate` 返回处理与下载回退；用现有 `feature-e2e` / `i18n-e2e` 在浏览器上复验。
3. **再做 Capacitor iOS / Android PoC**：优先替换文件导出与系统栏、返回键，保持前端资源不变；在真实设备上验证本地存储和触摸。现有 Android 专用构建可暂时保留，直到 Gradle 流程和签名验证通过。
4. **桌面可选 Tauri**：等 PWA 或 Capacitor 的稳定体验后再做，不先投入。

## 5. 验收门槛（未来若移植）

- 所有语言字符串、日期格式、主题名、未知时间提示在目标平台无残留中文 / 英文缺失。
- `time:null, slot:null` 的未知时间记录、旧 schema 1 / 完整 JSON 状态迁移、备份导入导出跨平台仍成立。
- 360px 宽小屏无横向溢出；`prefers-reduced-motion` 生效；小键盘与触摸可完成全部流程。
- 网络离线时除外部 GitHub 链接外，不依赖网络；权限清单保持为空（或说明新增权限的必要性）。
- iOS 需要额外验证：WKWebView 存储压力、Safari 日期 / 时间控件、文件导出、安装 / 安全区。

---

*本文件是移植性评估，不代表本轮已经进行 iOS、PWA、桌面或其他平台的实现。*
