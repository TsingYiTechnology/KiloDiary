import 'dart:convert';
import 'dart:math';

import 'kilodiary_constants.dart';
import 'kilodiary_math.dart';
import 'kilodiary_models.dart';

/// Pure data layer ported from core.js at KiloDiary 1.0.1.
///
/// The golden tests in test/state_codec_test.dart run the same vectors
/// generated from the legacy JavaScript by scripts/flutter-golden.mjs.
abstract final class KiloCodec {
  static final Random _random = Random();

  static String makeRecordId([DateTime? now]) {
    final String stamp = (now ?? DateTime.now()).millisecondsSinceEpoch
        .toRadixString(36);
    const String alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
    final StringBuffer buffer = StringBuffer();
    for (int i = 0; i < 5; i++) {
      buffer.write(alphabet[_random.nextInt(alphabet.length)]);
    }
    return 'r-$stamp-$buffer';
  }

  static bool _isValidYmd(String text) {
    final RegExpMatch? match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$')
        .firstMatch(text);
    if (match == null) return false;
    final int year = int.parse(match.group(1)!);
    final int month = int.parse(match.group(2)!);
    final int day = int.parse(match.group(3)!);
    // Legacy toYmd() did not zero-pad years below 1000, so round-trip validation
    // accepts only four digit years from 1000 onward.
    if (year < 1000 || month < 1 || month > 12) return false;
    final DateTime parsed = DateTime(year, month, day, 12);
    return parsed.year == year && parsed.month == month && parsed.day == day;
  }

  static bool _truthy(Object? value) {
    if (value == null) return false;
    if (value is bool) return value;
    if (value is num) return value != 0 && !value.isNaN;
    if (value is String) return value.isNotEmpty;
    return true;
  }

  static bool _falsy(Object? value) => !_truthy(value);

  static KiloRecord? normalizeRecord(Map<String, dynamic> raw) {
    final Object? rawDate = raw['date'];
    if (rawDate is! String || !_isValidYmd(rawDate)) return null;

    final double weightValue = jsToNumber(raw['weight']);
    if (!weightValue.isFinite || weightValue < 30 || weightValue > 300) {
      return null;
    }
    final double weight = round4(weightValue);

    double? bodyFat;
    final Object? rawFat = raw['bodyFat'];
    if (rawFat != null && rawFat != '') {
      final double fat = jsToNumber(rawFat);
      if (fat.isFinite) {
        final double rounded = round1(fat);
        if (rounded >= 3 && rounded <= 75) bodyFat = rounded;
      }
    }

    final Object? rawSlot = raw['slot'];
    final String legacySlot =
        rawSlot is String && kilodiarySlotLabels.containsKey(rawSlot)
        ? rawSlot
        : 'morning';

    String? time;
    String? slot;
    final Object? rawTime = raw['time'];
    if (isValidTime(rawTime)) {
      time = rawTime! as String;
      slot = slotForTime(time);
    } else if (!raw.containsKey('time') || (rawTime != null && rawTime != '')) {
      // Missing time (old schema 1) uses the legacy slot fallback. Explicit null
      // or empty string means the user chose not to record a time.
      time = timeForSlot(legacySlot);
      slot = slotForTime(time);
    }

    final List<String> tags = <String>[];
    final Object? rawTags = raw['tags'];
    if (rawTags is List) {
      for (final Object? tag in rawTags) {
        if (tag is String && kilodiaryTags.contains(tag)) {
          tags.add(tag);
          if (tags.length == 5) break;
        }
      }
    }

    String note = '';
    final Object? rawNote = raw['note'];
    if (rawNote is String) {
      note = rawNote.length > 60 ? rawNote.substring(0, 60) : rawNote;
    }

    final Object? rawId = raw['id'];
    final String id = rawId is String && rawId.isNotEmpty && rawId.length <= 80
        ? rawId
        : makeRecordId();

    return KiloRecord(
      id: id,
      date: rawDate,
      weight: weight,
      bodyFat: bodyFat,
      time: time,
      slot: slot,
      tags: tags,
      note: note,
    );
  }

  static KiloProfile normalizeProfile(Object? raw) {
    final Map<Object?, Object?>? map = raw is Map ? raw : null;
    double goal = kilodiaryDefaultGoal;
    if (map != null && map.containsKey('goal')) {
      final double value = jsToNumber(map['goal']);
      if (value.isFinite) goal = value;
    }
    int height = kilodiaryDefaultHeight;
    if (map != null && map.containsKey('height')) {
      final double value = jsToNumber(map['height']);
      if (value.isFinite) height = value.round();
    }
    goal = round4(goal);
    if (goal < 30) goal = 30;
    if (goal > 300) goal = 300;
    if (height < 120) height = 120;
    if (height > 220) height = 220;
    return KiloProfile(goal: goal, height: height);
  }

