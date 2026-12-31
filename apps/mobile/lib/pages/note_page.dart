import 'package:material_ui/material_ui.dart';

import '../center_time.dart';
import '../i18n.dart';
import '../models.dart';
import '../session.dart';
import '../widgets.dart';

/// Nouvelle note de soin, ou correction de [note]. Retourne vrai si elle est enregistrée.
class NotePage extends StatefulWidget {
  const NotePage({super.key, required this.session, required this.clientId, required this.clientName, this.note});

  final Session session;
  final String clientId;
  final String clientName;
  final Note? note;

  @override
  State<NotePage> createState() => _NotePageState();
}

class _NotePageState extends State<NotePage> {
  late final _text = TextEditingController(text: widget.note?.text);
  bool _saving = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final api = widget.session.api;
      final text = _text.text.trim();
      await switch (widget.note) {
        final note? => api.editNote(widget.clientId, note.id, text),
        null => api.addNote(widget.clientId, text),
      };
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
        title: Text(widget.note == null ? t('Abandonner cette note ?', 'Discard this note?') : t('Abandonner vos changements ?', 'Discard your changes?')),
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
      final unchanged = _text.text.trim() == (widget.note?.text ?? '');
      return PopScope<bool>(
        canPop: unchanged,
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
                  Text(switch (widget.note?.editableUntil) {
                    final until? =>
                      '${t('Correction possible jusqu’à', 'You can correct this note until')} ${timeIn(widget.session.profile!.timeZone, until)}.',
                    null => t('Vous pourrez corriger la note pendant 60 minutes.', 'You can correct the note for 60 minutes.'),
                  }),
                  Expanded(
                    child: TextField(
                      controller: _text,
                      autofocus: true,
                      expands: true,
                      maxLines: null,
                      maxLength: 10000,
                      textAlignVertical: TextAlignVertical.top,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: InputDecoration(hintText: widget.note == null ? t('Nouvelle note', 'New note') : null),
                    ),
                  ),
                  FilledButton(onPressed: empty || unchanged || _saving ? null : _save, child: Text(t('Enregistrer', 'Save'))),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}
