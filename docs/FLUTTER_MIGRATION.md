# KiloDiary Flutter 迁移筹备方案

> 状态：筹备中，尚未开始产品界面迁移。
>
> 基线：`main` `f2966b9`（KiloDiary **v1.0.1**，2026-12-27）。
>
> 工作分支：`flutter-migration`，独立 worktree（`.agents/worktrees/flutter-migration`）。
>
> 本轮不替换现有 Android 应用，不改 `main`，不发布。

## 1. 决策与范围

2026-12-27 所有者指定向 Flutter 迁移。此前的 `docs/PORTABILITY.md` 曾建议 PWA → Capacitor → Tauri，不建议 Flutter；该报告保留为决定前的技术评估，当前路线以本文件为准。

**目标**

- 先让 Flutter 版在 Android 上达到 v1.0.1 的功能对等，再评估 iOS。
- 迁移期间现有数据不能丢：现有本地状态、备份 schema 2 和旧 schema 1 备份都要能承接。
- 界面保持奶油纸感、四套配色、中文 / English、可选称重时间与无障碍 / reduced-motion 行为。

**本轮非目标**

- 不重写四页界面，不替换现有 WebView Android 应用，不发版、不打 tag、不创建 Release。
- 不改变现有 `localStorage` v2 与备份 schema 2 的数据契约。
- 本轮不决定正式包名、签名、版本号；`flutter/` 的版本、包 ID 都是模板占位。
- 不新增单位切换、云同步、账号、Widget、健康平台接入等功能。

## 2. 本轮已经落地的内容

| 交付 | 位置 | 验证 |
| --- | --- | --- |
| 独立 worktree 与 `flutter-migration` 分支 | 本机 worktree；基线 `f2966b9` | `git worktree list`、`git status` |
| Flutter 3.47.7 工程骨架（Android + iOS） | `flutter/` | `flutter analyze` 无问题 |
| 数据契约 Dart 移植 | `flutter/lib/core/kilodiary_constants.dart`、`kilodiary_math.dart`、`kilodiary_models.dart`、`kilodiary_codec.dart` | 55 项数据测试通过 |
| 由旧 JS 生成 golden 夹具的脚本 | `scripts/flutter-golden.mjs` | 可重复生成 |
| Golden 夹具 | `flutter/test/fixtures/state_codec_golden.json` | 56 项测试（含 1 项占位页面冒烟）全部通过 |
| 占位页面与冒烟测试 | `flutter/lib/main.dart`、`flutter/test/app_smoke_test.dart` | 不是产品界面 |
| 迁移方案与对等清单 | 本文件、`docs/FLUTTER_PARITY.md` | 文档审查 |

当前 `flutter/` 仍是一个占位工程：只有数据层和展示“筹备中”的页面，**不能当作可发布应用，也没有完成任何一页真实界面**。

## 3. 从 WebView 到 Flutter 的架构映射

