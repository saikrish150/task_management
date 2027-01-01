import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'sb_theme';

/**
 * Manages application-wide theme state (dark default with light mode toggle),
 * syncing DOM attributes, browser theme-color metadata, and localStorage persistence.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly theme = signal<ThemeMode>(this.readInitialTheme());
  readonly isDark = computed(() => this.theme() === 'dark');
  readonly isLight = computed(() => this.theme() === 'light');

  constructor() {
    effect(() => {
      const current = this.theme();
      const root = this.document.documentElement;
      root.setAttribute('data-theme', current);

      const metaThemeColor = this.document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', current === 'dark' ? '#0b0d11' : '#f6f7f9');
      }

      try {
        localStorage.setItem(STORAGE_KEY, current);
      } catch {
        // Ignore storage quota or private browsing errors
      }
    });
  }

  toggleTheme(): void {
    this.theme.update((mode) => (mode === 'dark' ? 'light' : 'dark'));
  }

  setTheme(mode: ThemeMode): void {
    this.theme.set(mode);
  }

  private readInitialTheme(): ThemeMode {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      // Ignore storage access failures
    }
    return 'dark';
  }
}
