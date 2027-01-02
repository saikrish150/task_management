import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { JobApplication, JobStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

function optionalHttpUrlValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? null : { invalidUrl: true };
  } catch {
    return { invalidUrl: true };
  }
}

@Component({
  selector: 'app-jobs',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Job Search Tracker" subtitle="Track applications, replies, interviews, and scheduled follow-up reminders.">
      <button actions type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
        <app-icon name="plus" [size]="15" />
        <span>Add Application</span>
      </button>
    </app-page-header>

    <section class="job-stats">
      <div class="sb-card sb-card--padded job-stat"><span class="sb-muted">This Week</span><strong class="tabular-nums">{{ store.applicationsThisWeekCount() }}</strong></div>
      <div class="sb-card sb-card--padded job-stat"><span class="sb-muted">Total Applied</span><strong class="tabular-nums">{{ store.jobApplications().length }}</strong></div>
      <div class="sb-card sb-card--padded job-stat"><span class="sb-muted">Interviews</span><strong class="tabular-nums job-stat__gold">{{ interviewCount() }}</strong></div>
      <div class="sb-card sb-card--padded job-stat"><span class="sb-muted">Offers</span><strong class="tabular-nums job-stat__gold">{{ offerCount() }}</strong></div>
    </section>

    <div class="sb-toolbar">
      <div class="sb-tabs">
        @for (st of statusFilters; track st.id) {
          <button type="button" class="sb-tab" [class.sb-tab--active]="statusFilter() === st.id" (click)="statusFilter.set(st.id)">{{ st.label }}</button>
        }
      </div>
    </div>

    @if (filteredApps().length === 0) {
      <app-empty-state
        icon="briefcase"
        title="No applications tracked"
        description="Log every Java/Angular role you apply to and automatically schedule a follow-up reminder."
        actionLabel="Log Application"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-stack">
        @for (app of filteredApps(); track app.id) {
          <article class="sb-card job-row" [class.job-row--overdue]="isFollowUpOverdue(app.follow_up_date, app.status)" [class.job-row--followup]="!isFollowUpOverdue(app.follow_up_date, app.status) && isFollowUpSoon(app.follow_up_date, app.status)">
            <div class="job-row__main">
              <div class="job-row__head">
                <strong>{{ app.company }}</strong>
                <span class="sb-muted">— {{ app.role }}</span>
                <span class="sb-badge" [class.sb-badge--solid-gold]="app.status === 'offer'" [class.sb-badge--bright-gold]="app.status === 'interview'" [class.sb-badge--neutral]="app.status === 'rejected'" [class.sb-badge--accent]="app.status === 'applied'">
                  {{ app.status }}
                </span>
              </div>
              <div class="job-row__meta">
                @if (app.location) { <span class="sb-muted">{{ app.location }}</span> }
                <span class="sb-muted">Applied {{ formatDate(app.applied_date) }}</span>
                @if (app.follow_up_date) {
                  <span class="sb-badge" [class.sb-badge--danger]="isFollowUpOverdue(app.follow_up_date, app.status)" [class.sb-badge--bright-gold]="!isFollowUpOverdue(app.follow_up_date, app.status) && isFollowUpSoon(app.follow_up_date, app.status)" [class.sb-badge--neutral]="!isFollowUpSoon(app.follow_up_date, app.status)">
                    Follow-up: {{ formatDate(app.follow_up_date) }}
                  </span>
                }
                @if (isValidHttpUrl(app.job_url)) {
                  <a [href]="app.job_url" target="_blank" rel="noopener noreferrer" class="sb-section-link">Posting <app-icon name="external-link" [size]="12" /></a>
                }
              </div>
              @if (app.notes) { <p class="sb-muted">{{ app.notes }}</p> }
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit application" (click)="openEdit(app)"><app-icon name="edit" [size]="15" /></button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete application" (click)="deleteApplication(app)"><app-icon name="trash" [size]="15" /></button>
            </div>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="briefcase" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Application' : 'New Application' }}</h2>
                <span class="sb-modal__subtitle">Track role, stage, and follow-up reminder.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
            <div class="sb-field">
              <label for="job-company" class="sb-label">Company</label>
              <input id="job-company" type="text" formControlName="company" class="sb-input" />
              @if (form.controls.company.invalid && submitted()) { <span class="sb-field-error">Required.</span> }
            </div>
            <div class="sb-field">
              <label for="job-role" class="sb-label">Role</label>
              <input id="job-role" type="text" formControlName="role" class="sb-input" />
              @if (form.controls.role.invalid && submitted()) { <span class="sb-field-error">Required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="job-loc" class="sb-label">Location</label>
              <input id="job-loc" type="text" formControlName="location" class="sb-input" placeholder="Remote / Hybrid" />
            </div>
            <div class="sb-field sb-form-grid__full">
              <span class="sb-label">Pipeline stage</span>
              <div class="sb-step-track" role="radiogroup" aria-label="Application status">
                @for (st of jobStages; track st.id) {
                  <button
                    type="button"
                    class="sb-step-pill"
                    [class.sb-step-pill--active]="form.controls.status.value === st.id"
                    [class.sb-step-pill--gold]="st.id === 'offer'"
                    (click)="form.controls.status.setValue(st.id)"
                  >
                    <span class="sb-step-pill__dot"></span>
                    <span>{{ st.label }}</span>
                  </button>
                }
              </div>
            </div>
            <div class="sb-field">
              <label for="job-date" class="sb-label">Date applied</label>
              <input id="job-date" type="date" formControlName="applied_date" class="sb-input" />
            </div>
            <div class="sb-field">
              <label for="job-follow" class="sb-label">Follow-up date</label>
              <input id="job-follow" type="date" formControlName="follow_up_date" class="sb-input" />
              <div class="sb-preset-chips">
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setFollowUp(3)">+3d</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setFollowUp(7)">+7d</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setFollowUp(14)">+14d</button>
                @if (form.controls.follow_up_date.value) {
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.follow_up_date.setValue('')">Clear</button>
                }
              </div>
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="job-url" class="sb-label">Job posting URL</label>
              <input id="job-url" type="url" formControlName="job_url" class="sb-input" placeholder="https://..." />
              @if (form.controls.job_url.invalid && (form.controls.job_url.touched || submitted())) {
                <span class="sb-field-error">Enter a valid URL starting with http:// or https://</span>
              }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="job-notes" class="sb-label">Notes</label>
              <textarea id="job-notes" rows="2" formControlName="notes" class="sb-textarea"></textarea>
            </div>
            </div>
            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'plus'" [size]="16" /><span>Save Application</span>
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .job-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-gap: var(--space-3); gap: var(--space-3); margin-bottom: var(--space-4); }
      @media (max-width: 760px) { .job-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .job-stats strong { display: block; font-size: 1.75rem; font-weight: 700; margin-top: 4px; letter-spacing: -0.025em; }
      .job-stat__gold { color: var(--accent-text); }
      .job-row { display: flex; justify-content: space-between; align-items: flex-start; padding: var(--space-4); flex-wrap: wrap; }
      .job-row--followup { border-color: rgba(245, 214, 123, 0.36); }
      .job-row--overdue { border-color: rgba(225, 29, 46, 0.38); }
      .job-row__main { flex: 1; min-width: 220px; display: flex; flex-direction: column; margin: 0 var(--space-3) 6px 0; }
      .job-row__main > * + * { margin-top: 6px; }
      .job-row__head, .job-row__meta { display: flex; align-items: center; flex-wrap: wrap; }
      .job-row__head > *, .job-row__meta > * { margin: 0 8px 4px 0; }
    `
  ]
})
export class JobsComponent {
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly statusFilters: { id: 'all' | JobStatus; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'applied', label: 'Applied' },
    { id: 'interview', label: 'Interview' },
    { id: 'offer', label: 'Offer' },
    { id: 'rejected', label: 'Rejected' }
  ];

  readonly jobStages: { id: JobStatus; label: string }[] = [
    { id: 'applied', label: 'Applied' },
    { id: 'interview', label: 'Interview' },
    { id: 'offer', label: 'Offer' },
    { id: 'rejected', label: 'Rejected' }
  ];

  setFollowUp(days: number): void {
    const base = this.form.controls.applied_date.value || toIsoDate();
    this.form.controls.follow_up_date.setValue(addDays(base, days));
  }

  readonly statusFilter = signal<'all' | JobStatus>('all');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly filteredApps = computed(() => {
    const f = this.statusFilter();
    return f === 'all' ? this.store.jobApplications() : this.store.jobApplications().filter((a) => a.status === f);
  });
  readonly interviewCount = computed(() => this.store.jobApplications().filter((a) => a.status === 'interview').length);
  readonly offerCount = computed(() => this.store.jobApplications().filter((a) => a.status === 'offer').length);

  readonly form = this.fb.nonNullable.group({
    company: ['', Validators.required],
    role: ['', Validators.required],
    location: [''],
    status: ['applied' as JobStatus],
    applied_date: [toIsoDate(), Validators.required],
    follow_up_date: [''],
    job_url: ['', [optionalHttpUrlValidator]],
    notes: ['']
  });

  formatDate = formatShortDate;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen()) {
      this.modalOpen.set(false);
    }
  }

  isValidHttpUrl(value: string): boolean {
    if (!value.trim()) return false;
    try {
      const parsed = new URL(value.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  async deleteApplication(app: JobApplication): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete application?',
      message: `Delete your application for "${app.role}" at "${app.company}"?`
    });
    if (!ok) return;
    await this.store.deleteJobApplication(app.id);
    this.toast.info('Application deleted', app.company);
  }

  isFollowUpOverdue(date: string | null, status: JobStatus): boolean {
    if (!date || status === 'rejected' || status === 'offer') return false;
    return isOverdueDate(date);
  }

  isFollowUpSoon(date: string | null, status: JobStatus): boolean {
    if (!date || status === 'rejected' || status === 'offer') return false;
    return isOverdueDate(date) || date <= toIsoDate(new Date(Date.now() + 2 * 86400000));
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.form.reset({ company: '', role: '', location: '', status: 'applied', applied_date: toIsoDate(), follow_up_date: '', job_url: '', notes: '' });
    this.modalOpen.set(true);
  }

  openEdit(app: JobApplication): void {
    this.editingId.set(app.id);
    this.submitted.set(false);
    this.form.reset({
      company: app.company,
      role: app.role,
      location: app.location,
      status: app.status,
      applied_date: app.applied_date,
      follow_up_date: app.follow_up_date ?? '',
      job_url: app.job_url,
      notes: app.notes
    });
    this.modalOpen.set(true);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const payload = {
      company: raw.company.trim(),
      role: raw.role.trim(),
      location: raw.location.trim(),
      status: raw.status,
      applied_date: raw.applied_date,
      follow_up_date: raw.follow_up_date || null,
      job_url: raw.job_url.trim(),
      notes: raw.notes.trim()
    };
    const id = this.editingId();
    if (id) {
      await this.store.updateJobApplication(id, payload);
      await this.syncFollowUpReminder(id, payload.company, payload.role, payload.follow_up_date);
      this.toast.success('Application updated', payload.company);
    } else {
      const created = await this.store.createJobApplication(payload);
      await this.syncFollowUpReminder(created.id, payload.company, payload.role, payload.follow_up_date);
      this.toast.success('Application added', payload.company);
    }
    this.modalOpen.set(false);
  }

  private async syncFollowUpReminder(
    jobId: string,
    company: string,
    role: string,
    followUpDate: string | null
  ): Promise<void> {
    const linked = this.store
      .reminders()
      .filter((r) => r.entity_type === 'job_application' && r.entity_id === jobId && r.status !== 'done');
    const title = `Follow up: ${company} (${role})`;

    if (!followUpDate) {
      for (const rem of linked) {
        await this.store.deleteReminder(rem.id);
      }
      return;
    }

    const remindAt = new Date(`${followUpDate}T09:30:00`).toISOString();
    if (linked.length === 0) {
      await this.store.createReminder({
        title,
        note: 'Job application follow-up reminder.',
        remind_at: remindAt,
        repeat_rule: 'none',
        status: 'pending',
        entity_type: 'job_application',
        entity_id: jobId
      });
      return;
    }

    const primary = linked[0];
    const currentIso = primary.status === 'snoozed' && primary.snoozed_until ? primary.snoozed_until : primary.remind_at;
    const currentDate = toIsoDate(new Date(currentIso));
    if (currentDate !== followUpDate) {
      await this.store.updateReminder(primary.id, {
        title,
        remind_at: remindAt,
        status: 'pending',
        snoozed_until: null
      });
    } else if (primary.title !== title) {
      await this.store.updateReminder(primary.id, { title });
    }
  }
}
