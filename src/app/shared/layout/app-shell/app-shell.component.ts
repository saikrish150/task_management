import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith, tap } from 'rxjs';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../../core/services/data-store.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ThemeService } from '../../../core/services/theme.service';
import { formatDateTime } from '../../../core/utils/date.util';
import { NAV_SECTIONS } from '../../../core/models/navigation.model';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { MobileNavComponent } from '../mobile-nav/mobile-nav.component';
import { AppIconComponent } from '../../components/icon/icon.component';
import { ToastContainerComponent } from '../../components/toast-container/toast-container.component';
import { SearchPaletteComponent } from '../../components/search-palette/search-palette.component';
import { QuickCaptureSheetComponent } from '../../components/quick-capture-sheet/quick-capture-sheet.component';
import { ConfirmDialogComponent } from '../../components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    SidebarComponent,
    MobileNavComponent,
    AppIconComponent,
    ToastContainerComponent,
    SearchPaletteComponent,
    QuickCaptureSheetComponent,
    ConfirmDialogComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="app-shell" [class.app-shell--collapsed]="layout.sidebarCollapsed()">
      <div class="app-shell__desktop-sidebar">
        <app-sidebar />
      </div>

      <div class="app-shell__main">
        <header class="topbar">
          <div class="topbar__left">
            <span class="topbar__mobile-brand">
              <span class="topbar__mobile-dot"></span>
              Second Brain
            </span>
            <span class="topbar__divider" aria-hidden="true">/</span>
            <div class="topbar__heading">
              <span class="topbar__route-title">{{ currentTitle() }}</span>
              <span class="topbar__route-sub">{{ currentSubtitle() }}</span>
            </div>
          </div>

          <div class="topbar__right">
            <button
              type="button"
              class="sb-btn sb-btn--ghost sb-btn--sm topbar__search"
              aria-label="Global search"
              (click)="layout.openSearch()"
            >
              <app-icon name="search" [size]="15" />
              <span class="topbar__search-text">Search</span>
              <span class="sb-kbd topbar__kbd">Ctrl K</span>
            </button>

            <div class="topbar__notif-wrap">
              <button
                type="button"
                class="sb-btn sb-btn--ghost sb-btn--icon topbar__notif-btn"
                aria-label="Notifications"
                (click)="layout.toggleNotifications()"
              >
                <app-icon name="bell" [size]="18" />
                @if (store.activeRemindersCount() > 0) {
                  <span class="topbar__notif-badge tabular-nums">{{ store.activeRemindersCount() }}</span>
                }
              </button>

              @if (layout.notificationsOpen()) {
                <div class="notif-popover" role="dialog" aria-label="Notification center">
                  <div class="notif-popover__header">
                    <strong>Reminders</strong>
                    <a routerLink="/reminders" class="sb-section-link" (click)="layout.closeNotifications()">Open all</a>
                  </div>
                  @if (upcomingAlerts().length === 0) {
                    <p class="notif-popover__empty">All caught up. No pending reminders.</p>
                  } @else {
                    <div class="notif-list">
                      @for (r of upcomingAlerts(); track r.id) {
                        <div class="notif-item">
                          <div class="notif-item__meta">
                            <strong>{{ r.title }}</strong>
                            <small class="notif-item__time">{{ formatDT(r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at) }}</small>
                          </div>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="store.completeReminder(r.id)">Done</button>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>

            <button
              type="button"
              class="sb-btn sb-btn--ghost sb-btn--icon"
              [attr.aria-label]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
              [title]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
              (click)="theme.toggleTheme()"
            >
              <app-icon [name]="theme.isDark() ? 'sun' : 'moon'" [size]="17" />
            </button>

            <button
              type="button"
              class="sb-btn sb-btn--primary sb-btn--sm topbar__capture"
              aria-label="Quick Capture"
              (click)="layout.toggleQuickCapture()"
            >
              <app-icon name="plus" [size]="15" />
              <span class="topbar__capture-text">Capture</span>
            </button>
          </div>
        </header>

        <main class="app-shell__content" (click)="layout.closeNotifications()">
          <div class="app-shell__container sb-page-enter">
            <router-outlet />
          </div>
        </main>
      </div>

      <div class="app-shell__mobile-nav">
        <app-mobile-nav />
      </div>

      <app-search-palette />
      <app-quick-capture-sheet />
      <app-confirm-dialog />
      <app-toast-container />
    </div>
  `,
  styles: [
    `
      .app-shell {
        min-height: 100dvh;
        display: flex;
        background-color: var(--bg-canvas);

        &__desktop-sidebar {
          display: block;

          @media (max-width: 1023px) {
            display: none;
          }
        }

        &__mobile-nav {
          display: none;

          @media (max-width: 1023px) {
            display: block;
          }
        }

        &__main {
          flex: 1;
          min-width: 0;
          margin-left: var(--sidebar-width);
          display: flex;
          flex-direction: column;
          transition: margin-left var(--transition-base);

          @media (max-width: 1023px) {
            margin-left: 0;
            transition: none;
            padding-bottom: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px));
          }
        }

        &--collapsed &__main {
          margin-left: var(--sidebar-collapsed-width);

          @media (max-width: 1023px) {
            margin-left: 0;
          }
        }

        &__content {
          flex: 1;
          padding: var(--space-6) var(--space-6) var(--space-10);

          @media (max-width: 767px) {
            padding: var(--space-4) var(--space-4) var(--space-8);
          }
        }

        &__container {
          width: 100%;
          max-width: var(--content-max-width);
          margin: 0 auto;
        }
      }

      .topbar {
        position: sticky;
        top: 0;
        z-index: var(--z-sticky);
        height: var(--topbar-height);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: 0 var(--space-6);
        background-color: var(--bg-surface);
        border-bottom: 1px solid var(--border-subtle);

        @media (max-width: 767px) {
          padding: 0 var(--space-4);
        }

        &__left {
          display: flex;
          align-items: center;
          gap: var(--space-2);
          min-width: 0;
        }

        &__mobile-brand {
          display: none;
          align-items: center;
          gap: 8px;
          font-size: 0.9375rem;
          font-weight: 700;
          letter-spacing: -0.02em;
          white-space: nowrap;
          flex-shrink: 0;

          @media (max-width: 1023px) {
            display: inline-flex;
          }
        }

        &__mobile-dot {
          width: 8px;
          height: 8px;
          margin-right: 7px;
          border-radius: var(--radius-full);
          background-color: var(--accent);
        }

        &__divider {
          display: none;
          margin: 0 7px;
          color: var(--text-muted);

          @media (max-width: 1023px) {
            display: inline;
          }
        }

        &__heading {
          display: flex;
          align-items: baseline;
          gap: 10px;
          min-width: 0;
        }

        &__route-title {
          font-size: 0.9375rem;
          font-weight: 600;
          color: var(--text-primary);
          white-space: nowrap;
          letter-spacing: -0.01em;
        }

        &__route-sub {
          font-size: 0.78rem;
          color: var(--text-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;

          @media (max-width: 767px) {
            display: none;
          }
        }

        &__right {
          display: flex;
          align-items: center;

          > * + * {
            margin-left: 8px;
          }
        }

        &__search {
          border: 1px solid var(--border-subtle);
          background-color: var(--bg-subtle);

          @media (max-width: 639px) {
            width: 36px;
            padding: 0;
          }
        }

        &__search-text,
        &__kbd,
        &__capture-text {
          @media (max-width: 639px) {
            display: none;
          }
        }

        &__capture {
          @media (max-width: 639px) {
            width: 36px;
            padding: 0;
          }
        }

        &__notif-wrap {
          position: relative;
        }

        &__notif-btn {
          position: relative;
        }

        &__notif-badge {
          position: absolute;
          top: 2px;
          right: 2px;
          min-width: 16px;
          height: 16px;
          padding: 0 4px;
          border-radius: var(--radius-full);
          background-color: var(--red);
          color: #fff;
          font-size: 0.625rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
        }
      }

      .notif-list { display: flex; flex-direction: column; gap: 8px; }
      .notif-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 10px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-hairline); font-size: 0.8rem; }
      .notif-item__meta { min-width: 0; }
      .notif-item strong, .notif-item small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .notif-item__time { color: var(--accent-text); font-size: 0.74rem; margin-top: 2px; }

      .notif-popover {
        position: absolute;
        right: 0;
        top: calc(100% + 8px);
        width: 310px;
        padding: var(--space-4);
        z-index: var(--z-dropdown);
        background: var(--bg-glass);
        backdrop-filter: blur(18px);
        border: 1px solid var(--border-default);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-lg);

        &__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: var(--space-2);
          font-size: 0.875rem;
        }

        &__empty {
          font-size: 0.8125rem;
          color: var(--text-secondary);
          line-height: 1.5;
        }
      }
    `
  ]
})
export class AppShellComponent {
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  readonly theme = inject(ThemeService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly router = inject(Router);
  readonly formatDT = formatDateTime;
  readonly upcomingAlerts = computed(() =>
    this.store.reminders().filter((r) => r.status !== 'done').slice(0, 4)
  );

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      tap(() => this.layout.closeAllOverlays()),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url)
    ),
    { initialValue: '/dashboard' }
  );

  readonly currentTitle = computed(() => {
    const url = this.currentUrl().split('?')[0];
    if (url.startsWith('/settings')) {
      return 'Settings';
    }
    const allItems = NAV_SECTIONS.flatMap((section) => section.items);
    const matched = allItems.find((item) => url === item.route || url.startsWith(`${item.route}/`));
    return matched?.label ?? 'Command Center';
  });

  readonly currentSubtitle = computed(() => {
    const url = this.currentUrl().split('?')[0];
    if (url.startsWith('/dashboard')) return 'Focus, goals & momentum';
    if (url.startsWith('/goals')) return 'Goal → Sub-goal → Task hierarchy';
    if (url.startsWith('/tasks')) return 'Execution & priorities';
    if (url.startsWith('/reminders')) return 'Alerts & follow-ups';
    if (url.startsWith('/projects')) return 'Boards & deliverables';
    if (url.startsWith('/habits')) return 'Daily consistency & streaks';
    if (url.startsWith('/notes')) return 'Writing & canvas sketches';
    if (url.startsWith('/areas')) return 'Life & career domains';
    if (url.startsWith('/calendar')) return 'Schedule & due dates';
    if (url.startsWith('/jobs')) return 'Applications & pipeline';
    if (url.startsWith('/review')) return 'Weekly reflection';
    if (url.startsWith('/settings')) return 'Preferences & export';
    return 'Second Brain';
  });

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.layout.searchOpen()) {
        this.layout.closeSearch();
      } else {
        this.layout.openSearch();
      }
    } else if (event.key === 'Escape') {
      this.confirm.respond(false);
      this.layout.closeAllOverlays();
    }
  }
}
