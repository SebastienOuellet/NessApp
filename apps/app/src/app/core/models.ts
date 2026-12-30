import type { CenterStatus, Locale, Role } from '@nessapp/domain';

export interface Profile {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly center: { readonly id: string; readonly name: string } | null;
  readonly impersonator: { readonly email: string; readonly expiresAt: string } | null;
}

export interface ClientSummary {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly hasHealthAlert: boolean;
}

export interface ClientInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly address: string | null;
  readonly locale: Locale;
  readonly healthAlert: string | null;
}

export interface Client extends ClientInput {
  readonly id: string;
  readonly createdAt: string;
  readonly archivedAt: string | null;
}

export interface Member {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly disabled: boolean;
}

export type Person = Pick<Member, 'firstName' | 'lastName' | 'email'>;

export interface CenterSummary {
  readonly id: string;
  readonly name: string;
  readonly status: CenterStatus;
  readonly createdAt: string;
  readonly clients: number;
  readonly users: number;
}

export interface CenterDetail extends Pick<CenterSummary, 'id' | 'name' | 'status' | 'createdAt'> {
  readonly users: readonly Member[];
}

export interface JournalEntry {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly entity: string;
  readonly entityId: string;
  readonly label: string | null;
  readonly actor: string;
  readonly support: boolean;
}
