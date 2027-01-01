import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AppIconComponent } from '../../../shared/components/icon/icon.component';
import { AuthShellComponent } from '../auth-shell/auth-shell.component';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return password && confirm && password !== confirm ? { passwordMismatch: true } : null;
}

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell
      title="Set new password"
      subtitle="Choose a strong new password for your Second Brain account."
    >
      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="sb-auth-form" novalidate>
        @if (errorMessage()) {
          <div class="sb-alert sb-alert--error" role="alert">
            <app-icon name="alert-circle" [size]="16" />
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <div class="sb-field">
          <label for="reset-password" class="sb-label">New password</label>
          <input
            id="reset-password"
            type="password"
            formControlName="password"
            class="sb-input"
            autocomplete="new-password"
            placeholder="Minimum 8 characters"
          />
          @if (form.controls.password.invalid && (form.controls.password.touched || submitted())) {
            <span class="sb-field-error">Password must be at least 8 characters.</span>
          }
        </div>

        <div class="sb-field">
          <label for="reset-confirm" class="sb-label">Confirm new password</label>
          <input
            id="reset-confirm"
            type="password"
            formControlName="confirmPassword"
            class="sb-input"
            autocomplete="new-password"
            placeholder="Re-enter your new password"
          />
          @if (form.errors?.['passwordMismatch'] && (form.controls.confirmPassword.touched || submitted())) {
            <span class="sb-field-error">Passwords do not match.</span>
          }
        </div>

        <button
          type="submit"
          class="sb-btn sb-btn--primary sb-submit-full"
          [disabled]="auth.loading()"
        >
          {{ auth.loading() ? 'Updating password...' : 'Update password' }}
        </button>
      </form>

      <div class="sb-auth-footer">
        <span>Need to restart?</span>
        <a routerLink="/auth/login">Back to Sign in</a>
      </div>
    </app-auth-shell>
  `
})
export class ResetPasswordComponent {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly submitted = signal(false);
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group(
    {
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]]
    },
    { validators: passwordsMatch }
  );

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.errorMessage.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const result = await this.auth.updatePassword(this.form.controls.password.value);
    if (result.error) {
      this.errorMessage.set(result.error);
      return;
    }

    this.toast.success('Password updated', 'Your account password has been changed.');
    await this.router.navigateByUrl('/dashboard');
  }
}
