# KiloDiary · 体重手账

一款把体重记录、趋势和目标装进手账里的 Android Demo。**离线、本地优先、无需账号、零第三方依赖**。

<img src="docs/screenshots/android-today.png" alt="KiloDiary 在 Android 模拟器中的首页" width="360">

> 设计关键词：奶油纸感、森林绿、青柠黄、大号数字、轻手账感。它不催促你，只帮你把变化看清楚。

## 功能亮点

- **今天**：当前体重、较上次变化、目标进度条，以及 30 天变化与 BMI 速览。所有数字都来自真实保存的记录。
- **记录体重**：底部面板输入体重，±0.1 kg 微调；支持日期、称重时段、标签、备注；可编辑、删除并撤销。每天保留一条记录，重复日期会给出明确提示。
- **趋势**：7 天 / 30 天 / 90 天 / 全部四种范围；折线图支持鼠标悬停、触摸滑动以及键盘 ← → 逐条查看；自动生成 30 天节奏洞察、时段统计与 BMI 标尺。
- **记录日历**：按月回看，有记录的日期直接显示体重；点空白日期即可补记，点上月 / 下月切换；附带本月记录数、变化和平均值。
- **我的**：调整目标体重和身高，实时预览目标 BMI；导出 / 导入 JSON 备份；恢复演示数据或清空全部记录。
- **细节**：本地持久化、空状态引导、底部面板焦点管理、Escape / 返回键分层关闭、`prefers-reduced-motion` 支持、360px 小屏适配。

## 截图

| 今天 | 趋势 |
| --- | --- |
| <img src="docs/screenshots/01-today.png" alt="今天" width="260"> | <img src="docs/screenshots/02-trend.png" alt="趋势" width="260"> |
| <img src="docs/screenshots/03-history.png" alt="记录" width="260"> | <img src="docs/screenshots/04-profile.png" alt="我的" width="260"> |

| 记录面板 | Android 实机（API 37 模拟器） |
| --- | --- |
| <img src="docs/screenshots/05-record-sheet.png" alt="记录面板" width="260"> | <img src="docs/screenshots/android-trend.png" alt="Android 趋势页" width="260"> |

更多 Android 实机截图：[今天](docs/screenshots/android-today.png) · [记录面板](docs/screenshots/android-record-sheet.png) · [日历](docs/screenshots/android-history.png) · [我的](docs/screenshots/android-profile.png)。

## 立即体验

安装包：[`dist/KiloDiary-demo.apk`](dist/KiloDiary-demo.apk)（62,717 字节，约 61 KB）

```powershell
# 已连接 Android 手机（开启 USB 调试）或模拟器时
adb install -r .\dist\KiloDiary-demo.apk
adb shell am start -n com.kilodiary.app/.MainActivity
```

也可以把 APK 发到手机上直接安装。首次启动会带 **37 条示例称重记录**（最近 60 天）、默认目标 `58.0 kg` 与身高 `165 cm`，方便直接体验图表和洞察。点「我的 → 恢复演示数据」可随时回到这个初始状态。

| 项目 | 值 |
| --- | --- |
| 包名 | `com.kilodiary.app` |
| 版本 | `1.0.0`（versionCode 1） |
| minSdk / targetSdk / compileSdk | 26 / 34 / 36 |
| 签名 | Android 标准 debug keystore（v2 + v3 校验通过） |
| 权限 | 不申请任何 Android 权限（清单中无 `uses-permission`，无 `INTERNET`） |
| APK SHA-256 | `BB138AA0306B8C96C36D20164AF3580F17059EB1E6B15B7750054A63DA0E2D41` |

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

**Android 壳**负责：通过 `https://appassets.androidplatform.net/` 拦截请求并离线提供打包资源；设置奶油色状态栏 / 导航栏和浅色图标；处理硬件返回键（先关弹层 → 回首页 → 退出）；把备份通过 MediaStore 写入系统「下载/KiloDiary」；接入系统文件选择器导入 JSON；保持 WebView 本地存储持久化。

