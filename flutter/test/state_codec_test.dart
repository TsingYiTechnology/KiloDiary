import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:kilodiary/core/kilodiary_codec.dart';
import 'package:kilodiary/core/kilodiary_constants.dart';
import 'package:kilodiary/core/kilodiary_math.dart';
import 'package:kilodiary/core/kilodiary_models.dart';

final Map<String, dynamic> golden = jsonDecode(
  File('test/fixtures/state_codec_golden.json').readAsStringSync(),
) as Map<String, dynamic>;

Map<String, dynamic> asMap(Object? value) =>
    Map<String, dynamic>.from(value! as Map);

void main() {
  group('legacy constants', () {
    test('store key, tags, slots, defaults and themes match the web core', () {
      final Map<String, dynamic> constants = asMap(golden['constants']);
      expect(kilodiaryStoreKey, constants['storeKey']);
      expect(kilodiaryTags, constants['tags']);
      expect(kilodiarySlotLabels, constants['slotLabels']);
      expect(
        kilodiaryDefaultGoal,
        (constants['defaultProfile'] as Map)['goal'],
      );
      expect(
        kilodiaryDefaultHeight,
        (constants['defaultProfile'] as Map)['height'],
      );
      expect(
        kilodiaryThemes.map((KiloThemeSpec t) => t.id).toList(),
        constants['themes'],
      );
    });
  });

  group('normalizeRecord', () {
    for (final Object? entry in golden['normalizeRecord'] as List<dynamic>) {
      final Map<String, dynamic> c = asMap(entry);
      test(c['name'] as String, () {
        final KiloRecord? actual = KiloCodec.normalizeRecord(asMap(c['input']));
        expect(actual?.toJson(), c['expected']);
      });
    }

    test('a missing id gets a generated record id', () {
      final KiloRecord? record = KiloCodec.normalizeRecord(<String, dynamic>{
        'date': '2026-01-01',
        'weight': 60.0,
      });
      expect(record, isNotNull);
      expect(record!.id, matches(RegExp(r'^r-[0-9a-z]+-[0-9a-z]{5}$')));
    });
  });

  group('normalizeProfile', () {
    for (final Object? entry in golden['normalizeProfile'] as List<dynamic>) {
      final Map<String, dynamic> c = asMap(entry);
      test(c['name'] as String, () {
        final KiloProfile actual = KiloCodec.normalizeProfile(c['input']);
        expect(actual.toJson(), c['expected']);
      });
    }
  });

  group('normalizeState', () {
    for (final Object? entry in golden['normalizeState'] as List<dynamic>) {
      final Map<String, dynamic> c = asMap(entry);
      test(c['name'] as String, () {
        final KiloState? actual = KiloCodec.normalizeState(
          asMap(c['input']),
          isClean: c['isClean'] as bool,
        );
        expect(actual?.toJson(), c['expected']);
      });
    }

    test('duplicate ids are replaced while records stay sorted by date', () {
      final KiloState? state = KiloCodec.normalizeState(<String, dynamic>{
        'records': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'same', 'date': '2026-01-02', 'weight': 61.0},
          <String, dynamic>{'id': 'same', 'date': '2026-01-01', 'weight': 62.0},
        ],
        'profile': <String, dynamic>{'goal': 58.0, 'height': 165},
      });
      expect(state, isNotNull);
      expect(state!.records.first.date, '2026-01-01');
      expect(state.records.first.id, 'same');
      expect(state.records.last.id, isNot('same'));
    });

    test('non-clean mode preserves setupDone for a sample state', () {
      final KiloState? state = KiloCodec.normalizeState(<String, dynamic>{
        'records': <dynamic>[],
        'sample': true,
      }, isClean: false);
      expect(state, isNotNull);
      expect(state!.setupDone, isTrue);
    });
  });

  group('encodeStoredState', () {
    for (final Object? entry in golden['encode'] as List<dynamic>) {
      final Map<String, dynamic> c = asMap(entry);
      test(c['name'] as String, () {
        final KiloState? state = KiloCodec.normalizeState(asMap(c['input']));
        expect(state, isNotNull);
        expect(KiloCodec.encodeStoredState(state!), c['expected']);
        expect(state.toJson(), c['normalized']);
      });
    }
  });

  group('decodeStoredState', () {
    for (final Object? entry in golden['decode'] as List<dynamic>) {
      final Map<String, dynamic> c = asMap(entry);
      test(c['name'] as String, () {
        final KiloState? actual = KiloCodec.decodeStoredState(
          c['payload'],
          isClean: true,
        );
        expect(actual?.toJson(), c['expected']);
      });
    }
  });

  group('legacy numeric helpers', () {
    test('round4 and round1', () {
      for (final Object? pair in golden['helpers']['round4'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(round4(p[0] as num), p[1], reason: 'round4(${p[0]})');
      }
      for (final Object? pair in golden['helpers']['round1'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(round1(p[0] as num), p[1], reason: 'round1(${p[0]})');
      }
    });

    test('weight formatting and signed text', () {
      for (final Object? pair
          in golden['helpers']['formatWeight'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(formatWeight(p[0] as num), p[1]);
      }
      for (final Object? pair
          in golden['helpers']['formatWeightInput'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(formatWeightInput(p[0] as num), p[1]);
      }
      for (final Object? triple
          in golden['helpers']['signed'] as List<dynamic>) {
        final List<dynamic> t = triple! as List<dynamic>;
        expect(signed(t[0] as num, t[1] as int), t[2]);
      }
    });

    test('time validation, slot mapping and time helpers', () {
      for (final Object? pair
          in golden['helpers']['isValidTime'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(isValidTime(p[0]), p[1], reason: 'isValidTime(${p[0]})');
      }
      for (final Object? pair
          in golden['helpers']['slotForTime'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(slotForTime(p[0] as String), p[1]);
      }
      for (final Object? pair
          in golden['helpers']['timeForSlot'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(timeForSlot(p[0] as String), p[1]);
      }
      for (final Object? pair
          in golden['helpers']['minutesToTime'] as List<dynamic>) {
        final List<dynamic> p = pair! as List<dynamic>;
        expect(minutesToTime(p[0] as num), p[1]);
      }
    });
  });

  group('stored value parsing', () {
    test('compact payloads round-trip through encode and parse', () {
      for (final Object? entry in golden['encode'] as List<dynamic>) {
        final Map<String, dynamic> c = asMap(entry);
        final KiloState state = KiloCodec.normalizeState(asMap(c['input']))!;
        final String serialized = KiloCodec.encodeStoredState(state);
        final KiloState? parsed = KiloCodec.parseStoredValue(serialized);
        expect(parsed?.toJson(), state.toJson(), reason: c['name'] as String);
      }
    });

    test('legacy full state JSON is normalized', () {
      final Map<String, dynamic> c = asMap(
        (golden['normalizeState'] as List<dynamic>).first,
      );
      final KiloState? parsed = KiloCodec.parseStoredValue(
        jsonEncode(c['input']),
      );
      expect(parsed?.toJson(), c['expected']);
    });

    test(
      'invalid JSON and untouched demo state fall back to the clean default',
      () {
        expect(KiloCodec.parseStoredValue('{not json'), isNull);
        final String demo = jsonEncode(<String, dynamic>{
          'records': <Map<String, dynamic>>[
            <String, dynamic>{'date': '2026-01-01', 'weight': 60.0},
          ],
          'sample': true,
        });
        expect(KiloCodec.parseStoredValue(demo), isNull);
        expect(
          KiloCodec.loadStateOrDefault(demo).toJson(),
          KiloState.cleanInitial().toJson(),
        );
      },
    );
  });
}
