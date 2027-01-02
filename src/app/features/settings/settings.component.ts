import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { NotificationService } from '../../core/services/notification.service';
import { ThemeMode, ThemeService } from '../../core/services/theme.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Settings" subtitle="Profile, theme, notifications, sample data, backups, and security." />

    <div class="settings-grid">
      <section class="sb-card sb-card--padded settings-section">
        <h2>Profile</h2>
        <div class="profile-summary">
          <div class="profile-avatar">{{ auth.userInitials() }}</div>
          <div class="profile-summary__meta">
            <strong>{{ auth.displayName() }}</strong>
            <span>{{ auth.user()?.email || 'Local Device Mode' }}</span>
          </div>
          <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="auth.signOut()">
            <app-icon name="log-out" [size]="14" />
            <span>{{ auth.localMode() ? 'Exit Local Mode' : 'Sign out' }}</span>
          </button>
        </div>

        <form [formGroup]="profileForm" (ngSubmit)="saveProfile()" class="sb-form-grid" novalidate>
          <div class="sb-field">
            <label for="profile-name" class="sb-label">Display name</label>
            <input id="profile-name" type="text" formControlName="fullName" class="sb-input" />
            @if (profileForm.controls.fullName.invalid && profileSubmitted()) { <span class="sb-field-error">Min 2 characters.</span> }
          </div>
          <div class="sb-field">
            <label for="profile-email" class="sb-label">Email</label>
            <input id="profile-email" type="email" class="sb-input" [value]="auth.user()?.email || 'local@device'" disabled />
          </div>
          <div class="sb-form-grid__full" style="display:flex;justify-content:flex-end">
            <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Profile</button>
          </div>
        </form>
      </section>

      <section class="sb-card sb-card--padded settings-section">
        <h2>Appearance</h2>
        <div class="theme-options">
          <button type="button" class="theme-card" [class.theme-card--active]="theme.isDark()" (click)="selectTheme('dark')">
            <div class="theme-preview theme-preview--dark" aria-hidden="true">
              <span class="tp-bar"></span>
              <span class="tp-row"></span>
              <span class="tp-accent"></span>
            </div>
            <div class="theme-card__meta">
              <strong><app-icon name="moon" [size]="14" /> Gold-Black (Default)</strong>
              <small>Matte #050505 canvas, champagne gold accents</small>
            </div>
          </button>
          <button type="button" class="theme-card" [class.theme-card--active]="theme.isLight()" (click)="selectTheme('light')">
            <div class="theme-preview theme-preview--light" aria-hidden="true">
              <span class="tp-bar"></span>
              <span class="tp-row"></span>
              <span class="tp-accent"></span>
            </div>
            <div class="theme-card__meta">
              <strong><app-icon name="sun" [size]="14" /> Ivory-Gold</strong>
              <small>Warm #FAF6EC cream, crisp white cards</small>
            </div>
          </button>
        </div>
      </section>

      <section class="sb-card sb-card--padded settings-section">
        <h2>Notifications, Data &amp; Security</h2>

        <div class="setting-row">
          <div>
            <strong>Backend Sync</strong>
            <p>{{ auth.isConfigured() ? 'Connected to Supabase PostgreSQL with RLS.' : 'Offline Local Device Mode — add Supabase URL & anon key to sync across web & APK.' }}</p>
          </div>
          <span class="sb-badge" [class.sb-badge--success]="auth.isConfigured()" [class.sb-badge--warning]="!auth.isConfigured()">
            {{ auth.isConfigured() ? 'Supabase Connected' : 'Local Only' }}
          </span>
        </div>

        <div class="setting-row">
          <div>
            <strong>Reminder Notifications</strong>
            <p>Permission status: <code>{{ notifications.permission() }}</code> ({{ notifications.isNative ? 'Android Local Notifications' : 'Web Notifications API' }})</p>
          </div>
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="askNotifications()">Request Permission</button>
        </div>

        <div class="setting-row">
          <div>
            <strong>Sample Starter Data</strong>
            <p>Load the 7 life areas + sample goal hierarchy, projects, habits, notes, drawing, and job apps.</p>
          </div>
          <div class="sb-row-actions">
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="store.loadSampleData()">Load Sample</button>
            @if (store.hasSampleData()) {
              <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="confirmClearSampleData()">Delete Sample</button>
            }
          </div>
        </div>

        <div class="setting-row">
          <div>
            <strong>Export Data Backup</strong>
            <p>Download all your Second Brain data as JSON or export tasks to CSV.</p>
          </div>
          <div class="sb-row-actions">
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="store.exportSnapshotJson()">Export JSON</button>
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="store.exportTasksCsv()">Export CSV</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <strong>Sidebar Layout</strong>
            <p>Switch between expanded labels and icon rail on desktop.</p>
          </div>
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.toggleSidebar()">
            {{ layout.sidebarCollapsed() ? 'Expand Sidebar' : 'Collapse Sidebar' }}
          </button>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .settings-grid { display: flex; flex-direction: column; max-width: 820px; }
      .settings-grid > * + * { margin-top: 16px; }
      .settings-section { display: flex; flex-direction: column; }
      .settings-section > * + * { margin-top: 14px; }
      h2 { font-size: 1rem; font-weight: 600; }
      .profile-summary { display: flex; align-items: center; padding: 12px; border-radius: 10px; background: var(--bg-subtle); flex-wrap: wrap; }
      .profile-summary__meta { flex: 1; min-width: 120px; display: flex; flex-direction: column; margin-right: 10px; }
      .profile-summary__meta span { font-size: 0.8125rem; color: var(--text-muted); }
      .profile-avatar { width: 40px; height: 40px; margin-right: 12px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .theme-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-gap: 12px; gap: 12px; }
      @media (max-width: 540px) { .theme-options { grid-template-columns: 1fr; } }
      .theme-card { display: flex; flex-direction: column; align-items: stretch; padding: 14px; border-radius: 14px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 0.875rem; text-align: left; transition: border-color var(--transition-fast); }
      .theme-card > * + * { margin-top: 10px; }
      .theme-card:hover { border-color: var(--border-strong); }
      .theme-card--active { border-color: var(--gold-metallic); background: var(--bg-active); }
      .theme-card__meta { display: flex; flex-direction: column; }
      .theme-card__meta strong { display: inline-flex; align-items: center; font-size: 0.875rem; color: var(--text-primary); }
      .theme-card__meta strong app-icon { margin-right: 6px; }
      .theme-card__meta small { font-size: 0.74rem; color: var(--text-muted); margin-top: 2px; }
      .theme-preview { height: 54px; border-radius: 10px; padding: 10px; display: flex; flex-direction: column; border: 1px solid rgba(212,175,55,0.22); }
      .theme-preview > * + * { margin-top: 6px; }
      .theme-preview--dark { background: #050505; }
      .theme-preview--dark .tp-bar { height: 6px; width: 45%; border-radius: 4px; background: #181818; }
      .theme-preview--dark .tp-row { height: 10px; width: 100%; border-radius: 4px; background: #111111; border: 1px solid rgba(212,175,55,0.14); }
      .theme-preview--dark .tp-accent { height: 5px; width: 32%; border-radius: 4px; background: #c9a86a; }
      .theme-preview--light { background: #faf6ec; }
      .theme-preview--light .tp-bar { height: 6px; width: 45%; border-radius: 4px; background: #e8dec6; }
      .theme-preview--light .tp-row { height: 10px; width: 100%; border-radius: 4px; background: #ffffff; border: 1px solid rgba(184,134,11,0.22); }
      .theme-preview--light .tp-accent { height: 5px; width: 32%; border-radius: 4px; background: #c9a86a; }
      .setting-row { display: flex; align-items: center; justify-content: space-between; padding-top: 14px; border-top: 1px solid var(--border-subtle); flex-wrap: wrap; }
      .setting-row > * { margin: 4px 0; }
      .setting-row > :first-child { margin-right: 16px; }
      .setting-row strong { display: block; font-size: 0.875rem; }
      .setting-row p { margin-top: 2px; font-size: 0.8125rem; color: var(--text-secondary); }
      code { font-family: var(--font-mono); font-size: 0.75rem; }
    `
  ]
})
export class SettingsComponent {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmDialogService);
  readonly store = inject(SecondBrainStore);
  readonly notifications = inject(NotificationService);
  readonly theme = inject(ThemeService);
  readonly layout = inject(LayoutService);
  private readonly toast = inject(ToastService);

  readonly profileSubmitted = signal(false);
  readonly profileForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]]
  });

  constructor() {
    effect(() => {
      const name = this.auth.profile()?.full_name?.trim() || this.auth.displayName();
      if (name && !this.profileForm.dirty) {
        this.profileForm.patchValue({ fullName: name }, { emitEvent: false });
      }
    });
  }

  async saveProfile(): Promise<void> {
    this.profileSubmitted.set(true);
    if (this.profileForm.invalid) return;
    const res = await this.auth.updateProfile({ full_name: this.profileForm.controls.fullName.value.trim() });
    if (res.error) { this.toast.error('Could not save profile', res.error); return; }
    this.profileForm.markAsPristine();
    this.toast.success('Profile updated', 'Display name saved.');
  }

  async selectTheme(mode: ThemeMode): Promise<void> {
    this.theme.setTheme(mode);
    if (this.auth.isAuthenticated()) await this.auth.updateProfile({ theme_preference: mode });
    this.toast.success(`${mode === 'dark' ? 'Dark' : 'Light'} theme enabled`);
  }

  async askNotifications(): Promise<void> {
    const res = await this.notifications.requestPermission();
    this.toast.info('Notification permission', `Status: ${res}`);
  }

  async confirmClearSampleData(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete sample data?',
      message: 'Remove all starter sample items across your workspace? Your own data will not be affected.',
      confirmLabel: 'Delete Sample',
      danger: true
    });
    if (!ok) return;
    await this.store.clearSampleData();
  }
}
