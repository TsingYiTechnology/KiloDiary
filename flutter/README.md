# KiloDiary · Flutter 迁移筹备

这是 `flutter-migration` 分支里的独立 Flutter 工程。**它是筹备中的骨架，不是可发布应用**：目前只有占位页面和数据契约层，四页真实界面还没有开始。

- 迁移方案：[`docs/FLUTTER_MIGRATION.md`](../docs/FLUTTER_MIGRATION.md)
- 功能对等清单：[`docs/FLUTTER_PARITY.md`](../docs/FLUTTER_PARITY.md)
- 基线：`main` `f2966b9`（v1.0.1）。现有 Android WebView 版仍在 `app/`，未被替换。

## 已落地

- `lib/core/kilodiary_constants.dart`：标签、时段、四套主题等固定值。
- `lib/core/kilodiary_math.dart`：round4、显示格式化、时间与时段映射。
- `lib/core/kilodiary_models.dart`：`KiloRecord`、`KiloProfile`、`KiloState`。
- `lib/core/kilodiary_codec.dart`：`normalizeRecord` / `normalizeProfile` / `normalizeState`、`encodeStoredState`、`decodeStoredState`、`parseStoredValue`。
- `test/fixtures/state_codec_golden.json`：由旧 `core.js` 经 `scripts/flutter-golden.mjs` 生成的 golden 夹具。
- `lib/main.dart`：展示“筹备中”的占位页面，不是产品界面。

## 运行与验证

环境：Flutter 3.47.7 / Dart 3.13.5。本机 SDK 在 `C:\flutter`，没有加入 PATH（也可以先把它加入 PATH）。需要联网获取 pub 依赖。

在工作树根目录：

```powershell
node scripts/flutter-golden.mjs   # 从旧 core.js 重新生成 golden
cd flutter
& C:\flutter\bin\flutter.bat pub get
& C:\flutter\bin\flutter.bat test
& C:\flutter\bin\flutter.bat analyze
```

本轮结果：`flutter test` 56 项全部通过（55 项数据测试 + 1 项占位页冒烟），`flutter analyze` 无问题。尚未验证 Android / iOS 构建、设备运行、真实界面与导入导出。

## 边界

- 包 ID（当前 `com.kilodiary.kilodiary`）、debug 签名、`pubspec.yaml` 的 `version: 0.0.0+1` 全部是模板占位；正式值由所有者决定。
- 旧 WebView 数据不能由 Flutter 直接读取；唯一推荐的迁移路径是旧版导出备份 JSON → Flutter 版导入（导入器属于下一阶段）。
- 未改动主工作树 `main`；本分支不发布、不打 tag、不创建 Release。
