import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';

/// Étiquette ; [alert] pour ce qui demande de l'attention.
class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.alert = false});

  final String text;
  final bool alert;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
    decoration: BoxDecoration(color: alert ? NessColors.alertLight : NessColors.tag, borderRadius: BorderRadius.circular(20)),
    child: Text(text, style: TextStyle(fontSize: 12, color: alert ? NessColors.alert : NessColors.text)),
  );
}

/// Résultat d'un appel : chargement, erreur avec « Réessayer », ou contenu.
class Loaded<T> extends StatelessWidget {
  const Loaded({super.key, required this.future, required this.retry, required this.builder});

  final Future<T> future;
  final VoidCallback retry;
  final Widget Function(T data) builder;

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
    future: future,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
      if (snapshot.hasError) {
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 16,
              children: [
                Text(messageOf(snapshot.error!), textAlign: TextAlign.center),
                FilledButton(onPressed: retry, child: Text(t('Réessayer', 'Try again'))),
              ],
            ),
          ),
        );
      }
      return builder(snapshot.data as T);
    },
  );
}

void showError(BuildContext context, Object error) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(messageOf(error)), backgroundColor: NessColors.alert));
