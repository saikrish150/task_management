import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Habit, Reminder } from '../../core/models/domain.model';
import { IconName } from '../../core/models/navigation.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { HabitFrequency, HabitPrefsService } from '../../core/services/habit-prefs.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { formatDateTime, formatShortDate, getLastNDates, toIsoDate } from '../../core/utils/date.util';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';

const HABIT_ICONS: IconName[] = ['flame', 'sparkles', 'check-square', 'target', 'clock', 'moon', 'sun'];
const HABIT_COLORS = ['#c9a86a', '#e6cc8c', '#10b981', '#60a5fa', '#a78bfa', '#e5484d', '#9c9588'];

@Component({
  selector: 'app-native-habits',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, EmptyStateComponent, AppIconComponent, ProgressRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <header class="m-head">
        <div class="m-head__left">
          <h1>Habits</h1>
          <div class="h-streak-inline">
            <app-icon name="flame" [size]="16" [class.sb-streak-flame--zero]="bestStreak() === 0" />
            <strong class="tabular-nums">{{ bestStreak() }}</strong>
            <span>day streak</span>
          </div>
        </div>
        <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="New Habit" (click)="openCreate()">
          <app-icon name="plus" [size]="20" />
        </button>
      </header>

      @if (activeHabits().length === 0) {
        <app-empty-state
          icon="flame"
          title="No habits yet"
          description="Add daily habits like 'Morning Reading', '90m Deep Coding', or 'Apply to 2 roles'."
          actionLabel="Create First Habit"
          (action)="openCreate()"
        />
      } @else {
        <!-- Image 7 Weekly Progress Card with Donut Ring -->
        <section class="m-card" style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <h2 style="font-size:1rem;font-weight:600">Weekly Progress</h2>
            <p class="sb-muted tabular-nums" style="margin-top:3px">{{ totalCheckIns7() }} of {{ activeHabits().length * 7 }} check-ins</p>
            <small class="sb-muted" style="display:block;margin-top:6px;font-size:0.72rem">
              {{ remainingToday() === 0 ? 'All habits done today!' : remainingToday() + ' left to close today.' }}
            </small>
          </div>
          <app-progress-ring [percent]="weeklyPct()" [size]="74" [strokeWidth]="6.5" subLabel="7 days" />
        </section>

        <!-- Image 7 Habit Cards with Icon Square + M..S Circles + Check in / Done -->
        <div class="sb-stack">
          @for (h of activeHabits(); track h.id) {
            @let pref = habitPrefs.get(h.id);
            @let done = isDone(h.id, today);
            <article class="m-card">
              <div class="feat-habit__head" style="justify-content:space-between">
                <div style="display:flex;align-items:center;min-width:0;flex:1" (click)="openEdit(h)">
                  <span class="m-icon-tile" style="width:40px;height:40px;margin-right:10px" [style.color]="pref.color">
                    <app-icon [name]="pref.icon" [size]="18" />
                  </span>
                  <div style="min-width:0;display:flex;flex-direction:column;">
                    <strong style="font-size:0.92rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">{{ h.title }}</strong>
                    <small class="sb-muted" style="font-size:0.72rem">{{ pref.frequency }}{{ h.reminder_time ? ' · ' + h.reminder_time.slice(0, 5) : '' }}{{ goalTitleFor(pref.goalId) ? ' · ' + goalTitleFor(pref.goalId) : '' }}</small>
                  </div>
                </div>
                <span class="h-streak-inline" style="margin-left:8px;flex-shrink:0">
                  <app-icon name="flame" [size]="13" [class.sb-streak-flame--zero]="store.getHabitStreak(h.id) === 0" /><strong class="tabular-nums">{{ store.getHabitStreak(h.id) }}</strong>
                </span>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px;">
                <div class="h-days-mini">
                  @for (d of last7; track d) {
                    <button
                      type="button"
                      class="h-mini-dot"
                      [class.h-mini-dot--done]="isDone(h.id, d)"
                      [class.h-mini-dot--today]="d === today"
                      [attr.aria-label]="'Toggle ' + h.title + ' on ' + d"
                      (click)="store.toggleHabitLog(h.id, d)"
                    >
                      @if (isDone(h.id, d)) { <app-icon name="check" [size]="10" [strokeWidth]="3" /> } @else { {{ dayLetter(d) }} }
                    </button>
                  }
                </div>
                <button type="button" class="sb-checkin-btn" [class.sb-checkin-btn--done]="done" (click)="store.toggleHabitLog(h.id, today)">
                  @if (done) { <app-icon name="check" [size]="12" [strokeWidth]="2.8" /><span>Done</span> } @else { <span>Check in</span> }
                </button>
              </div>
            </article>
          }
        </div>
      }

      <!-- Reminders preview -->
      <section>
        <div class="m-sec-head">
          <h2>Reminders</h2>
          <button type="button" class="m-sec-link" (click)="layout.openCapture('reminder')">+ Add</button>
        </div>
        <div class="m-list-card">
          @if (previewReminders().length === 0) {
            <div class="m-row"><div class="m-row__body" style="margin-left:0"><span class="m-row__sub">All caught up.</span></div></div>
          } @else {
            @for (r of previewReminders(); track r.id) {
              @let target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
              @let overdue = isReminderOverdue(r);
              <div class="m-row">
                <span class="m-icon-circle" style="width:34px;height:34px"><app-icon [name]="overdue ? 'clock' : 'bell'" [size]="15" /></span>
                <div class="m-row__body">
                  <span class="m-row__title" [class.sb-done-text]="r.status === 'done'">{{ r.title }}</span>
                  <span class="m-row__sub" [class.sb-overdue]="overdue">{{ overdue ? 'Overdue · ' : '' }}{{ formatDT(target) }}</span>
                </div>
                <button type="button" class="sb-switch" [class.sb-switch--on]="r.status !== 'done'" aria-label="Toggle reminder" (click)="toggleReminder(r)"></button>
              </div>
            }
          }
        </div>
      </section>

      @if (recentNotes().length > 0) {
        <section>
          <div class="m-sec-head">
            <h2>Notes</h2>
            <a routerLink="/notes" class="m-sec-link">See all</a>
          </div>
          <div class="m-notes-2col">
            @for (n of recentNotes(); track n.id) {
              <a routerLink="/notes" class="m-note-tile">
                <span class="m-note-tile__tag"><i></i>{{ n.tags[0] || n.note_type }}</span>
                <strong>{{ n.title }}</strong>
                <small>{{ formatShort(n.updated_at.slice(0, 10)) }}</small>
              </a>
            }
          </div>
        </section>
      }
    </div>

    <!-- Image 6 Mobile Bottom-Sheet Add Habit Modal -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="flame" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Habit' : 'Add Habit' }}</h2>
                <span class="sb-modal__subtitle">Build consistency daily.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="nhab-title" class="sb-label">Habit Name</label>
                <input id="nhab-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Morning Reading" />
                @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
              </div>
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Icon</span>
                <div class="sb-icon-tiles">
                  @for (ic of iconOptions; track ic) {
                    <button type="button" class="sb-icon-tile" [class.sb-icon-tile--active]="prefIcon() === ic" (click)="prefIcon.set(ic)"><app-icon [name]="ic" [size]="17" /></button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Color</span>
                <div class="sb-swatch-grid">
                  @for (c of colorOptions; track c) {
                    <button type="button" class="sb-color-swatch" [class.sb-color-swatch--active]="prefColor() === c" [style.background]="c" (click)="prefColor.set(c)">
                      @if (prefColor() === c) { <app-icon name="check" [size]="13" [strokeWidth]="3" /> }
                    </button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Frequency</span>
                <div class="sb-step-track">
                  @for (f of freqOptions; track f.id) {
                    <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="prefFreq() === f.id" (click)="setFrequency(f.id)">{{ f.label }}</button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Days</span>
                <div class="sb-day-circles">
                  @for (d of dayLabels; track $index) {
                    <button type="button" class="sb-day-circle" [class.sb-day-circle--active]="prefDays().includes($index)" (click)="toggleDay($index)">{{ d }}</button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <label for="nhab-time" class="sb-label">Reminder Time</label>
                <div class="sb-preset-chips" style="margin-top:0;margin-bottom:8px">
                  @for (pt of timePresets; track pt.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="form.controls.reminder_time.value === pt.value" (click)="form.controls.reminder_time.setValue(pt.value)">{{ pt.label }}</button>
                  }
                  @if (form.controls.reminder_time.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.reminder_time.setValue('')">Off</button>
                  }
                </div>
                <input id="nhab-time" type="time" formControlName="reminder_time" class="sb-input" />
              </div>
              @if (store.goals().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <label for="nhab-goal" class="sb-label">Link to Goal</label>
                  <select id="nhab-goal" class="sb-select" [value]="prefGoalId()" (change)="prefGoalId.set(selectVal($event))">
                    <option value="">No goal linked</option>
                    @for (g of store.goals(); track g.id) {
                      <option [value]="g.id">{{ g.title }}</option>
                    }
                  </select>
                </div>
              }
              @if (store.areas().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <span class="sb-label">Area</span>
                  <div class="sb-choice-row">
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="!form.controls.area_id.value" (click)="form.controls.area_id.setValue('')">None</button>
                    @for (a of store.areas(); track a.id) {
                      <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="form.controls.area_id.value === a.id" (click)="form.controls.area_id.setValue(a.id)">
                        <span class="sb-area-dot" [style.background]="a.color"></span><span>{{ a.name }}</span>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'plus'" [size]="16" />
                <span>{{ editingId() ? 'Save Habit' : 'Add Habit' }}</span>
              </button>
              @if (editingId(); as eid) {
                <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="deleteHabitById(eid)">Delete Habit</button>
              }
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .feat-habit__head { display: flex; align-items: center; }
      .h-days-mini { display: flex; align-items: center; }
      .h-mini-dot { width: 22px; height: 22px; margin-right: 4px; border-radius: 50%; border: 1px solid var(--border-hairline); background: var(--bg-subtle); color: var(--text-muted); font-size: 0.62rem; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
      .h-mini-dot--today { border-color: var(--gold-metallic); color: var(--accent-text); }
      .h-mini-dot--done { background: var(--gold-champagne); border-color: var(--gold-champagne); color: #0b0a08; }
    `
  ]
})
export class NativeHabitsComponent {
  readonly store = inject(SecondBrainStore);
  readonly habitPrefs = inject(HabitPrefsService);
  readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly today = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;
  readonly iconOptions = HABIT_ICONS;
  readonly colorOptions = HABIT_COLORS;
  readonly dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  readonly freqOptions: { id: HabitFrequency; label: string }[] = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekdays', label: 'Weekdays' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'yearly', label: 'Yearly' },
    { id: 'custom', label: 'Custom' }
  ];
  readonly timePresets = [
    { value: '06:30', label: '6:30 AM' },
    { value: '08:00', label: '8:00 AM' },
    { value: '12:30', label: '12:30 PM' },
    { value: '18:00', label: '6:00 PM' },
    { value: '21:00', label: '9:00 PM' }
  ];

  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly bestStreak = computed(() => this.activeHabits().reduce((max, h) => Math.max(max, this.store.getHabitStreak(h.id)), 0));
  readonly totalCheckIns7 = computed(() =>
    this.activeHabits().reduce((sum, h) => sum + this.last7.filter((d) => this.isDone(h.id, d)).length, 0)
  );
  readonly weeklyPct = computed(() => {
    const denom = this.activeHabits().length * 7;
    return denom === 0 ? 0 : Math.round((this.totalCheckIns7() / denom) * 100);
  });
  readonly remainingToday = computed(() => this.activeHabits().filter((h) => !this.isDone(h.id, this.today)).length);
  readonly previewReminders = computed(() => this.store.reminders().slice(0, 3));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 2));

  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly prefIcon = signal<IconName>('flame');
  readonly prefColor = signal('#c9a86a');
  readonly prefFreq = signal<HabitFrequency>('daily');
  readonly prefDays = signal<number[]>([0, 1, 2, 3, 4, 5, 6]);
  readonly prefGoalId = signal<string>('');

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    reminder_time: [''],
    area_id: ['']
  });

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'habit') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen() && !this.confirm.active()) {
      this.modalOpen.set(false);
    }
  }

  isDone(habitId: string, date: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === date && l.completed);
  }

  dayLetter(iso: string): string {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(new Date(`${iso}T00:00:00`)).slice(0, 1);
  }

  isReminderOverdue(r: Reminder): boolean {
    if (r.status === 'done') return false;
    const target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
    return new Date(target).getTime() < Date.now();
  }

  async toggleReminder(r: Reminder): Promise<void> {
    if (r.status === 'done') await this.store.updateReminder(r.id, { status: 'pending', snoozed_until: null });
    else {
      await this.store.completeReminder(r.id);
      this.toast.success('Reminder completed', r.title);
    }
  }

  setFrequency(freq: HabitFrequency): void {
    this.prefFreq.set(freq);
    if (freq === 'daily') this.prefDays.set([0, 1, 2, 3, 4, 5, 6]);
    else if (freq === 'weekdays') this.prefDays.set([0, 1, 2, 3, 4]);
    else if (freq === 'weekly') this.prefDays.set([0]);
  }

  toggleDay(idx: number): void {
    this.prefDays.update((days) => (days.includes(idx) ? days.filter((d) => d !== idx) : [...days, idx].sort()));
    this.prefFreq.set('custom');
  }

  selectVal(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  goalTitleFor(goalId?: string | null): string {
    return goalId ? this.store.goals().find((g) => g.id === goalId)?.title ?? '' : '';
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.prefIcon.set('flame');
    this.prefColor.set('#c9a86a');
    this.prefFreq.set('daily');
    this.prefDays.set([0, 1, 2, 3, 4, 5, 6]);
    this.prefGoalId.set('');
    this.form.reset({ title: '', description: '', reminder_time: '', area_id: '' });
    this.modalOpen.set(true);
  }

  openEdit(h: Habit): void {
    const p = this.habitPrefs.get(h.id);
    this.editingId.set(h.id);
    this.submitted.set(false);
    this.prefIcon.set(p.icon);
    this.prefColor.set(p.color);
    this.prefFreq.set(p.frequency);
    this.prefDays.set([...p.days]);
    this.prefGoalId.set(p.goalId ?? '');
    this.form.reset({ title: h.title, description: h.description, reminder_time: h.reminder_time ?? '', area_id: h.area_id ?? '' });
    this.modalOpen.set(true);
  }

  async deleteHabitById(id: string): Promise<void> {
    const h = this.store.habits().find((x) => x.id === id);
    if (!h) return;
    this.modalOpen.set(false);
    const ok = await this.confirm.ask({ title: 'Delete habit?', message: `Delete "${h.title}" and all its check-in history?` });
    if (!ok) return;
    await this.store.deleteHabit(h.id);
    this.habitPrefs.remove(h.id);
    this.toast.info('Habit deleted', h.title);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const visual = { icon: this.prefIcon(), color: this.prefColor(), frequency: this.prefFreq(), days: this.prefDays(), goalId: this.prefGoalId() || null };
    const id = this.editingId();
    if (id) {
      await this.store.updateHabit(id, { title: raw.title.trim(), description: raw.description.trim(), reminder_time: raw.reminder_time || null, area_id: raw.area_id || null });
      this.habitPrefs.set(id, visual);
      this.toast.success('Habit updated', raw.title.trim());
    } else {
      const created = await this.store.createHabit({ title: raw.title.trim(), description: raw.description.trim(), reminder_time: raw.reminder_time || null, area_id: raw.area_id || null, is_archived: false });
      this.habitPrefs.set(created.id, visual);
      this.toast.success('Habit created', raw.title.trim());
    }
    this.modalOpen.set(false);
  }
}
