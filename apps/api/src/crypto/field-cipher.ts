import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Chiffrement des renseignements de santé : AES-256-GCM, une IV aléatoire par valeur.
 * Format : `v1.<iv>.<tag>.<données>` en base64 ; le préfixe permettra une rotation de clé.
 *
 * `context` (ex. `clients.health_alert:<id du client>`) est authentifié avec la valeur : une valeur copiée dans le
 * dossier d'un autre client est refusée, même par quelqu'un qui peut écrire dans la base.
 *
 * La clé (`DATA_ENCRYPTION_KEY`) vit dans dotenvx, jamais en base : une copie de la base seule ne révèle rien.
 * Perdre la clé = perdre ces champs.
 */
export class FieldCipher {
  private readonly key: Buffer;

  constructor(keyBase64: string) {
    this.key = Buffer.from(keyBase64, 'base64');
    if (this.key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY : 32 octets en base64 attendus');
  }

  encrypt(plain: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', ...[iv, cipher.getAuthTag(), data].map((b) => b.toString('base64'))].join('.');
  }

  decrypt(stored: string, context: string): string {
    const [version, iv, tag, data] = stored.split('.');
    if (version !== 'v1' || !iv || !tag || data === undefined) throw new Error('Valeur chiffrée illisible');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'), { authTagLength: 16 })
      .setAAD(Buffer.from(context))
      .setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  }

  /** Même protection pour un fichier. Format : version (1 octet), IV (12), étiquette (16), données. */
  encryptBytes(plain: Buffer, context: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([Buffer.of(1), iv, cipher.getAuthTag(), data]);
  }

  decryptBytes(stored: Buffer, context: string): Buffer {
    if (stored[0] !== 1 || stored.length < 29) throw new Error('Fichier chiffré illisible');
    const decipher = createDecipheriv('aes-256-gcm', this.key, stored.subarray(1, 13), { authTagLength: 16 })
      .setAAD(Buffer.from(context))
      .setAuthTag(stored.subarray(13, 29));
    return Buffer.concat([decipher.update(stored.subarray(29)), decipher.final()]);
  }
}

/** Clé FICTIVE : développement et tests, données fictives seulement. `readConfig` l'interdit en production. */
export const DEV_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