**界面层**是零框架的原生 HTML / CSS / JavaScript，无网络字体、无 CDN、无图片外部链接。数字使用系统 `Bahnschrift / Roboto Condensed` 字体栈，中文使用 `Microsoft YaHei / Noto Sans SC` 系统栈。图表用 SVG 按真实记录日期映射横轴，每条记录一个数据点，支持触摸 / 鼠标 / 键盘交互。

选择 WebView 而不是 Compose 的原因：在没有 Maven 网络的机器上也能用 Android SDK 自带工具完成构建，APK 只有约 61 KB，并且同一套界面可直接在桌面浏览器中回归与截图。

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
| 浏览器端到端 | `node scripts/e2e.mjs`（Edge headless CDP :9222） | **169 项通过**，无未捕获异常 / 控制台错误 |
| Android 端到端 | `node scripts/android-e2e.mjs`（模拟器 WebView CDP :9333） | **33 项通过**，无未捕获 JS 异常 |
| 构建与签名 | `powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1` | 退出码 0；`apksigner verify` v2 / v3 通过 |
| 静态检查 | `aapt2 dump badging / permissions` | 无任何权限；包名、标签、SDK 版本、启动 Activity 正确 |

浏览器 E2E 覆盖：空白存储时初始化 37 条示例数据、体重新增 / 越界校验 / 编辑 / 微调 / 删除 / 撤销、顶部返回约定、图表范围切换与键盘选择、历史日历翻月、空日期补记、目标与身高修改、导出下载、导入确认与非法导入拒绝、恢复演示、清空后的三个空状态、360px 宽度无横向溢出。

Android E2E 在 **Android 17（API 37）x86_64 模拟器 / WebView 145 / 1080×2400 @ 420 dpi（约 411×866 CSS px）** 上覆盖：真实 WebView 中渲染 37 条示例数据、四个页面的内容、记录面板保存、**硬件返回键**关闭弹层、原生 MediaStore 导出（校验设备中 `Download/KiloDiary/KiloDiary-android-test.json` 内容）、**系统文件选择器打开与返回**、强制停止并重启后数据仍保留、无未捕获 JS 异常。Android 实机截图由 `adb exec-out screencap -p` 采集。

复现浏览器 E2E 需要先启动预览服务和一个带 CDP 的 Chromium/Edge。例如（另开一个进程）：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --remote-debugging-port=9222 --remote-allow-origins=* --user-data-dir=.work\edge-profile about:blank
node scripts\e2e.mjs
```

复现 Android E2E：启动模拟器或连接手机，确保 `adb devices` 能看到设备并已安装 `dist/KiloDiary-demo.apk`，然后执行 `node scripts\android-e2e.mjs`。脚本会自动设置 `adb forward tcp:9333` 并驱动 WebView 调试接口。

> 备注：在 GPU 由 SwiftShader 软件渲染的无窗口模拟器上，进程冷启动后 WebView 首帧完全绘出约需 4–5 秒；这是模拟器渲染耗时，真机通常更快。E2E 会等内容出现后再断言。

## 数据与边界

- 记录和目标数据保存在 WebView 的 `localStorage`（键名 `kilodiary.state.v1`）。不需要账号，不上传云端。
- 导出格式为 `{ app: "KiloDiary", schema: 1, exportedAt, profile, records }`；导入会校验标记、版本、日期与体重范围、标签与重复日期，最多 2000 条，并先二次确认后整体替换。
- 每天仅保留一条记录；日期冲突时给出明确提示，不会静默覆盖已有日期。
- BMI 按中国成人常用切点展示（`<18.5`、`18.5–23.9`、`24–27.9`、`≥28`），仅为一般性参考，不构成医疗建议。
- 当前是单用户、公斤（kg）单位的体验 Demo：没有单位切换、云同步、账号、 Widget、健康平台接入或图表数据导出功能。
- Android 壳调用了 `setWebContentsDebuggingEnabled(true)` 以便验收 WebView；正式发布前应仅在 `debuggable` 构建中启用。
- 导入 / 导出与本地保存均不加密；敏感数据请自行妥善保管备份文件。
