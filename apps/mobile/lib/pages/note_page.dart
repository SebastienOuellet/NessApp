import 'package:material_ui/material_ui.dart';

import '../i18n.dart';
import '../session.dart';
import '../widgets.dart';

/// Nouvelle note de soin. Retourne vrai si elle est enregistrée.
class NotePage extends StatefulWidget {
  const NotePage({super.key, required this.session, required this.clientId, required this.clientName});

  final Session session;
  final String clientId;
  final String clientName;

  @override
  State<NotePage> createState() => _NotePageState();
}

class _NotePageState extends State<NotePage> {
  final _text = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await widget.session.api.addNote(widget.clientId, _text.text.trim());
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      // Le texte reste à l'écran : rien n'est perdu si le réseau coupe.
      if (!mounted) return;
      setState(() => _saving = false);
      showError(context, e);
    }
  }

  Future<void> _confirmLeave() async {
    final leave = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(t('Abandonner cette note ?', 'Discard this note?')),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(t('Continuer à écrire', 'Keep writing'))),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text(t('Abandonner', 'Discard'))),
        ],
      ),
    );
    if (leave == true && mounted) Navigator.of(context).pop(false);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _text,
    builder: (context, _) {
      final empty = _text.text.trim().isEmpty;
      return PopScope<bool>(
        canPop: empty,
        onPopInvokedWithResult: (popped, _) {
          if (!popped && !_saving) _confirmLeave();
        },
        child: Scaffold(
          appBar: AppBar(title: Text(widget.clientName)),
          body: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 12,
                children: [
                  Text(
                    t(
                      'Une note ne se modifie plus après : pour corriger, ajoutez-en une autre.',
                      'A note cannot be edited later: to correct it, add another one.',
                    ),
                  ),
                  Expanded(
                    child: TextField(
                      controller: _text,
                      autofocus: true,
                      expands: true,
                      maxLines: null,
                      maxLength: 10000,
                      textAlignVertical: TextAlignVertical.top,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: InputDecoration(hintText: t('Nouvelle note', 'New note')),
                    ),
                  ),
                  FilledButton(onPressed: empty || _saving ? null : _save, child: Text(t('Enregistrer', 'Save'))),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}
