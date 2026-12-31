import 'package:intl/intl.dart';
import 'package:timezone/timezone.dart' as tz;

import 'i18n.dart';

/// Dates et heures du centre, jamais celles du téléphone. Une date de l'API est un texte `AAAA-MM-JJ`.
String todayIn(String timeZone) => DateFormat('yyyy-MM-dd').format(tz.TZDateTime.now(tz.getLocation(timeZone)));

String instantIn(String timeZone, String isoInstant) =>
    DateFormat('yyyy-MM-dd HH:mm').format(tz.TZDateTime.from(DateTime.parse(isoInstant), tz.getLocation(timeZone)));

String timeIn(String timeZone, String isoInstant) => instantIn(timeZone, isoInstant).substring(11);

enum CalendarView { day, week, month }

/// Jours affichés autour de [date] : mêmes règles que `calendarDays` du domaine (semaines du dimanche au samedi).
List<String> calendarDays(CalendarView view, String date) {
  if (view == CalendarView.day) return [date];
  final first = view == CalendarView.week ? date : '${date.substring(0, 8)}01';
  final start = addDays(first, -(_utc(first).weekday % 7));
  if (view == CalendarView.week) return [for (var i = 0; i < 7; i++) addDays(start, i)];
  final next = moveCalendar(CalendarView.month, first, 1);
  return [for (var day = start; day.compareTo(next) < 0 || _utc(day).weekday != DateTime.sunday; day = addDays(day, 1)) day];
}

/// Jour, semaine ou mois suivant (1) ou précédent (-1) ; le 31 devient le dernier jour d'un mois plus court.
String moveCalendar(CalendarView view, String date, int step) {
  if (view != CalendarView.month) return addDays(date, step * (view == CalendarView.week ? 7 : 1));
  final d = _utc(date);
  final lastDay = DateTime.utc(d.year, d.month + step + 1, 0).day;
  return DateFormat('yyyy-MM-dd').format(DateTime.utc(d.year, d.month + step, d.day < lastDay ? d.day : lastDay));
}

DateTime _utc(String date) => DateTime.parse('${date}T00:00:00Z');

String addDays(String date, int days) {
  return DateFormat('yyyy-MM-dd').format(_utc(date).add(Duration(days: days)));
}

String longDate(String date) => _format(DateFormat.yMMMMEEEEd, date);
String shortDate(String date) => _format(DateFormat.MMMd, date);
String monthName(String date) => _format(DateFormat.yMMMM, date);
String weekday(String date) => _format(DateFormat.E, date);

String _format(DateFormat Function([String?]) pattern, String date) {
  final text = pattern('${locale.value}_CA').format(_utc(date));
  return text[0].toUpperCase() + text.substring(1);
}
