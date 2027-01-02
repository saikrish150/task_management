import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthError, Session, Subscription } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { UserProfile } from '../models/profile.model';
import { NotificationService } from './notification.service';
import { SupabaseService } from './supabase.service';
import { ThemeMode, ThemeService } from './theme.service';

const USER_SCOPED_STORAGE_KEYS = [
  'sb_overdue_nag_v1',
  'sb_overdue_native_v1',
  'sb_rem_done_cooldown_v1',
  'sb_habit_nag_v1',
  'sb_habit_native_v1',
  'sb_rem_prefs_v1',
  'sb_goal_prefs_v1',
  'sb_habit_prefs_v1',
  'sb_task_repeat_v1'
] as const;

export interface AuthResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

/**
 * Signal-based authentication and user profile state backed by Supabase Auth.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly notifications = inject(NotificationService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  private initPromise: Promise<void> | null = null;
  private authSub: Subscription | null = null;

  readonly session = signal<Session | null>(null);
  readonly profile = signal<UserProfile | null>(null);
  readonly localMode = signal<boolean>(this.readInitialLocalMode());
  readonly initialized = signal<boolean>(false);
  readonly loading = signal<boolean>(false);

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed(() => Boolean(this.session()?.user) || this.localMode());
  readonly isConfigured = computed(() => this.supabase.isConfigured);
  readonly signupsAllowed = computed(() => environment.allowSignups);
  readonly ownerEmail = environment.ownerEmail.trim().toLowerCase();

  readonly currentUserId = computed(() => this.user()?.id ?? (this.localMode() ? 'local-user' : null));

  readonly displayName = computed(() => {
    const profileName = this.profile()?.full_name?.trim();
    if (profileName) {
      return profileName;
    }
    const metaName = this.user()?.user_metadata?.['full_name'];
    if (typeof metaName === 'string' && metaName.trim()) {
      return metaName.trim();
    }
    if (this.localMode()) {
      const localName = this.profile()?.full_name?.trim();
      return localName || 'Developer';
    }
    const email = this.user()?.email;
    return email ? email.split('@')[0] : 'Developer';
  });

  readonly userInitials = computed(() => {
    const name = this.displayName();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  initialize(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.performInit();
    return this.initPromise;
  }

  private async performInit(): Promise<void> {
    const client = this.supabase.client;
    if (!client) {
      if (this.localMode()) {
        this.loadLocalProfile();
      }
      this.initialized.set(true);
      return;
    }
    // Never allow local preview mode when real Supabase credentials are configured
    if (this.localMode()) {
      this.setLocalMode(false);
    }

    try {
      const { data, error } = await client.auth.getSession();
      if (!error) {
        this.session.set(data.session);
        if (data.session?.user) {
          await this.loadProfile(data.session.user.id, data.session.user.email ?? '');
        }
      }

      if (!this.authSub) {
        const { data: listener } = client.auth.onAuthStateChange((event, session) => {
          this.session.set(session);

          if (event === 'SIGNED_OUT' || !session?.user) {
            this.profile.set(null);
            return;
          }

          if (event === 'PASSWORD_RECOVERY') {
            void this.router.navigateByUrl('/auth/reset-password');
          }

          void this.loadProfile(session.user.id, session.user.email ?? '');
        });
        this.authSub = listener.subscription;
      }
    } finally {
      this.initialized.set(true);
    }
  }

  async signIn(email: string, password: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) {
      return { error: 'Supabase is not configured yet. Add your URL and anon key first.' };
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (this.ownerEmail && normalizedEmail !== this.ownerEmail) {
      return { error: 'This personal workspace is restricted to its owner account.' };
    }

    this.loading.set(true);
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: normalizedEmail,
        password
      });

      if (error) {
        return { error: this.formatAuthError(error) };
      }

      this.session.set(data.session);
      if (data.user) {
        await this.loadProfile(data.user.id, data.user.email ?? normalizedEmail);
      }
      return { error: null };
    } finally {
      this.loading.set(false);
    }
  }

  async signUp(fullName: string, email: string, password: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) {
      return { error: 'Supabase is not configured yet. Add your URL and anon key first.' };
    }

    if (!this.signupsAllowed()) {
      return { error: 'Signups are disabled for this personal Second Brain instance.' };
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (this.ownerEmail && normalizedEmail !== this.ownerEmail) {
      return { error: 'Registration is restricted to the configured owner email.' };
    }

    this.loading.set(true);
    try {
      const { data, error } = await client.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim()
          },
          emailRedirectTo: `${window.location.origin}/auth/login`
        }
      });

      if (error) {
        return { error: this.formatAuthError(error) };
      }

      if (data.session) {
        this.session.set(data.session);
        if (data.user) {
          await this.loadProfile(data.user.id, data.user.email ?? normalizedEmail);
        }
        return { error: null, needsEmailConfirmation: false };
      }

      return { error: null, needsEmailConfirmation: true };
    } finally {
      this.loading.set(false);
    }
  }

  async sendPasswordReset(email: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) {
      return { error: 'Supabase is not configured yet.' };
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (this.ownerEmail && normalizedEmail !== this.ownerEmail) {
      return { error: 'Password reset is restricted to the configured owner email.' };
    }

    this.loading.set(true);
    try {
      const { error } = await client.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${window.location.origin}/auth/reset-password`
      });
      return { error: error ? this.formatAuthError(error) : null };
    } finally {
      this.loading.set(false);
    }
  }

  async updatePassword(newPassword: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) {
      return { error: 'Supabase is not configured yet.' };
    }

    this.loading.set(true);
    try {
      const { error } = await client.auth.updateUser({ password: newPassword });
      return { error: error ? this.formatAuthError(error) : null };
    } finally {
      this.loading.set(false);
    }
  }

  async enterLocalMode(): Promise<void> {
    if (this.supabase.isConfigured) {
      return;
    }
    this.setLocalMode(true);
    this.loadLocalProfile();
    await this.router.navigateByUrl('/dashboard');
  }

  async updateProfile(updates: {
    full_name?: string;
    theme_preference?: ThemeMode;
    daily_focus?: UserProfile['daily_focus'];
  }): Promise<AuthResult> {
    if (this.localMode() && !this.supabase.isConfigured) {
      const existing = this.profile() ?? this.buildDefaultLocalProfile();
      const updated: UserProfile = {
        ...existing,
        ...updates,
        updated_at: new Date().toISOString()
      };
      this.profile.set(updated);
      try {
        localStorage.setItem('sb_local_profile', JSON.stringify(updated));
      } catch {
        // Ignore storage restrictions
      }
      if (updates.theme_preference) {
        this.theme.setTheme(updates.theme_preference);
      }
      return { error: null };
    }

    const client = this.supabase.client;
    const currentUser = this.user();
    if (!client || !currentUser) {
      return { error: 'You must be signed in to update your profile.' };
    }

    this.loading.set(true);
    try {
      const { data, error } = await client
        .from('profiles')
        .update(updates)
        .eq('user_id', currentUser.id)
        .select()
        .single();

      if (error) {
        return { error: error.message };
      }

      const updated = data as UserProfile;
      this.profile.set(updated);
      if (updates.theme_preference) {
        this.theme.setTheme(updates.theme_preference);
      }
      return { error: null };
    } finally {
      this.loading.set(false);
    }
  }

  async signOut(): Promise<void> {
    const client = this.supabase.client;
    this.loading.set(true);
    try {
      this.notifications.stopPolling();
      try {
        await this.notifications.clearAllNativeAlarms();
      } catch {
        // Never block sign-out on native alarm cleanup failures
      }
      this.clearUserScopedCaches();
      if (client) {
        await client.auth.signOut();
      }
      this.setLocalMode(false);
      this.session.set(null);
      this.profile.set(null);
      await this.router.navigateByUrl('/auth/login');
    } finally {
      this.loading.set(false);
    }
  }

  private clearUserScopedCaches(): void {
    try {
      for (const key of USER_SCOPED_STORAGE_KEYS) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  private async loadProfile(userId: string, fallbackEmail: string): Promise<void> {
    const client = this.supabase.client;
    if (!client) {
      return;
    }

    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return;
    }

    if (data) {
      const loaded = data as UserProfile;
      this.profile.set(loaded);
      if (loaded.theme_preference === 'dark' || loaded.theme_preference === 'light') {
        this.theme.setTheme(loaded.theme_preference);
      }
      return;
    }

    // Create a profile row if user existed before schema trigger was added
    const { data: created } = await client
      .from('profiles')
      .upsert(
        {
          user_id: userId,
          email: fallbackEmail,
          full_name: this.displayName(),
          theme_preference: this.theme.theme()
        },
        { onConflict: 'user_id' }
      )
      .select()
      .single();

    if (created) {
      this.profile.set(created as UserProfile);
    }
  }

  private readInitialLocalMode(): boolean {
    if (this.supabase.isConfigured) {
      return false;
    }
    try {
      return localStorage.getItem('sb_local_mode') === 'true';
    } catch {
      return false;
    }
  }

  private setLocalMode(enabled: boolean): void {
    this.localMode.set(enabled);
    try {
      if (enabled) {
        localStorage.setItem('sb_local_mode', 'true');
      } else {
        localStorage.removeItem('sb_local_mode');
      }
    } catch {
      // Ignore storage errors
    }
  }

  private loadLocalProfile(): void {
    try {
      const raw = localStorage.getItem('sb_local_profile');
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        this.profile.set(parsed);
        if (parsed.theme_preference === 'dark' || parsed.theme_preference === 'light') {
          this.theme.setTheme(parsed.theme_preference);
        }
        return;
      }
    } catch {
      // Fall back to default local profile
    }
    this.profile.set(this.buildDefaultLocalProfile());
  }

  private buildDefaultLocalProfile(): UserProfile {
    const now = new Date().toISOString();
    return {
      id: 'local-profile',
      user_id: 'local-user',
      full_name: 'Developer',
      email: 'local@device',
      avatar_url: null,
      theme_preference: this.theme.theme(),
      daily_focus: {},
      is_sample_seeded: false,
      created_at: now,
      updated_at: now
    };
  }

  private formatAuthError(error: AuthError): string {
    const msg = error.message.toLowerCase();
    if (msg.includes('invalid login credentials')) {
      return 'Invalid email or password. Please check your credentials and try again.';
    }
    if (msg.includes('email not confirmed')) {
      return 'Please verify your email address from the confirmation link before signing in.';
    }
    if (msg.includes('user already registered')) {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (msg.includes('signups not allowed')) {
      return 'New user registration is disabled in your Supabase Auth settings.';
    }
    return error.message;
  }
}
