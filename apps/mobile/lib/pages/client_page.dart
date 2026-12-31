import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../center_time.dart';
import '../i18n.dart';
import '../models.dart';
import '../session.dart';
import '../theme.dart';
import '../widgets.dart';
import 'note_page.dart';
import 'photo_page.dart';

/// Choix des photos, remplaçable dans les tests.
typedef PhotoPicker = Future<List<XFile>> Function(ImageSource source);

/// `imageQuality` force aussi la conversion en JPEG des photos HEIC d'un iPhone.
Future<List<XFile>> _pickPhotos(ImageSource source) async {
  const side = 2400.0, quality = 90;
  final picker = ImagePicker();
  if (source == ImageSource.gallery) return picker.pickMultiImage(maxWidth: side, maxHeight: side, imageQuality: quality, requestFullMetadata: false);
  final photo = await picker.pickImage(source: source, maxWidth: side, maxHeight: side, imageQuality: quality, requestFullMetadata: false);
  return [?photo];
}

/// Dossier d'un client : alerte, coordonnées, formulaires, notes de soin et photos.
class ClientPage extends StatefulWidget {
  const ClientPage({super.key, required this.session, required this.id, required this.name, this.pickPhotos = _pickPhotos});

  final Session session;
  final String id;
  final String name;
  final PhotoPicker pickPhotos;

  @override
  State<ClientPage> createState() => _ClientPageState();
}

typedef _File = (ClientFile, List<FormStatus>, List<Note>, List<Photo>);

class _ClientPageState extends State<ClientPage> {
  late final _api = widget.session.api;
  late final Profile _me = widget.session.profile!;
  late Future<_File> _file = _load();
  bool _sending = false;

  Future<_File> _load() =>
      (_api.client(widget.id), _api.forms(widget.id), _api.notes(widget.id), _api.photos(widget.id)).wait.onError<ParallelWaitError>((e, _) {
        final errors = e.errors as (AsyncError?, AsyncError?, AsyncError?, AsyncError?);
        throw (errors.$1 ?? errors.$2 ?? errors.$3 ?? errors.$4)!.error;
      });

  void _reload() => setState(() {
    _file = _load();
  });

  Future<void> _writeNote([Note? note]) async {
    final saved = await Navigator.of(context).push(
      MaterialPageRoute<bool>(
        builder: (_) => NotePage(session: widget.session, clientId: widget.id, clientName: widget.name, note: note),
      ),
    );
    if (saved == true && mounted) _reload();
  }

  Future<void> _addPhotos(ImageSource source) async {
    var sent = 0;
    try {
      final photos = await widget.pickPhotos(source);
      if (photos.isEmpty || !mounted) return;
      setState(() => _sending = true);
      for (final photo in photos) {
        await _api.addPhoto(widget.id, await photo.readAsBytes());
        sent++;
        // Copie temporaire de l'app : une photo de client ne traîne pas sur le téléphone.
        if (!kIsWeb) await File(photo.path).delete().then((_) {}, onError: (_) {});
      }
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) {
        setState(() => _sending = false);
        if (sent > 0) _reload();
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.name)),
    body: Loaded(
      future: _file,
      retry: _reload,
      builder: (file) {
        final (client, forms, notes, photos) = file;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (client.healthAlert case final alert?)
              Container(
                padding: const EdgeInsets.all(16),
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(color: NessColors.alertLight, borderRadius: BorderRadius.circular(12)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      t('Alerte santé', 'Health alert'),
                      style: const TextStyle(color: NessColors.alert, fontWeight: FontWeight.w600),
                    ),
                    Text(alert, style: const TextStyle(color: NessColors.alert)),
                  ],
                ),
              ),
            Text([client.phone, client.email].nonNulls.join('\n')),
            for (final form in forms)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Row(
                  children: [
                    Expanded(child: Text(form.name)),
                    form.upToDate
                        ? Tag(t('À jour', 'Up to date'))
                        : form.pending
                        ? Tag(t('En attente du client', 'Waiting for client'))
                        : Tag(t('À remplir', 'To complete'), alert: true),
                  ],
                ),
              ),
            _heading(t('Notes de soin', 'Treatment notes')),
            if (_me.writable) OutlinedButton.icon(onPressed: _writeNote, icon: const Icon(Icons.edit_note), label: Text(t('Ajouter une note', 'Add a note'))),
            if (notes.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t('Aucune note pour l’instant.', 'No notes yet.'))),
            for (final note in notes)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 4,
                      children: [
                        Text(
                          [
                            '${instantIn(_me.timeZone, note.createdAt)}, ${note.author}',
                            if (note.editedAt case final at?) '(${t('corrigée le', 'corrected')} ${instantIn(_me.timeZone, at)})',
                          ].join(' '),
                          style: const TextStyle(fontSize: 13, color: NessColors.muted),
                        ),
                        Text(note.text),
                        if (note.editableUntil case final until? when _me.writable)
                          TextButton.icon(
                            onPressed: () => _writeNote(note),
                            icon: const Icon(Icons.edit_outlined, size: 18),
                            label: Text('${t('Corriger, jusqu’à', 'Correct, until')} ${timeIn(_me.timeZone, until)}'),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            _heading('Photos'),
            if (_sending)
              const LinearProgressIndicator()
            else if (_me.writable)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  OutlinedButton.icon(
                    onPressed: () => _addPhotos(ImageSource.camera),
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: Text(t('Prendre une photo', 'Take a photo')),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => _addPhotos(ImageSource.gallery),
                    icon: const Icon(Icons.photo_library_outlined),
                    label: Text(t('Choisir', 'Choose')),
                  ),
                ],
              ),
            const SizedBox(height: 8),
            if (photos.isEmpty) Text(t('Aucune photo pour l’instant.', 'No photos yet.')),
            GridView.extent(
              maxCrossAxisExtent: 160,
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              children: [
                for (final photo in photos)
                  InkWell(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => PhotoPage(session: widget.session, photo: photo),
                      ),
                    ),
                    child: Image.memory(
                      photo.thumbnail,
                      fit: BoxFit.cover,
                      semanticLabel: '${t('Photo du', 'Photo from')} ${instantIn(_me.timeZone, photo.createdAt)}',
                    ),
                  ),
              ],
            ),
          ],
        );
      },
    ),
  );

  Widget _heading(String text) => Padding(
    padding: const EdgeInsets.only(top: 24, bottom: 8),
    child: Text(text, style: Theme.of(context).textTheme.titleLarge),
  );
}
