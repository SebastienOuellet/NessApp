import { describe, expect, it } from 'vitest';
import { can, PERMISSIONS, searchKey } from '../src/index.js';

describe('droits', () => {
  it("l'employé consulte et ajoute ses notes, sans rien modifier d'autre", () => {
    expect(PERMISSIONS.filter((p) => can('employee', p))).toEqual(['clients:read', 'notes:write', 'agenda:read']);
  });

  it("le super admin n'a aucun accès direct aux dossiers", () => {
    expect(PERMISSIONS.filter((p) => can('superadmin', p))).toEqual(['centers:manage']);
  });

  it('le responsable ne gère pas les autres centres', () => {
    expect(can('owner', 'centers:manage')).toBe(false);
  });
});

it('clé de recherche sans accents, majuscules ni espaces en trop', () => {
  expect(searchKey('  Éloïse   CÔTÉ ')).toBe('eloise cote');
});
