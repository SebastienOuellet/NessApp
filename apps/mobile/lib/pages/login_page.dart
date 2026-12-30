import 'package:material_ui/material_ui.dart';

import '../i18n.dart';
import '../models.dart';
import '../session.dart';
import '../widgets.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.session});

  final Session session;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  late Future<List<Json>> _accounts = widget.session.api.devAccounts();

  Future<void> _signIn(String email) async {
    try {
      await widget.session.signIn(email);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Column(
        children: [
          const SizedBox(height: 40),
          Image.asset('assets/logo.png', height: 88, excludeFromSemantics: true),
          const SizedBox(height: 12),
          Text('NessApp', style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 24),
          Text(t('Comptes fictifs', 'Demo accounts')),
          Expanded(
            child: Loaded(
              future: _accounts,
              retry: () => setState(() {
                _accounts = widget.session.api.devAccounts();
              }),
              builder: (accounts) => ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final a in accounts.where((a) => a['role'] != 'superadmin'))
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: OutlinedButton(
                        onPressed: () => _signIn(a['email'] as String),
                        child: Text('${a['center']}, ${a['role'] == 'owner' ? t('Responsable', 'Manager') : t('Employé', 'Employee')}'),
                      ),
                    ),
                ],
              ),
            ),
          ),
          TextButton(onPressed: () => locale.value = locale.value == 'fr' ? 'en' : 'fr', child: Text(t('English', 'Français'))),
        ],
      ),
    ),
  );
}
