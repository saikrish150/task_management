import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import { AppIconComponent } from '../../../shared/components/icon/icon.component';
import { ToastContainerComponent } from '../../../shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [AppIconComponent, ToastContainerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-page">
      <div class="auth-page__topbar">
        <div class="auth-page__brand">
          <span class="auth-page__mark">
            <img src="/icons/logo-emblem.png" alt="Second Brain" class="auth-page__logo-img" />
          </span>
          <span>Second Brain</span>
        </div>

        <button
          type="button"
          class="sb-btn sb-btn--ghost sb-btn--icon"
          [attr.aria-label]="theme.isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
          (click)="theme.toggleTheme()"
        >
          <app-icon [name]="theme.isDark() ? 'sun' : 'moon'" [size]="18" />
        </button>
      </div>

      <div class="auth-page__center">
        @if (!auth.isConfigured()) {
          <div class="setup-banner sb-card" role="status">
            <div class="setup-banner__head">
              <app-icon name="alert-triangle" [size]="16" />
              <strong>Supabase connection pending</strong>
            </div>
            <p>
              Paste your Supabase Project URL and Publishable/Anon Key into
              <code>src/environments/environment.development.ts</code> (and
              <code>environment.ts</code>), then run <code>supabase/schema.sql</code> in the Supabase SQL Editor.
            </p>
          </div>
        }

        <div class="auth-card sb-card sb-card--padded">
          <div class="auth-card__header">
            <div class="auth-card__logo-frame">
              <img src="/icons/logo-wordmark.png" alt="Second Brain" class="auth-card__wordmark" />
            </div>
            <h1>{{ title() }}</h1>
            <p>{{ subtitle() }}</p>
          </div>

          <ng-content />
        </div>
      </div>

      <app-toast-container />
    </div>
  `,
  styles: [
    `
      .auth-page {
        min-height: 100vh;
        min-height: 100dvh;
        display: flex;
        flex-direction: column;
        background-color: var(--bg-canvas);
        padding: calc(var(--space-4) + env(safe-area-inset-top, 0px)) var(--space-4) var(--space-4);

        &__topbar {
          max-width: 1040px;
          width: 100%;
          margin: 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        &__brand {
          display: flex;
          align-items: center;
          font-weight: 700;
          font-size: 0.9375rem;
          letter-spacing: -0.02em;
        }

        &__mark {
          margin-right: var(--space-2);
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background-color: #000000;
          border: 1px solid var(--accent-border);
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }

        &__logo-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: inherit;
          display: block;
        }

        &__center {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: var(--space-6) 0;

          > * + * {
            margin-top: var(--space-4);
          }
        }
      }

      .setup-banner {
        width: 100%;
        max-width: 440px;
        padding: var(--space-3) var(--space-4);
        border-color: rgba(245, 214, 123, 0.30);
        background-color: var(--warning-soft);

        &__head {
          display: flex;
          align-items: center;
          font-size: 0.8125rem;
          color: var(--warning);
          margin-bottom: 4px;

          > * + * {
            margin-left: 8px;
          }
        }

        p {
          font-size: 0.78125rem;
          color: var(--text-secondary);
          line-height: 1.5;
        }

        code {
          font-family: var(--font-mono);
          font-size: 0.725rem;
          color: var(--text-primary);
        }
      }

      .auth-card {
        width: 100%;
        max-width: 440px;
        padding: var(--space-6);
        border-color: var(--border-default);
        box-shadow: none;

        &__header {
          margin-bottom: var(--space-5);

          h1 {
            margin-top: var(--space-3);
            font-size: 1.375rem;
            font-weight: 700;
            letter-spacing: -0.02em;
          }

          p {
            margin-top: 4px;
            font-size: 0.875rem;
            color: var(--text-secondary);
          }
        }

        &__logo-frame {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 8px 14px;
          border-radius: 12px;
          background-color: #000000;
          border: 1px solid var(--accent-border);
          max-width: 196px;
        }

        &__wordmark {
          width: 100%;
          height: auto;
          display: block;
        }
      }
    `
  ]
})
export class AuthShellComponent {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);

  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
}
