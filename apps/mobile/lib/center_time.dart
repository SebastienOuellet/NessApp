import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

import 'i18n.dart';

/// Dates et heures du centre, jamais celles du téléphone. Une date de l'API est un texte `AAAA-MM-JJ`.
String todayIn(String timeZone) => DateFormat('yyyy-MM-dd').format(tz.TZDateTime.now(tz.getLocation(timeZone)));

String instantIn(String timeZone, String isoInstant) =>
    DateFormat('yyyy-MM-dd HH:mm').format(tz.TZDateTime.from(DateTime.parse(isoInstant), tz.getLocation(timeZone)));

String addDays(String date, int days) {
  final d = DateTime.parse('${date}T00:00:00Z');
  return DateFormat('yyyy-MM-dd').format(d.add(Duration(days: days)));
}

String longDate(String date) {
  final text = DateFormat.yMMMMEEEEd('${locale.value}_CA').format(DateTime.parse('${date}T00:00:00Z'));
  return text[0].toUpperCase() + text.substring(1);
}
