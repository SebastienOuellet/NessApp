import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:nessapp_mobile/center_time.dart';
import 'package:nessapp_mobile/i18n.dart';
import 'package:nessapp_mobile/main.dart';
import 'package:nessapp_mobile/pages/client_page.dart';
import 'package:nessapp_mobile/session.dart';

const _pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/// API en mémoire, qui garde les demandes reçues.
class FakeApi {
  final requests = <http.Request>[];
  final notes = <Map<String, Object>>[];
  var photos = 0;
  var writable = true;
  var online = true;

  Session session() => Session(DevAuth(), client: MockClient(_answer));

  Future<http.Response> _answer(http.Request request) async {
    if (!online) throw http.ClientException('hors ligne');
    requests.add(request);
    final path = request.url.path.replaceFirst('/api', '');
    Object? body;
    switch ((request.method, path)) {
      case ('GET', '/dev/comptes'):
        body = [
          {'email': 'emma@lilas.test', 'role': 'employee', 'center': 'Lilas'},
        ];
      case ('GET', '/me'):
        body = {
          'id': 'emma',
          'firstName': 'Emma',
          'lastName': 'Roy',
          'role': 'employee',
          'locale': 'fr',
          'center': {'name': 'Lilas', 'timeZone': 'America/Toronto', 'writable': writable},
        };
      case ('GET', '/rendez-vous'):
        body = [_appointment('Éloïse Côté', 'emma'), _appointment('Sofia Nguyen', 'julie')];
      case ('GET', '/clients/c1'):
        body = {'phone': '819 555-0111', 'email': null, 'healthAlert': 'Allergie au latex.'};
      case ('GET', '/clients/c1/formulaires'):
        body = <Object>[];
      case ('GET', '/clients/c1/notes'):
        body = notes;
      case ('POST', '/clients/c1/notes'):
        notes.add({
          'id': 'n1',
          'editableUntil': '2027-01-01T03:30:00.000Z',
          'createdAt': '2027-01-01T02:30:00.000Z',
          'author': 'Emma Roy',
          'text': (jsonDecode(request.body) as Map)['text'] as String,
        });
        return http.Response('', 204);
      case ('PUT', '/clients/c1/notes/n1'):
        notes.single['text'] = (jsonDecode(request.body) as Map)['text'] as String;
        return http.Response('', 204);
      case ('GET', '/clients/c1/photos'):
        body = [
          for (var i = 0; i < photos; i++)
            {'id': 'p$i', 'createdAt': '2027-01-01T02:30:00.000Z', 'author': 'Emma Roy', 'thumbnail': 'data:image/png;base64,$_pixel'},
        ];
      case ('POST', '/clients/c1/photos'):
        photos++;
        body = {'id': 'p'};
      case ('PUT', '/me/langue'):
        return http.Response('', 204);
      default:
        return http.Response.bytes(utf8.encode('{"error":"Adresse inconnue"}'), 404);
    }
    return http.Response.bytes(utf8.encode(jsonEncode(body)), 200);
  }

  Map<String, Object> _appointment(String client, String employee) => {
    'id': client,
    'date': '2026-12-30',
    'time': '09:00',
    'endTime': '10:00',
    'status': 'booked',
    'client': {'id': 'c1', 'name': client, 'hasHealthAlert': true},
    'service': {
      'name': {'fr': 'Soin du visage', 'en': 'Facial'},
    },
    'employee': {'id': employee, 'name': employee},
    'missingForms': <Object>[],
  };
}

