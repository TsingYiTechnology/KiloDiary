# KiloDiary · 体重手账

一款把体重、体脂与趋势装进手账里的 Android Demo。**离线、本地优先、无需账号、零第三方依赖**，并带有四套可随时切换的配色主题。

<img src="docs/screenshots/android-today.png" alt="KiloDiary 在 Android 模拟器中的首页" width="360">

> 设计关键词：奶油纸感、大号数字、轻手账感；可在奶油青柠、海盐蓝、蜜桃乌龙、雾紫四套主题间切换。它不催促你，只帮你把变化看清楚。

## 功能亮点

- **今天**：当前体重、较上次变化、目标进度条，以及一张四项「身体数据」卡：**身高、体重、BMI、体脂率**；下方是 30 天走势预览与最近记录。所有数字都来自真实保存的数据。
- **记录体重**：底部面板输入体重，±0.1 kg 微调；可填 **体脂率（可选，3–75%）** 和 **精确到分钟的称重时间（小时 : 分钟，如 07:35）**，时段会自动归类为晨起 / 日间 / 睡前；支持日期、标签、备注、编辑、删除并撤销。每天保留一条记录，重复日期会给出明确提示。
- **趋势**：7 天 / 30 天 / 90 天 / 全部四种范围；折线图支持鼠标悬停、触摸滑动以及键盘 ← → 逐条查看；自动生成 30 天节奏洞察、时段统计、BMI 标尺，以及最近体脂率与较首次记录的变化。
- **记录日历**：按月回看，有记录的日期直接显示体重，记录列表带上精确称重时间；点空白日期即可补记，点上月 / 下月切换；附带本月记录数、变化和平均值。
- **我的**：在「配色主题」里选择奶油青柠、海盐蓝、蜜桃乌龙或雾紫，立即生效并自动记为默认配色；调整目标体重和身高，实时预览目标 BMI；导出 / 导入 JSON 备份（兼容旧版 schema 1）；恢复演示数据或清空全部记录。页面顶栏只保留品牌，不再有右上角设置按钮。
- **细节**：本地持久化（含配色）、空状态引导、底部面板焦点管理、Escape / 返回键分层关闭、`prefers-reduced-motion` 支持、360px 小屏适配；Android 状态栏与导航栏颜色会随主题同步。

## 截图

| 今天 | 趋势 |
| --- | --- |
| <img src="docs/screenshots/01-today.png" alt="今天" width="260"> | <img src="docs/screenshots/02-trend.png" alt="趋势" width="260"> |
| <img src="docs/screenshots/03-history.png" alt="记录" width="260"> | <img src="docs/screenshots/04-profile.png" alt="我的" width="260"> |

| 记录面板 | Android 实机（API 37 模拟器） |
| --- | --- |
| <img src="docs/screenshots/05-record-sheet.png" alt="记录面板" width="260"> | <img src="docs/screenshots/android-trend.png" alt="Android 趋势页" width="260"> |

配色主题可以直接在「我的」里切换（`04-profile.png` 中间的主题选择器），下面是切换到 **海盐蓝** 后的今天页和 Android 个人页：

| 海盐蓝 · 今天 | 海盐蓝 · 我的（Android 实机） |
| --- | --- |
| <img src="docs/screenshots/06-today-sea.png" alt="海盐蓝主题的今天页" width="260"> | <img src="docs/screenshots/android-theme-sea.png" alt="Android 上海盐蓝主题的个人页" width="260"> |

更多 Android 实机截图：[今天](docs/screenshots/android-today.png) · [记录面板](docs/screenshots/android-record-sheet.png) · [日历](docs/screenshots/android-history.png) · [我的](docs/screenshots/android-profile.png)。

## 立即体验

安装包：[`dist/KiloDiary-demo.apk`](dist/KiloDiary-demo.apk)（70,911 字节，约 69 KB）

```powershell
# 已连接 Android 手机（开启 USB 调试）或模拟器时
adb install -r .\dist\KiloDiary-demo.apk
adb shell am start -n com.kilodiary.app/.MainActivity
```

也可以把 APK 发到手机上直接安装。首次启动会带 **37 条示例称重记录**（最近 60 天）、默认目标 `58.0 kg` 与身高 `165 cm`；示例记录含体脂率（约 29.8% → 26.7%）与精确称重时间，方便直接体验身体数据、图表和洞察。点「我的 → 恢复演示数据」可随时回到这个初始状态。

