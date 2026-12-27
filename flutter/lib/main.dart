import 'package:flutter/material.dart';

import 'core/kilodiary_constants.dart';

void main() {
  runApp(const KiloDiaryMigrationApp());
}

/// Temporary shell for the migration-preparation branch. It is not the
/// product UI: the four real screens are still planned in docs/FLUTTER_MIGRATION.md.
class KiloDiaryMigrationApp extends StatelessWidget {
  const KiloDiaryMigrationApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'KiloDiary · Flutter 迁移筹备',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF173F2F)),
        scaffoldBackgroundColor: const Color(0xFFF6F4EC),
      ),
      home: const _MigrationPrepPage(),
    );
  }
}

class _MigrationPrepPage extends StatelessWidget {
  const _MigrationPrepPage();

  static const List<String> _done = <String>[
    '独立 flutter/ 工程与 Android、iOS 壳',
    '数据契约 Dart 移植：记录规范化、v2 紧凑存储、旧状态解析',
    '由旧 JS 生成并校验的 golden 测试夹具',
  ];

  static const List<String> _next = <String>[
    '主题、双语与四页界面',
    '导入导出与 schema 1 兼容',
    '旧 Android 数据的一次性迁移入口',
  ];

  @override
  Widget build(BuildContext context) {
    final TextTheme text = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: <Widget>[
            Text(
              'KiloDiary',
              style: text.headlineMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 4),
            Text('Flutter 迁移筹备', style: text.titleMedium),
            const SizedBox(height: 24),
            Text('当前阶段：数据契约先行', style: text.titleLarge),
            const SizedBox(height: 8),
            const Text('这是迁移筹备工作树里的占位工程，不是可发布的应用。'),
            const SizedBox(height: 24),
            Text('已落地', style: text.titleMedium),
            for (final String item in _done) _bullet(item),
            const SizedBox(height: 16),
            Text('下一阶段', style: text.titleMedium),
            for (final String item in _next) _bullet(item),
            const SizedBox(height: 24),
            Text(
              '主题: ${kilodiaryThemes.length} 套 · 标签: ${kilodiaryTags.length} 个 · 存储键: $kilodiaryStoreKey',
              style: text.bodySmall,
            ),
          ],
        ),
      ),
    );
  }

  Widget _bullet(String text) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Text('·  '),
          Expanded(child: Text(text)),
        ],
      ),
    );
  }
}
