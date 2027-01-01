import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AppIconComponent } from '../../../shared/components/icon/icon.component';
import { AuthShellComponent } from '../auth-shell/auth-shell.component';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AuthShellComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-shell
      title="Reset password"
      subtitle="Enter your email address to receive a password recovery link."
    >
      @if (sent()) {
        <div class="sb-alert sb-alert--success">
          <app-icon name="mail" [size]="16" />
          <span>
            If an account exists for <strong>{{ form.controls.email.value }}</strong>, a recovery email is on its way.
          </span>
        </div>

        <div class="sb-auth-footer">
          <span>Remembered it?</span>
          <a routerLink="/auth/login">Back to Sign in</a>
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
            <label for="forgot-email" class="sb-label">Email address</label>
            <input
              id="forgot-email"
              type="email"
              formControlName="email"
              class="sb-input"
              autocomplete="email"
              placeholder="you@example.com"
            />
            @if (form.controls.email.invalid && (form.controls.email.touched || submitted())) {
              <span class="sb-field-error">Enter a valid email address.</span>
            }
          </div>

          <button
            type="submit"
            class="sb-btn sb-btn--primary sb-submit-full"
            [disabled]="auth.loading()"
          >
            {{ auth.loading() ? 'Sending link...' : 'Send recovery link' }}
          </button>
        </form>

        <div class="sb-auth-footer">
          <span>Back to login</span>
          <a routerLink="/auth/login">Sign in</a>
        </div>
      }
    </app-auth-shell>
  `
})
export class ForgotPasswordComponent {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly submitted = signal(false);
  readonly sent = signal(false);
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]]
  });

  async onSubmit(): Promise<void> {
    this.submitted.set(true);
    this.errorMessage.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const result = await this.auth.sendPasswordReset(this.form.controls.email.value);
    if (result.error) {
      this.errorMessage.set(result.error);
      return;
    }

    this.sent.set(true);
  }
}