| 项目 | 值 |
| --- | --- |
| 包名 | `com.kilodiary.app` |
| 版本 | `1.1.0`（versionCode 2） |
| minSdk / targetSdk / compileSdk | 26 / 34 / 36 |
| 签名 | Android 标准 debug keystore（v2 + v3 校验通过） |
| 权限 | 不申请任何 Android 权限（清单中无 `uses-permission`，无 `INTERNET`） |
| APK SHA-256 | `39D636FB1E5E9DAEE4200CF8F55F68D7A3229C730F16E5FEB2A9FDB5048B38AC` |

> 这是体验用 Demo 构建，使用调试签名，不要直接用于应用商店发布。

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
│     └─ js/                                     # core / today / trend / history / record / profile / init
├─ scripts/
│  ├─ build.ps1                                  # 无 Gradle 依赖的离线 APK 构建脚本
│  ├─ serve.mjs                                  # 浏览器预览静态服务
│  ├─ e2e.mjs                                    # 浏览器端到端验收
│  └─ android-e2e.mjs                            # Android WebView / 原生集成验收
├─ docs/screenshots/                             # 浏览器与 Android 模拟器截图
└─ dist/KiloDiary-demo.apk                       # 最终安装包
```

**Android 壳**负责：通过 `https://appassets.androidplatform.net/` 拦截请求并离线提供打包资源；根据网页当前主题同步状态栏 / 导航栏颜色和深色图标；处理硬件返回键（先关弹层 → 回首页 → 退出）；把备份通过 MediaStore 写入系统「下载/KiloDiary」（遇到同名文件时读取并返回实际保存的文件名）；接入系统文件选择器导入 JSON；保持 WebView 本地存储持久化。

**界面层**是零框架的原生 HTML / CSS / JavaScript，无网络字体、无 CDN、无图片外部链接。数字使用系统 `Bahnschrift / Roboto Condensed` 字体栈，中文使用 `Microsoft YaHei / Noto Sans SC` 系统栈。图表用 SVG 按真实记录日期映射横轴，每条记录一个数据点，支持触摸 / 鼠标 / 键盘交互。

选择 WebView 而不是 Compose 的原因：在没有 Maven 网络的机器上也能用 Android SDK 自带工具完成构建，APK 只有约 69 KB，并且同一套界面可直接在桌面浏览器中回归与截图。

## 从源码构建

环境：Windows + PowerShell、JDK 17 或更新版本（Android Studio 自带的 JBR 亦可）、Android SDK（`build-tools;36.0.0`、`platforms;android-36`）。**不需要 Gradle、不需要联网下载依赖**。

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

脚本会自动寻找 `ANDROID_HOME` / `ANDROID_SDK_ROOT` / 默认 SDK 目录，以及 `JAVA_HOME` / Android Studio JBR。流程是 `aapt2 compile → aapt2 link → javac → d8 → zipalign → apksigner`。资源通过 `jar` 追加，以保证 ZIP 内使用 `/` 分隔的 Android AssetManager 兼容路径。输出即 `dist/KiloDiary-demo.apk`。

签名默认复用 `%USERPROFILE%\.android\debug.keystore`（不存在时会自动生成）。更换机器重新构建后若要覆盖安装，请先卸载旧版本。

## 浏览器预览

```powershell
node scripts/serve.mjs 8765
# 打开 http://127.0.0.1:8765/
```

浏览器预览与 APK 使用同一套 `assets/www` 资源；浏览器里的「导出备份」走 `<a download>`，在 APK 中则自动改用原生 MediaStore 写入下载目录。

## 验收记录

以下测试针对最终交付代码与最终 APK 执行：

| 验收 | 命令 | 结果 |
| --- | --- | --- |
| 浏览器端到端 | `node scripts/e2e.mjs`（Edge headless CDP :9222） | **245 项通过**，无未捕获异常 / 控制台错误 |
| Android 端到端 | `node scripts/android-e2e.mjs`（模拟器 WebView CDP :9333） | **60 项通过**，无未捕获 JS 异常 |
| 构建与签名 | `powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1` | 退出码 0；`apksigner verify` v2 / v3 通过 |
| 静态检查 | `aapt2 dump badging / permissions` | 无任何权限；包名、标签、SDK 版本、启动 Activity 正确 |

