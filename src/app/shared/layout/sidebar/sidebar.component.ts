import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NAV_SECTIONS } from '../../../core/models/navigation.model';
import { AuthService } from '../../../core/services/auth.service';
import { SecondBrainStore } from '../../../core/services/data-store.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ThemeService } from '../../../core/services/theme.service';
import { AppIconComponent } from '../../components/icon/icon.component';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      class="sidebar"
      [class.sidebar--collapsed]="layout.sidebarCollapsed()"
      aria-label="Primary navigation"
    >
      <div class="sidebar__brand">
        <a routerLink="/dashboard" class="sidebar__logo" title="Second Brain Dashboard">
          <span class="sidebar__logo-mark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
                stroke="#D4AF37"
                stroke-width="1.9"
                stroke-linejoin="round"
              />
              <circle cx="12" cy="12" r="2.6" fill="#D4AF37" />
              <circle cx="17.2" cy="6.8" r="1.6" fill="#E6CC8C" />
            </svg>
          </span>
          @if (!layout.sidebarCollapsed()) {
            <span class="sidebar__logo-text">
              <strong>Second Brain</strong>
              <small>Command Center</small>
            </span>
          }
        </a>

        <button
          type="button"
          class="sb-btn sb-btn--ghost sb-btn--icon sidebar__collapse-btn"
          [attr.aria-label]="layout.sidebarCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
          [title]="layout.sidebarCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
          (click)="layout.toggleSidebar()"
        >
          <app-icon
            [name]="layout.sidebarCollapsed() ? 'panel-left-open' : 'panel-left-close'"
            [size]="17"
          />
        </button>
      </div>

      <div class="sidebar__actions">
        <button
          type="button"
          class="sb-btn sb-btn--primary sidebar__capture-btn"
          [title]="layout.sidebarCollapsed() ? 'Quick Capture' : ''"
          (click)="layout.toggleQuickCapture()"
        >
          <app-icon name="plus" [size]="17" />
          @if (!layout.sidebarCollapsed()) {
            <span>Quick Capture</span>
          }
        </button>

        <button
          type="button"
          class="sidebar__search-btn"
          [title]="layout.sidebarCollapsed() ? 'Search (Ctrl+K)' : ''"
          (click)="layout.openSearch()"
        >
          <app-icon name="search" [size]="15" />
          @if (!layout.sidebarCollapsed()) {
            <span class="sidebar__search-label">Search...</span>
            <span class="sb-kbd">Ctrl K</span>
          }
        </button>
      </div>

      <nav class="sidebar__nav">
        @for (section of sections; track section.id) {
          <div class="sidebar__group">
            @if (!layout.sidebarCollapsed()) {
              <p class="sidebar__group-title">{{ section.title }}</p>
            }
            <ul class="sidebar__list">
              @for (item of section.items; track item.id) {
                <li>
                  <a
                    [routerLink]="item.route"
                    routerLinkActive="sidebar__link--active"
                    class="sidebar__link"
                    [title]="layout.sidebarCollapsed() ? item.label : ''"
                  >
                    <app-icon [name]="item.icon" [size]="17" />
                    @if (!layout.sidebarCollapsed()) {
                      <span class="sidebar__link-text">{{ item.label }}</span>
                      @if (badgeFor(item.id); as count) {
                        <span class="sidebar__count tabular-nums" [attr.title]="badgeTitle(item.id, count)">{{ count }}</span>
                      }
                    }
                  </a>
                </li>
              }
            </ul>
          </div>
        }

        @if (!layout.sidebarCollapsed() && topAreas().length > 0) {
          <div class="sidebar__group">
            <p class="sidebar__group-title">Spaces</p>
            <ul class="sidebar__list">
              @for (a of topAreas(); track a.id) {
                <li>
                  <a [routerLink]="['/areas', a.id]" routerLinkActive="sidebar__link--active" class="sidebar__link sidebar__space">
                    <span class="sb-area-dot" [style.background]="safeSpaceColor(a.color)"></span>
                    <span class="sidebar__link-text">{{ a.name }}</span>
                  </a>
                </li>
              }
            </ul>
          </div>
        }
      </nav>

      <div class="sidebar__footer">
        <a
          routerLink="/settings"
          routerLinkActive="sidebar__link--active"
          class="sidebar__link"
          [title]="layout.sidebarCollapsed() ? 'Settings' : ''"
        >
          <app-icon name="settings" [size]="18" />
          @if (!layout.sidebarCollapsed()) {
            <span class="sidebar__link-text">Settings</span>
          }
        </a>

        <button
          type="button"
          class="sidebar__link sidebar__theme-btn"
          [title]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
          (click)="theme.toggleTheme()"
        >
          <app-icon [name]="theme.isDark() ? 'sun' : 'moon'" [size]="18" />
          @if (!layout.sidebarCollapsed()) {
            <span class="sidebar__link-text">
              {{ theme.isDark() ? 'Light Theme' : 'Dark Theme' }}
            </span>
          }
        </button>

        <div class="sidebar__account-row">
          <a
            routerLink="/settings"
            class="sidebar__profile"
            [title]="layout.sidebarCollapsed() ? auth.displayName() : ''"
          >
            <span class="sidebar__avatar-wrap">
              <span class="sidebar__avatar">{{ auth.userInitials() }}</span>
              <span
                class="sidebar__sync-dot"
                [class.sidebar__sync-dot--online]="auth.isConfigured() && !auth.localMode()"
                [title]="auth.isConfigured() && !auth.localMode() ? 'Synced with Supabase' : 'Local device mode'"
              ></span>
            </span>
            @if (!layout.sidebarCollapsed()) {
              <span class="sidebar__profile-meta">
                <strong>{{ auth.displayName() }}</strong>
                <small>{{ auth.user()?.email || 'Personal Account' }}</small>
              </span>
            }
          </a>
          @if (!layout.sidebarCollapsed()) {
            <button
              type="button"
              class="sb-btn sb-btn--ghost sb-btn--icon sidebar__signout-btn"
              title="Sign out"
              aria-label="Sign out"
              (click)="auth.signOut()"
            >
              <app-icon name="log-out" [size]="16" />
            </button>
          }
        </div>
      </div>
    </aside>
  `,
  styles: [
    `
      .sidebar {
        position: fixed; top: 0; right: auto; bottom: 0; left: 0; width: var(--sidebar-width); z-index: var(--z-sidebar);
        display: flex; flex-direction: column; background: var(--bg-surface);
        border-right: 1px solid var(--border-subtle); padding: 10px 12px; transition: width var(--transition-base);
      }
      .sidebar--collapsed { width: var(--sidebar-collapsed-width); padding: 10px 8px; }
      .sidebar--collapsed .sidebar__brand { flex-direction: column; }
      .sidebar--collapsed .sidebar__brand > * + * { margin-left: 0; margin-top: 6px; }
      .sidebar--collapsed :is(.sidebar__capture-btn, .sidebar__search-btn, .sidebar__link, .sidebar__profile) { justify-content: center; padding: 0; }
      .sidebar--collapsed .sidebar__logo > * + *, .sidebar--collapsed .sidebar__link > * + *, .sidebar--collapsed .sidebar__profile > * + * { margin-left: 0; }
      .sidebar__brand, .sidebar__logo, .sidebar__account-row { display: flex; align-items: center; min-width: 0; }
      .sidebar__brand { justify-content: space-between; margin-bottom: 8px; padding: 0 2px; }
      .sidebar__brand > * + * { margin-left: 8px; }
      .sidebar__logo > * + * { margin-left: 10px; }
      .sidebar__account-row { margin-top: 6px; }
      .sidebar__account-row > * + * { margin-left: 6px; }
      .sidebar__logo-mark { width: 32px; height: 32px; border-radius: 10px; background: #0d0d0d; border: 1px solid var(--accent-border); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .sidebar__logo-text, .sidebar__profile-meta, .sidebar__actions, .sidebar__list { display: flex; flex-direction: column; min-width: 0; }
      .sidebar__logo-text strong { font-size: .9rem; font-weight: 600; color: var(--text-primary); line-height: 1.2; }
      .sidebar__logo-text small { font-size: .65rem; color: var(--text-muted); }
      .sidebar__actions { margin-bottom: 8px; }
      .sidebar__actions > * + * { margin-top: 5px; }
      .sidebar__capture-btn { width: 100%; height: 32px; font-size: .8125rem; }
      .sidebar__search-btn { display: flex; align-items: center; width: 100%; height: 30px; padding: 0 10px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); color: var(--text-muted); font-size: .78rem; }
      .sidebar__search-btn > * + * { margin-left: 7px; }
      .sidebar__search-btn:hover { border-color: var(--border-default); color: var(--accent-text); }
      .sidebar__search-label { flex: 1; text-align: left; }
      .sidebar__nav { flex: 1; overflow-y: auto; display: flex; flex-direction: column; padding-right: 2px; }
      .sidebar__nav > * + * { margin-top: 7px; }
      .sidebar__group-title { font-size: .625rem; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--text-muted); padding: 0 10px; margin-bottom: 2px; }
      .sidebar__list > * + * { margin-top: 1px; }
      .sidebar__link { position: relative; display: flex; align-items: center; width: 100%; height: 29px; padding: 0 10px; border-radius: 10px; font-size: .8125rem; font-weight: 500; color: var(--text-secondary); }
      .sidebar__link > * + * { margin-left: 10px; }
      .sidebar__link:hover { background: var(--bg-hover); color: var(--text-primary); }
      .sidebar__link--active, .sidebar__link--active:hover { background: var(--bg-active); color: var(--accent-text); font-weight: 600; }
      .sidebar__link--active::before { content: ''; position: absolute; left: 0; top: 6px; bottom: 6px; width: 2.5px; border-radius: 2px; background: var(--gold-metallic); }
      .sidebar__link-text, .sidebar__profile-meta strong, .sidebar__profile-meta small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sidebar__link-text { flex: 1; min-width: 0; }
      .sidebar__footer { padding-top: 6px; margin-top: 6px; border-top: 1px solid var(--border-subtle); display: flex; flex-direction: column; }
      .sidebar__footer > * + * { margin-top: 1px; }
      .sidebar__profile { flex: 1; min-width: 0; display: flex; align-items: center; padding: 6px 8px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
      .sidebar__profile > * + * { margin-left: 9px; }
      .sidebar__profile:hover { border-color: var(--border-strong); }
      .sidebar__signout-btn { flex-shrink: 0; width: 30px; height: 30px; }
      .sidebar__avatar-wrap { position: relative; flex-shrink: 0; }
      .sidebar__avatar { width: 26px; height: 26px; border-radius: 999px; background: var(--accent-soft); border: 1px solid var(--accent-border); color: var(--accent-text); font-size: .65rem; font-weight: 700; display: flex; align-items: center; justify-content: center; }
      .sidebar__sync-dot { position: absolute; right: -1px; bottom: -1px; width: 7px; height: 7px; border-radius: 50%; background: var(--text-muted); border: 1.5px solid var(--bg-subtle); }
      .sidebar__sync-dot--online { background: var(--success-dot); }
      .sidebar__profile-meta strong { font-size: .8125rem; font-weight: 600; color: var(--text-primary); }
      .sidebar__profile-meta small { font-size: .6875rem; color: var(--text-muted); }
    `
  ]
})
export class SidebarComponent {
  readonly layout = inject(LayoutService);
  readonly theme = inject(ThemeService);
  readonly auth = inject(AuthService);
  private readonly store = inject(SecondBrainStore);
  readonly sections = NAV_SECTIONS;

  readonly topAreas = computed(() => this.store.areas().slice(0, 4));

  safeSpaceColor(color: string): string {
    const low = (color || '').trim().toLowerCase();
    return low === '#e11d2e' || low === '#e5484d' || low === '#ef4444' || low === '#dc2626' || low === '#c1121f'
      ? '#8fa89b'
      : color;
  }

  badgeTitle(id: string, count: number): string {
    if (id === 'tasks') return `${count} open ${count === 1 ? 'task' : 'tasks'}`;
    if (id === 'goals') return `${count} active ${count === 1 ? 'goal' : 'goals'}`;
    if (id === 'reminders') return `${count} active ${count === 1 ? 'reminder' : 'reminders'}`;
    if (id === 'projects') return `${count} active ${count === 1 ? 'project' : 'projects'}`;
    return String(count);
  }

  badgeFor(id: string): number | null {
    if (id === 'tasks') {
      const n = this.store.tasks().filter((t) => t.status !== 'done').length;
      return n > 0 ? n : null;
    }
    if (id === 'goals') {
      const n = this.store.goals().filter((g) => g.status === 'active').length;
      return n > 0 ? n : null;
    }
    if (id === 'reminders') {
      const n = this.store.activeRemindersCount();
      return n > 0 ? n : null;
    }
    if (id === 'projects') {
      const n = this.store.activeProjectsCount();
      return n > 0 ? n : null;
    }
    return null;
  }
}