  static KiloState? normalizeState(
    Map<String, dynamic> raw, {
    bool isClean = true,
  }) {
    final Object? rawRecords = raw['records'];
    if (rawRecords is! List || rawRecords.length > 2000) return null;

    final Map<String, KiloRecord> byDate = <String, KiloRecord>{};
    for (final Object? item in rawRecords) {
      if (item is Map) {
        final KiloRecord? record = normalizeRecord(
          Map<String, dynamic>.from(item),
        );
        if (record != null) byDate[record.date] = record;
      }
    }
    final List<KiloRecord> sorted = byDate.values.toList()
      ..sort((KiloRecord a, KiloRecord b) => a.date.compareTo(b.date));

    final Set<String> seenIds = <String>{};
    final List<KiloRecord> records = <KiloRecord>[];
    for (final KiloRecord record in sorted) {
      KiloRecord next = record;
      if (seenIds.contains(next.id)) next = next.withId(makeRecordId());
      seenIds.add(next.id);
      records.add(next);
    }

    final Object? appearance = raw['appearance'];
    Object? themeId = appearance is Map ? appearance['themeId'] : null;
    if (_falsy(themeId) && raw['theme'] is String) themeId = raw['theme'];
    if (!isKnownTheme(themeId)) themeId = 'cream';

    final bool sample = _truthy(raw['sample']);
    final bool setupDone =
        !isClean || raw['setupDone'] == true || (!sample && records.isNotEmpty);

    return KiloState(
      records: records,
      profile: normalizeProfile(raw['profile']),
      themeId: themeId! as String,
      sample: sample,
      setupDone: setupDone,
      language: raw['language'] == 'en' ? 'en' : 'zh',
    );
  }

  static Object _jsonNumber(double value) {
    if (value.isFinite &&
        value == value.truncateToDouble() &&
        value.abs() <= 9007199254740991) {
      return value.toInt();
    }
    return value;
  }

  /// Serializes the compact localStorage v2 payload byte for byte like the JS.
  static String encodeStoredState(KiloState state) {
    final List<List<Object?>> rows = <List<Object?>>[];
    for (final KiloRecord record in state.records) {
      int mask = 0;
      for (int i = 0; i < kilodiaryTags.length; i++) {
        if (record.tags.contains(kilodiaryTags[i])) mask |= 1 << i;
      }
      final List<Object?> row = <Object?>[
        record.id,
        record.date,
        _jsonNumber(record.weight),
        record.bodyFat == null ? 0 : _jsonNumber(record.bodyFat!),
        record.hasTime ? record.time : '',
        mask,
      ];
      if (record.note.isNotEmpty) row.add(record.note);
      rows.add(row);
    }
    final Map<String, Object?> payload = <String, Object?>{
      'v': 2,
      'r': rows,
      'p': <Object?>[_jsonNumber(state.profile.goal), state.profile.height],
      't': state.themeId,
      's': state.sample ? 1 : 0,
      'd': state.setupDone ? 1 : 0,
      'l': state.language == 'en' ? 'en' : 'zh',
    };
    return jsonEncode(payload);
  }

  /// Decodes a compact v2 payload and returns the normalized state.
  static KiloState? decodeStoredState(Object? payload, {bool isClean = true}) {
    if (payload is! Map) return null;
    if (payload['v'] != 2 || payload['r'] is! List) return null;

    final List<Map<String, dynamic>> records = <Map<String, dynamic>>[];
    for (final Object? row in payload['r'] as List<dynamic>) {
      if (row is! List || row.length < 6) continue;
      final Object? rawTime = row[4];
      final String? time = isValidTime(rawTime) ? rawTime! as String : null;
      final double maskValue = jsToNumber(row[5]);
      final int mask = maskValue.isFinite ? maskValue.toInt() : 0;
      final List<String> tags = <String>[];
      for (int i = 0; i < kilodiaryTags.length; i++) {
        if ((mask & (1 << i)) != 0) tags.add(kilodiaryTags[i]);
      }
      final Object? rawFat = row[3];
      records.add(<String, dynamic>{
        'id': row[0],
        'date': row[1],
        'weight': row[2],
        'bodyFat': _truthy(rawFat) ? rawFat : null,
        'time': time,
        'slot': time == null ? null : slotForTime(time),
        'tags': tags,
        'note': row.length > 6 && row[6] is String ? row[6] : '',
      });
    }

    final Object? rawProfile = payload['p'];
    final Map<String, dynamic> profile = rawProfile is List
        ? <String, dynamic>{
            'goal': rawProfile.isNotEmpty ? rawProfile[0] : null,
            'height': rawProfile.length > 1 ? rawProfile[1] : null,
          }
        : <String, dynamic>{'goal': null, 'height': null};

    final Map<String, dynamic> decoded = <String, dynamic>{
      'schema': 2,
      'records': records,
      'profile': profile,
      'appearance': <String, dynamic>{'themeId': payload['t']},
      'sample': _truthy(payload['s']),
      'setupDone': _truthy(payload['d']),
      'language': payload['l'] == 'en' ? 'en' : 'zh',
    };
    return normalizeState(decoded, isClean: isClean);
  }

  /// Parses a stored localStorage value. Returns null when the caller should
  /// start from KiloState.cleanInitial() (invalid, first run or untouched demo).
  static KiloState? parseStoredValue(
    String? serialized, {
    bool isClean = true,
  }) {
    if (serialized == null || serialized.isEmpty) return null;
    final Object? parsed;
    try {
      parsed = jsonDecode(serialized);
    } on FormatException {
      return null;
    }
    if (parsed is! Map) return null;
    final KiloState? state = parsed['v'] == 2
        ? decodeStoredState(parsed, isClean: isClean)
        : normalizeState(Map<String, dynamic>.from(parsed), isClean: isClean);
    if (state == null) return null;
    if (state.sample) {
      final bool legacySample = state.records.any(
        (KiloRecord r) => r.bodyFat == null,
      );
      if (isClean || legacySample) return null;
    }
    return state;
  }

  static KiloState loadStateOrDefault(
    String? serialized, {
    bool isClean = true,
  }) {
    return parseStoredValue(serialized, isClean: isClean) ??
        KiloState.cleanInitial();
  }
}
