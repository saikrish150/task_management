import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Habit } from '../../core/models/domain.model';
import { IconName } from '../../core/models/navigation.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { HabitFrequency, HabitPrefsService } from '../../core/services/habit-prefs.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { getLastNDates, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { NativeHabitsComponent } from './native-habits.component';

const HABIT_ICONS: IconName[] = ['flame', 'sparkles', 'check-square', 'target', 'clock', 'moon', 'sun'];
const HABIT_COLORS = ['#c9a86a', '#e6cc8c', '#10b981', '#60a5fa', '#a78bfa', '#e5484d', '#9c9588'];

@Component({
  selector: 'app-habits',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent, ProgressRingComponent, NativeHabitsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.isNativeApp()) {
      <app-native-habits />
    } @else {
    <app-page-header title="Habits" subtitle="Build consistency with weekly check-in rings, streaks, and customizable habit icons.">
      <button actions type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
        <app-icon name="plus" [size]="15" />
        <span>New Habit</span>
      </button>
    </app-page-header>

    @if (activeHabits().length === 0) {
      <app-empty-state
        icon="flame"
        title="No habits yet"
        description="Add daily habits like '90m Deep Coding', 'Apply to 2 roles', or '45m Workout'."
        actionLabel="Create First Habit"
        (action)="openCreate()"
      />
    } @else {
      <!-- Image 2 Summary Header: Donut Ring + 3 Metrics -->
      <section class="sb-card sb-card--padded" style="margin-bottom: var(--space-4)">
        <div class="sb-habit-summary">
          <app-progress-ring [percent]="weeklyPct()" [size]="92" [strokeWidth]="8.5" subLabel="7-day avg" />
          <div class="sb-habit-metrics">
            <div class="sb-habit-metric">
              <strong class="tabular-nums"><app-icon name="flame" [size]="18" class="sb-streak-flame" [class.sb-streak-flame--zero]="bestStreak() === 0" />{{ bestStreak() }}</strong>
              <span>best streak</span>
            </div>
            <div class="sb-habit-metric">
              <strong class="tabular-nums"><app-icon name="check-square" [size]="17" />{{ totalCheckIns7() }}</strong>
              <span>check-ins (7d)</span>
            </div>
            <div class="sb-habit-metric">
              <strong class="tabular-nums"><app-icon name="target" [size]="17" />{{ doneTodayCount() }}/{{ activeHabits().length }}</strong>
              <span>done today</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Image 2 Matrix List with Icon Tiles + M..S Dots + Check in / Checked Button -->
      <section class="sb-card" style="overflow-x: auto">
        <div class="h-matrix">
          <div class="h-matrix__head">
            <span>Habit</span>
            <div class="h-matrix__days">
              @for (d of last7; track d) {
                <span [class.h-today-lbl]="d === today">{{ dayLabel(d) }}</span>
              }
            </div>
            <span style="text-align:center">Streak</span>
            <span style="text-align:right">Today</span>
          </div>

          @for (h of activeHabits(); track h.id) {
            @let pref = habitPrefs.get(h.id);
            @let done = isDone(h.id, today);
            <div class="h-matrix__row">
              <div class="h-matrix__info">
                <span class="m-icon-tile" style="width:36px;height:36px;border-radius:10px" [style.color]="pref.color">
                  <app-icon [name]="pref.icon" [size]="17" />
                </span>
                <div class="h-matrix__text" (click)="openEdit(h)">
                  <strong>{{ h.title }}</strong>
                  <small class="sb-muted">
                    {{ pref.frequency }}{{ h.reminder_time ? ' · ' + h.reminder_time.slice(0, 5) : '' }}{{ goalTitleFor(pref.goalId) ? ' · ' + goalTitleFor(pref.goalId) : '' }}
                  </small>
                </div>
              </div>

              <div class="h-matrix__days">
                @for (d of last7; track d) {
                  <button
                    type="button"
                    class="grid-dot"
                    [class.grid-dot--done]="isDone(h.id, d)"
                    [attr.aria-label]="'Toggle ' + h.title + ' on ' + d"
                    (click)="store.toggleHabitLog(h.id, d)"
                  >
                    @if (isDone(h.id, d)) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                }
              </div>

              <span class="streak-chip tabular-nums" style="justify-content:center">
                <app-icon name="flame" [size]="13" class="sb-streak-flame" [class.sb-streak-flame--zero]="store.getHabitStreak(h.id) === 0" />{{ store.getHabitStreak(h.id) }}
              </span>

              <div class="sb-row-actions" style="justify-content:flex-end">
                <button type="button" class="sb-checkin-btn" [class.sb-checkin-btn--done]="done" (click)="store.toggleHabitLog(h.id, today)">
                  @if (done) { <app-icon name="check" [size]="12" [strokeWidth]="2.8" /><span>Checked</span> } @else { <span>Check in</span> }
                </button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit habit" (click)="openEdit(h)"><app-icon name="edit" [size]="14" /></button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete habit" (click)="deleteHabit(h)"><app-icon name="trash" [size]="14" /></button>
              </div>
            </div>
          }
        </div>
      </section>
      <button type="button" class="sb-dash-add-btn" (click)="openCreate()">
        <app-icon name="plus" [size]="14" /><span>New habit</span>
      </button>
    }

    <!-- Images 1 & 6 Add Habit Modal -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Habit editor" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="flame" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Habit' : 'Add Habit' }}</h2>
                <span class="sb-modal__subtitle">Build consistency, one day at a time.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="hab-title" class="sb-label">Habit Name</label>
                <input id="hab-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Morning workout" />
                @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Icon</span>
                <div class="sb-icon-tiles">
                  @for (ic of iconOptions; track ic) {
                    <button type="button" class="sb-icon-tile" [class.sb-icon-tile--active]="prefIcon() === ic" (click)="prefIcon.set(ic)">
                      <app-icon [name]="ic" [size]="18" />
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Color</span>
                <div class="sb-swatch-grid">
                  @for (c of colorOptions; track c) {
                    <button type="button" class="sb-color-swatch" [class.sb-color-swatch--active]="prefColor() === c" [style.background]="c" (click)="prefColor.set(c)">
                      @if (prefColor() === c) { <app-icon name="check" [size]="14" [strokeWidth]="3" /> }
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Frequency</span>
                <div class="sb-step-track" role="radiogroup">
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
                <label for="hab-time" class="sb-label">Reminder Time</label>
                <div class="sb-preset-chips" style="margin-top:0;margin-bottom:8px">
                  @for (pt of timePresets; track pt.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="form.controls.reminder_time.value === pt.value" (click)="form.controls.reminder_time.setValue(pt.value)">{{ pt.label }}</button>
                  }
                  @if (form.controls.reminder_time.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.reminder_time.setValue('')">Off</button>
                  }
                </div>
                <input id="hab-time" type="time" formControlName="reminder_time" class="sb-input" />
              </div>

              @if (store.goals().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <label for="hab-goal" class="sb-label">Link to Goal</label>
                  <select id="hab-goal" class="sb-select" [value]="prefGoalId()" (change)="prefGoalId.set(selectVal($event))">
                    <option value="">No goal linked</option>
                    @for (g of store.goals(); track g.id) {
                      <option [value]="g.id">{{ g.title }}</option>
                    }
                  </select>
                </div>
              }

              @if (store.areas().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <span class="sb-label">Area Link</span>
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

              <div class="sb-field sb-form-grid__full">
                <label for="hab-desc" class="sb-label">Description</label>
                <textarea id="hab-desc" rows="2" formControlName="description" class="sb-textarea" placeholder="Small steps daily compound into lasting change."></textarea>
              </div>
            </div>

            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'plus'" [size]="16" />
                <span>{{ editingId() ? 'Save Habit' : 'Add Habit' }}</span>
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
    }
  `,
  styles: [
    `
      .h-matrix { min-width: 680px; padding: 8px 14px; }
      .h-matrix__head, .h-matrix__row { display: grid; grid-template-columns: minmax(180px, 1.4fr) auto 72px 175px; align-items: center; grid-gap: 12px; gap: 12px; padding: 11px 6px; border-bottom: 1px solid var(--border-hairline); }
      .h-matrix__head { font-size: 0.65rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
      .h-matrix__row:last-child { border-bottom: none; }
      .h-matrix__info { display: flex; align-items: center; min-width: 0; }
      .h-matrix__text { margin-left: 10px; min-width: 0; cursor: pointer; display: flex; flex-direction: column; }
      .h-matrix__text strong { font-size: 0.88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .h-matrix__days { display: grid; grid-template-columns: repeat(7, 28px); grid-gap: 6px; gap: 6px; justify-items: center; }
      .h-today-lbl { color: var(--accent-text); font-weight: 700; }
      .grid-dot { width: 26px; height: 26px; border-radius: 999px; border: 1.5px solid var(--border-hairline); background: transparent; display: inline-flex; align-items: center; justify-content: center; color: #0a0a0a; }
      .grid-dot--done { background: var(--gold-champagne); border-color: var(--gold-champagne); }
      .streak-chip { display: inline-flex; align-items: center; font-size: 0.84rem; font-weight: 600; color: var(--text-primary); }
      .streak-chip app-icon { margin-right: 3px; }
    `
  ]
})
export class HabitsComponent {
  readonly store = inject(SecondBrainStore);
  readonly habitPrefs = inject(HabitPrefsService);
  readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly today = toIsoDate();
  readonly last7 = getLastNDates(7);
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
  readonly doneTodayCount = computed(() => this.activeHabits().filter((h) => this.isDone(h.id, this.today)).length);
  readonly bestStreak = computed(() => this.activeHabits().reduce((m, h) => Math.max(m, this.store.getHabitStreak(h.id)), 0));
  readonly totalCheckIns7 = computed(() =>
    this.activeHabits().reduce((sum, h) => sum + this.last7.filter((d) => this.isDone(h.id, d)).length, 0)
  );
  readonly weeklyPct = computed(() => {
    const denom = this.activeHabits().length * 7;
    return denom === 0 ? 0 : Math.round((this.totalCheckIns7() / denom) * 100);
  });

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
      if (!this.layout.isNativeApp() && this.layout.captureIntent() === 'habit') {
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

  dayLabel(iso: string): string {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(new Date(`${iso}T00:00:00`)).slice(0, 1);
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

  async deleteHabit(h: Habit): Promise<void> {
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
