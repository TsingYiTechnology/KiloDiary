import 'package:flutter_test/flutter_test.dart';
import 'package:kilodiary/main.dart';

void main() {
  testWidgets('migration prep shell renders its status', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(const KiloDiaryMigrationApp());
    expect(find.text('Flutter 迁移筹备'), findsOneWidget);
    expect(find.text('当前阶段：数据契约先行'), findsOneWidget);
    expect(find.textContaining('占位工程'), findsOneWidget);
  });
}
