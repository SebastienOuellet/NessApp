import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../i18n.dart';
import '../models.dart';
import '../session.dart';
import '../widgets.dart';
import 'client_page.dart';

class ClientsPage extends StatefulWidget {
  const ClientsPage({super.key, required this.session});

  final Session session;

  @override
  State<ClientsPage> createState() => _ClientsPageState();
}

class _ClientsPageState extends State<ClientsPage> {
  final _query = TextEditingController();
  Timer? _timer;
  late Future<List<ClientSummary>> _clients = _load();

  @override
  void dispose() {
    _timer?.cancel();
    _query.dispose();
    super.dispose();
  }

  Future<List<ClientSummary>> _load() => widget.session.api.searchClients(_query.text.trim());

  void _search() => setState(() {
    _clients = _load();
  });

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Padding(
        padding: const EdgeInsets.all(12),
        child: TextField(
          controller: _query,
          decoration: InputDecoration(prefixIcon: const Icon(Icons.search), labelText: t('Nom, courriel ou téléphone', 'Name, email or phone')),
          onChanged: (_) {
            _timer?.cancel();
            _timer = Timer(const Duration(milliseconds: 250), _search);
          },
        ),
      ),
      Expanded(
        child: Loaded(
          future: _clients,
          retry: _search,
          builder: (clients) => clients.isEmpty
              ? Center(child: Text(t('Aucun client.', 'No clients.')))
              : ListView.separated(
                  itemCount: clients.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    final c = clients[i];
                    return ListTile(
                      title: Text(c.name),
                      subtitle: c.phone == null ? null : Text(c.phone!),
                      trailing: c.hasHealthAlert ? Tag(t('Alerte santé', 'Health alert'), alert: true) : null,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => ClientPage(session: widget.session, id: c.id, name: c.name),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ),
    ],
  );
}
