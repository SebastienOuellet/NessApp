import 'package:material_ui/material_ui.dart';

import '../center_time.dart';
import '../i18n.dart';
import '../models.dart';
import '../session.dart';
import '../theme.dart';
import '../widgets.dart';
import 'client_page.dart';

/// Rendez-vous d'un jour, d'une semaine ou d'un mois ; les siens d'abord, ou ceux de toute l'équipe.
class AgendaPage extends StatefulWidget {
  const AgendaPage({super.key, required this.session});

  final Session session;

  @override
  State<AgendaPage> createState() => _AgendaPageState();
}

class _AgendaPageState extends State<AgendaPage> {
  late final Profile _me = widget.session.profile!;
  late String _today = todayIn(_me.timeZone);
  late String _day = _today;
  var _view = CalendarView.day;
  late bool _everyone = _me.role == 'owner';
  late Future<List<Appointment>> _appointments = _load();
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _resume);
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  Future<List<Appointment>> _load() {
    final days = calendarDays(_view, _day);
    return widget.session.api.days(days.first, days.length);
  }

  void _open(String day, [CalendarView? view]) => setState(() {
    _day = day;
    _view = view ?? _view;
    _appointments = _load();
  });

  /// Le téléphone a dormi : le matin, l'agenda d'hier passe à aujourd'hui.
  void _resume() {
    final wasToday = _day == _today;
    _today = todayIn(_me.timeZone);
    _open(wasToday ? _today : _day);
  }

  Future<void> _refresh() async {
    _open(_day);
    await _appointments.then((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Row(
        children: [
          IconButton(onPressed: () => _open(moveCalendar(_view, _day, -1)), icon: const Icon(Icons.chevron_left), tooltip: t('Précédent', 'Previous')),
          Expanded(
            child: Text(_title(), textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium),
          ),
          IconButton(onPressed: () => _open(moveCalendar(_view, _day, 1)), icon: const Icon(Icons.chevron_right), tooltip: t('Suivant', 'Next')),
        ],
      ),
      SegmentedButton<CalendarView>(
        segments: [
          ButtonSegment(value: CalendarView.day, label: Text(t('Jour', 'Day'))),
          ButtonSegment(value: CalendarView.week, label: Text(t('Semaine', 'Week'))),
          ButtonSegment(value: CalendarView.month, label: Text(t('Mois', 'Month'))),
        ],
        selected: {_view},
        showSelectedIcon: false,
        onSelectionChanged: (view) => _open(_day, view.first),
      ),
      const SizedBox(height: 8),
      Wrap(
        spacing: 8,
        children: [
          ChoiceChip(label: Text(t('Moi', 'Me')), selected: !_everyone, onSelected: (_) => setState(() => _everyone = false)),
          ChoiceChip(label: Text(t('Toute l’équipe', 'Whole team')), selected: _everyone, onSelected: (_) => setState(() => _everyone = true)),
          if (_day != _today) ActionChip(label: Text(t('Aujourd’hui', 'Today')), onPressed: () => _open(_today)),
        ],
      ),
      Expanded(
        child: Loaded(
          future: _appointments,
          retry: () => _open(_day),
          builder: (all) {
            final shown = [
              for (final a in all)
                // Les annulés seulement dans la vue jour, comme dans l'app web.
                if ((_everyone || a.employeeId == _me.id) && (_view == CalendarView.day || a.status != 'cancelled')) a,
            ];
            return RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(12),
                children: [
                  if (_view == CalendarView.month) _month(shown),
                  if (shown.isEmpty && _view != CalendarView.month)
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Text(t('Aucun rendez-vous.', 'No appointments.'), textAlign: TextAlign.center),
                    ),
                  if (_view != CalendarView.month)
                    for (final (i, a) in shown.indexed) ...[
                      if (_view == CalendarView.week && (i == 0 || shown[i - 1].date != a.date))
                        Padding(
                          padding: const EdgeInsets.only(top: 8, bottom: 8),
                          child: Text(longDate(a.date), style: Theme.of(context).textTheme.titleSmall),
                        ),
                      Padding(padding: const EdgeInsets.only(bottom: 8), child: _tile(context, a)),
                    ],
                ],
              ),
            );
          },
        ),
      ),
    ],
  );

  String _title() => switch (_view) {
    CalendarView.day => longDate(_day),
    CalendarView.week => '${shortDate(calendarDays(_view, _day).first)} – ${shortDate(calendarDays(_view, _day).last)}',
    CalendarView.month => monthName(_day),
  };

  /// Un mois : le nombre de rendez-vous par jour ; toucher un jour l'ouvre.
  Widget _month(List<Appointment> shown) {
    final days = calendarDays(CalendarView.month, _day);
    return GridView(
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 7, mainAxisExtent: 64),
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      children: [
        for (final day in days.take(7))
          Center(
            child: Text(weekday(day), style: const TextStyle(fontSize: 12, color: NessColors.muted)),
          ),
        for (final day in days) _monthDay(day, shown.where((a) => a.date == day).length),
      ],
    );
  }

  Widget _monthDay(String day, int count) => Semantics(
    button: true,
    label: '${longDate(day)}, $count ${t('rendez-vous', count == 1 ? 'appointment' : 'appointments')}',
    excludeSemantics: true,
    child: InkWell(
      onTap: () => _open(day, CalendarView.day),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        margin: const EdgeInsets.all(2),
        decoration: day == _today
            ? BoxDecoration(
                border: Border.all(color: NessColors.accent, width: 2),
                borderRadius: BorderRadius.circular(12),
              )
            : null,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 4,
          children: [
            Text('${int.parse(day.substring(8))}', style: TextStyle(color: day.substring(0, 7) == _day.substring(0, 7) ? null : NessColors.muted)),
            count == 0 ? const SizedBox(height: 22) : Tag('$count'),
          ],
        ),
      ),
    ),
  );

  Widget _tile(BuildContext context, Appointment a) {
    final cancelled = a.status == 'cancelled';
    return Card(
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => ClientPage(session: widget.session, id: a.clientId, name: a.clientName),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 4,
            children: [
              Text(
                '${a.time} – ${a.endTime}',
                style: TextStyle(fontWeight: FontWeight.w600, decoration: cancelled ? TextDecoration.lineThrough : null),
              ),
              Text(a.clientName, style: Theme.of(context).textTheme.titleMedium),
              Text(_everyone ? '${a.serviceName}, ${t('avec', 'with')} ${a.employeeName}' : a.serviceName, style: const TextStyle(color: NessColors.muted)),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  if (cancelled) Tag(t('Annulé', 'Cancelled')),
                  if (a.status == 'no-show') Tag(t('Absent', 'No-show'), alert: true),
                  if (a.hasHealthAlert) Tag(t('Alerte santé', 'Health alert'), alert: true),
                  if (a.missingForms > 0 && a.status == 'booked') Tag(t('Formulaire à remplir', 'Form to complete'), alert: true),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
