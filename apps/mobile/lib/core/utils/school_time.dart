import 'package:intl/intl.dart';

/// Helper waktu sekolah (WIB = UTC+7, tanpa DST di Indonesia).
/// Sekolah memakai zona Asia/Jakarta sebagai default; helper ini
/// menghindari ketergantungan paket timezone untuk kasus WIB.
abstract final class SchoolTime {
  /// Geser instan ke nilai UTC yang field-nya adalah jam dinding WIB,
  /// sehingga DateFormat mencetak waktu WIB apa adanya.
  static DateTime asWib(DateTime t) =>
      t.toUtc().add(const Duration(hours: 7));

  static String dateKey(DateTime t) {
    final w = asWib(t);
    String two(int n) => n.toString().padLeft(2, '0');
    return '${w.year}-${two(w.month)}-${two(w.day)}';
  }

  static String todayKey() => dateKey(DateTime.now());

  static String format(DateTime t, String pattern) =>
      DateFormat(pattern, 'id_ID').format(asWib(t));

  static String timeOf(DateTime t) => format(t, 'HH:mm');

  static String dateTimeOf(DateTime t) => format(t, 'd MMM yyyy • HH:mm');
}
