import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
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
    <div class="app-shell" [class.app-shell--collapsed]="layout.sidebarCollapsed()" [class.app-shell--native]="layout.isNativeApp()">
      <div class="app-shell__desktop-sidebar">
        <app-sidebar />
      </div>

      <div class="app-shell__main" (touchstart)="onPullStart($event)" (touchmove)="onPullMove($event)" (touchend)="onPullEnd()" (touchcancel)="onPullEnd()">
        <header class="topbar">
          @if (layout.isNativeApp()) {
            <div class="topbar__mobile-left">
              <a routerLink="/settings" class="topbar__avatar" [attr.aria-label]="auth.displayName()">{{ auth.userInitials() }}</a>
              <div class="topbar__mobile-greet">
                <span>{{ greeting() }},</span>
                <strong>{{ auth.displayName() }}</strong>
              </div>
            </div>
          } @else {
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
          }

          <div class="topbar__right">
            @if (!layout.isNativeApp()) {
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
            }

            <div class="topbar__notif-wrap">
              <button
                type="button"
                class="sb-btn sb-btn--ghost sb-btn--icon topbar__notif-btn"
                aria-label="Notifications"
                (click)="layout.toggleNotifications()"
              >
                <app-icon name="bell" [size]="19" [strokeWidth]="1.65" />
                @if (store.alertBadgeCount() > 0) {
                  @if (layout.isNativeApp()) {
                    <span class="topbar__notif-dot" [style.background]="store.overdueTasksCount() > 0 ? 'var(--red)' : 'var(--gold-metallic)'" aria-label="Pending alerts"></span>
                  } @else {
                    <span class="topbar__notif-badge tabular-nums" [class.topbar__notif-badge--overdue]="store.overdueTasksCount() > 0">{{ store.alertBadgeCount() }}</span>
                  }
                }
              </button>

              @if (layout.notificationsOpen()) {
                <div class="notif-popover" role="dialog" aria-label="Notification center">
                  @if (store.overdueTasksList().length > 0) {
                    <div class="notif-popover__header" style="margin-bottom:6px">
                      <strong class="sb-overdue">Overdue Tasks (3h alerts)</strong>
                      <a routerLink="/tasks" class="sb-section-link" (click)="layout.closeNotifications()">View</a>
                    </div>
                    <div class="notif-list" style="margin-bottom:12px">
                      @for (t of store.overdueTasksList().slice(0, 4); track t.id) {
                        <div class="notif-item sb-row-overdue">
                          <div class="notif-item__meta">
                            <strong>{{ t.title }}</strong>
                            <small class="notif-item__time sb-overdue">Overdue · {{ t.due_date }}{{ t.due_time ? ' · ' + t.due_time.slice(0, 5) : '' }}</small>
                          </div>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="store.toggleTaskDone(t.id)">Done</button>
                        </div>
                      }
                    </div>
                  }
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

            @if (!layout.isNativeApp()) {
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
                <span class="topbar__capture-text">New</span>
              </button>
            } @else {
              <button
                type="button"
                class="sb-btn sb-btn--ghost sb-btn--icon"
                aria-label="All Modules"
                (click)="layout.toggleMobileMenu()"
              >
                <app-icon name="menu" [size]="19" [strokeWidth]="1.65" />
              </button>
            }
          </div>
        </header>

        <main class="app-shell__content" (click)="layout.closeNotifications()">
          @if (pullDistance() > 0 || refreshing()) {
            <div class="ptr-bar" [style.height.px]="refreshing() ? 42 : pullDistance()">
              <span class="ptr-pill">
                <app-icon name="chevron-down" [size]="14" [class.ptr-spin]="refreshing()" />
                <span>{{ refreshing() ? 'Refreshing...' : pullDistance() >= 64 ? 'Release to refresh' : 'Pull to refresh' }}</span>
              </span>
            </div>
          }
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
      .app-shell { min-height: 100vh; min-height: 100dvh; display: flex; background: var(--bg-canvas); }
      .app-shell__desktop-sidebar { display: block; @media (max-width: 1023px) { display: none; } }
      .app-shell__mobile-nav { display: none; @media (max-width: 1023px) { display: block; } }
      .app-shell__main { flex: 1; min-width: 0; margin-left: var(--sidebar-width); display: flex; flex-direction: column; transition: margin-left var(--transition-base); @media (max-width: 1023px) { margin-left: 0; transition: none; padding-bottom: calc(82px + env(safe-area-inset-bottom, 0px)); } }
      .app-shell--native .app-shell__main { padding-bottom: calc(86px + env(safe-area-inset-bottom, 0px)); }
      .app-shell--native .app-shell__content { padding: 8px 16px 28px; }
      .app-shell--collapsed .app-shell__main { margin-left: var(--sidebar-collapsed-width); @media (max-width: 1023px) { margin-left: 0; } }
      .app-shell__content { flex: 1; padding: 24px 24px 40px; @media (max-width: 767px) { padding: 16px 16px 32px; } }
      .app-shell__container { width: 100%; max-width: var(--content-max-width); margin: 0 auto; }
      .topbar { position: sticky; top: 0; z-index: var(--z-sticky); min-height: calc(var(--topbar-height) + env(safe-area-inset-top, 0px)); display: flex; align-items: center; justify-content: space-between; padding: env(safe-area-inset-top, 0px) 24px 0; background: var(--bg-surface); border-bottom: 1px solid var(--border-subtle); @media (max-width: 767px) { padding: env(safe-area-inset-top, 0px) 16px 0; } }
      .app-shell--native .topbar { min-height: calc(58px + max(env(safe-area-inset-top, 0px), 10px)); padding: max(env(safe-area-inset-top, 0px), 10px) 16px 6px; background: var(--bg-canvas); border-bottom-color: transparent; }
      .ptr-bar { display: flex; align-items: center; justify-content: center; overflow: hidden; transition: height 120ms ease; }
      .ptr-pill { display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 999px; background: var(--bg-elevated); border: 1px solid var(--accent-border); color: var(--accent-text); font-size: .75rem; font-weight: 600; }
      .ptr-pill app-icon { margin-right: 6px; }
      .ptr-spin { animation: ptr-rot 700ms linear infinite; }
      @keyframes ptr-rot { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      .topbar__mobile-left { display: flex; align-items: center; min-width: 0; }
      .topbar__avatar { width: 36px; height: 36px; border-radius: 999px; background: var(--bg-elevated); border: 1px solid var(--accent-border); color: var(--accent-text); font-size: .78rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-right: 10px; }
      .topbar__mobile-greet { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; span { font-size: .7rem; color: var(--text-muted); } strong { font-size: .9rem; font-weight: 600; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
      .topbar__left { display: flex; align-items: center; min-width: 0; }
      .topbar__mobile-brand { display: none; align-items: center; font-size: .9375rem; font-weight: 700; white-space: nowrap; flex-shrink: 0; @media (max-width: 1023px) { display: inline-flex; } }
      .topbar__mobile-dot { width: 8px; height: 8px; margin-right: 7px; border-radius: 999px; background: var(--accent); }
      .topbar__divider { display: none; margin: 0 7px; color: var(--text-muted); @media (max-width: 1023px) { display: inline; } }
      .topbar__heading { display: flex; align-items: baseline; min-width: 0; }
      .topbar__route-title { font-size: .9375rem; font-weight: 600; color: var(--text-primary); white-space: nowrap; margin-right: 10px; }
      .topbar__route-sub { font-size: .78rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; @media (max-width: 767px) { display: none; } }
      .topbar__right { display: flex; align-items: center; > * + * { margin-left: 8px; } }
      .topbar__search { border: 1px solid var(--border-subtle); background: var(--bg-subtle); @media (max-width: 639px) { width: 36px; padding: 0; } }
      .topbar__search-text, .topbar__kbd, .topbar__capture-text { @media (max-width: 639px) { display: none; } }
      .topbar__kbd { margin-left: 6px; }
      .topbar__capture { @media (max-width: 639px) { width: 36px; padding: 0; } }
      .topbar__notif-wrap, .topbar__notif-btn { position: relative; }
      .topbar__notif-badge { position: absolute; top: 2px; right: 2px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--gold-champagne); color: #11110f; font-size: .625rem; font-weight: 700; display: flex; align-items: center; justify-content: center; }
      .topbar__notif-badge--overdue { background: #c1121f; color: #fff; }
      .topbar__notif-dot { position: absolute; top: 7px; right: 7px; width: 7px; height: 7px; border-radius: 999px; background: var(--gold-metallic); border: 1.5px solid var(--bg-canvas); }
    `
  ]
})
export class AppShellComponent {
  readonly auth = inject(AuthService);
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  readonly theme = inject(ThemeService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly router = inject(Router);
  readonly formatDT = formatDateTime;
  readonly pullDistance = signal(0);
  readonly refreshing = signal(false);
  private pullStartY: number | null = null;

  onPullStart(e: TouchEvent): void {
    if (this.refreshing() || window.scrollY > 0 || e.touches.length !== 1) return;
    this.pullStartY = e.touches[0].clientY;
  }

  onPullMove(e: TouchEvent): void {
    if (this.pullStartY === null || this.refreshing()) return;
    if (window.scrollY > 0) {
      this.pullStartY = null;
      this.pullDistance.set(0);
      return;
    }
    const delta = e.touches[0].clientY - this.pullStartY;
    if (delta > 0) {
      this.pullDistance.set(Math.min(84, Math.round(delta * 0.55)));
    }
  }

  onPullEnd(): void {
    if (this.pullStartY === null) return;
    this.pullStartY = null;
    if (this.pullDistance() >= 64 && !this.refreshing()) {
      this.refreshing.set(true);
      this.pullDistance.set(0);
      void this.store.loadAll().finally(() => {
        this.refreshing.set(false);
      });
    } else {
      this.pullDistance.set(0);
    }
  }
  readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });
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
