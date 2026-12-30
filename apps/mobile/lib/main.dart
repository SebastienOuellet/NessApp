import 'package:flutter/foundation.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';
import 'package:timezone/data/latest_10y.dart';

import 'i18n.dart';
import 'pages/home_page.dart';
import 'pages/login_page.dart';
import 'session.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (kReleaseMode) throw StateError('Connexion Firebase pas encore configurée : aucune version publiable.');
  await prepareDates();
  runApp(NessApp(session: Session(DevAuth())));
}

Future<void> prepareDates() async {
  initializeTimeZones();
  await initializeDateFormatting();
}

class NessApp extends StatelessWidget {
  const NessApp({super.key, required this.session});

  final Session session;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([session, locale]),
    // Clé : tout l'écran repart à neuf quand la langue ou la personne change.
    builder: (context, _) => MaterialApp(
      key: ValueKey((locale.value, session.profile?.id)),
      title: 'NessApp',
      debugShowCheckedModeBanner: false,
      theme: nessTheme(),
      locale: Locale(locale.value, 'CA'),
      supportedLocales: const [Locale('fr', 'CA'), Locale('en', 'CA')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: session.profile == null ? LoginPage(session: session) : HomePage(session: session),
    ),
  );
}