| 现有（v1.0.1） | Flutter 目标（建议位置） | 本轮状态 |
| --- | --- | --- |
| `core.js` 的记录 / Theme / 标签 / 时间 / 精度工具 | `flutter/lib/core/kilodiary_*.dart` | 已移植数据契约部分；摘要、BMI、节奏、图表模型未移植 |
| `today.js` / `trend.js` / `history.js` / `record.js` / `profile.js` | `flutter/lib/features/<feature>/` | 未开始 |
| `index.html` + `styles.css`（设计令牌、四套主题、卡片、底部面板） | `flutter/lib/theme/` 的令牌与 `ThemeData`，页面用组合式 Widget | 未开始；颜色和间距必须从 CSS 对照提取，不凭印象重画 |
| 手写 SVG 折线图与 touch / hover / 键盘选择 | `CustomPainter` + 命中测试 + `Semantics` | 未开始 |
| CSS 文字入场动效 | `AnimationController`；`MediaQuery.disableAnimations` 为真时完全停用 | 未开始 |
| 底部面板 / 确认弹窗 / 焦点管理 / Escape | `showModalBottomSheet`、`showDialog`、`PopScope`、`FocusScope` | 未开始 |
| `i18n.js` 的中文原文键 + 英文词典 | Flutter `l10n`（ARB 或等价方案）；持久化仍是 `zh` / `en` | 未开始；数据值（标签、时段）保持固定中文值 |
| `KiloNative.setSystemBars`、状态栏配色 | `SystemChrome` / `AnnotatedRegion<SystemUiOverlayStyle>` | 未开始 |
| Android WebView 文件导出 / 文件选择器 | Flutter 文件选择与分享插件或平台通道；PoC 后锁版本 | 未开始 |
| `KiloApp.handleBack` / `onResume` | `PopScope` / `Navigator`、`AppLifecycleListener` 或 `WidgetsBindingObserver` | 未开始 |
| localStorage v2 读写 | 先只有纯 Dart 编解码；存储适配器 `lib/data/` 待做 | 编解码已移植；存储未接 |
| `target` 外链交给系统浏览器 | `url_launcher` 或平台通道 | 未开始 |

依赖策略：当前 `flutter/pubspec.yaml` 只有 Flutter SDK 与测试 / lint 依赖。下一阶段先选用标准库或少量成熟包，在 PoC 后锁版本；不把网页依赖硬搬成 Flutter 包。

建议的存储方向：把 `localStorage` v2 的语义和字节格式继续作为状态契约；Flutter 端用“状态字符串 + 原子写入”的本地存储适配器（候选：应用文档目录 JSON 文件；`shared_preferences` 只作小体积候选）。导入、导出、迁移都必须经过同一个 `KiloCodec` / 备份编解码器。

## 4. 数据契约

### 4.1 localStorage v2 紧凑格式（已移植并由 golden 锁定）

存储键：`kilodiary.state.v1`。值是一个 JSON 字符串：

```json
{"v":2,"r":[["r-1","2026-01-01",62.1234,26.4,"07:35",3,"第一条"]],"p":[58.9876,168],"t":"sea","s":0,"d":1,"l":"en"}
```

- `v` 固定 2；`r` 是记录行数组。每行 `[id, date, weight, bodyFat, time, tagsMask, note?]`。
- `bodyFat` 为 `null` 时存 `0`；`time` 未知时存空串；标签用 5 个位组成掩码；`note` 只在非空时追加。
- `p` = `[goal, height]`；`t` 是主题 id（`cream` / `sea` / `peach` / `mist`）；`s` 是示例标记；`d` 是 setupDone；`l` 是 `zh` / `en`。
- 记录字段：体重保存 / 规约到 4 位小数，显示 2 位；体脂率一位小数、有效范围 3–75；体重 30–300；时间必须是 24 小时 `HH:mm`；标签只保留固定 5 个；备注截到 60 个 UTF-16 码元。
- 旧状态：缺少 `time` 字段时按旧 `slot` 回退到 07:30 / 13:30 / 21:30；显式 `time:null` 或空字符串保留未知，`slot:null`。
- 状态规约：按日期去重（后出现的覆盖先出现的）并按日期升序；重复 id 重新生成；未知主题回退 `cream`；clean 版本会丢弃 `sample=true` 的未改动示例状态；`setupDone = !clean || raw.setupDone === true || (!sample && records.length > 0)`。

Golden 夹具由 `scripts/flutter-golden.mjs` 在 Node 中执行旧 `core.js` 生成：21 个 `normalizeRecord`、7 个 `normalizeProfile`、9 个 `normalizeState`、2 个 `encodeStoredState`、6 个 `decodeStoredState` 用例，覆盖日期 / 体重 / 体脂边界、未知时间、旧时段回退、标签掩码、排序去重、主题回退、示例状态与无效输入。

### 4.2 备份 schema 2 与 schema 1（待移植）

