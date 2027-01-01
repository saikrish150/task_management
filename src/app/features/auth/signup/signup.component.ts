import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AppIconComponent } from '../../../shared/components/icon/icon.component';
import { AuthShellComponent } from '../auth-shell/auth-shell.component';

function passwordsMatchValidator(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  if (!password || !confirm) {
    return null;
  }
  return password === confirm ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell
      title="Create account"
      subtitle="Set up your personal Second Brain account with private Row Level Security."
    >
      @if (!auth.signupsAllowed()) {
        <div class="sb-alert sb-alert--info">
          <app-icon name="lock" [size]="16" />
          <span>Public signups are disabled because this workspace is locked to its owner.</span>
        </div>
        <div class="sb-auth-footer">
          <span>Already registered?</span>
          <a routerLink="/auth/login">Back to Sign in</a>
        </div>
      } @else if (confirmationSent()) {
        <div class="sb-alert sb-alert--success">
          <app-icon name="mail" [size]="16" />
          <span>
            Confirmation email sent to <strong>{{ form.controls.email.value }}</strong>. Click the link in your inbox, then sign in.
          </span>
        </div>
        <div class="sb-auth-footer">
          <span>Verified your email?</span>
          <a routerLink="/auth/login">Go to Sign in</a>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="onSubmit()" class="sb-auth-form" novalidate>
          @if (errorMessage()) {
            <div class="sb-alert sb-alert--error" role="alert">
              <app-icon name="alert-circle" [size]="16" />
              <span>{{ errorMessage() }}</span>
            </div>
          }

          <div class="sb-field">
            <label for="signup-name" class="sb-label">Full name</label>
            <input
              id="signup-name"
              type="text"
              formControlName="fullName"
              class="sb-input"
              autocomplete="name"
              placeholder="e.g. Aarav Sharma"
            />
            @if (showError('fullName')) {
              <span class="sb-field-error">Enter your name (at least 2 characters).</span>
            }
          </div>

          <div class="sb-field">
            <label for="signup-email" class="sb-label">Email address</label>
            <input
              id="signup-email"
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
            <label for="signup-password" class="sb-label">Password</label>
            <div class="sb-input-wrap">
              <input
                id="signup-password"
                [type]="showPassword() ? 'text' : 'password'"
                formControlName="password"
                class="sb-input"
                autocomplete="new-password"
                placeholder="Minimum 8 characters"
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
              <span class="sb-field-error">Password must be at least 8 characters.</span>
            }
          </div>

          <div class="sb-field">
            <label for="signup-confirm" class="sb-label">Confirm password</label>
            <input
              id="signup-confirm"
              [type]="showPassword() ? 'text' : 'password'"
              formControlName="confirmPassword"
              class="sb-input"
              autocomplete="new-password"
              placeholder="Re-enter your password"
            />
            @if (showMismatchError()) {
              <span class="sb-field-error">Passwords do not match.</span>
            }
          </div>

          <button
            type="submit"
            class="sb-btn sb-btn--primary sb-submit-full"
            [disabled]="auth.loading()"
          >
            {{ auth.loading() ? 'Creating account...' : 'Create account' }}
          </button>
        </form>

        <div class="sb-auth-footer">
          <span>Already have an account?</span>
          <a routerLink="/auth/login">Sign in</a>
        </div>
      }
    </app-auth-shell>
  `
})
export class SignupComponent {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly showPassword = signal(false);
  readonly submitted = signal(false);
  readonly confirmationSent = signal(false);
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group(
    {
      fullName: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]]
    },
    { validators: passwordsMatchValidator }
  );

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  showError(controlName: 'fullName' | 'email' | 'password'): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  showMismatchError(): boolean {
    const confirm = this.form.controls.confirmPassword;
    return Boolean(this.form.errors?.['passwordMismatch']) && (confirm.touched || this.submitted());
  }

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.errorMessage.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { fullName, email, password } = this.form.getRawValue();
    const result = await this.auth.signUp(fullName, email, password);

    if (result.error) {
      this.errorMessage.set(result.error);
      return;
    }

    if (result.needsEmailConfirmation) {
      this.confirmationSent.set(true);
      this.toast.info('Verify your email', 'Check your inbox for the Supabase confirmation link.');
      return;
    }

    this.toast.success('Account ready', 'Welcome to your Second Brain.');
    await this.router.navigateByUrl('/dashboard');
  }
}
