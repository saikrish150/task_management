import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NAV_SECTIONS } from '../../../core/models/navigation.model';
import { AuthService } from '../../../core/services/auth.service';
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
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
              />
              <circle cx="12" cy="12" r="3" fill="currentColor" />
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
                    <app-icon [name]="item.icon" [size]="18" />
                    @if (!layout.sidebarCollapsed()) {
                      <span class="sidebar__link-text">{{ item.label }}</span>
                    }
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
            <span class="sidebar__avatar">{{ auth.userInitials() }}</span>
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
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: var(--sidebar-width);
        z-index: var(--z-sidebar);
        display: flex;
        flex-direction: column;
        background-color: var(--bg-surface);
        border-right: 1px solid var(--border-subtle);
        padding: var(--space-3) var(--space-3);
        transition: width var(--transition-base), background-color var(--transition-base);

        &--collapsed {
          width: var(--sidebar-collapsed-width);
          padding: var(--space-3) var(--space-2);

          .sidebar__brand {
            flex-direction: column;
            gap: var(--space-2);
          }

          .sidebar__capture-btn,
          .sidebar__search-btn,
          .sidebar__link,
          .sidebar__profile {
            justify-content: center;
            padding-left: 0;
            padding-right: 0;
          }
        }

        &__brand {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-2);
          margin-bottom: var(--space-3);
          padding: 0 4px;
        }

        &__logo,
        &__account-row {
          display: flex;
          align-items: center;
          min-width: 0;
        }

        &__logo {
          gap: var(--space-3);
        }

        &__account-row {
          margin-top: var(--space-2);
          gap: 6px;
        }

        &__logo-mark {
          width: 34px;
          height: 34px;
          border-radius: var(--radius-sm);
          background-color: var(--accent-soft);
          border: 1px solid var(--accent-border);
          color: var(--accent);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        &__logo-text,
        &__profile-meta {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }

        &__logo-text {
          strong {
            font-size: 0.9375rem;
            font-weight: 700;
            letter-spacing: -0.02em;
            color: var(--text-primary);
            line-height: 1.2;
          }

          small {
            font-size: 0.6875rem;
            color: var(--text-muted);
          }
        }

        &__actions {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-bottom: var(--space-3);
        }

        &__capture-btn {
          width: 100%;
        }

        &__search-btn {
          display: flex;
          align-items: center;
          gap: var(--space-2);
          width: 100%;
          height: 36px;
          padding: 0 10px;
          border-radius: var(--radius-sm);
          background: var(--bg-subtle);
          border: 1px solid var(--border-subtle);
          color: var(--text-muted);
          font-size: 0.8125rem;
          transition: border-color var(--transition-fast), color var(--transition-fast);

          &:hover {
            border-color: var(--border-default);
            color: var(--text-secondary);
          }
        }

        &__search-label {
          flex: 1;
          text-align: left;
        }

        &__nav {
          flex: 1;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
          padding-right: 2px;
        }

        &__group-title {
          font-size: 0.6875rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--text-muted);
          padding: 0 10px;
          margin-bottom: 4px;
        }

        &__list {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        &__link {
          display: flex;
          align-items: center;
          gap: var(--space-3);
          width: 100%;
          height: 34px;
          padding: 0 10px;
          border-radius: var(--radius-sm);
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--text-secondary);
          transition: background-color var(--transition-fast), color var(--transition-fast);

          &:hover {
            background: var(--bg-hover);
            color: var(--text-primary);
          }

          &--active,
          &--active:hover {
            background: var(--bg-active);
            color: var(--accent-text);
            font-weight: 600;
          }
        }

        &__link-text,
        &__profile-meta strong,
        &__profile-meta small {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        &__footer {
          padding-top: var(--space-3);
          margin-top: var(--space-2);
          border-top: 1px solid var(--border-subtle);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        &__profile {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          gap: var(--space-3);
          padding: 7px 10px;
          border-radius: var(--radius-sm);
          background: var(--bg-subtle);
          border: 1px solid var(--border-subtle);
          transition: border-color var(--transition-fast);

          &:hover {
            border-color: var(--border-default);
          }
        }

        &__signout-btn {
          flex-shrink: 0;
        }

        &__avatar {
          width: 28px;
          height: 28px;
          border-radius: var(--radius-full);
          background-color: var(--accent-soft);
          color: var(--accent-text);
          font-size: 0.6875rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        &__profile-meta {
          strong {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--text-primary);
          }

          small {
            font-size: 0.6875rem;
            color: var(--text-muted);
          }
        }
      }
    `
  ]
})
export class SidebarComponent {
  readonly layout = inject(LayoutService);
  readonly theme = inject(ThemeService);
  readonly auth = inject(AuthService);
  readonly sections = NAV_SECTIONS;
}
