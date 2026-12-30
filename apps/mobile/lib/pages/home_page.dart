import 'package:material_ui/material_ui.dart';

import '../i18n.dart';
import '../session.dart';
import '../theme.dart';
import 'agenda_page.dart';
import 'clients_page.dart';

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.session});

  final Session session;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final me = session.profile!;
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(me.name, style: const TextStyle(fontSize: 17)),
            Text(me.centerName ?? '', style: const TextStyle(fontSize: 13, color: NessColors.muted)),
          ],
        ),
        actions: [
          TextButton(onPressed: session.toggleLocale, child: Text(t('English', 'Français'))),
          IconButton(onPressed: session.signOut, icon: const Icon(Icons.logout), tooltip: t('Quitter', 'Sign out')),
        ],
      ),
      body: me.centerName == null
          ? Center(child: Text(t('Utilisez l’app web pour gérer les centres.', 'Use the web app to manage centres.')))
          : Column(
              children: [
                if (!me.writable)
                  Container(
                    width: double.infinity,
                    color: NessColors.alertLight,
                    padding: const EdgeInsets.all(10),
                    child: Text(
                      t('Lecture seule : votre centre n’a pas d’abonnement actif.', 'Read-only: your centre has no active subscription.'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: NessColors.alert),
                    ),
                  ),
                Expanded(
                  child: IndexedStack(
                    index: _tab,
                    children: [
                      AgendaPage(session: session),
                      ClientsPage(session: session),
                    ],
                  ),
                ),
              ],
            ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.calendar_today), label: t('Agenda', 'Schedule')),
          NavigationDestination(icon: const Icon(Icons.people_outline), label: t('Clients', 'Clients')),
        ],
      ),
    );
  }
}
