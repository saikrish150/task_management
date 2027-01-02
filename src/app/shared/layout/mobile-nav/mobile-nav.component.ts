import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MOBILE_PRIMARY_NAV, NATIVE_APP_NAV, NAV_SECTIONS } from '../../../core/models/navigation.model';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ThemeService } from '../../../core/services/theme.service';
import { AppIconComponent } from '../../components/icon/icon.component';

@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.mobileMenuOpen()) {
      <div class="mobile-sheet-backdrop" (click)="layout.closeMobileMenu()">
        <div class="mobile-sheet sb-card" role="dialog" aria-modal="true" aria-label="All navigation modules" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" style="display: block; margin: -4px auto 12px" aria-hidden="true"></span>
          <div class="mobile-sheet__header">
            <span>All Modules</span>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Close navigation menu" (click)="layout.closeMobileMenu()">
              <app-icon name="x" [size]="18" />
            </button>
          </div>
          <div class="mobile-sheet__sections">
            @for (section of sections; track section.id) {
              <div class="mobile-sheet__group">
                <p class="mobile-sheet__group-title">{{ section.title }}</p>
                <div class="mobile-sheet__grid">
                  @for (item of section.items; track item.id) {
                    <a [routerLink]="item.route" routerLinkActive="mobile-sheet__item--active" class="mobile-sheet__item" (click)="layout.closeMobileMenu()">
                      <app-icon [name]="item.icon" [size]="17" />
                      <span>{{ item.label }}</span>
                    </a>
                  }
                </div>
              </div>
            }
            <div class="mobile-sheet__group">
              <p class="mobile-sheet__group-title">Preferences</p>
              <div class="mobile-sheet__grid">
                <a routerLink="/settings" routerLinkActive="mobile-sheet__item--active" class="mobile-sheet__item" (click)="layout.closeMobileMenu()">
                  <app-icon name="settings" [size]="17" />
                  <span>Settings</span>
                </a>
                <button type="button" class="mobile-sheet__item" (click)="theme.toggleTheme()">
                  <app-icon [name]="theme.isDark() ? 'sun' : 'moon'" [size]="17" />
                  <span>{{ theme.isDark() ? 'Light Theme' : 'Dark Theme' }}</span>
                </button>
                <button type="button" class="mobile-sheet__item" (click)="signOut()">
                  <app-icon name="log-out" [size]="17" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    }

    @if (layout.isNativeApp()) {
      <!-- Android APK mockup bottom nav: Home / Goals / outlined + / Habits / Notes -->
      <nav class="mobile-nav mobile-nav--native" aria-label="App navigation">
        <a [routerLink]="nativeItems[0].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="nativeItems[0].icon" [size]="20" [strokeWidth]="1.65" />
          <span>{{ nativeItems[0].label }}</span>
        </a>
        <a [routerLink]="nativeItems[1].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="nativeItems[1].icon" [size]="20" [strokeWidth]="1.65" />
          <span>{{ nativeItems[1].label }}</span>
        </a>
        <div class="mobile-nav__center">
          <button type="button" class="mobile-nav__fab mobile-nav__fab--outline" aria-label="Quick Capture" (click)="openCapture()">
            <app-icon name="plus" [size]="22" [strokeWidth]="1.65" />
          </button>
        </div>
        <a [routerLink]="nativeItems[2].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="nativeItems[2].icon" [size]="20" [strokeWidth]="1.65" />
          <span>{{ nativeItems[2].label }}</span>
        </a>
        <a [routerLink]="nativeItems[3].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="nativeItems[3].icon" [size]="20" [strokeWidth]="1.65" />
          <span>{{ nativeItems[3].label }}</span>
        </a>
      </nav>
    } @else {
      <!-- Web mobile viewport bottom nav: Dashboard / Tasks / + / Goals / More -->
      <nav class="mobile-nav" aria-label="Mobile bottom navigation">
        <a [routerLink]="primaryItems[0].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="primaryItems[0].icon" [size]="19" />
          <span>{{ primaryItems[0].label }}</span>
        </a>
        <a [routerLink]="primaryItems[1].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="primaryItems[1].icon" [size]="19" />
          <span>{{ primaryItems[1].label }}</span>
        </a>
        <div class="mobile-nav__center">
          <button type="button" class="mobile-nav__fab" aria-label="Quick Capture" (click)="openCapture()">
            <app-icon name="plus" [size]="21" [strokeWidth]="2.2" />
          </button>
        </div>
        <a [routerLink]="primaryItems[2].route" routerLinkActive="mobile-nav__item--active" class="mobile-nav__item" (click)="layout.closeMobileMenu()">
          <app-icon [name]="primaryItems[2].icon" [size]="19" />
          <span>{{ primaryItems[2].label }}</span>
        </a>
        <button type="button" class="mobile-nav__item" [class.mobile-nav__item--active]="layout.mobileMenuOpen()" (click)="layout.toggleMobileMenu()">
          <app-icon name="more-horizontal" [size]="19" />
          <span>More</span>
        </button>
      </nav>
    }
  `,
  styles: [
    `
      .mobile-nav { position: fixed; top: auto; right: 0; bottom: 0; left: 0; height: calc(64px + env(safe-area-inset-bottom, 0px)); padding: 0 4px env(safe-area-inset-bottom, 0px); z-index: var(--z-sidebar); display: grid; grid-template-columns: repeat(5, 1fr); align-items: center; background: var(--bg-glass); backdrop-filter: blur(18px); border-top: 1px solid var(--border-subtle); }
      .mobile-nav__item { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; font-size: .65rem; font-weight: 500; color: var(--text-muted); }
      .mobile-nav__item app-icon { margin-bottom: 4px; }
      .mobile-nav__item--active { color: var(--accent-text); font-weight: 600; }
      .mobile-nav--native .mobile-nav__item--active::before { content: ''; position: absolute; top: 0; width: 24px; height: 2px; border-radius: 2px; background: var(--gold-metallic); }
      .mobile-nav__center { display: flex; align-items: center; justify-content: center; height: 100%; }
      .mobile-nav__fab { width: 44px; height: 44px; border-radius: 999px; background: var(--gold-champagne); color: #0a0a0a; border: 1px solid var(--border-strong); display: inline-flex; align-items: center; justify-content: center; }
      .mobile-nav__fab--outline { width: 52px; height: 52px; margin-top: -16px; background: var(--bg-canvas); color: var(--accent-text); border: 1.5px solid var(--gold-champagne); box-shadow: 0 0 0 5px var(--bg-canvas); }
      .mobile-nav__fab:active { transform: scale(0.94); }
      .mobile-sheet-backdrop { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: var(--z-modal); background: var(--backdrop); display: flex; align-items: flex-end; }
      .mobile-sheet { width: 100%; max-height: 82vh; overflow-y: auto; background: var(--bg-glass); backdrop-filter: blur(18px); border: 1px solid var(--border-default); border-bottom: none; border-radius: 22px 22px 0 0; padding: 14px 16px calc(24px + env(safe-area-inset-bottom, 0px)); }
      .mobile-sheet__header { display: flex; align-items: center; justify-content: space-between; font-weight: 600; font-size: .95rem; margin-bottom: 14px; }
      .mobile-sheet__group { margin-bottom: 16px; }
      .mobile-sheet__group-title { font-size: .65rem; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--text-muted); margin-bottom: 8px; }
      .mobile-sheet__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-gap: 8px; gap: 8px; }
      .mobile-sheet__item { display: flex; align-items: center; padding: 11px 12px; border-radius: 12px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: .82rem; font-weight: 500; color: var(--text-secondary); }
      .mobile-sheet__item app-icon { margin-right: 9px; }
      .mobile-sheet__item--active { background: var(--bg-active); border-color: var(--accent-border); color: var(--accent-text); }
    `
  ]
})
export class MobileNavComponent {
  readonly layout = inject(LayoutService);
  readonly theme = inject(ThemeService);
  private readonly auth = inject(AuthService);
  readonly primaryItems = MOBILE_PRIMARY_NAV;
  readonly nativeItems = NATIVE_APP_NAV;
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
