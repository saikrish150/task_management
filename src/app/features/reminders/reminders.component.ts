import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Reminder, ReminderEntityType, RepeatRule } from '../../core/models/domain.model';
import { IconName } from '../../core/models/navigation.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatDateTime, toIsoDate, toLocalDateTimeInput } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

type ReminderTab = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed';

@Component({
  selector: 'app-reminders',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Reminders"
      subtitle="Vertical alert timeline with repeat rules, snooze, and browser / Android local notifications."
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
          <span>Add Reminder</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
      <div class="home-task-tabs" role="tablist" style="margin-bottom:0">
        @for (tab of tabs; track tab.id) {
          <button
            type="button"
            class="home-task-tab"
            [class.home-task-tab--active]="activeTab() === tab.id"
            [class.home-task-tab--danger]="tab.id === 'overdue' && tabCount('overdue') > 0"
            (click)="activeTab.set(tab.id)"
          >
            {{ tab.label }} <span class="tabular-nums">{{ tabCount(tab.id) }}</span>
          </button>
        }
      </div>
      <span class="sb-badge" [class.sb-badge--success]="notifications.permission() === 'granted'" [class.sb-badge--neutral]="notifications.permission() !== 'granted'">
        Alerts: {{ notifications.permission() }}
      </span>
    </div>

    @if (groupedReminders().length === 0) {
      <app-empty-state
        icon="bell"
        title="No reminders in this view"
        description="Schedule timed alerts for tasks, goals, habits, job follow-ups, or standalone reminders."
        actionLabel="Create Reminder"
        (action)="openCreate()"
      />
    } @else {
      @for (grp of groupedReminders(); track grp.id) {
        <div class="sb-group-bar">
          <div class="sb-group-bar__left" [class.sb-group-bar__left--overdue]="grp.id === 'overdue'">
            <span>{{ grp.label }}</span>
            <span class="sb-group-bar__count tabular-nums" [class.sb-group-bar__count--red]="grp.id === 'overdue'">{{ grp.items.length }}</span>
          </div>
        </div>
        <div class="sb-timeline">
          @for (r of grp.items; track r.id) {
            @let target = targetIso(r);
            @let late = isOverdue(r);
            <div class="sb-timeline__item">
              <span class="sb-timeline__time tabular-nums" [class.sb-overdue]="late">{{ shortTime(target) }}</span>
              <div class="sb-timeline__rail">
                <span class="sb-timeline__dot" [class.sb-timeline__dot--red]="late"></span>
              </div>
              <article class="sb-timeline__card" [class.sb-timeline__card--overdue]="late">
                <div class="rem-card__head">
                  <div class="rem-card__title-wrap">
                    <strong [class.sb-done-text]="r.status === 'done'">{{ r.title }}</strong>
                    <div class="rem-card__badges">
                      @if (late) { <span class="sb-badge sb-badge--danger">Overdue</span> }
                      <span class="sb-badge sb-badge--neutral">{{ r.entity_type.replace('_', ' ') }}</span>
                      @if (r.repeat_rule !== 'none') {
                        <span class="sb-badge sb-badge--accent">{{ r.repeat_rule }}</span>
                      }
                    </div>
                  </div>
                  <div class="sb-row-actions">
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit reminder" (click)="openEdit(r)"><app-icon name="edit" [size]="14" /></button>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete reminder" (click)="deleteReminder(r)"><app-icon name="trash" [size]="14" /></button>
                  </div>
                </div>
                @if (r.note) { <p class="sb-muted" style="margin-top:4px">{{ r.note }}</p> }
                <div class="rem-card__foot">
                  <small class="rem-time" [class.sb-overdue]="late">
                    {{ formatDT(target) }}@if (r.status === 'snoozed') { · Snoozed } @else if (r.status === 'done' && r.snoozed_until) { · Snoozed }
                  </small>
                  @if (r.status !== 'done') {
                    <div class="sb-row-actions">
                      <button type="button" class="sb-btn sb-btn--sm" [class.sb-btn--primary]="snoozePrefFor(r.id) === '1h'" [class.sb-btn--secondary]="snoozePrefFor(r.id) !== '1h'" (click)="quickSnooze(r, '1h')">+1h</button>
                      <button type="button" class="sb-btn sb-btn--sm" [class.sb-btn--primary]="snoozePrefFor(r.id) === '2h'" [class.sb-btn--secondary]="snoozePrefFor(r.id) !== '2h'" (click)="quickSnooze(r, '2h')">+2h</button>
                      <button type="button" class="sb-btn sb-btn--sm" [class.sb-btn--primary]="snoozePrefFor(r.id) === '1d'" [class.sb-btn--secondary]="snoozePrefFor(r.id) !== '1d'" (click)="quickSnooze(r, '1d')">+1d</button>
                      <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="complete(r)">
                        <app-icon name="check" [size]="13" /><span>Done</span>
                      </button>
                    </div>
                  }
                </div>
              </article>
            </div>
          }
        </div>
      }
      <button type="button" class="sb-dash-add-btn" (click)="openCreate()">
        <app-icon name="plus" [size]="14" />
        <span>Add reminder</span>
      </button>
    }

    <!-- Images 1 & 5 Add Reminder Modal (Desktop Centered / Mobile Bottom Sheet) -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Reminder editor" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="bell" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Reminder' : 'Add Reminder' }}</h2>
                <span class="sb-modal__subtitle">Never miss what matters.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>

          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="rem-title" class="sb-label">Reminder Title</label>
                <input id="rem-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Submit expense report" />
                @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
              </div>

              <div class="sb-field sb-form-grid__full">
                <label for="rem-at" class="sb-label">Date &amp; Time</label>
                <div class="sb-preset-chips" style="margin-top:0;margin-bottom:8px">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('30m')">In 30m</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('1h')">In 1h</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('tonight')">Tonight 8 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyTimePreset('tomorrow')">Tomorrow 9 AM</button>
                </div>
                <input id="rem-at" type="datetime-local" formControlName="remind_at" class="sb-input" />
                @if (form.controls.remind_at.invalid && submitted()) { <span class="sb-field-error">Pick a valid date &amp; time.</span> }
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Repeat</span>
                <div class="sb-step-track" role="radiogroup" aria-label="Repeat frequency">
                  @for (rep of repeatOptions; track rep.value) {
                    <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="form.controls.repeat_rule.value === rep.value" (click)="form.controls.repeat_rule.setValue(rep.value)">
                      {{ rep.label }}
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Quick Snooze Options (Default)</span>
                <div class="sb-choice-row">
                  @for (sn of snoozeOptions; track sn.value) {
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="defaultSnooze() === sn.value" (click)="defaultSnooze.set(sn.value)">
                      {{ sn.label }}
                    </button>
                  }
                </div>
                <small class="sb-muted" style="margin-top:4px;font-size:0.72rem">Highlights your preferred snooze action on cards and notification alerts.</small>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Link to</span>
                <div class="sb-entity-grid" role="radiogroup" aria-label="Reminder link type">
                  @for (ent of entityOptions; track ent.value) {
                    <button type="button" class="sb-entity-tile" [class.sb-entity-tile--active]="form.controls.entity_type.value === ent.value" (click)="form.controls.entity_type.setValue(ent.value)">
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

              <div class="sb-form-grid__full sb-toggle-card">
                <button type="button" class="sb-toggle-card__head" (click)="askPermission()">
                  <app-icon name="bell" [size]="16" class="sb-toggle-card__icon" />
                  <div class="sb-toggle-card__title" style="display:flex;flex-direction:column;">
                    <span>Push Notification</span>
                    <small style="font-weight:400;color:var(--text-muted);font-size:0.7rem">Status: {{ notifications.permission() }}</small>
                  </div>
                  <span class="sb-switch" [class.sb-switch--on]="notifications.permission() === 'granted'" aria-hidden="true"></span>
                </button>
              </div>
            </div>

            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'plus'" [size]="16" />
                <span>{{ editingId() ? 'Save Changes' : 'Add Reminder' }}</span>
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
      .rem-card__head { display: flex; align-items: flex-start; justify-content: space-between; }
      .rem-card__title-wrap { flex: 1; min-width: 0; margin-right: 8px; }
      .rem-card__title-wrap strong { font-size: 0.92rem; display: block; }
      .rem-card__badges { display: flex; flex-wrap: wrap; margin-top: 5px; }
      .rem-card__badges > * { margin: 0 5px 3px 0; }
      .rem-card__foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-top: 8px; }
      .rem-time { font-size: 0.78rem; font-weight: 600; color: var(--accent-text); margin-bottom: 4px; }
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
    { id: 'all', label: 'All' },
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'completed', label: 'Done' }
  ];

  readonly repeatOptions: { value: RepeatRule; label: string }[] = [
    { value: 'none', label: 'Never' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' }
  ];

  readonly snoozeOptions: { value: '1h' | '2h' | '1d' | 'tomorrow'; label: string }[] = [
    { value: '1h', label: '+1 hour' },
    { value: '2h', label: '+2 hours' },
    { value: '1d', label: '+1 day' },
    { value: 'tomorrow', label: 'Tomorrow 9 AM' }
  ];

  readonly entityOptions: { value: ReminderEntityType; label: string; icon: IconName }[] = [
    { value: 'standalone', label: 'Standalone', icon: 'bell' },
    { value: 'task', label: 'Task', icon: 'check-square' },
    { value: 'goal', label: 'Goal', icon: 'target' },
    { value: 'sub_goal', label: 'Sub-goal', icon: 'layers' },
    { value: 'habit', label: 'Habit', icon: 'flame' },
    { value: 'job_application', label: 'Job App', icon: 'briefcase' }
  ];

  readonly activeTab = signal<ReminderTab>('all');
  readonly defaultSnooze = signal<'1h' | '2h' | '1d' | 'tomorrow'>('1h');
  private readonly snoozePrefs = signal<Record<string, '1h' | '2h' | '1d' | 'tomorrow'>>(this.readSnoozePrefs());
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

  readonly groupedReminders = computed(() => {
    const tab = this.activeTab();
    const today = toIsoDate();
    const tomorrow = addDays(today, 1);
    const all = this.store.reminders();
    if (tab === 'completed') {
      const done = all.filter((r) => r.status === 'done');
      return done.length ? [{ id: 'done', label: 'Completed', items: done }] : [];
    }
    const open = all.filter((r) => r.status !== 'done');
    const overdue = open.filter((r) => this.isOverdue(r));
    const dueToday = open.filter((r) => !this.isOverdue(r) && this.localDateKey(this.targetIso(r)) === today);
    const dueTomorrow = open.filter((r) => !this.isOverdue(r) && this.localDateKey(this.targetIso(r)) === tomorrow);
    const later = open.filter((r) => !this.isOverdue(r) && this.localDateKey(this.targetIso(r)) > tomorrow);

    if (tab === 'overdue') return overdue.length ? [{ id: 'overdue', label: 'Overdue', items: overdue }] : [];
    if (tab === 'today') return dueToday.length ? [{ id: 'today', label: 'Today', items: dueToday }] : [];
    if (tab === 'upcoming') {
      const up = [...dueTomorrow, ...later];
      return up.length ? [{ id: 'upcoming', label: 'Upcoming', items: up }] : [];
    }
    return [
      { id: 'overdue', label: 'Overdue', items: overdue },
      { id: 'today', label: 'Today', items: dueToday },
      { id: 'tomorrow', label: 'Tomorrow', items: dueTomorrow },
      { id: 'upcoming', label: 'Upcoming', items: later }
    ].filter((g) => g.items.length > 0);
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

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen()) {
      this.modalOpen.set(false);
    }
  }

  targetIso(r: Reminder): string {
    return r.snoozed_until || r.remind_at;
  }

  private localDateKey(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : toIsoDate(d);
  }

  snoozePrefFor(id: string): '1h' | '2h' | '1d' | 'tomorrow' {
    return this.snoozePrefs()[id] ?? '1h';
  }

  private readSnoozePrefs(): Record<string, '1h' | '2h' | '1d' | 'tomorrow'> {
    try {
      const raw = localStorage.getItem('sb_rem_prefs_v1');
      return raw ? (JSON.parse(raw) as Record<string, '1h' | '2h' | '1d' | 'tomorrow'>) : {};
    } catch {
      return {};
    }
  }

  private saveSnoozePref(id: string, pref: '1h' | '2h' | '1d' | 'tomorrow'): void {
    const next = { ...this.snoozePrefs(), [id]: pref };
    this.snoozePrefs.set(next);
    try {
      localStorage.setItem('sb_rem_prefs_v1', JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  shortTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(d);
  }

  tabCount(tab: ReminderTab): number {
    const all = this.store.reminders();
    if (tab === 'completed') return all.filter((r) => r.status === 'done').length;
    const open = all.filter((r) => r.status !== 'done');
    if (tab === 'overdue') return open.filter((r) => this.isOverdue(r)).length;
    if (tab === 'today') return open.filter((r) => !this.isOverdue(r) && this.localDateKey(this.targetIso(r)) === toIsoDate()).length;
    if (tab === 'upcoming') return open.filter((r) => !this.isOverdue(r) && this.localDateKey(this.targetIso(r)) > toIsoDate()).length;
    return open.length;
  }

  isOverdue(r: Reminder): boolean {
    if (r.status === 'done') return false;
    return new Date(this.targetIso(r)).getTime() < Date.now();
  }

  applyTimePreset(mode: '30m' | '1h' | 'tonight' | 'tomorrow'): void {
    const target = new Date();
    if (mode === '30m') target.setMinutes(target.getMinutes() + 30, 0, 0);
    else if (mode === '1h') target.setHours(target.getHours() + 1, target.getMinutes(), 0, 0);
    else if (mode === 'tonight') {
      target.setHours(20, 0, 0, 0);
      if (target.getTime() < Date.now()) target.setDate(target.getDate() + 1);
    } else {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    }
    this.form.controls.remind_at.setValue(toLocalDateTimeInput(target.toISOString()));
  }

  async quickSnooze(r: Reminder, mode: '1h' | '2h' | '1d' | 'tomorrow'): Promise<void> {
    await this.store.snoozeReminder(r.id, mode);
    const label = mode === '2h' ? '+2 hours' : mode === '1d' ? '+1 day' : mode === 'tomorrow' ? 'tomorrow 9 AM' : '+1 hour';
    this.toast.info(`Snoozed ${label}`, r.title);
  }

  async askPermission(): Promise<void> {
    const res = await this.notifications.requestPermission();
    this.toast.info('Notifications status', `Permission is now: ${res}`);
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.defaultSnooze.set('1h');
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    this.form.reset({ title: '', note: '', remind_at: toLocalDateTimeInput(soon), repeat_rule: 'none', entity_type: 'standalone' });
    this.modalOpen.set(true);
  }

  openEdit(r: Reminder): void {
    this.editingId.set(r.id);
    this.submitted.set(false);
    this.defaultSnooze.set(this.snoozePrefFor(r.id));
    this.form.reset({
      title: r.title,
      note: r.note,
      remind_at: toLocalDateTimeInput(this.targetIso(r)),
      repeat_rule: r.repeat_rule,
      entity_type: r.entity_type
    });
    this.modalOpen.set(true);
  }

  async deleteReminder(r: Reminder): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Delete reminder?', message: `Delete reminder "${r.title}"?` });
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
      await this.store.updateReminder(id, { title: raw.title.trim(), note: raw.note.trim(), remind_at, repeat_rule: raw.repeat_rule, entity_type: raw.entity_type, status: 'pending', snoozed_until: null });
      this.saveSnoozePref(id, this.defaultSnooze());
      this.toast.success('Reminder updated', raw.title.trim());
    } else {
      const created = await this.store.createReminder({ title: raw.title.trim(), note: raw.note.trim(), remind_at, repeat_rule: raw.repeat_rule, status: 'pending', entity_type: raw.entity_type, entity_id: null });
      this.saveSnoozePref(created.id, this.defaultSnooze());
      this.toast.success('Reminder scheduled', raw.title.trim());
    }
    this.modalOpen.set(false);
  }

  async complete(r: Reminder): Promise<void> {
    await this.store.completeReminder(r.id);
    this.toast.success('Reminder completed', r.repeat_rule !== 'none' ? `Next ${r.repeat_rule} occurrence scheduled.` : r.title);
  }
}
