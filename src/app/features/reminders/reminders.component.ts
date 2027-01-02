import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Reminder, ReminderEntityType, RepeatRule } from '../../core/models/domain.model';
import { IconName } from '../../core/models/navigation.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { formatDateTime, toIsoDate, toLocalDateTimeInput } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

type ReminderTab = 'today' | 'upcoming' | 'overdue' | 'completed';

@Component({
  selector: 'app-reminders',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Reminders"
      subtitle="Timed alerts with repeat rules, snooze, browser notifications, and Android local notifications."
    >
      <div actions class="sb-row-actions">
        @if (notifications.permission() !== 'granted' && notifications.permission() !== 'unsupported') {
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="askPermission()">
            <app-icon name="bell" [size]="14" />
            <span>Enable Alerts</span>
          </button>
        }
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
          <app-icon name="plus" [size]="15" />
          <span>New Reminder</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
      <div class="sb-tabs" role="tablist">
        @for (tab of tabs; track tab.id) {
          <button type="button" class="sb-tab" [class.sb-tab--active]="activeTab() === tab.id" (click)="activeTab.set(tab.id)">
            {{ tab.label }}
          </button>
        }
      </div>
      <span class="sb-badge" [class.sb-badge--success]="notifications.permission() === 'granted'" [class.sb-badge--neutral]="notifications.permission() !== 'granted'">
        Notifications: {{ notifications.permission() }}
      </span>
    </div>

    @if (filteredReminders().length === 0) {
      <app-empty-state
        icon="bell"
        title="No reminders in this view"
        description="Schedule reminders for tasks, goals, habits, job follow-ups, or standalone notes."
        actionLabel="Create Reminder"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-stack">
        @for (r of filteredReminders(); track r.id) {
          <article class="sb-card rem-row" [class.rem-row--overdue]="isOverdue(r)">
            <div class="rem-row__main">
              <div class="rem-row__head">
                <strong [class.sb-done-text]="r.status === 'done'">{{ r.title }}</strong>
                <span class="sb-badge sb-badge--neutral">{{ r.entity_type.replace('_', ' ') }}</span>
                @if (r.repeat_rule !== 'none') {
                  <span class="sb-badge sb-badge--accent">{{ r.repeat_rule }}</span>
                }
              </div>
              @if (r.note) {
                <p class="sb-muted">{{ r.note }}</p>
              }
              <small class="rem-time" [class.sb-overdue]="isOverdue(r)">
                {{ formatDT(r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at) }}
                @if (r.status === 'snoozed') { · Snoozed }
              </small>
            </div>
            <div class="sb-row-actions rem-row__actions">
              @if (r.status !== 'done') {
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="store.snoozeReminder(r.id, '1h')">+1h</button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="store.snoozeReminder(r.id, 'tomorrow')">Tomorrow</button>
                <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="complete(r)">Done</button>
              }
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit reminder" (click)="openEdit(r)">
                <app-icon name="edit" [size]="15" />
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete reminder" (click)="deleteReminder(r)">
                <app-icon name="trash" [size]="15" />
              </button>
            </div>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Reminder editor" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Reminder' : 'New Reminder' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="rem-title" class="sb-label">Title</label>
                <input id="rem-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Follow up with recruiter" />
                @if (form.controls.title.invalid && submitted()) {
                  <span class="sb-field-error">Title is required.</span>
                }
              </div>

              <div class="sb-field sb-form-grid__full">
                <label for="rem-at" class="sb-label">When</label>
                <div class="sb-preset-chips" style="margin-top: 0; margin-bottom: 8px">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('30m')">In 30m</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('1h')">In 1h</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('tonight')">Tonight 8 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('tomorrow')">Tomorrow 9 AM</button>
                </div>
                <input id="rem-at" type="datetime-local" formControlName="remind_at" class="sb-input" />
                @if (form.controls.remind_at.invalid && submitted()) {
                  <span class="sb-field-error">Pick a valid date &amp; time.</span>
                }
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Repeat</span>
                <div class="sb-step-track" role="radiogroup" aria-label="Repeat frequency">
                  @for (rep of repeatOptions; track rep.value) {
                    <button
                      type="button"
                      class="sb-step-pill"
                      [class.sb-step-pill--active]="form.controls.repeat_rule.value === rep.value"
                      (click)="form.controls.repeat_rule.setValue(rep.value)"
                    >
                      {{ rep.label }}
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Linked to</span>
                <div class="sb-entity-grid" role="radiogroup" aria-label="Reminder link type">
                  @for (ent of entityOptions; track ent.value) {
                    <button
                      type="button"
                      class="sb-entity-tile"
                      [class.sb-entity-tile--active]="form.controls.entity_type.value === ent.value"
                      (click)="form.controls.entity_type.setValue(ent.value)"
                    >
                      <app-icon [name]="ent.icon" [size]="16" />
                      <span>{{ ent.label }}</span>
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <label for="rem-note" class="sb-label">Note</label>
                <textarea id="rem-note" rows="2" formControlName="note" class="sb-textarea" placeholder="Extra context for this alert..."></textarea>
              </div>
            </div>
            <div class="sb-modal__actions">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Reminder</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .rem-row { display: flex; align-items: center; justify-content: space-between; padding: var(--space-4); flex-wrap: wrap; }
      .rem-row > * { margin-bottom: 4px; }
      .rem-row--overdue { border-color: rgba(225, 29, 46, 0.36); }
      .rem-row__main { flex: 1; min-width: 220px; display: flex; flex-direction: column; margin-right: 12px; }
      .rem-row__main > * + * { margin-top: 4px; }
      .rem-row__head { display: flex; align-items: center; flex-wrap: wrap; }
      .rem-row__head > * { margin: 0 6px 4px 0; }
      .rem-time { font-size: 0.84rem; font-weight: 600; color: var(--accent-text); }
      .rem-row__actions { flex-wrap: wrap; }
    `
  ]
})
export class RemindersComponent {
  readonly store = inject(SecondBrainStore);
  readonly notifications = inject(NotificationService);
  private readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly tabs: { id: ReminderTab; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'completed', label: 'Completed' }
  ];

  readonly repeatOptions: { value: RepeatRule; label: string }[] = [
    { value: 'none', label: 'Once' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' }
  ];

  readonly entityOptions: { value: ReminderEntityType; label: string; icon: IconName }[] = [
    { value: 'standalone', label: 'Standalone', icon: 'bell' },
    { value: 'task', label: 'Task', icon: 'check-square' },
    { value: 'goal', label: 'Goal', icon: 'target' },
    { value: 'sub_goal', label: 'Sub-goal', icon: 'layers' },
    { value: 'habit', label: 'Habit', icon: 'flame' },
    { value: 'job_application', label: 'Job App', icon: 'briefcase' }
  ];

  readonly activeTab = signal<ReminderTab>('upcoming');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    note: [''],
    remind_at: ['', [Validators.required]],
    repeat_rule: ['none' as RepeatRule],
    entity_type: ['standalone' as ReminderEntityType]
  });

  readonly filteredReminders = computed(() => {
    const tab = this.activeTab();
    const today = toIsoDate();
    const now = Date.now();
    return this.store.reminders().filter((r) => {
      if (tab === 'completed') return r.status === 'done';
      if (r.status === 'done') return false;
      const targetIso = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
      const ms = new Date(targetIso).getTime();
      if (tab === 'overdue') return ms < now;
      if (tab === 'today') return targetIso.slice(0, 10) === today;
      return ms >= now;
    });
  });

  formatDT = formatDateTime;

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'reminder') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  isOverdue(r: Reminder): boolean {
    if (r.status === 'done') return false;
    const target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
    return new Date(target).getTime() < Date.now();
  }

  applyTimePreset(mode: '30m' | '1h' | 'tonight' | 'tomorrow'): void {
    const target = new Date();
    if (mode === '30m') {
      target.setMinutes(target.getMinutes() + 30, 0, 0);
    } else if (mode === '1h') {
      target.setHours(target.getHours() + 1, target.getMinutes(), 0, 0);
    } else if (mode === 'tonight') {
      target.setHours(20, 0, 0, 0);
      if (target.getTime() < Date.now()) {
        target.setDate(target.getDate() + 1);
      }
    } else {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    }
    this.form.controls.remind_at.setValue(toLocalDateTimeInput(target.toISOString()));
  }

  async askPermission(): Promise<void> {
    const res = await this.notifications.requestPermission();
    this.toast.info('Notifications status', `Permission is now: ${res}`);
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    this.form.reset({ title: '', note: '', remind_at: toLocalDateTimeInput(soon), repeat_rule: 'none', entity_type: 'standalone' });
    this.modalOpen.set(true);
  }

  openEdit(r: Reminder): void {
    this.editingId.set(r.id);
    this.submitted.set(false);
    const effectiveIso = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
    this.form.reset({
      title: r.title,
      note: r.note,
      remind_at: toLocalDateTimeInput(effectiveIso),
      repeat_rule: r.repeat_rule,
      entity_type: r.entity_type
    });
    this.modalOpen.set(true);
  }

  async deleteReminder(r: Reminder): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete reminder?',
      message: `Delete reminder "${r.title}"?`
    });
    if (!ok) return;
    await this.store.deleteReminder(r.id);
    this.toast.info('Reminder deleted', r.title);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const remind_at = new Date(raw.remind_at).toISOString();
    const id = this.editingId();
    if (id) {
      await this.store.updateReminder(id, {
        title: raw.title.trim(),
        note: raw.note.trim(),
        remind_at,
        repeat_rule: raw.repeat_rule,
        entity_type: raw.entity_type,
        status: 'pending',
        snoozed_until: null
      });
      this.toast.success('Reminder updated', raw.title.trim());
    } else {
      await this.store.createReminder({
        title: raw.title.trim(),
        note: raw.note.trim(),
        remind_at,
        repeat_rule: raw.repeat_rule,
        status: 'pending',
        entity_type: raw.entity_type,
        entity_id: null
      });
      this.toast.success('Reminder scheduled', raw.title.trim());
    }
    this.modalOpen.set(false);
  }

  async complete(r: Reminder): Promise<void> {
    await this.store.completeReminder(r.id);
    this.toast.success('Reminder completed', r.repeat_rule !== 'none' ? `Next ${r.repeat_rule} occurrence scheduled.` : r.title);
  }
}
