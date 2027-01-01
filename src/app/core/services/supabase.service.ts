import { Injectable } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

/**
 * Provides a lazily initialized Supabase client configured from environment files.
 * Keeps the application resilient even before Supabase URL/key are populated.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly url = environment.supabaseUrl.trim();
  readonly anonKey = environment.supabaseAnonKey.trim();
  readonly isConfigured = Boolean(this.url && this.anonKey);

  private clientInstance: SupabaseClient | null = null;

  get client(): SupabaseClient | null {
    if (!this.isConfigured) {
      return null;
    }

    if (!this.clientInstance) {
      this.clientInstance = createClient(this.url, this.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'sb-second-brain-auth'
        }
      });
    }

    return this.clientInstance;
  }
}
