import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Habit } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { getLastNDates, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { NativeHabitsComponent } from './native-habits.component';

@Component({
  selector: 'app-habits',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent, ProgressRingComponent, NativeHabitsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.isNativeApp()) {
      <app-native-habits />
    } @else {
    <app-page-header title="Habits" subtitle="Build momentum with daily check-ins, 7-day grids, and streak tracking.">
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
      <section class="sb-card sb-card--padded habits-today">
        <div class="sb-section-head">
          <div><h2>Today's Check-in</h2><p class="tabular-nums">{{ store.todayHabitCompletionPct() }}% completed today</p></div>
        </div>
        <div class="today-grid">
          @for (h of activeHabits(); track h.id) {
            <button type="button" class="today-pill" [class.today-pill--done]="isDone(h.id, today)" (click)="store.toggleHabitLog(h.id, today)">
              <span class="sb-check" [class.sb-check--done]="isDone(h.id, today)">
                @if (isDone(h.id, today)) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
              </span>
              <span>{{ h.title }}</span>
            </button>
          }
        </div>
      </section>

      <section class="sb-card habit-table-wrap">
        <table class="habit-table">
          <thead>
            <tr>
              <th>Habit</th>
              @for (d of last7; track d) {
                <th class="day-col">{{ dayLabel(d) }}<small>{{ d.slice(8) }}</small></th>
              }
              <th class="num-col">Streak</th>
              <th class="num-col">7d %</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (h of activeHabits(); track h.id) {
              <tr>
                <td class="habit-name-cell">
                  <strong>{{ h.title }}</strong>
                  @if (h.reminder_time) { <small class="sb-muted">{{ h.reminder_time.slice(0, 5) }}</small> }
                </td>
                @for (d of last7; track d) {
                  <td class="day-col">
                    <button
                      type="button"
                      class="grid-dot"
                      [class.grid-dot--done]="isDone(h.id, d)"
                      [attr.aria-label]="'Toggle ' + h.title + ' on ' + d"
                      (click)="store.toggleHabitLog(h.id, d)"
                    >
                      @if (isDone(h.id, d)) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                    </button>
                  </td>
                }
                <td class="num-col tabular-nums">
                  <span class="streak-chip"><app-icon name="flame" [size]="13" class="sb-streak-flame" />{{ store.getHabitStreak(h.id) }}d</span>
                </td>
                <td class="num-col">
                  <app-progress-ring [percent]="store.getHabitCompletionRate(h.id, 7)" [size]="40" [strokeWidth]="3.5" />
                </td>
                <td>
                  <div class="sb-row-actions">
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit habit" (click)="openEdit(h)"><app-icon name="edit" [size]="14" /></button>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete habit" (click)="deleteHabit(h)"><app-icon name="trash" [size]="14" /></button>
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Habit' : 'New Habit' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="hab-title" class="sb-label">Habit title</label>
              <input id="hab-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. 90m Deep Coding" />
              @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="hab-desc" class="sb-label">Description</label>
              <textarea id="hab-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
            </div>
            <div class="sb-field">
              <label for="hab-time" class="sb-label">Daily reminder time</label>
              <input id="hab-time" type="time" formControlName="reminder_time" class="sb-input" />
            </div>
            <div class="sb-field">
              <label for="hab-area" class="sb-label">Area</label>
              <select id="hab-area" formControlName="area_id" class="sb-select">
                <option value="">No area</option>
                @for (a of store.areas(); track a.id) { <option [value]="a.id">{{ a.name }}</option> }
              </select>
            </div>
            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Habit</button>
            </div>
          </form>
        </div>
      </div>
    }
    }
  `,
  styles: [
    `
      .habits-today { margin-bottom: var(--space-4); }
      .today-grid { display: flex; flex-wrap: wrap; gap: var(--space-2); }
      .today-pill { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: var(--radius-full); background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 0.875rem; }
      .today-pill--done { border-color: var(--accent-border); background: var(--accent-soft); }
      .habit-table-wrap { overflow-x: auto; padding: var(--space-3); }
      .habit-table { width: 100%; border-collapse: collapse; min-width: 620px; }
      .habit-table th, .habit-table td { padding: 10px 8px; border-bottom: 1px solid var(--border-subtle); font-size: 0.875rem; text-align: left; }
      .habit-table tr:last-child td { border-bottom: none; }
      .day-col, .num-col { text-align: center !important; }
      .day-col small { display: block; font-size: 0.7rem; color: var(--text-muted); font-weight: 400; }
      .habit-name-cell { display: flex; flex-direction: column; }
      .grid-dot { width: 28px; height: 28px; border-radius: 999px; border: 1.5px solid var(--border-hairline); background: transparent; display: inline-flex; align-items: center; justify-content: center; color: #0a0a0a; transition: background-color var(--transition-fast), border-color var(--transition-fast), transform var(--transition-fast); }
      .grid-dot:hover { border-color: var(--gold-champagne); }
      .grid-dot--done { background: var(--gold-champagne); border-color: var(--gold-champagne); }
      .streak-chip { display: inline-flex; align-items: center; gap: 3px; font-size: 0.8125rem; font-weight: 600; color: var(--text-primary); }
    `
  ]
})
export class HabitsComponent {
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly today = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));

  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    reminder_time: [''],
    area_id: ['']
  });

  isDone(habitId: string, date: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === date && l.completed);
  }

  dayLabel(iso: string): string {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(new Date(`${iso}T00:00:00`)).slice(0, 2);
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.form.reset({ title: '', description: '', reminder_time: '', area_id: '' });
    this.modalOpen.set(true);
  }

  openEdit(h: Habit): void {
    this.editingId.set(h.id);
    this.submitted.set(false);
    this.form.reset({ title: h.title, description: h.description, reminder_time: h.reminder_time ?? '', area_id: h.area_id ?? '' });
    this.modalOpen.set(true);
  }

  async deleteHabit(h: Habit): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete habit?',
      message: `Delete "${h.title}" and all its check-in history?`
    });
    if (!ok) return;
    await this.store.deleteHabit(h.id);
    this.toast.info('Habit deleted', h.title);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      await this.store.updateHabit(id, { title: raw.title.trim(), description: raw.description.trim(), reminder_time: raw.reminder_time || null, area_id: raw.area_id || null });
      this.toast.success('Habit updated', raw.title.trim());
    } else {
      await this.store.createHabit({ title: raw.title.trim(), description: raw.description.trim(), reminder_time: raw.reminder_time || null, area_id: raw.area_id || null, is_archived: false });
      this.toast.success('Habit created', raw.title.trim());
    }
    this.modalOpen.set(false);
  }
}
