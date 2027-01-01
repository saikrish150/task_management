import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { AppShellComponent } from './shared/layout/app-shell/app-shell.component';

export const routes: Routes = [
  {
    path: 'auth',
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'login' },
      {
        path: 'login',
        canActivate: [guestGuard],
        title: 'Sign in — Second Brain',
        loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent)
      },
      {
        path: 'signup',
        canActivate: [guestGuard],
        title: 'Create account — Second Brain',
        loadComponent: () => import('./features/auth/signup/signup.component').then((m) => m.SignupComponent)
      },
      {
        path: 'forgot-password',
        canActivate: [guestGuard],
        title: 'Reset password — Second Brain',
        loadComponent: () => import('./features/auth/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent)
      },
      {
        path: 'reset-password',
        title: 'Set new password — Second Brain',
        loadComponent: () => import('./features/auth/reset-password/reset-password.component').then((m) => m.ResetPasswordComponent)
      }
    ]
  },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard — Second Brain',
        loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent)
      },
      {
        path: 'goals',
        title: 'Goals — Second Brain',
        loadComponent: () => import('./features/goals/goals.component').then((m) => m.GoalsComponent)
      },
      {
        path: 'goals/:id',
        title: 'Goal Details — Second Brain',
        loadComponent: () => import('./features/goals/goal-detail.component').then((m) => m.GoalDetailComponent)
      },
      {
        path: 'tasks',
        title: 'Tasks — Second Brain',
        loadComponent: () => import('./features/tasks/tasks.component').then((m) => m.TasksComponent)
      },
      {
        path: 'reminders',
        title: 'Reminders — Second Brain',
        loadComponent: () => import('./features/reminders/reminders.component').then((m) => m.RemindersComponent)
      },
      {
        path: 'projects',
        title: 'Projects — Second Brain',
        loadComponent: () => import('./features/projects/projects.component').then((m) => m.ProjectsComponent)
      },
      {
        path: 'projects/:id',
        title: 'Project Details — Second Brain',
        loadComponent: () => import('./features/projects/project-detail.component').then((m) => m.ProjectDetailComponent)
      },
      {
        path: 'habits',
        title: 'Habits — Second Brain',
        loadComponent: () => import('./features/habits/habits.component').then((m) => m.HabitsComponent)
      },
      {
        path: 'notes',
        title: 'Notes — Second Brain',
        loadComponent: () => import('./features/notes/notes.component').then((m) => m.NotesComponent)
      },
      {
        path: 'areas',
        title: 'Areas — Second Brain',
        loadComponent: () => import('./features/areas/areas.component').then((m) => m.AreasComponent)
      },
      {
        path: 'areas/:id',
        title: 'Area Details — Second Brain',
        loadComponent: () => import('./features/areas/area-detail.component').then((m) => m.AreaDetailComponent)
      },
      {
        path: 'calendar',
        title: 'Calendar — Second Brain',
        loadComponent: () => import('./features/calendar/calendar.component').then((m) => m.CalendarComponent)
      },
      {
        path: 'jobs',
        title: 'Job Search — Second Brain',
        loadComponent: () => import('./features/jobs/jobs.component').then((m) => m.JobsComponent)
      },
      {
        path: 'review',
        title: 'Weekly Review — Second Brain',
        loadComponent: () => import('./features/review/review.component').then((m) => m.ReviewComponent)
      },
      {
        path: 'settings',
        title: 'Settings — Second Brain',
        loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent)
      },
      {
        path: '**',
        title: 'Not Found — Second Brain',
        loadComponent: () => import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent)
      }
    ]
  }
];
