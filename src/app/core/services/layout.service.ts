import { Injectable, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';

export type CaptureIntent = 'task' | 'goal' | 'reminder' | 'note' | 'drawing' | 'habit';

const CAPTURE_ROUTES: Record<CaptureIntent, string> = {
  task: '/tasks',
  goal: '/goals',
  reminder: '/reminders',
  note: '/notes',
  drawing: '/notes',
  habit: '/habits'
};

const SIDEBAR_STORAGE_KEY = 'sb_sidebar_collapsed';

/**
 * Coordinates responsive shell UI state: sidebar collapse, mobile overflow menu,
 * command search palette, quick capture menu, direct modal capture intents, and notifications popover.
 */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  private readonly router = inject(Router);

  readonly isNativeApp = signal<boolean>(Capacitor.isNativePlatform());
  readonly sidebarCollapsed = signal<boolean>(this.readSidebarCollapsed());
  readonly mobileMenuOpen = signal<boolean>(false);
  readonly searchOpen = signal<boolean>(false);
  readonly quickCaptureOpen = signal<boolean>(false);
  readonly notificationsOpen = signal<boolean>(false);
  readonly captureIntent = signal<CaptureIntent | null>(null);

  constructor() {
    effect(() => {
      const collapsed = this.sidebarCollapsed();
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
      } catch {
        // Ignore storage restrictions
      }
    });
  }

  toggleSidebar(): void {
    this.sidebarCollapsed.update((collapsed) => !collapsed);
  }

  openSearch(): void {
    this.closeAllOverlays();
    this.searchOpen.set(true);
  }

  closeSearch(): void {
    this.searchOpen.set(false);
  }

  toggleMobileMenu(): void {
    const next = !this.mobileMenuOpen();
    this.closeAllOverlays();
    this.mobileMenuOpen.set(next);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleQuickCapture(): void {
    const next = !this.quickCaptureOpen();
    this.closeAllOverlays();
    this.quickCaptureOpen.set(next);
  }

  closeQuickCapture(): void {
    this.quickCaptureOpen.set(false);
  }

  toggleNotifications(): void {
    const next = !this.notificationsOpen();
    this.closeAllOverlays();
    this.notificationsOpen.set(next);
  }

  closeNotifications(): void {
    this.notificationsOpen.set(false);
  }

  closeAllOverlays(): void {
    this.mobileMenuOpen.set(false);
    this.searchOpen.set(false);
    this.quickCaptureOpen.set(false);
    this.notificationsOpen.set(false);
  }

  /**
   * Navigates straight to the owning feature route and signals it to open its create/edit popup immediately.
   */
  openCapture(intent: CaptureIntent): void {
    this.closeAllOverlays();
    const targetRoute = CAPTURE_ROUTES[intent];
    this.captureIntent.set(intent);
    if (!this.router.url.startsWith(targetRoute)) {
      void this.router.navigateByUrl(targetRoute);
    }
  }

  clearCaptureIntent(): void {
    this.captureIntent.set(null);
  }

  private readSidebarCollapsed(): boolean {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
