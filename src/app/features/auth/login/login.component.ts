import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AppIconComponent } from '../../../shared/components/icon/icon.component';
import { AuthShellComponent } from '../auth-shell/auth-shell.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell
      title="Sign in"
      subtitle="Access your tasks, goals, notes, and job search pipeline."
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="sb-auth-form" novalidate>
        @if (errorMessage()) {
          <div class="sb-alert sb-alert--error" role="alert">
            <app-icon name="alert-circle" [size]="16" />
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <div class="sb-field">
          <label for="login-email" class="sb-label">Email address</label>
          <input
            id="login-email"
            type="email"
            formControlName="email"
            class="sb-input"
            autocomplete="email"
            placeholder="you@example.com"
          />
          @if (showError('email')) {
            <span class="sb-field-error">Enter a valid email address.</span>
          }
        </div>

        <div class="sb-field">
          <div class="password-label-row">
            <label for="login-password" class="sb-label">Password</label>
            <a routerLink="/auth/forgot-password" class="forgot-link">Forgot password?</a>
          </div>
          <div class="sb-input-wrap">
            <input
              id="login-password"
              [type]="showPassword() ? 'text' : 'password'"
              formControlName="password"
              class="sb-input"
              autocomplete="current-password"
              placeholder="Enter your password"
            />
            <button
              type="button"
              class="sb-input-wrap__toggle"
              [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
              (click)="togglePassword()"
            >
              <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" [size]="16" />
            </button>
          </div>
          @if (showError('password')) {
            <span class="sb-field-error">Password must be at least 6 characters.</span>
          }
        </div>

        <button
          type="submit"
          class="sb-btn sb-btn--primary sb-submit-full"
          [disabled]="auth.loading()"
        >
          {{ auth.loading() ? 'Signing in...' : 'Sign in' }}
        </button>

        @if (!auth.isConfigured()) {
          <button
            type="button"
            class="sb-btn sb-btn--secondary sb-submit-full"
            (click)="continueLocally()"
          >
            Continue in Local Device Mode
          </button>
          <p class="local-mode-note">
            Stores data only on this device until Supabase URL &amp; anon key are configured.
          </p>
        }
      </form>

      <div class="sb-auth-footer">
        @if (auth.signupsAllowed()) {
          <span>First time setting up?</span>
          <a routerLink="/auth/signup">Create your account</a>
        } @else {
          <span>Personal workspace (signups locked)</span>
        }
      </div>
    </app-auth-shell>
  `,
  styles: [
    `
      .password-label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .forgot-link {
        font-size: 0.75rem;
        font-weight: 500;
        color: var(--accent-text);

        &:hover {
          text-decoration: underline;
        }
      }

      .local-mode-note {
        font-size: 0.75rem;
        color: var(--text-muted);
        text-align: center;
        margin-top: -6px;
      }
    `
  ]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  readonly showPassword = signal(false);
  readonly submitted = signal(false);
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  showError(controlName: 'email' | 'password'): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  async continueLocally(): Promise<void> {
    await this.auth.enterLocalMode();
  }

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.errorMessage.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { email, password } = this.form.getRawValue();
    const result = await this.auth.signIn(email, password);

    if (result.error) {
      this.errorMessage.set(result.error);
      return;
    }

    this.toast.success('Welcome back', 'Signed in to your Second Brain.');
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/dashboard';
    await this.router.navigateByUrl(returnUrl);
  }
}
