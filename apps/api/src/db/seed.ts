import { searchKey, type Role } from '@nessapp/domain';
import { cipherContext } from '../clients/clients.service.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from './client.ts';
import { centers, clients, formTemplates, formVersions, users } from './schema.ts';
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
    await tx.insert(users).values([
      user('admin@nessapp.test', 'superadmin', 'Admin', 'NessApp', null),
      user('julie@lilas.test', 'owner', 'Julie', 'Lavoie', lilas!.id),
      user('emma@lilas.test', 'employee', 'Emma', 'Roy', lilas!.id),
      user('marc@erable.test', 'owner', 'Marc', 'Dubé', erable!.id),
    ]);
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
    await tx.insert(clients).values([
      client(lilas!.id, 'Éloïse', 'Côté', '819 555-0111', 'Allergie au latex.'),
      client(lilas!.id, 'Mélanie', 'Gagnon', '819 555-0112', null),
      client(lilas!.id, 'Sofia', 'Nguyen', '819 555-0113', 'Enceinte (2e trimestre) : pas de peeling.'),
      client(erable!.id, 'Catherine', 'Bélanger', '819 555-0211', null),
      client(erable!.id, 'David', 'Fortin', '819 555-0212', 'Diabète de type 1.'),
    ]);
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
  });
}
