import 'dart:typed_data';

import 'i18n.dart';

typedef Json = Map<String, dynamic>;

String _name(Json localized) => localized[locale.value] as String;

class Profile {
  Profile.fromJson(Json j)
    : id = j['id'] as String,
      name = '${j['firstName']} ${j['lastName']}'.trim(),
      role = j['role'] as String,
      locale = j['locale'] as String,
      centerName = (j['center'] as Json?)?['name'] as String?,
      timeZone = (j['center'] as Json?)?['timeZone'] as String? ?? 'America/Toronto',
      writable = (j['center'] as Json?)?['writable'] as bool? ?? false;

  final String id;
  final String name;
  final String role;
  final String locale;

  /// Null : super admin, qui travaille dans l'app web.
  final String? centerName;
  final String timeZone;

  /// Faux : centre sans abonnement, en lecture seule. L'API refuse de toute façon.
  final bool writable;
}

class Appointment {
  Appointment.fromJson(Json j)
    : id = j['id'] as String,
      date = j['date'] as String,
      time = j['time'] as String,
      endTime = j['endTime'] as String,
      status = j['status'] as String,
      clientId = (j['client'] as Json)['id'] as String,
      clientName = (j['client'] as Json)['name'] as String,
      hasHealthAlert = (j['client'] as Json)['hasHealthAlert'] as bool,
      serviceName = _name((j['service'] as Json)['name'] as Json),
      employeeId = (j['employee'] as Json)['id'] as String,
      employeeName = (j['employee'] as Json)['name'] as String,
      missingForms = (j['missingForms'] as List).length;

  final String id;
  final String date;
  final String time;
  final String endTime;

  /// `booked`, `cancelled` ou `no-show`.
  final String status;
  final String clientId;
  final String clientName;
  final bool hasHealthAlert;
  final String serviceName;
  final String employeeId;
  final String employeeName;
  final int missingForms;
}

class ClientSummary {
  ClientSummary.fromJson(Json j)
    : id = j['id'] as String,
      name = '${j['firstName']} ${j['lastName']}',
      phone = j['phone'] as String?,
      hasHealthAlert = j['hasHealthAlert'] as bool;

  final String id;
  final String name;
  final String? phone;
  final bool hasHealthAlert;
}

class ClientFile {
  ClientFile.fromJson(Json j) : phone = j['phone'] as String?, email = j['email'] as String?, healthAlert = j['healthAlert'] as String?;

  final String? phone;
  final String? email;
  final String? healthAlert;
}

class Note {
  Note.fromJson(Json j)
    : id = j['id'] as String,
      createdAt = j['createdAt'] as String,
      editedAt = j['editedAt'] as String?,
      editableUntil = j['editableUntil'] as String?,
      author = j['author'] as String,
      text = j['text'] as String;

  final String id;
  final String createdAt;
  final String? editedAt;

  /// Pour la personne connectée ; null = la note est définitive.
  final String? editableUntil;
  final String author;
  final String text;
}

class Photo {
  Photo.fromJson(Json j)
    : id = j['id'] as String,
      createdAt = j['createdAt'] as String,
      author = j['author'] as String,
      thumbnail = UriData.parse(j['thumbnail'] as String).contentAsBytes();

  final String id;
  final String createdAt;
  final String author;
  final Uint8List thumbnail;
}

class FormStatus {
  FormStatus.fromJson(Json j) : name = _name(j['name'] as Json), upToDate = j['reason'] == null, pending = j['pendingUntil'] != null;

  final String name;
  final bool upToDate;

  /// Un lien est déjà parti chez le client.
  final bool pending;
}