来源：`app/src/main/assets/www/js/profile.js` 的 `buildBackup` / `parseBackup`（函数名 `K.buildBackup`、`K.validateBackup`）。

- 导出：`{ app: "KiloDiary", schema: 2, exportedAt, profile: { goal, height }, appearance: { themeId }, language, sample, records: [...] }`；每条记录含 `id, date, weight, time, bodyFat, bmi, slot, tags, note`，`bmi` 是导出时按身高算的派生值。
- 导入校验：`app` 必须为 `KiloDiary`；`schema` 只接受 1 或 2；目标 30–300、身高 120–220；记录最多 2000；slot 若存在必须是已知 id；time 若非空必须合法；bodyFat 若存在必须是数值且在 3–75；tags 必须是固定标签数组；重复日期报错；重复 id 重新生成；最后按日期排序。
- 旧 schema 1 兼容：缺 `bodyFat` → `null`；缺 `time` 字段 → 按旧 slot 回退；显式 `time:null` 保留未知。`language` 可选且只接受 `zh` / `en`；缺省时保留当前界面语言；`appearance` 可选，缺省时保留当前主题。
- 文件大于 2 MB 拒绝；非法 JSON、版本不支持、缺字段等都有逐条错误提示。

### 4.3 从旧 Android 应用迁移数据：推荐路径

1. 旧应用（v1.0.1，`com.kilodiary.app`）里导出备份 JSON（`KiloDiary-backup-YYYY-MM-DD.json`，schema 2）。
2. Flutter 版导入该 JSON：先做与 `parseBackup` 等价的校验，再二次确认并整体替换当前数据。
3. 这条路径复用同一份 `KiloCodec`，不依赖 WebView、不读 WebView 的 LevelDB；是当前唯一建议的迁移通道。

**不要**把“直接读旧 WebView 的 `localStorage` 文件”当迁移方案：它在 Android 应用私有目录里，LevelDB 格式不是稳定接口。也不要在 Flutter 导入器可用之前改用与旧版相同的 `applicationId` 覆盖安装，否则旧应用会被替换、WebView 数据无法从 Flutter 端直接读取。

因此：`flutter/` 当前生成的 `com.kilodiary.kilodiary` 只是模板占位，**不是最终包 ID**；是另起包名让新旧并存，还是做同包升级并配套一次性迁移，须在 M3 之前由所有者确认。

## 5. 阶段计划与出口条件

### M0 · 本轮（已完成）——迁移筹备

独立 worktree、Flutter 骨架、数据契约 Dart 移植、旧 JS golden 夹具、迁移方案与对等清单。

### M1 · 数据契约补齐（下一步）

- 移植 `buildBackup` / `parseBackup`（含 schema 1 兼容与逐条错误信息），从 `profile.js` 生成 golden。
- 移植派生计算：`summary`、`bmiInfo`、`bodyFatSummary`、`paceInfo`、30 天区间与 `chartModel` 的数值部分。
- 移植记录增删改查的纯规则（唯一日期、删除撤销、导入替换、清空）。
- 出口：不依赖 Widget 的 Dart 单元测试全部通过；与旧 JS 的 golden 对齐。

### M2 · Android 功能对等

- 四页（今天 / 趋势 / 记录 / 我的）、记录底部面板、自定义年/月/日选择器、确认弹窗、删除撤销。
- 四套主题、中文 / English、30 天趋势图（触摸 / 鼠标 / 键盘选中）、日历、BMI / 体脂 / 节奏洞察。
- 存储适配器、备份导出 / 导入、返回键分层、onResume 跨天刷新、系统栏颜色、字体与安全区、动画与 reduced-motion。
- 出口：`docs/FLUTTER_PARITY.md` 全部变为通过；在模拟器 / 真机上完成一轮与旧版对等的验收；无网络权限。

### M3 · 迁移与发布门槛

