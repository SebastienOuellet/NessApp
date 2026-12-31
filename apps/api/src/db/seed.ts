import { addDays, searchKey, toInstant, toLocalTime, type Role } from '@nessapp/domain';
import { cipherContext } from '../clients/clients.service.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from './client.ts';
import { appointments, centers, clients, formTemplates, formVersions, services, treatmentForms, treatments, users } from './schema.ts';
import { PEELING, WAXING } from './seed-forms.ts';

/** Données FICTIVES : deux centres, pour voir tout de suite qu'aucun ne voit l'autre. Ne fait rien si la base n'est pas vide. */
export async function seedDev(db: Db, cipher: FieldCipher): Promise<void> {
  if ((await db.select({ id: centers.id }).from(centers).limit(1)).length > 0) return;
  await db.transaction(async (tx) => {
    const [lilas, erable] = await tx
      .insert(centers)
      .values([{ name: 'Esthétique Lilas', phone: '819 555-0100' }, { name: 'Spa de l’Érable', phone: '819 555-0200' }])
      .returning();
    const user = (email: string, role: Role, firstName: string, lastName: string, centerId: string | null) => ({ email, role, firstName, lastName, centerId });
    const staff = await tx.insert(users).values([
      user('admin@nessapp.test', 'superadmin', 'Admin', 'NessApp', null),
      user('julie@lilas.test', 'owner', 'Julie', 'Lavoie', lilas!.id),
      user('emma@lilas.test', 'employee', 'Emma', 'Roy', lilas!.id),
      user('marc@erable.test', 'owner', 'Marc', 'Dubé', erable!.id),
    ]).returning();
    const client = (centerId: string, firstName: string, lastName: string, phone: string, healthAlert: string | null) => {
      const id = crypto.randomUUID();
      const email = `${searchKey(firstName)}.${searchKey(lastName)}@exemple.test`;
      return {
        id,
        centerId,
        firstName,
        lastName,
        email,
        phone,
        search: searchKey(`${firstName} ${lastName} ${email} ${phone}`),
        healthAlertEncrypted: healthAlert && cipher.encrypt(healthAlert, cipherContext(id)),
      };
    };
    const people = await tx.insert(clients).values([
      client(lilas!.id, 'Éloïse', 'Côté', '819 555-0111', 'Allergie au latex.'),
      client(lilas!.id, 'Mélanie', 'Gagnon', '819 555-0112', null),
      client(lilas!.id, 'Sofia', 'Nguyen', '819 555-0113', 'Enceinte (2e trimestre) : pas de peeling.'),
      client(erable!.id, 'Catherine', 'Bélanger', '819 555-0211', null),
      client(erable!.id, 'David', 'Fortin', '819 555-0212', 'Diabète de type 1.'),
    ]).returning();
    const [peeling, waxing] = await tx
      .insert(formTemplates)
      .values([
        { nameFr: 'Peeling chimique', nameEn: 'Chemical peel', validityMonths: null },
        { nameFr: 'Épilation', nameEn: 'Hair removal', validityMonths: 6 },
      ])
      .returning();
    const publishedAt = new Date();
    await tx.insert(formVersions).values([
      { templateId: peeling!.id, number: 1, definition: PEELING, publishedAt },
      { templateId: waxing!.id, number: 1, definition: WAXING, publishedAt },
    ]);

    // Les types de soins viennent des migrations.
    const types = new Map((await tx.select().from(treatments)).map((row) => [row.nameFr, row.id]));
    await tx.insert(treatmentForms).values([
      { treatmentId: types.get('Peeling')!, templateId: peeling!.id },
      { treatmentId: types.get('Épilation à la cire')!, templateId: waxing!.id },
      { treatmentId: types.get('Épilation au sucre')!, templateId: waxing!.id },
    ]);
    const service = (centerId: string, type: string, nameFr: string, nameEn: string, durationMinutes: number) => ({ centerId, treatmentId: types.get(type)!, nameFr, nameEn, durationMinutes });
    const [peel, legs, facial] = await tx
      .insert(services)
      .values([
        service(lilas!.id, 'Peeling', 'Peeling chimique', 'Chemical peel', 60),
        service(lilas!.id, 'Épilation à la cire', 'Épilation des jambes', 'Leg waxing', 45),
        service(lilas!.id, 'Soin du visage', 'Soin du visage', 'Facial', 75),
        service(erable!.id, 'Massage', 'Massage suédois', 'Swedish massage', 60),
      ])
      .returning();
    const today = toLocalTime(new Date(), lilas!.timeZone).date;
    const appointment = (client: number, serviceRow: typeof peel, employee: number, days: number, time: string) => {
      const startsAt = toInstant({ date: addDays(today, days), time }, lilas!.timeZone)!;
      return { centerId: lilas!.id, clientId: people[client]!.id, serviceId: serviceRow!.id, employeeId: staff[employee]!.id, startsAt, endsAt: new Date(startsAt.getTime() + serviceRow!.durationMinutes * 60_000) };
    };
    await tx.insert(appointments).values([
      appointment(0, facial, 2, 0, '09:00'),
      appointment(2, facial, 1, 0, '13:30'),
      appointment(0, legs, 2, 2, '10:00'),
    ]);
  });
}
