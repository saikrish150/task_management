import { Injectable, effect, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';

const SIDEBAR_STORAGE_KEY = 'sb_sidebar_collapsed';

/**
 * Coordinates responsive shell UI state: sidebar collapse, mobile overflow menu,
 * command search palette, quick capture menu, and notifications popover.
 */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  readonly isNativeApp = signal<boolean>(Capacitor.isNativePlatform());
  readonly sidebarCollapsed = signal<boolean>(this.readSidebarCollapsed());
  readonly mobileMenuOpen = signal<boolean>(false);
  readonly searchOpen = signal<boolean>(false);
  readonly quickCaptureOpen = signal<boolean>(false);
  readonly notificationsOpen = signal<boolean>(false);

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

  private readSidebarCollapsed(): boolean {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
