import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'api.dart';
import 'i18n.dart';
import 'models.dart';

/// Fournisseur de connexion. Firebase s'ajoutera ici, une fois le projet créé (docs/secrets.md).
abstract interface class AuthPort {
  Future<String?> token();
  Future<void> signIn(String email);
  Future<void> signOut();
}

/// Comptes fictifs, sans mot de passe : l'API ne les accepte qu'en développement.
class DevAuth implements AuthPort {
  String? _email;

  @override
  Future<String?> token() async => _email == null ? null : 'dev:$_email';
  @override
  Future<void> signIn(String email) async => _email = email;
  @override
  Future<void> signOut() async => _email = null;
}

/// Qui est connecté. L'API décide de l'accès ; ici, seulement l'affichage.
class Session extends ChangeNotifier {
  Session(this._auth, {http.Client? client}) {
    api = Api(token: _auth.token, client: client);
  }

  final AuthPort _auth;
  late final Api api;
  Profile? profile;

  Future<void> signIn(String email) async {
    await _auth.signIn(email);
    try {
      profile = await api.me();
    } catch (_) {
      await _auth.signOut();
      rethrow;
    }
    locale.value = profile!.locale;
    notifyListeners();
  }

  Future<void> signOut() async {
    await _auth.signOut();
    profile = null;
    notifyListeners();
  }

  Future<void> toggleLocale() async {
    locale.value = locale.value == 'fr' ? 'en' : 'fr';
    // Au pire, l'ancienne langue revient à la prochaine connexion.
    await api.setLocale(locale.value).catchError((_) {});
  }
}