void main() {
  late FakeApi api;

  setUpAll(prepareDates);
  setUp(() {
    api = FakeApi();
    locale.value = 'fr';
  });

  Future<void> signIn(WidgetTester tester) async {
    await tester.pumpWidget(NessApp(session: api.session()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lilas, Employé'));
    await tester.pumpAndSettle();
  }

  testWidgets('un employé voit sa journée, puis celle de l’équipe, en français et en anglais', (tester) async {
    await signIn(tester);
    expect(find.text('Éloïse Côté'), findsOneWidget);
    expect(find.text('Sofia Nguyen'), findsNothing);
    expect(api.requests.last.headers['Authorization'], 'Bearer dev:emma@lilas.test');
    await tester.tap(find.text('Toute l’équipe'));
    await tester.pumpAndSettle();
    expect(find.text('Sofia Nguyen'), findsOneWidget);
    await tester.tap(find.text('English'));
    await tester.pumpAndSettle();
    expect(find.text('Facial'), findsOneWidget);
    expect(api.requests.last.headers['Accept-Language'], 'en');
  });

  testWidgets('ajoute une note ; hors ligne, le texte reste', (tester) async {
    await signIn(tester);
    await tester.tap(find.text('Éloïse Côté'));
    await tester.pumpAndSettle();
    expect(find.text('Allergie au latex.'), findsOneWidget);
    await tester.tap(find.text('Ajouter une note'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Peau réactive.');
    await tester.pump();

    api.online = false;
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Le serveur ne répond pas'), findsOneWidget);
    expect(find.text('Peau réactive.'), findsOneWidget);

    api.online = true;
    ScaffoldMessenger.of(tester.element(find.byType(TextField))).clearSnackBars();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();
    // Heure du centre, pas du téléphone : 2 h 30 UTC = 21 h 30 la veille à Québec.
    expect(find.text('2026-12-31 21:30, Emma Roy'), findsOneWidget);
    expect(find.text('Peau réactive.'), findsOneWidget);

    await tester.tap(find.text('Corriger, jusqu’à 22:30'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Peau sèche.');
    await tester.pump();
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();
    expect(find.text('Peau sèche.'), findsOneWidget);
  });

  testWidgets('agenda de la semaine et du mois', (tester) async {
    await signIn(tester);
    await tester.tap(find.text('Semaine'));
    await tester.pumpAndSettle();
    expect(api.requests.last.url.queryParameters['days'], '7');
    expect(find.text('Mercredi 30 décembre 2026'), findsOneWidget);
    await tester.tap(find.text('Mois'));
    await tester.pumpAndSettle();
    expect(int.parse(api.requests.last.url.queryParameters['days']!) % 7, 0);
    await tester.tap(find.text('15'));
    await tester.pumpAndSettle();
    expect(api.requests.last.url.queryParameters['days'], '1');
    expect(api.requests.last.url.queryParameters['date'], endsWith('-15'));
  });

  testWidgets('demande avant d’abandonner une note commencée', (tester) async {
    await signIn(tester);
    await tester.tap(find.text('Éloïse Côté'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ajouter une note'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Début');
    await tester.pump();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Abandonner cette note ?'), findsOneWidget);
    await tester.tap(find.text('Continuer à écrire'));
    await tester.pumpAndSettle();
    expect(find.text('Début'), findsOneWidget);
  });

  testWidgets('envoie les photos choisies', (tester) async {
    final session = api.session();
    await tester.runAsync(() => session.signIn('emma@lilas.test'));
    final bytes = base64Decode(_pixel);
    await tester.pumpWidget(
      MaterialApp(
        home: ClientPage(
          session: session,
          id: 'c1',
          name: 'Éloïse Côté',
          pickPhotos: (_) async => [XFile.fromData(Uint8List.fromList(bytes)), XFile.fromData(bytes)],
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Choisir'));
    await tester.tap(find.text('Choisir'));
    // Lire puis supprimer les fichiers est du vrai temps, hors de l'horloge simulée.
    for (var i = 0; i < 20; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    await tester.pumpAndSettle();
    final sent = api.requests.where((r) => r.method == 'POST').toList();
    expect(sent.map((r) => r.headers['Content-Type']), ['image/jpeg', 'image/jpeg']);
    expect(sent.first.bodyBytes, bytes);
    expect(find.bySemanticsLabel(RegExp('Photo du')), findsNWidgets(2));
  });

  testWidgets('centre sans abonnement : consultation seulement', (tester) async {
    api.writable = false;
    await signIn(tester);
    expect(find.textContaining('Lecture seule'), findsOneWidget);
    await tester.tap(find.text('Éloïse Côté'));
    await tester.pumpAndSettle();
    expect(find.text('Allergie au latex.'), findsOneWidget);
    expect(find.text('Ajouter une note'), findsNothing);
    expect(find.text('Prendre une photo'), findsNothing);
  });

  testWidgets('serveur injoignable : message et nouvel essai', (tester) async {
    api.online = false;
    await tester.pumpWidget(NessApp(session: api.session()));
    await tester.pumpAndSettle();
    expect(find.textContaining('Le serveur ne répond pas'), findsOneWidget);
    api.online = true;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(find.text('Lilas, Employé'), findsOneWidget);
  });

  test('dates : changement d’heure et langue', () {
    expect(addDays('2027-03-13', 2), '2027-03-15');
    expect([calendarDays(CalendarView.week, '2026-12-30').first, calendarDays(CalendarView.week, '2026-12-30').last], ['2026-12-27', '2027-01-02']);
    final month = calendarDays(CalendarView.month, '2026-12-30');
    expect([month.length, month.first, month.last], [35, '2026-11-29', '2027-01-02']);
    expect(
      [
        for (final m in ['2026-02-10', '2026-05-10']) calendarDays(CalendarView.month, m).length,
      ],
      [28, 42],
    );
    expect(moveCalendar(CalendarView.month, '2027-01-31', 1), '2027-02-28');
    expect(moveCalendar(CalendarView.month, '2027-01-15', -1), '2026-12-15');
    expect(longDate('2027-01-01'), 'Vendredi 1 janvier 2027');
    locale.value = 'en';
    expect(longDate('2027-01-01'), contains('January'));
  });
}
