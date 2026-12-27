import 'kilodiary_math.dart';

/// One weight record. Field names and null semantics match normalized web state.
class KiloRecord {
  KiloRecord({
    required this.id,
    required this.date,
    required this.weight,
    required this.bodyFat,
    required this.time,
    required this.slot,
    required List<String> tags,
    required this.note,
  }) : tags = List<String>.unmodifiable(tags);

  final String id;
  final String date;
  final double weight;
  final double? bodyFat;
  final String? time;
  final String? slot;
  final List<String> tags;
  final String note;

  bool get hasTime => isValidTime(time);

  KiloRecord withId(String newId) => KiloRecord(
    id: newId,
    date: date,
    weight: weight,
    bodyFat: bodyFat,
    time: time,
    slot: slot,
    tags: tags,
    note: note,
  );

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'date': date,
    'weight': weight,
    'bodyFat': bodyFat,
    'time': time,
    'slot': slot,
    'tags': tags,
    'note': note,
  };
}

/// Goal in kilograms and height in centimetres.
class KiloProfile {
  const KiloProfile({required this.goal, required this.height});

  final double goal;
  final int height;

  Map<String, Object?> toJson() => <String, Object?>{
    'goal': goal,
    'height': height,
  };
}

/// Normalized application state (schema 2, official clean build).
class KiloState {
  KiloState({
    required List<KiloRecord> records,
    required this.profile,
    required this.themeId,
    required this.sample,
    required this.setupDone,
    required this.language,
  }) : records = List<KiloRecord>.unmodifiable(records);

  final List<KiloRecord> records;
  final KiloProfile profile;
  final String themeId;
  final bool sample;
  final bool setupDone;
  final String language;

  int get schema => 2;

  /// Empty state for the first launch of the official clean build.
  static KiloState cleanInitial() => KiloState(
    records: const <KiloRecord>[],
    profile: const KiloProfile(goal: 58.0, height: 165),
    themeId: 'cream',
    sample: false,
    setupDone: false,
    language: 'zh',
  );

  Map<String, Object?> toJson() => <String, Object?>{
    'schema': schema,
    'records': records.map((KiloRecord r) => r.toJson()).toList(),
    'profile': profile.toJson(),
    'appearance': <String, Object?>{'themeId': themeId},
    'sample': sample,
    'setupDone': setupDone,
    'language': language,
  };
}
