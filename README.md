# KiloDiary · 体重手账

一款把体重、体脂与趋势装进手账里的 Android 应用。**离线、本地优先、无需账号、零第三方依赖**，带有 **9 套预设 + 自定义**可随时切换的配色主题、**中文 / English 双语界面**与可注册的界面语言接口。运行本地构建后会在 `dist/` 生成唯一的官方安装包 `KiloDiary.apk`（clean 空白手账，首次启动没有任何预填体重记录）。**`dist/` 是构建产物目录，不提交到 GitHub；官方下载见 GitHub Release。**

> 源代码仓库：[github.com/TsingYiTechnology/KiloDiary](https://github.com/TsingYiTechnology/KiloDiary)，应用内「我的」页尾也标注了地址。
>
> 更新日志：[CHANGELOG.md](CHANGELOG.md) · 线上正式版：[v1.1.0 Release](https://github.com/TsingYiTechnology/KiloDiary/releases/tag/v1.1.0)
>
> 当前线上正式版为 `1.1.0`（versionCode 3），已于 2026-12-28 发布，包含多指标与趋势升级、体脂曲线合并、自定义配色和体验修正。

<img src="docs/screenshots/android-today.png" alt="KiloDiary 在 Android 模拟器中的首页" width="360">

> 设计关键词：奶油纸感、大号数字、轻手账感；可在奶油青柠、海盐蓝、蜜桃乌龙、雾紫、抹茶云、晨曦杏、樱花奶霜、燕麦拿铁、冰川蓝调九套预设或自定义配色间切换。它不催促你，只帮你把变化看清楚。

## 功能亮点

- **今天**：当前体重、较上次变化、目标进度条（仅保留「还差 xx kg」，不再显示「已向目标前进 xx kg」），以及一张四项「身体数据」卡：**身高、体重、BMI、体脂率**；首页不再放最近走势与最近记录，所有数字都来自真实保存的数据。
- **记录身体数据**：**体重、体脂率、BMI、身高、腰围五项在同宽同级卡片中录入**，任填一项即可保存，新记录各字段都留空；体重标签行内保留小型 ±0.1 kg 微调，**体重最多可输入 4 位小数，页面统一显示 2 位小数，存储与中间计算保留 4 位**（体脂率仍 1 位）。可选精确到分钟的称重时间；不知道具体时间时只记日期，不伪造时刻或时段；日期用自定义年 / 月下拉 + 日历网格选择。支持标签、备注、编辑、删除并撤销；编辑态可点「再测一次」为同一天追加测量，原始测量追加保留不改旧值；日记录仍按日期显示，重复日期转为编辑会给出提示。
- **趋势**：体重支持 **7天 / 30天 / 90天 / 365天 / 全部** 五种范围；切范围只更新局部内容；90天 / 365天 / 全部关闭逐点查看，7天 / 30天保留鼠标、触摸与键盘查看。**身体指标**摘要位于**身体指标曲线**上方，包含身高、BMI、腰围与合并后的体脂率卡（手动输入独立成第四条线，另有 BMI 换算法、腰围法、腰围瘦身公式三条估算线）；缺测日期用相邻记录动态插值/估算，避免各曲线日期对不齐；平滑曲线控制点被限制在相邻数据之间，尖点不会过冲。
- **体脂率算法 v2（当前功能分支，versionName 1.2.0 / versionCode 4，未发布）**：新增完全离线、零第三方依赖的 `bodyfat-engine.js`，包含不可变测量账本（只追加 measurement / correction / retraction / flag）、按指标独立的日内中位数与 7/30/90 天稳健趋势、指标级时效、受限推算（默认只用过去，推算标 estimated）、年龄分段公式、按公式/设备上下文隔离的鲁棒全局校准与 PCHIP 局部修正、定性可信度与质量标记、防泄漏滚动回测。趋势页已移除旧四线卡，只保留「体脂率估算」卡：按 7/30/90/365/全部范围绘制 v2 连续曲线，逐点优先使用实际因果估算，缺输入的日期用与其他身高/BMI/腰围曲线相同的插值输入补齐展示（不写回账本，不改变 estimate/backtest 的禁止未来泄漏规则）。顶部「身体指标」体脂卡和首页「身体数据」体脂率也优先显示 v2 评估结果，无估算时才回退手动记录。可见的「新版」「异步时序 v2」「推算」与身高/腰围/体重来源 pills、legend、说明小字均已移除。可信度综合输入完整度、时效、质量、公式适用性、采样密度与校准质量；**身高仍参与公式计算，但不计入可信度评级**（旧/少/补全/可疑身高都不再拉低总体 level）。引擎的 confidence.improvement_hints 提供可操作建议。旧三公式函数保留兼容，不再显示旧曲线。算法与局限见 [docs/BODY_FAT_ALGORITHM.md](docs/BODY_FAT_ALGORITHM.md)。
- **记录日历**：按月回看，有记录的日期直接显示体重，记录列表带上精确称重时间（未记录时间的显示「时间未记」）；点空白日期即可补记，点上月 / 下月切换；附带本月记录数、变化和平均值。
- **我的**：**9 套配色预设**（奶油青柠、海盐蓝、蜜桃乌龙、雾紫，以及新增的抹茶云、晨曦杏、樱花奶霜、燕麦拿铁、冰川蓝调）与**自定义配色**（背景 / 主色 / 强调色生成整套配色），即时生效并保存；页面上方有显眼的「体脂估算资料」卡片，可直接修改出生日期和性别。语言卡支持中文 / English 切换，并通过 `K.registerLanguage` 预留后续界面语言，见 [docs/LANGUAGE_PACKS.md](docs/LANGUAGE_PACKS.md)；还可调整目标体重、身高、预览目标 BMI、导入 / 导出 JSON 备份（兼容旧版 schema 1）、清空记录与查看源码地址。
- **细节**：本地持久化（含配色、自定义色与语言）、紧凑本地存储、四页文字入场动效**只在首次加载或真正切换页签时播放**（重复点当前页签、改配色、其他按钮重绘不重播）、空状态引导、底部面板焦点管理、Escape / 返回键分层关闭、`prefers-reduced-motion` 支持、360px 小屏适配；Android 状态栏与导航栏颜色会随主题同步。跨平台移植性评估见 [docs/PORTABILITY.md](docs/PORTABILITY.md)（仅评估，尚未移植）。

## 截图

| 今天 | 趋势 |
| --- | --- |
| <img src="docs/screenshots/01-today.png" alt="今天" width="260"> | <img src="docs/screenshots/02-trend.png" alt="趋势" width="260"> |
| <img src="docs/screenshots/03-history.png" alt="记录" width="260"> | <img src="docs/screenshots/04-profile.png" alt="我的" width="260"> |

### 体脂率算法 v2

趋势页已移除旧四线卡，只显示「体脂率估算」卡：连续曲线（优先实际估算，缺失输入日期用与其他曲线相同的插值补点）、实测体脂参考点与 v2 估算点、当前估算的总体可信度、校准参考数。顶部「身体指标」的体脂卡和首页「身体数据」的体脂率优先采用 v2 估算；没有可用估算时回退到已记录的手动体脂。可见的「新版」「异步时序 v2」「推算」、输入来源 pills、legend 和卡片下方小字均已移除。

<img src="docs/screenshots/18-bodyfat-v2.png" alt="体脂率估算卡：连续曲线、可信度与校准参考数；旧版及小字标签已移除" width="300">

| 记录面板 | Android 实机（API 37 模拟器） |
| --- | --- |
| <img src="docs/screenshots/05-record-sheet.png" alt="记录面板" width="260"> | <img src="docs/screenshots/android-trend.png" alt="Android 趋势页" width="260"> |

配色主题可以直接在「我的」里切换（`04-profile.png` 中间的主题选择器），下面是切换到 **海盐蓝** 后的今天页和 Android 个人页：

| 海盐蓝 · 今天 | 海盐蓝 · 我的（Android 实机） |
| --- | --- |
| <img src="docs/screenshots/06-today-sea.png" alt="海盐蓝主题的今天页" width="260"> | <img src="docs/screenshots/android-theme-sea.png" alt="Android 上海盐蓝主题的个人页" width="260"> |

### 首次启动（空白手账）

| 浏览器 | Android 实机 |
| --- | --- |
| <img src="docs/screenshots/clean-first-run.png" alt="空白版首次启动：先设置身高与目标" width="260"> | <img src="docs/screenshots/android-clean-first-run.png" alt="Android 空白版首次设置" width="260"> |

### 中英双语

在「我的 → 语言 / Language」里点选「English」即可切换，立即生效；界面、日期 / 星期 / 月份、主题名、校验与提示全部同步切换，语言选择会随本地数据保存并写入备份。下面是语言设置、英文个人页与英文今天页：

| 语言设置（中文） | English · Profile | English · Today |
| --- | --- | --- |
| <img src="docs/screenshots/07-profile-language.png" alt="我的页面里的中文 / English 语言设置" width="260"> | <img src="docs/screenshots/08-profile-english.png" alt="英文个人页" width="260"> | <img src="docs/screenshots/09-today-english.png" alt="英文今天页" width="260"> |

「我的」页尾的源代码标注：

<img src="docs/screenshots/10-profile-source.png" alt="我的页面尾部标注 GitHub 源代码仓库地址" width="260">

### 可选时间、日期选择器与文字动效

记录面板用自定义的**年 / 月下拉 + 月内日期网格**替换原生日期框；不知道具体时间时点「不知道具体时间」，只保存日期，不保存假的 HH:mm 或时段，之后编辑时仍可补填。今天、趋势、记录、我的四页标题与关键文字有错落的模糊上浮 / 擦入入场动效，并严格尊重 `prefers-reduced-motion`。

| 日期入口 | 日期选择器（年 / 月 / 日） |
| --- | --- |
| <img src="docs/screenshots/11-date-picker.png" alt="记录面板中的日期入口与可选称重时间" width="260"> | <img src="docs/screenshots/12-date-picker-open.png" alt="记录面板中的年月下拉与日期网格选择器" width="260"> |

| 不知道具体时间 | 无时间记录的首页 |
| --- | --- |
| <img src="docs/screenshots/13-time-unknown.png" alt="不知道具体时间开关与时间未记提示" width="260"> | <img src="docs/screenshots/14-today-unknown-time.png" alt="首页显示今天已记录 · 时间未记" width="260"> |

更多 Android 实机截图：[今天](docs/screenshots/android-today.png) · [记录面板](docs/screenshots/android-record-sheet.png) · [日历](docs/screenshots/android-history.png) · [我的](docs/screenshots/android-profile.png)。

## 立即体验

### 官方安装包

> **安装包不入库**：仓库只包含源码、脚本与截图。官方安装包只通过 [GitHub Releases](https://github.com/TsingYiTechnology/KiloDiary/releases) 下载，仓库不跟踪 `dist/`。

| 官方构建 | 本地构建产物 | 首次启动 | SHA-256（v1.1.0） |
| --- | --- | --- | --- |
| **KiloDiary.apk**（唯一对外发布的版本） | `dist/KiloDiary.apk`（103,814 字节） | **0 条记录**，空白手账；先设置自己的身高与目标 | `7187401D87242D46864DAAB4F83D61FF80466B3EC97E09FC0BD2F32CBA9C7854` |

也可以在本地按下文「从源码构建」生成同一个官方 APK。

```powershell
# 已连接 Android 手机（开启 USB 调试）或模拟器时
adb install -r .\dist\KiloDiary.apk
adb shell am start -n com.kilodiary.app/.MainActivity
```

**KiloDiary.apk** 是唯一对外发布的版本：首次启动为空白手账，不预填任何体重或示例记录，也没有「恢复演示数据」入口。先填写真实的身高与目标体重（完成前「记录」入口会引导回设置），完成后才开放记体重；所有数字只来自你实际保存的数据。

> **发布策略**：Release 只发布 clean 空白手账版 `KiloDiary.apk`；不发布带示例数据的 Demo 演示版，以后也不会发布。`scripts/build.ps1 -Variant demo` 仅保留给本机端到端测试的开发样例夹具，不进入 Release。

> **版本说明**：当前线上正式版为 `1.1.0`（versionCode `3`）。本轮功能分支已按所有者确认设定为 `1.2.0`（versionCode `4`），**尚未发布**；versionCode 高于 1.1.0，发布后可直接覆盖安装并保留本地数据。若设备装过 versionCode 更高的测试构建，请先导出备份，必要时卸载后重装再恢复。

| 项目 | 值 |
| --- | --- |
| 包名 | `com.kilodiary.app` |
| 版本 | 已发布：`1.1.0`（versionCode 3） · 未发布功能分支：`1.2.0`（versionCode 4） |
| minSdk / targetSdk / compileSdk | 26 / 34 / 36 |
| 签名 | Android 标准 debug keystore（v2 + v3 校验通过） |
| 权限 | 不申请任何 Android 权限（清单中无 `uses-permission`，无 `INTERNET`） |
| APK SHA-256 | `7187401D87242D46864DAAB4F83D61FF80466B3EC97E09FC0BD2F32CBA9C7854`（本机构建产物，即 v1.1.0 Release 的 `KiloDiary.apk`） |

> 该 APK 使用 Android 调试签名，适合个人 sideload 体验，不要直接用于应用商店发布。

## 怎么做的

```text
KiloDiary/
├─ app/src/main/
│  ├─ AndroidManifest.xml
│  ├─ java/com/kilodiary/app/MainActivity.java   # 原生 WebView 壳与少量 Android 集成
│  ├─ res/                                       # 自适应图标、主题、启动页颜色
│  └─ assets/www/
│     ├─ index.html
│     ├─ styles.css                              # 全部界面样式
│     └─ js/                                     # build(变体标记) / i18n(英文词典) / bodyfat-engine(体脂v2纯算法) / core / today / trend / history / record / profile / init
├─ scripts/
│  ├─ build.ps1                                  # 无 Gradle 依赖的离线 APK 构建（默认 clean 官方版）
│  ├─ variants/clean-build.js                    # 官方 clean 构建标记，默认临时替换 build.js
│  ├─ serve.mjs                                  # 浏览器预览静态服务
│  ├─ e2e.mjs · clean-e2e.mjs · i18n-e2e.mjs     # 浏览器端到端验收（开发样例 / clean / 双语）
│  ├─ feature-e2e.mjs                            # 本轮新功能验收（紧凑存储 / 可选时间 / 日期选择 / 文字动效）
│  ├─ precision-e2e.mjs                          # 体重 2 位显示 / 4 位存储与计算精度验收
│  ├─ metrics-e2e.mjs                            # 多指标录入 / 动态补点 / 合并体脂四线验收
│  ├─ feedback-e2e.mjs                           # v1.1 反馈：平级录入 / 动画门控 / 主题 / 资料入口 / 范围点选 / 语言接口
│  ├─ bodyfat-engine-test.mjs                    # 体脂算法 v2 纯测试：公式 / 账本 / 异步时序 / 校准 / 泄漏 / 回测
│  ├─ bodyfat-integration-e2e.mjs                # 新算法浏览器集成：迁移 / 修订 / 同日再测 / 新版卡 / 备份
│  └─ android-e2e.mjs · android-clean-e2e.mjs    # Android WebView / 原生集成验收（开发样例 / clean）
├─ docs/PORTABILITY.md                           # 跨平台移植性评估（仅评估，未移植）
├─ docs/LANGUAGE_PACKS.md                        # 界面语言注册接口与语言包约定
├─ docs/BODY_FAT_ALGORITHM.md                    # 体脂算法 v2 设计、参数、数据层、API 与科学局限
├─ docs/screenshots/                             # 浏览器与 Android 模拟器截图
└─ dist/                                        # 本地构建输出，不入库（.gitignore 忽略）
   └─ KiloDiary.apk                              # 官方 clean 空白手账（默认构建，唯一发布物）
```

**Android 壳**负责：通过 `https://appassets.androidplatform.net/` 拦截请求并离线提供打包资源；根据网页当前主题同步状态栏 / 导航栏颜色和深色图标；处理硬件返回键（先关弹层 → 回首页 → 退出）；把备份通过 MediaStore 写入系统「下载/KiloDiary」（遇到同名文件时读取并返回实际保存的文件名）；接入系统文件选择器导入 JSON；保持 WebView 本地存储持久化；把「我的」页尾的 GitHub 源代码链接交给系统浏览器打开（应用本身仍不申请联网权限）。

**界面层**是零框架的原生 HTML / CSS / JavaScript，无网络字体、无 CDN、无图片外部链接。数字使用系统 `Bahnschrift / Roboto Condensed` 字体栈，中文使用 `Microsoft YaHei / Noto Sans SC` 系统栈。图表用 SVG 按真实记录日期映射横轴，每条记录一个数据点，支持触摸 / 鼠标 / 键盘交互。中英双语由一个 `i18n.js` 英文词典和 `K.t()` 查词组成：界面中文是默认回退与原文键，数据字段（标签、时段等）仍保存固定值以保证筛选、导入和旧备份兼容；切换语言时会重绘界面并翻译 `.tabbar` 与底部面板的静态 DOM，日期 / 星期 / 月份由本地化格式器生成。

选择 WebView 而不是 Compose 的原因：在没有 Maven 网络的机器上也能用 Android SDK 自带工具完成构建，APK 只有约 89 KB，并且同一套界面可直接在桌面浏览器中回归与截图。

## 跨平台移植性评估（仅评估，未移植）

完整报告见 **[docs/PORTABILITY.md](docs/PORTABILITY.md)**。界面、数据模型、双语、可选时间、日期选择器与文字动效都在无框架的 Web 层，约 85–95% 可复用；Android 壳只负责 WebView、文件导出/导入、系统栏与返回键。建议路线：**PWA → Capacitor（iOS）→ 可选 Tauri（桌面）**；不建议用 Flutter / React Native 重写。报告包含方案对比、粗略工作量、存储 / 原生时间控件 / 浏览器返回键等风险和未来验收门槛。

## 从源码构建

环境：Windows + PowerShell、JDK 17 或更新版本（Android Studio 自带的 JBR 亦可）、Android SDK（`build-tools;36.0.0`、`platforms;android-36`）。**不需要 Gradle、不需要联网下载依赖**。

```powershell
# 官方版（默认 clean，空白手账）→ dist\KiloDiary.apk
powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1

构建输出写入 `dist/`（已被 `.gitignore` 忽略，不要提交）。脚本会自动寻找 `ANDROID_HOME` / `ANDROID_SDK_ROOT` / 默认 SDK 目录，以及 `JAVA_HOME` / Android Studio JBR。流程是 `aapt2 compile → aapt2 link → javac → d8 → zipalign → apksigner`。资源通过 `jar` 追加，以保证 ZIP 内使用 `/` 分隔的 Android AssetManager 兼容路径。默认构建 `clean`：在临时 staging 中只把 `assets/www/js/build.js` 换成 clean 标记（不改动源码树里的开发夹具），输出 `dist/KiloDiary.apk` 并隐藏示例数据恢复入口。`-Variant demo` 仅用于本机 E2E 的开发样例夹具，**不对外发布、也不上传到 Release**；两种构建运行同一套签名与校验步骤。

签名默认复用 `%USERPROFILE%\.android\debug.keystore`（不存在时会自动生成）。更换机器重新构建后若要覆盖安装，请先卸载旧版本。

## 浏览器预览

```powershell
node scripts/serve.mjs 8765
# 打开 http://127.0.0.1:8765/
```

浏览器预览与 APK 使用同一套 `assets/www` 资源；浏览器里的「导出备份」走 `<a download>`，在 APK 中则自动改用原生 MediaStore 写入下载目录。

## 验收记录

以下测试针对当前交付代码执行。旧七组浏览器回归在本轮再次更新后全部通过（metrics 47 项，现为 641 项）；本轮另有 137 项纯算法测试和 42 项浏览器集成测试，共 **820 项**。

| 验收 | 命令 | 结果 |
| --- | --- | --- |
| 浏览器 E2E · 开发样例基线 | `node scripts/e2e.mjs`（Edge headless CDP :9222） | **251 项通过**，无未捕获异常 / 控制台错误 |
| 浏览器 E2E · clean | `node scripts/clean-e2e.mjs`（同一 CDP 端口，注入 clean 标记） | **41 项通过**，无未捕获异常 / 控制台错误 |
| 浏览器 E2E · 双语 | `node scripts/i18n-e2e.mjs`（Edge headless CDP :9222） | **108 项通过**，英文页面无中文 UI 残留，无未捕获异常 / 控制台错误 |
| 浏览器 E2E · 新功能 | `node scripts/feature-e2e.mjs`（Edge headless CDP :9222） | **97 项通过**，覆盖紧凑存储、旧态迁移、四页文字动效、日期选择器、未知时间与英文表单 |
| 浏览器 E2E · 精度 | `node scripts/precision-e2e.mjs`（Edge headless CDP :9222） | **33 项通过**，覆盖体重两位显示、四位录入/存储/计算与备份 round-trip |
| 浏览器 E2E · 多指标 | `node scripts/metrics-e2e.mjs`（Edge headless CDP :9222） | **47 项通过**，覆盖无体重记录、五项平级录入、动态补点、旧体脂卡移除；新增验证：37 个历史体重日+单个腰围/身高输入能形成带内插补全的连续 v2 曲线，且顶部体脂摘要改为 v2 估算 |
| 浏览器 E2E · v1.1 反馈修正 | `node scripts/feedback-e2e.mjs`（Edge headless CDP :9222） | **64 项通过**，覆盖同级录入、免重播动画、5 个新预设+自定义配色、出生资料入口、范围禁点、尖点防过冲、语言注册接口 |
| 体脂算法 v2 · 纯算法 | `node scripts/bodyfat-engine-test.mjs`（Node 离线） | **137 项通过**，覆盖公式/年龄边界、不可变账本、异步多频、高频权重、PCHIP、参考点约束、防泄漏、滚动回测、采样/校准可信度门槛与提升提示 |
| 浏览器 E2E · 体脂 v2 集成 | `node scripts/bodyfat-integration-e2e.mjs`（Edge headless CDP :9222） | **42 项通过**，覆盖旧账本迁移、编辑修订、同日再测 UI、v2 曲线/实测参考点、可信度从低到高的证据链、旧卡与小字/legend/pills/新版异步时序推算标签的移除、顶部与首页摘要采用估算、持久化、备份、英文卡、状态令牌隔离，以及同日追加后主记录再编辑/删除/撤销不丢失额外测量 |
| Android E2E · 开发样例基线 | `node scripts/android-e2e.mjs`（模拟器 WebView CDP :9333） | **60 项通过**（v1.0.1 时记录；v1.1 未重跑），无未捕获 JS 异常 |
| Android E2E · clean | `node scripts/android-clean-e2e.mjs`（自动安装 clean APK） | **30 项通过**（v1.0.1 时记录；v1.1 未重跑），无未捕获 JS 异常 |
| 构建与签名 | `build.ps1`（默认 clean）与 `-Variant demo`（仅本地验收） | **v1.1.0 发布时记录**：两者退出码 0；`apksigner verify` v2 / v3 通过 |
| 静态检查 | `aapt2 dump badging / permissions` | 官方 APK 与开发样例夹具 APK 均无任何权限；包名、版本、SDK 与启动 Activity 正确 |

本轮体脂算法升级后另执行 clean 构建验证：通过，按所有者确认的 versionName **1.2.0 / versionCode 4** 生成本地预览 APK 124,370 字节，SHA-256 `4E1B7F9D11207CAE9D46D44CB8DFDC128BC08FACC933BCBB223AE2D98D854388`，apksigner v2 / v3 通过；aapt2 核对 package versionCode=4、versionName=1.2.0。预览仅在工作区 `.work/`，未作为 Release 资产、未打 tag/发布。构建后 `dist/KiloDiary.apk` 已恢复为已发布的 v1.1.0 官方 APK（SHA-256 `718740…`），避免本地构建与线上安装包混淆。

开发样例基线 E2E 覆盖：空白存储时初始化 37 条示例数据；配色主题切换、生效与刷新后持久化；移除顶栏设置按钮；体脂率越界校验与保存、编辑保留；精确时间输入与小时归类（如 21:07 → 睡前、07:35 → 晨起）；体重新增 / 编辑 / 微调 / 删除 / 撤销；图表范围切换与键盘选择；日历翻月与空日期补记；目标与身高修改后 BMI 重算；schema 2 导出下载、schema 1 兼容、非法导入拒绝与主题导入；恢复样例数据、清空后的空状态；360px 宽度无横向溢出。

双语 E2E 覆盖：默认中文；在「我的」里点 English 后 `state.language`、`html lang`、标题、四个底部标签与整个 Profile 即时切换；Today / Trend / History 页面、记录面板、编辑面板、个人设置面板与删除 / 恢复样例数据 / 清空确认弹窗的文本与 `aria-label` / `placeholder` 扫描不到中文 UI 残留（仅语言选项的「中文」原生名称保留）；时段、主题名与说明、日期 / 星期 / 月份和图表提示条本地化；体重与体脂率校验、必填 / 可填文案、标签 `data-tag` 保持中文数据值而显示英文；保存记录后 toast 与按钮文案为英文；语言写入备份与 schema 校验、非法语言拒绝；360px 宽度四个英文页面无横向溢出；刷新后 English 与数据保留；切回中文后静态与动态文案全部恢复；同时断言「我的」页尾的源代码标签与 GitHub 仓库地址（含本地化 `aria-label`）在中文与 English 下均存在。

多指标 E2E 覆盖：体重留空后仍可保存身高 170.5 cm、腰围 80.5 cm、手动 BMI 24.1 与体脂率 28.2% 的单日记录；五项字段同宽同级、新记录不预填体重，历史/日历无 NaN；身高、BMI、腰围与体脂率曲线在缺测日期生成动态估算点；手动 BMI 是 BMI 曲线固定点并用进 BMI 换算法；手动体脂率是独立输入线，三估算线保持不同，在出生日期 1995-06-15 / 男 / 体重 65.0 kg / 身高 170.5 cm / 腰围 80.5 cm / 手动 BMI 24.1 下分别算出 19.9% / 33.6% / 14.6%，清除手动体脂后输入曲线当天也使用估算值。清除手动 BMI 后回算为 22.4；重载/备份/校验保留新字段。新 `feedback-e2e` 另覆盖：重复点当前页签不重建 DOM、改配色不重播动画、5 个新主题预设与自定义三色主题（重载/备份 round-trip）、设置页出生资料卡直达并聚焦、90/365/all 禁用点选而 7/30 恢复、平滑路径无控制点过冲、注册 eo 语言后的界面字典/日期回退/存储校验。

本轮新增体脂算法 v2 覆盖：137 项纯 Node 测试验证年龄 12/15/17/17.5/18 分段、成人男女与年龄修正、女性成人缺体重拒绝、17–18 连续 λ；同日 3 条的日代表中位数与离群标记、不同指标不同日期独立对齐、指标级过期与推算、衰减趋势上限；全局加权中位数校准启用条件（≥3 日期、≥75% 方向、归一化 MAD≤3、±5 截幅）、同日多条只计一个日期权重、局部残差基于校准后重算、PCHIP 不过冲、边界指数衰减；目标实测参考原值保留与冲突>10 警告，目标参考不参与自身校准；移除未来数据后 estimate 输出逐字节一致，滚动回测按时间顺序；空样本不伪造准确度。可信度按当前公式除身高外必需指标的采样密度、输入完整度、时效、质量、公式适用性与校准质量共同约束：单日完整实测不再标中等，无校准封顶中等，近期高频且多个一致参考点达成全局+局部校准时才高；improvement_hints 给出可操作提升项。浏览器集成 42 项验证旧记录迁移到独立账本、记录表单新增/编辑写原始与 correction 事件、旧值仍在账本、点「再测一次」为同日追加并取中位数、主记录再编辑只改主测量不动同日额外测量、删除只追加 retraction 且撤销恢复四个 active 测量、15 个日期的 v2 真实曲线及 4 个实测参考点；37 个历史体重日加单个腰围/身高输入会形成带插值补全的连续 v2 曲线（21 点 1 线），顶部体脂卡与首页身体数据均显示同值估算并标出来源；新版/异步时序/推算标签、输入 pills 与 legend 全部不再显示、校准时可信度从 moderate 提升到 high、旧四线卡与小字不再存在、v2 卡显示来源/可信度、刷新保留、备份包含/校验 ledger、英文卡无中文、状态令牌隔离与零异常。

精度 E2E 覆盖：`formatWeight` 始终两位小数（62.1→62.10、62.1234→62.12），`round4` / 状态规约四位小数（62.12345→62.1235）；体重与目标字段支持 `step=0.0001` 并以可编辑四位格式回填。界面录入 62.1234 后 compact localStorage 存 62.1234，首页、记录、日历、趋势提示均显示 62.12；差值 −0.2766 显示 −0.28；重载后保留四位，±0.1 步进得 62.0234，目标 58.9876 与备份导出/校验均保留四位，体脂率保持一位。

本轮新功能 E2E 覆盖：**存储压缩与迁移**（37 条开发样例的 localStorage 从 4,689 字符 / 4,937 UTF-8 字节降到 1,749 字符 / 1,809 字节；`v:2` 短键数组、标签位掩码、无时间记录空串；旧完整 JSON 自动迁移，旧无 time 字段仍按 slot 回退而显式 null 保留未知）；**日期选择器**（年 / 月下拉 12 个月、月内日期网格、未来日期禁用、选中态、上/下月、回到今天、Escape 只关选择器、焦点回到日期触发器）；**可选时间**（未知开关、空 input、无伪造时段、保存 `time:null` / `slot:null`、刷新后保留、编辑恢复与不保存关闭仍为空、Trend 提示和备份 round-trip、英文界面无残留）；**文字动效**（四页 intro 标题/overline/lede 与数字的动画名及 `getAnimations()`，`prefers-reduced-motion` 下完全停用）。

Android 开发样例基线 E2E 在 **Android 17（API 37）x86_64 模拟器 / WebView 145 / 1080×2400 @ 420 dpi（约 411×866 CSS px）** 上覆盖：真实 WebView 中渲染 37 条示例数据、四个页面的内容、四套配色入口与海盐蓝主题切换（图表线条随主题换色）、保存带体脂率 26.4% 与 07:35 精确时间的记录、**硬件返回键**关闭弹层、原生 MediaStore 导出（打印实际保存的文件名，同名冲突 ` (n).json` 时也读取返回路径并校验 schema 2 中的体重、体脂率、BMI 与时间）、**系统文件选择器打开与返回**、强制停止并重启后记录 / 时间 / 体脂率 / 配色仍保留、无未捕获 JS 异常。Android 实机截图由 `adb exec-out screencap -p` 采集。

官方 clean 浏览器 E2E 覆盖：首次启动为 0 条记录、不显示默认目标、自动弹出「先设置你的起点」、设置输入空白且校验空值与身高范围、取消设置后记录按钮仍会回到设置、保存真实身高/目标后不产生假记录、首条记录不预填体重、保存体脂率 22.5% 与 07:40 并计算 BMI 23.7、没有恢复演示数据的入口、备份包含真实字段、刷新后保留，以及把未改动的 37 条开发样例状态放进存储后，clean 会将其丢弃并回到首次设置。

Android clean E2E：在已有开发样例数据的模拟器上直接覆盖安装官方 KiloDiary.apk，确认进入 0 条记录的首次设置；检查未设置时记录入口会转回设置、设置 60.5 kg / 168 cm 后首条记录不预填体重、保存 68.4 kg + 体脂率 24.6% + 08:15 并计算 BMI 24.2、没有恢复样例数据入口、进程重启后设置与记录保留、无未捕获 JS 异常。

复现浏览器 E2E 需要先启动预览服务和一个带 CDP 的 Chromium/Edge。例如（另开一个进程）：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --remote-debugging-port=9222 --remote-allow-origins=* --user-data-dir=.work\edge-profile about:blank
node scripts\e2e.mjs         # 开发样例基线，251 项
node scripts\clean-e2e.mjs   # clean，41 项（通过 CDP 注入 clean 标记，结束后移除）
node scripts\i18n-e2e.mjs     # 中英双语，108 项（使用同一预览服务与 Edge CDP）
node scripts\feature-e2e.mjs  # 本轮新功能，97 项（使用同一预览服务与 Edge CDP）
node scripts\precision-e2e.mjs # 体重精度，33 项（使用同一预览服务与 Edge CDP）
node scripts\metrics-e2e.mjs  # 多指标与体脂 v2 曲线，47 项
node scripts\feedback-e2e.mjs # v1.1 反馈修正，64 项
node scripts\bodyfat-engine-test.mjs # 体脂 v2 纯算法，137 项（无需浏览器）
node scripts\bodyfat-integration-e2e.mjs # 体脂 v2 浏览器集成，42 项
```

复现 Android E2E：启动模拟器或连接手机，确保 `adb devices` 能看到设备后执行 `node scripts\android-e2e.mjs`（开发样例基线，需先用 `scripts\build.ps1 -Variant demo` 生成并安装本地夹具；该夹具不发布）或 `node scripts\android-clean-e2e.mjs`（clean，脚本会自行覆盖安装官方 `dist/KiloDiary.apk`）。两者都会自动设置 `adb forward tcp:9333` 并驱动 WebView 调试接口。

> 备注：在 GPU 由 SwiftShader 软件渲染的无窗口模拟器上，进程冷启动后 WebView 首帧完全绘出约需 4–5 秒；这是模拟器渲染耗时，真机通常更快。E2E 会等内容出现后再断言。

## 数据与边界

- 记录和目标数据保存在 WebView 的 `localStorage`（键名 `kilodiary.state.v1`）。不需要账号，不上传云端。
- **紧凑本地存储（v2）**：状态编码为短键对象 `{ v:2, r:[记录数组…], p:[目标,身高], t:主题, s:示例标记, d:设置完成, l:语言 }`；每条记录为 `[id, date, weight, bodyFat(0 表示空), time(空串=未知), tags位掩码, note?]`。37 条开发样例的 state 从 4,689 字符 / 4,937 UTF-8 字节降到 1,749 字符 / 1,809 字节（约 -63%）；旧版整段 state JSON 在首次读取时自动迁移，备份仍使用可读的 schema 2 对象数组，不要求外部工具理解内部存储格式。
- **Android 设置里的存储占用**：系统「应用信息」显示的 MB 级数据包含 WebView 运行时、代码缓存和本地存储 LevelDB 等（并非单条记录的 JSON）。模拟器 `pm clear` 后首次启动实测 App size 168 kB、User data 422 kB、Cache 328 kB、Total 0.92 MB；清数据前的大量 E2E 操作曾累积到 4.73 MB user data。KiloDiary 本身只保留一个 localStorage 键并把记录 JSON 压缩到约 1.8 KB。
- 每条记录保存：`id`、`date`、`weight`（kg）、`time`（`HH:mm` 24 小时制，可为 `null`）、由时间自动推导的 `slot`（晨起 / 日间 / 睡前，可为 `null`）、`bodyFat`（%，可为 `null`）、`tags` 与 `note`。不知道具体时间时 `time` 与 `slot` 都为 `null`，界面显示「时间未记」，不会伪造时刻或时段。身高、目标体重在 `profile` 中，BMI 始终按 `体重 ÷ 身高(m)²` 实时计算。
- 导出格式为 `{ app: "KiloDiary", schema: 2, exportedAt, profile: { goal, height }, appearance: { themeId }, language: "zh" | "en", records: [{ id, date, weight, time, slot, bodyFat, bmi, tags, note }] }`；每行的 `bmi` 是按导出时身高计算的派生值。导入会校验标记、版本、日期、体重、体脂率 3–75%、时间、标签与重复日期，最多 2000 条，并先二次确认后整体应用。`language` 为可选字段，只接受 `zh` / `en`；旧备份没有该字段时保留当前界面语言。
- 兼容旧版 **schema 1** 备份：没有体脂率的记录导入为 `null`（界面显示 —，不会伪造数值）；**缺少 `time` 字段**的旧记录按原时段回退到 07:30 / 13:30 / 21:30 并重新归类；而显式的 `time:null` / `slot:null` 是新的「不知道具体时间」，读取与导入时都保留未知；旧备份不会改动当前配色与界面语言。
- 每天仅保留一条记录；日期冲突时给出明确提示，不会静默覆盖已有日期。有精确时间时按 24 小时 `HH:mm` 保存并自动归类；也可点「不知道具体时间」只保存日期（`time:null, slot:null`），之后仍可编辑补填。日期可选范围从 1900 年到今天，未来日期不可选。
- BMI 按中国成人常用切点展示（`<18.5`、`18.5–23.9`、`24–27.9`、`≥28`），仅为一般性参考，不构成医疗建议。体脂率只是你手动记录的数值（3–75%），本应用不做性别 / 年龄参考区间或健康判断。
- **官方 KiloDiary.apk**（clean 空白手账）是唯一对外发布的构建：首次启动时没有体重记录，也没有「恢复演示数据」入口；设置前页面显示「尚未设置目标」/「—」，点击记录会先进入身高与目标设置，完成后才开放记体重。身高、目标 BMI 与进度只会基于你填写并保存的真实资料计算。
- 官方 clean 构建若读到旧开发夹具留下的未改动示例状态（`sample=true`），会丢弃示例并回到空白首次设置；手动记过或导入的数据视为本地数据保留。带示例数据的开发夹具只用于本机 E2E，不发布，也不会再随 Release 分发。
- 当前是单用户、公斤（kg）单位的体验构建：没有单位切换、云同步、账号、 Widget、健康平台接入或图表数据导出功能。界面支持中文与 English；用户手写的备注按原样保存与显示，不会自动翻译。
- Android 壳调用了 `setWebContentsDebuggingEnabled(true)` 以便验收 WebView；正式发布前应仅在 `debuggable` 构建中启用。
- 导入 / 导出与本地保存均不加密；敏感数据请自行妥善保管备份文件。