浏览器 E2E 覆盖：空白存储时初始化 37 条示例数据；四套配色主题切换、生效与刷新后持久化；移除顶栏设置按钮；体脂率越界校验与保存、编辑保留；精确时间输入与小时归类（如 21:07 → 睡前、07:35 → 晨起）；体重新增 / 编辑 / 微调 / 删除 / 撤销；图表范围切换与键盘选择；日历翻月与空日期补记；目标与身高修改后 BMI 重算；schema 2 导出下载、schema 1 兼容、非法导入拒绝与主题导入；恢复演示、清空后的空状态；360px 宽度无横向溢出。

Android E2E 在 **Android 17（API 37）x86_64 模拟器 / WebView 145 / 1080×2400 @ 420 dpi（约 411×866 CSS px）** 上覆盖：真实 WebView 中渲染 37 条示例数据、四个页面的内容、四套配色入口与海盐蓝主题切换（图表线条随主题换色）、保存带体脂率 26.4% 与 07:35 精确时间的记录、**硬件返回键**关闭弹层、原生 MediaStore 导出（打印实际保存的文件名，同名冲突 ` (n).json` 时也读取返回路径并校验 schema 2 中的体重、体脂率、BMI 与时间）、**系统文件选择器打开与返回**、强制停止并重启后记录 / 时间 / 体脂率 / 配色仍保留、无未捕获 JS 异常。Android 实机截图由 `adb exec-out screencap -p` 采集。

复现浏览器 E2E 需要先启动预览服务和一个带 CDP 的 Chromium/Edge。例如（另开一个进程）：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --remote-debugging-port=9222 --remote-allow-origins=* --user-data-dir=.work\edge-profile about:blank
node scripts\e2e.mjs
```

复现 Android E2E：启动模拟器或连接手机，确保 `adb devices` 能看到设备并已安装 `dist/KiloDiary-demo.apk`，然后执行 `node scripts\android-e2e.mjs`。脚本会自动设置 `adb forward tcp:9333` 并驱动 WebView 调试接口。

> 备注：在 GPU 由 SwiftShader 软件渲染的无窗口模拟器上，进程冷启动后 WebView 首帧完全绘出约需 4–5 秒；这是模拟器渲染耗时，真机通常更快。E2E 会等内容出现后再断言。

## 数据与边界

- 记录和目标数据保存在 WebView 的 `localStorage`（键名 `kilodiary.state.v1`）。不需要账号，不上传云端。
- 每条记录保存：`id`、`date`、`weight`（kg）、`time`（`HH:mm`，24 小时制）、由时间自动推导的 `slot`（晨起 / 日间 / 睡前）、`bodyFat`（%，可为 `null`）、`tags` 与 `note`。身高、目标体重在 `profile` 中，BMI 始终按 `体重 ÷ 身高(m)²` 实时计算。
- 导出格式为 `{ app: "KiloDiary", schema: 2, exportedAt, profile: { goal, height }, appearance: { themeId }, records: [{ id, date, weight, time, slot, bodyFat, bmi, tags, note }] }`；每行的 `bmi` 是按导出时身高计算的派生值。导入会校验标记、版本、日期、体重、体脂率 3–75%、时间、标签与重复日期，最多 2000 条，并先二次确认后整体应用。
- 兼容旧版 **schema 1** 备份：没有体脂率的记录导入为 `null`（界面显示 —，不会伪造数值）；没有时间的记录按原时段回退到 07:30 / 13:30 / 21:30，并重新归类；旧备份不会改动当前配色。
- 每天仅保留一条记录；日期冲突时给出明确提示，不会静默覆盖已有日期。称重时间精确到分钟，输入范围以原生时间控件为准。
- BMI 按中国成人常用切点展示（`<18.5`、`18.5–23.9`、`24–27.9`、`≥28`），仅为一般性参考，不构成医疗建议。体脂率只是你手动记录的数值（3–75%），本 Demo 不做性别 / 年龄参考区间或健康判断。
- 当前是单用户、公斤（kg）单位的体验 Demo：没有单位切换、云同步、账号、 Widget、健康平台接入或图表数据导出功能。
- Android 壳调用了 `setWebContentsDebuggingEnabled(true)` 以便验收 WebView；正式发布前应仅在 `debuggable` 构建中启用。
- 导入 / 导出与本地保存均不加密；敏感数据请自行妥善保管备份文件。
