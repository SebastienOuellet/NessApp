import type { Routes } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from './core/auth.service';
import { allowed, guestOnly, signedInOnly } from './core/auth.guards';

export const routes: Routes = [
  { path: 'connexion', title: 'Connexion', canMatch: [guestOnly], loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage) },
  {
    path: '',
    canMatch: [signedInOnly],
    children: [
      { path: 'clients', title: 'Clients', canMatch: [allowed('clients:read')], loadComponent: () => import('./features/clients/clients.page').then((m) => m.ClientsPage) },
      {
        path: 'clients/nouveau',
        title: 'Nouveau client',
        canMatch: [allowed('clients:write')],
        loadComponent: () => import('./features/clients/client-form.page').then((m) => m.ClientFormPage),
      },
      { path: 'clients/:id', title: 'Dossier client', canMatch: [allowed('clients:read')], loadComponent: () => import('./features/clients/client.page').then((m) => m.ClientPage) },
      {
        path: 'clients/:id/modifier',
        title: 'Modifier le dossier',
        canMatch: [allowed('clients:write')],
        loadComponent: () => import('./features/clients/client-form.page').then((m) => m.ClientFormPage),
      },
      { path: 'equipe', title: 'Équipe', canMatch: [allowed('team:manage')], loadComponent: () => import('./features/team/team.page').then((m) => m.TeamPage) },
      { path: 'journal', title: 'Journal d’accès', canMatch: [allowed('journal:read')], loadComponent: () => import('./features/journal/journal.page').then((m) => m.JournalPage) },
      { path: 'admin/centres', title: 'Centres', canMatch: [allowed('centers:manage')], loadComponent: () => import('./features/admin/centers.page').then((m) => m.CentersPage) },
      { path: 'admin/centres/:id', title: 'Centre', canMatch: [allowed('centers:manage')], loadComponent: () => import('./features/admin/center.page').then((m) => m.CenterPage) },
      { path: '**', redirectTo: () => inject(AuthService).home() },
    ],
  },
];
