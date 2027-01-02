import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

export interface NoteAttachment {
  name: string;        // Storage filename (includes timestamp prefix)
  displayName: string; // Clean original filename
  path: string;        // Full storage path: <uid>/<noteId>/<name>
  size: number;
  createdAt: string;
}

const BUCKET = 'note-attachments';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Manages per-note file attachments (Excel, Word, PDF, PPT, TXT, MD, images, ZIP)
 * in the private, RLS-protected `note-attachments` Supabase Storage bucket.
 * Path layout: `<user_id>/<note_id>/<timestamp>-<sanitized_name>`.
 */
@Injectable({ providedIn: 'root' })
export class NoteAttachmentsService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  get isAvailable(): boolean {
    return Boolean(this.supabase.client && this.auth.currentUserId() && !this.auth.localMode());
  }

  private folderFor(noteId: string): string | null {
    const uid = this.auth.currentUserId();
    return uid ? `${uid}/${noteId}` : null;
  }

  private sanitizeFilename(raw: string): string {
    return raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'file';
  }

  private toDisplayName(storageName: string): string {
    return storageName.replace(/^\d{10,}-/, '');
  }

  async list(noteId: string): Promise<NoteAttachment[]> {
    const client = this.supabase.client;
    const folder = this.folderFor(noteId);
    if (!client || !folder || this.auth.localMode()) return [];

    const { data, error } = await client.storage.from(BUCKET).list(folder, {
      limit: 100,
      sortBy: { column: 'created_at', order: 'desc' }
    });
    if (error || !data) {
      return [];
    }
    return data
      .filter((item) => item.name && item.name !== '.emptyFolderPlaceholder')
      .map((item) => ({
        name: item.name,
        displayName: this.toDisplayName(item.name),
        path: `${folder}/${item.name}`,
        size: typeof item.metadata?.['size'] === 'number' ? item.metadata['size'] : 0,
        createdAt: item.created_at ?? ''
      }));
  }

  async upload(noteId: string, file: File): Promise<{ attachment?: NoteAttachment; error?: string }> {
    const client = this.supabase.client;
    const folder = this.folderFor(noteId);
    if (!client || !folder || this.auth.localMode()) {
      return { error: 'Sign in with Supabase to upload files.' };
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return { error: `"${file.name}" exceeds the 10 MB limit.` };
    }
    const storedName = `${Date.now()}-${this.sanitizeFilename(file.name)}`;
    const path = `${folder}/${storedName}`;
    const { error } = await client.storage.from(BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined
    });
    if (error) {
      return { error: error.message || 'Upload failed.' };
    }
    return {
      attachment: {
        name: storedName,
        displayName: file.name,
        path,
        size: file.size,
        createdAt: new Date().toISOString()
      }
    };
  }

  async getSignedUrl(path: string, expiresInSeconds = 3600): Promise<string | null> {
    const client = this.supabase.client;
    if (!client || this.auth.localMode()) return null;
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  }

  async remove(path: string): Promise<{ error?: string }> {
    const client = this.supabase.client;
    if (!client || this.auth.localMode()) return {};
    const { error } = await client.storage.from(BUCKET).remove([path]);
    return error ? { error: error.message } : {};
  }

  async removeAllForNote(noteId: string): Promise<void> {
    const client = this.supabase.client;
    if (!client || this.auth.localMode()) return;
    const items = await this.list(noteId);
    if (items.length === 0) return;
    await client.storage.from(BUCKET).remove(items.map((i) => i.path));
  }

  formatSize(bytes: number): string {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
