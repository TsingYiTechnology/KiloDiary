import 'dart:math' as math;

/// Number coercion that follows the JavaScript Number(value) rules used by
/// the legacy core for the input shapes it accepts (numbers, booleans,
/// numeric strings, null and undefined).
double jsToNumber(Object? value) {
  if (value == null) return 0;
  if (value is num) return value.toDouble();
  if (value is bool) return value ? 1 : 0;
  if (value is String) {
    final String text = value.trim();
    if (text.isEmpty) return 0;
    if (text == 'Infinity' || text == '+Infinity') return double.infinity;
    if (text == '-Infinity') return double.negativeInfinity;
    if (text == 'NaN') return double.nan;
    final int? radix = _radixOf(text);
    if (radix != null) {
      final String digits = text.substring(text[0] == '+' ? 1 : 0);
      final String body = digits.startsWith('-') || digits.startsWith('+')
          ? digits.substring(1)
          : digits;
      final int? parsed = int.tryParse(body, radix: radix);
      if (parsed == null) return double.nan;
      return digits.startsWith('-') ? -parsed.toDouble() : parsed.toDouble();
    }
    return double.tryParse(text) ?? double.nan;
  }
  return double.nan;
}

int? _radixOf(String text) {
  String body = text;
  if (body.startsWith('+') || body.startsWith('-')) body = body.substring(1);
  if (body.startsWith('0x') || body.startsWith('0X')) return 16;
  if (body.startsWith('0b') || body.startsWith('0B')) return 2;
  if (body.startsWith('0o') || body.startsWith('0O')) return 8;
  return null;
}

/// JavaScript Math.round(n * 10) / 10.
double round1(num value) {
  final double n = value.toDouble();
  if (!n.isFinite) return n;
  return (n * 10).round() / 10;
}

/// Mirrors the legacy round4: round half up on the absolute value, then
/// restore the sign. The epsilon matches JavaScript's Number.EPSILON.
double round4(num value) {
  final double n = value.toDouble();
  if (!n.isFinite) return n;
  final double abs =
      ((n.abs() + 2.220446049250313e-16) * 10000).round() / 10000;
  return n < 0 ? -abs : abs;
}

/// Weight display: always two decimals.
String formatWeight(num value) => value.toDouble().toStringAsFixed(2);

/// Editable weight text: at least two and at most four decimals.
String formatWeightInput(num value) {
  final String fixed = round4(value).toStringAsFixed(4);
  final RegExpMatch? match = RegExp(r'^(\d+)\.(\d{2})(\d{2})$')
      .firstMatch(fixed);
  if (match == null) return value.toString();
  final String tail = match.group(3)!.replaceFirst(RegExp(r'0+$'), '');
  return '${match.group(1)}.${match.group(2)}$tail';
}

/// Signed display text. Zero within half a display unit is shown unsigned.
String signed(num value, [int digits = 1]) {
  final double eps = 0.5 * math.pow(10, -digits).toDouble();
  final double rounded = value.abs() < eps ? 0 : value.toDouble();
  if (rounded > 0) return '+${rounded.toStringAsFixed(digits)}';
  if (rounded < 0) return '−${rounded.abs().toStringAsFixed(digits)}';
  return (0).toStringAsFixed(digits);
}

final RegExp _timePattern = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');

/// A time is valid only when it is a 24 hour HH:mm string.
bool isValidTime(Object? time) => time is String && _timePattern.hasMatch(time);

String minutesToTime(num total) {
  final int rounded = total.round();
  final int mins = ((rounded % 1440) + 1440) % 1440;
  final String h = (mins ~/ 60).toString().padLeft(2, '0');
  final String m = (mins % 60).toString().padLeft(2, '0');
  return '$h:$m';
}

/// Legacy slot fallback time. Any unknown slot maps to evening, as in the JS.
String timeForSlot(String slot) {
  if (slot == 'morning') return '07:30';
  if (slot == 'afternoon') return '13:30';
  return '21:30';
}

/// morning before 10:00, afternoon before 18:00, evening otherwise.
String slotForTime(String time) {
  final int hour = int.parse(time.split(':').first);
  if (hour < 10) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}
