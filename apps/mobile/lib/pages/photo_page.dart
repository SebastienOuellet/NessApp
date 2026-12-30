import 'package:material_ui/material_ui.dart';

import '../center_time.dart';
import '../models.dart';
import '../session.dart';
import '../widgets.dart';

/// Photo complète, agrandissable avec deux doigts.
class PhotoPage extends StatefulWidget {
  const PhotoPage({super.key, required this.session, required this.photo});

  final Session session;
  final Photo photo;

  @override
  State<PhotoPage> createState() => _PhotoPageState();
}

class _PhotoPageState extends State<PhotoPage> {
  late var _image = widget.session.api.photo(widget.photo.id);

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text('${instantIn(widget.session.profile!.timeZone, widget.photo.createdAt)}, ${widget.photo.author}', style: const TextStyle(fontSize: 15)),
    ),
    body: Loaded(
      future: _image,
      retry: () => setState(() {
        _image = widget.session.api.photo(widget.photo.id);
      }),
      builder: (bytes) => InteractiveViewer(maxScale: 6, child: Center(child: Image.memory(bytes))),
    ),
  );
}
