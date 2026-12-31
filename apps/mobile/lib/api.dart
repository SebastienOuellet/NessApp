import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'config.dart';
import 'i18n.dart';
import 'models.dart';

/// Refus de l'API, ou serveur injoignable. [message] est affichable tel quel, dans la langue de la personne.
class ApiException implements Exception {
  const ApiException(this.message);

  final String message;
}

String messageOf(Object error) => error is ApiException ? error.message : t('Erreur inattendue. Réessayez.', 'Unexpected error. Try again.');

/// Appels à l'API NessApp.
class Api {
  Api({required this.token, http.Client? client}) : _client = client ?? http.Client();

  final Future<String?> Function() token;
  final http.Client _client;

  Future<Profile> me() async => Profile.fromJson(await _json('GET', '/me') as Json);
  Future<void> setLocale(String value) => _send('PUT', '/me/langue', body: {'locale': value});

  /// Comptes fictifs ; vide quand l'API n'est pas en développement.
  Future<List<Json>> devAccounts() async => (await _json('GET', '/dev/comptes') as List).cast<Json>();

  Future<List<Appointment>> days(String first, int count) => _list('/rendez-vous?date=$first&days=$count', Appointment.fromJson);

  Future<List<ClientSummary>> searchClients(String q) async {
    final page = await _json('GET', '/clients?${Uri(queryParameters: {'q': q}).query}') as Json;
    return [for (final c in page['clients'] as List) ClientSummary.fromJson(c as Json)];
  }

  Future<ClientFile> client(String id) async => ClientFile.fromJson(await _json('GET', '/clients/$id') as Json);
  Future<List<Note>> notes(String clientId) => _list('/clients/$clientId/notes', Note.fromJson);
  Future<void> addNote(String clientId, String text) => _send('POST', '/clients/$clientId/notes', body: {'text': text});
  Future<void> editNote(String clientId, String id, String text) => _send('PUT', '/clients/$clientId/notes/$id', body: {'text': text});
  Future<List<FormStatus>> forms(String clientId) => _list('/clients/$clientId/formulaires', FormStatus.fromJson);
  Future<List<Photo>> photos(String clientId) => _list('/clients/$clientId/photos', Photo.fromJson);
  Future<void> addPhoto(String clientId, Uint8List image) => _send('POST', '/clients/$clientId/photos', file: image);
  Future<Uint8List> photo(String id) async => (await _send('GET', '/photos/$id')).bodyBytes;

  Future<List<T>> _list<T>(String path, T Function(Json) read) async => [for (final item in await _json('GET', path) as List) read(item as Json)];

  Future<dynamic> _json(String method, String path) async => jsonDecode(utf8.decode((await _send(method, path)).bodyBytes));

  Future<http.Response> _send(String method, String path, {Object? body, Uint8List? file}) async {
    final http.Response response;
    try {
      final request = http.Request(method, Uri.parse('$apiUrl$path'));
      request.headers['Accept-Language'] = locale.value;
      final value = await token();
      if (value != null) request.headers['Authorization'] = 'Bearer $value';
      if (body != null) {
        request.headers['Content-Type'] = 'application/json';
        request.body = jsonEncode(body);
      } else if (file != null) {
        // L'API reconnaît elle-même le vrai format.
        request.headers['Content-Type'] = 'image/jpeg';
        request.bodyBytes = file;
      }
      response = await _client.send(request).then(http.Response.fromStream).timeout(Duration(seconds: file == null ? 20 : 90));
    } catch (_) {
      throw ApiException(t('Le serveur ne répond pas. Vérifiez votre connexion.', 'The server is not responding. Check your connection.'));
    }
    if (response.statusCode < 400) return response;
    String? message;
    try {
      message = (jsonDecode(utf8.decode(response.bodyBytes)) as Json)['error'] as String?;
    } catch (_) {
      // Page d'erreur d'un intermédiaire, pas de l'API.
    }
    throw ApiException(message ?? '${t('Erreur', 'Error')} ${response.statusCode}');
  }
}
