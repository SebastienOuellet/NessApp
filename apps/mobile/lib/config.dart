import 'package:flutter/foundation.dart';

/// Adresse de l'API : `--dart-define=API_URL=https://…/api`.
/// Par défaut l'API locale ; sur un téléphone branché, lancer d'abord `adb reverse tcp:3400 tcp:3400`.
final Uri apiUrl = kIsWeb ? Uri.base.resolve('/api') : Uri.parse(const String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3400/api'));
