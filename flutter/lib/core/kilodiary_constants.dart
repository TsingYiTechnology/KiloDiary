/// Data constants mirrored from the legacy web core (KiloDiary 1.0.1).
library;

/// localStorage key used by the Android WebView build.
const String kilodiaryStoreKey = 'kilodiary.state.v1';

/// Fixed tag values stored in records; display text may be localised.
const List<String> kilodiaryTags = <String>['空腹', '运动后', '大餐后', '正常饮食', '状态不错'];

/// Slot ids and their Chinese display labels.
const Map<String, String> kilodiarySlotLabels = <String, String>{
  'morning': '晨起',
  'afternoon': '日间',
  'evening': '睡前',
};

const double kilodiaryDefaultGoal = 58.0;
const int kilodiaryDefaultHeight = 165;

/// One of the four appearance themes.
class KiloThemeSpec {
  const KiloThemeSpec({
    required this.id,
    required this.name,
    required this.mood,
    required this.background,
    required this.previewBrand,
    required this.previewAccent,
  });

  final String id;
  final String name;
  final String mood;
  final String background;
  final String previewBrand;
  final String previewAccent;
}

const List<KiloThemeSpec> kilodiaryThemes = <KiloThemeSpec>[
  KiloThemeSpec(
    id: 'cream',
    name: '奶油青柠',
    mood: '温暖 · 元气',
    background: '#F6F4EC',
    previewBrand: '#173F2F',
    previewAccent: '#D7F77E',
  ),
  KiloThemeSpec(
    id: 'sea',
    name: '海盐蓝',
    mood: '清爽 · 安静',
    background: '#EDF5F5',
    previewBrand: '#123E4A',
    previewAccent: '#9FE5DE',
  ),
  KiloThemeSpec(
    id: 'peach',
    name: '蜜桃乌龙',
    mood: '柔和 · 甜暖',
    background: '#FAF0E8',
    previewBrand: '#5B2D2A',
    previewAccent: '#F7C6AC',
  ),
  KiloThemeSpec(
    id: 'mist',
    name: '雾紫',
    mood: '松弛 · 浪漫',
    background: '#F3EFF8',
    previewBrand: '#3E2C64',
    previewAccent: '#DCC9FF',
  ),
];

bool isKnownTheme(Object? id) =>
    kilodiaryThemes.any((KiloThemeSpec t) => t.id == id);