- 用一份真实的 v1.0.1 备份在旧版导出、Flutter 版导入，逐字段核对体重、体脂、时间、标签、备注、主题、语言、目标、身高。
- 所有者确认最终应用 ID、签名方式、版本号、渠道；按既有规则，任何发布、打 tag、创建 GitHub Release 都必须先取得所有者明确确认。
- 出口：真实设备数据往返通过；旧应用仍可回退；README / CHANGELOG 说明迁移方式。

### M4 · iOS

- 需要 macOS + Xcode；本轮 iOS 只有模板壳，未编译、未验证。
- 验证文件选择 / 分享、存储生命周期、返回手势、字体与安全区、英文 / 中文、reduced-motion。

### M5 · 退场

- Android 和 iOS 验收通过、迁移路径稳定后，再决定是否移除 WebView Android 工程（`app/`）与旧构建脚本；在那之前保留旧版源码回退。

## 6. 本轮验证记录

环境：Windows 11；Flutter 3.47.7 stable / Dart 3.13.5，SDK 在 `C:\flutter`（不在 PATH）；Android SDK 36 已安装。

```powershell
# 工作树根目录
node scripts/flutter-golden.mjs

cd flutter
& C:\flutter\bin\flutter.bat pub get
& C:\flutter\bin\flutter.bat test
& C:\flutter\bin\flutter.bat analyze
```

- `flutter test`：**+56 All tests passed**（55 项数据测试 + 1 项占位页面冒烟）。
- `flutter analyze`：**No issues found**。
- `node scripts/flutter-golden.mjs`：重新生成夹具；21 + 7 + 9 + 2 + 6 个契约用例。
- **未验证**：Android APK 构建、模拟器运行、iOS 构建、真实界面截图、备份导入导出、旧版真实备份导入。这些属于 M1 / M2 / M3，本轮没有把它们算作通过。
- `flutter doctor` 提示的环境问题：Flutter / Dart 不在 PATH；cmdline-tools 缺失、Android license 状态未知；`maven.google.com` 超时；Chrome 未找到。因此即使现在做 APK 构建也不保证成功，M2 开始前需要先补齐网络 / license / JDK 配置。

## 7. 风险与待所有者确认

| 风险 / 决定 | 影响 | 当前处理 |
| --- | --- | --- |
| 旧 WebView 数据只能靠备份文件迁移 | 用户若直接覆盖安装会看不到旧数据 | 导入器是 M1 首要任务；M3 前确认包 ID 与升级策略 |
| 包 ID / 签名 / 版本号未定 | 无法发布、不能承诺覆盖安装 | 全部保持占位；由所有者指定（版本号不得自定） |
| iOS 需 macOS / Xcode / 签名 | 当前无法验证 | 仅保留模板；M4 处理 |
| 当前工具链不完整（license、maven 超时、无 PATH） | Android 构建可能失败 | 记入 M2 前置；不当作已验证 |
| 界面重写量大：CSS、图表、动效、无障碍 | 功能对等耗时长 | 用 `FLUTTER_PARITY.md` 逐项验收，不靠“看起来差不多” |
| 双语与数据值耦合 | 翻译或导入兼容回归 | 显示文本走 l10n；标签 / 时段数据值保持固定中文 id；逐项对照旧 `i18n.js` |
| 精度回退 | 体重 4 位 / 显示 2 位 / BMI 边界回归 | `round4`、`formatWeight`、golden 已锁；后续所有格式化必须复用 core |
| 旧 `docs/PORTABILITY.md` 结论与当前路线相反 | 读者误读 | 已在报告顶部加注“路线已由所有者更新为 Flutter” |

**下一阶段可直接执行的第一步**：在 `flutter/lib/core/kilodiary_backup.dart` 从 `profile.js` 移植备份构建与校验（先不碰 UI），并为 `scripts/flutter-golden.mjs` 增加 `buildBackup` / `parseBackup` 的 golden 用例。
