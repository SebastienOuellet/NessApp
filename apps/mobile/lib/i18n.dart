import 'package:flutter/widgets.dart';

/// Langue de l'interface : `fr` ou `en`. Celle du profil dès la connexion.
final ValueNotifier<String> locale = ValueNotifier(WidgetsBinding.instance.platformDispatcher.locale.languageCode == 'en' ? 'en' : 'fr');

/// Les deux langues côte à côte, comme dans l'app web.
String t(String fr, String en) => locale.value == 'en' ? en : fr;
