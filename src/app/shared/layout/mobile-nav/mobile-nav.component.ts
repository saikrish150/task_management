import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MOBILE_PRIMARY_NAV, NAV_SECTIONS } from '../../../core/models/navigation.model';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { AppIconComponent } from '../../components/icon/icon.component';

@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.mobileMenuOpen()) {
      <div class="mobile-sheet-backdrop" (click)="layout.closeMobileMenu()">
        <div
          class="mobile-sheet sb-card"
          role="dialog"
          aria-modal="true"
          aria-label="All navigation modules"
          (click)="$event.stopPropagation()"
        >
          <div class="mobile-sheet__header">
            <span>All Modules</span>
            <button
              type="button"
              class="sb-btn sb-btn--ghost sb-btn--icon"
              aria-label="Close navigation menu"
              (click)="layout.closeMobileMenu()"
            >
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <div class="mobile-sheet__sections">
            @for (section of sections; track section.id) {
              <div class="mobile-sheet__group">
                <p class="mobile-sheet__group-title">{{ section.title }}</p>
                <div class="mobile-sheet__grid">
                  @for (item of section.items; track item.id) {
                    <a
                      [routerLink]="item.route"
                      routerLinkActive="mobile-sheet__item--active"
                      class="mobile-sheet__item"
                      (click)="layout.closeMobileMenu()"
                    >
                      <app-icon [name]="item.icon" [size]="18" />
                      <span>{{ item.label }}</span>
                    </a>
                  }
                </div>
              </div>
            }

            <div class="mobile-sheet__group">
              <p class="mobile-sheet__group-title">System</p>
              <div class="mobile-sheet__grid">
                <a
                  routerLink="/settings"
                  routerLinkActive="mobile-sheet__item--active"
                  class="mobile-sheet__item"
                  (click)="layout.closeMobileMenu()"
                >
                  <app-icon name="settings" [size]="18" />
                  <span>Settings</span>
                </a>
                <button
                  type="button"
                  class="mobile-sheet__item"
                  (click)="signOut()"
                >
                  <app-icon name="log-out" [size]="18" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    }

    <nav class="mobile-nav" aria-label="Mobile bottom navigation">
      <a
        [routerLink]="primaryItems[0].route"
        routerLinkActive="mobile-nav__item--active"
        class="mobile-nav__item"
        (click)="layout.closeMobileMenu()"
      >
        <app-icon [name]="primaryItems[0].icon" [size]="19" />
        <span>{{ primaryItems[0].label }}</span>
      </a>

      <a
        [routerLink]="primaryItems[1].route"
        routerLinkActive="mobile-nav__item--active"
        class="mobile-nav__item"
        (click)="layout.closeMobileMenu()"
      >
        <app-icon [name]="primaryItems[1].icon" [size]="19" />
        <span>{{ primaryItems[1].label }}</span>
      </a>

      <div class="mobile-nav__center">
        <button
          type="button"
          class="mobile-nav__fab"
          aria-label="Quick Capture"
          (click)="openCapture()"
        >
          <app-icon name="plus" [size]="21" [strokeWidth]="2.2" />
        </button>
      </div>

      <a
        [routerLink]="primaryItems[2].route"
        routerLinkActive="mobile-nav__item--active"
        class="mobile-nav__item"
        (click)="layout.closeMobileMenu()"
      >
        <app-icon [name]="primaryItems[2].icon" [size]="19" />
        <span>{{ primaryItems[2].label }}</span>
      </a>

      <button
        type="button"
        class="mobile-nav__item"
        [class.mobile-nav__item--active]="layout.mobileMenuOpen()"
        (click)="layout.toggleMobileMenu()"
      >
        <app-icon name="more-horizontal" [size]="19" />
        <span>More</span>
      </button>
    </nav>
  `,
  styles: [
    `
      .mobile-nav {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        height: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px));
        padding-bottom: env(safe-area-inset-bottom, 0px);
        z-index: var(--z-sidebar);
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        align-items: center;
        background-color: var(--bg-glass);
        backdrop-filter: blur(18px);
        border-top: 1px solid var(--border-subtle);

        &__item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          font-size: 0.65rem;
          font-weight: 500;
          color: var(--text-secondary);
          height: 100%;
          transition: color var(--transition-fast);

          &--active {
            color: var(--accent-text);
            font-weight: 600;
          }
        }

        &__center {
          display: flex;
          align-items: center;
          justify-content: center;
        }

        &__fab {
          width: 44px;
          height: 44px;
          border-radius: var(--radius-full);
          background-color: var(--gold-champagne);
          color: #0a0a0a;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 1px solid var(--border-strong);
          transition: transform var(--transition-fast), background-color var(--transition-fast);

          &:active {
            transform: scale(0.94);
            background-color: var(--gold-champagne-active);
          }
        }
      }

      .mobile-sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: var(--z-modal);
        background-color: var(--backdrop);
        display: flex;
        align-items: flex-end;
      }

      .mobile-sheet {
        width: 100%;
        max-height: 78vh;
        overflow-y: auto;
        background: var(--bg-glass);
        backdrop-filter: blur(18px);
        border: 1px solid var(--border-default);
        border-bottom: none;
        border-bottom-left-radius: 0;
        border-bottom-right-radius: 0;
        padding: var(--space-4) var(--space-4) calc(var(--space-6) + env(safe-area-inset-bottom, 0px));
        animation: sheet-up 200ms var(--ease-out);

        &__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-weight: 600;
          font-size: 0.9375rem;
          margin-bottom: var(--space-4);
        }

        &__sections {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }

        &__group-title {
          font-size: 0.6875rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--text-muted);
          margin-bottom: var(--space-2);
        }

        &__grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: var(--space-2);
        }

        &__item {
          display: flex;
          align-items: center;
          gap: var(--space-2);
          padding: 10px 12px;
          border-radius: var(--radius-sm);
          background-color: var(--bg-subtle);
          border: 1px solid var(--border-subtle);
          font-size: 0.8125rem;
          font-weight: 500;
          color: var(--text-secondary);

          &--active {
            background-color: var(--bg-active);
            border-color: var(--accent-border);
            color: var(--accent-text);
          }
        }
      }

      @keyframes sheet-up {
        from {
          transform: translateY(20px);
          opacity: 0;
        }
        to {
          transform: translateY(0);
          opacity: 1;
        }
      }
    `
  ]
})
export class MobileNavComponent {
  readonly layout = inject(LayoutService);
  private readonly auth = inject(AuthService);
  readonly primaryItems = MOBILE_PRIMARY_NAV;
  readonly sections = NAV_SECTIONS;

  signOut(): void {
    this.layout.closeMobileMenu();
    void this.auth.signOut();
  }

  openCapture(): void {
    this.layout.closeMobileMenu();
    this.layout.toggleQuickCapture();
  }
}
