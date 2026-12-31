import type { Routes } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from './core/auth.service';
import { allowed, guestOnly, signedInOnly } from './core/auth.guards';

/** Titres : « français | anglais », ou un seul s'il est pareil (ou réservé au super admin). */
export const routes: Routes = [
  { path: 'connexion', title: 'Connexion | Sign in', canMatch: [guestOnly], loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage) },
  { path: 'formulaire', title: 'Formulaire | Form', loadComponent: () => import('./features/forms/fill.page').then((m) => m.FillPage) },
  {
    path: '',
    canMatch: [signedInOnly],
    children: [
      { path: 'agenda', title: 'Agenda | Schedule', canMatch: [allowed('agenda:read')], loadComponent: () => import('./features/agenda/agenda.page').then((m) => m.AgendaPage) },
      {
        path: 'agenda/nouveau',
        title: 'Nouveau rendez-vous | New appointment',
        canMatch: [allowed('agenda:write')],
        loadComponent: () => import('./features/agenda/appointment-form.page').then((m) => m.AppointmentFormPage),
      },
      {
        path: 'agenda/:id/modifier',
        title: 'Déplacer le rendez-vous | Reschedule appointment',
        canMatch: [allowed('agenda:write')],
        loadComponent: () => import('./features/agenda/appointment-form.page').then((m) => m.AppointmentFormPage),
      },
      { path: 'centre/soins', title: 'Soins offerts | Services', canMatch: [allowed('agenda:write')], loadComponent: () => import('./features/center/services.page').then((m) => m.ServicesPage) },
      { path: 'clients', title: 'Clients', canMatch: [allowed('clients:read')], loadComponent: () => import('./features/clients/clients.page').then((m) => m.ClientsPage) },
      {
        path: 'clients/nouveau',
        title: 'Nouveau client | New client',
        canMatch: [allowed('clients:write')],
        loadComponent: () => import('./features/clients/client-form.page').then((m) => m.ClientFormPage),
      },
      { path: 'clients/:id', title: 'Dossier client | Client file', canMatch: [allowed('clients:read')], loadComponent: () => import('./features/clients/client.page').then((m) => m.ClientPage) },
      {
        path: 'clients/:id/modifier',
        title: 'Modifier le dossier | Edit file',
        canMatch: [allowed('clients:write')],
        loadComponent: () => import('./features/clients/client-form.page').then((m) => m.ClientFormPage),
      },
      { path: 'formulaires/:id', title: 'Formulaire rempli | Completed form', canMatch: [allowed('clients:read')], loadComponent: () => import('./features/forms/response.page').then((m) => m.ResponsePage) },
      { path: 'equipe', title: 'Équipe | Team', canMatch: [allowed('team:manage')], loadComponent: () => import('./features/team/team.page').then((m) => m.TeamPage) },
      { path: 'centre', title: 'Mon centre | My centre', canMatch: [allowed('center:manage')], loadComponent: () => import('./features/center/my-center.page').then((m) => m.MyCenterPage) },
      { path: 'journal', title: 'Journal d’accès | Access log', canMatch: [allowed('journal:read')], loadComponent: () => import('./features/journal/journal.page').then((m) => m.JournalPage) },
      { path: 'admin/centres', title: 'Centres', canMatch: [allowed('centers:manage')], loadComponent: () => import('./features/admin/centers.page').then((m) => m.CentersPage) },
      { path: 'admin/centres/:id', title: 'Centre', canMatch: [allowed('centers:manage')], loadComponent: () => import('./features/admin/center.page').then((m) => m.CenterPage) },
      {
        path: 'admin/formulaires',
        title: 'Formulaires de santé',
        canMatch: [allowed('centers:manage')],
        loadComponent: () => import('./features/admin/templates.page').then((m) => m.TemplatesPage),
      },
      {
        path: 'admin/formulaires/:id',
        title: 'Formulaire de santé',
        canMatch: [allowed('centers:manage')],
        loadComponent: () => import('./features/admin/template.page').then((m) => m.TemplatePage),
      },
      { path: 'admin/soins', title: 'Types de soins', canMatch: [allowed('centers:manage')], loadComponent: () => import('./features/admin/treatments.page').then((m) => m.TreatmentsPage) },
      { path: '**', redirectTo: () => inject(AuthService).home() },
    ],
  },
];
