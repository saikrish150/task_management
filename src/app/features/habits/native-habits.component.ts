import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Habit, Reminder } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { formatDateTime, formatShortDate, getLastNDates, toIsoDate } from '../../core/utils/date.util';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';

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
            <app-icon name="flame" [size]="16" />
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
        <!-- Featured Habit Hero Card (matches top card on right mockup) -->
        @let feat = activeHabits()[0];
        <section class="m-card">
          <div class="feat-habit__head">
            <span class="m-icon-circle">
              <app-icon name="flame" [size]="18" [strokeWidth]="1.6" />
            </span>
            <div class="m-row__body">
              <span class="m-row__title" style="font-size: 0.98rem; font-weight: 600">{{ feat.title }}</span>
              <span class="m-row__sub">{{ feat.description || (feat.reminder_time ? 'Daily · ' + feat.reminder_time.slice(0, 5) : 'Daily habit') }}</span>
            </div>
            <div class="h-streak-pill">
              <span class="h-streak-pill__top tabular-nums">
                <app-icon name="flame" [size]="12" />{{ store.getHabitStreak(feat.id) }}
              </span>
              <small>streak</small>
            </div>
          </div>

          <div class="h-days-row">
            @for (d of last7; track d) {
              @let done = isDone(feat.id, d);
              @let isToday = d === today;
              <div class="h-day-item">
                <button
                  type="button"
                  class="h-day-dot tabular-nums"
                  [class.h-day-dot--done]="done"
                  [class.h-day-dot--today]="isToday"
                  [attr.aria-label]="'Toggle ' + feat.title + ' on ' + d"
                  (click)="store.toggleHabitLog(feat.id, d)"
                >
                  @if (done) {
                    <app-icon name="check" [size]="13" [strokeWidth]="2.6" />
                  } @else {
                    {{ +d.slice(8) }}
                  }
                </button>
                <span class="h-day-num tabular-nums">{{ +d.slice(8) }}</span>
              </div>
            }
          </div>
        </section>

        <!-- All Habits List (unified card with hairline dividers + X/7 progress rings) -->
        <section>
          <div class="m-sec-head">
            <h2>All Habits</h2>
            <button type="button" class="m-sec-link" (click)="openCreate()">Add new <app-icon name="plus" [size]="14" /></button>
          </div>
          <div class="m-list-card">
            @for (h of activeHabits(); track h.id) {
              @let done7 = countDone7(h.id);
              @let pct7 = store.getHabitCompletionRate(h.id, 7);
              <div class="m-row">
                <button type="button" class="m-icon-circle" (click)="store.toggleHabitLog(h.id, today)" [attr.aria-label]="'Toggle ' + h.title + ' today'">
                  <app-icon [name]="isDone(h.id, today) ? 'check' : 'sparkles'" [size]="16" />
                </button>
                <button type="button" class="m-row__body" (click)="openEdit(h)">
                  <span class="m-row__title">{{ h.title }}</span>
                  <span class="m-row__sub">{{ h.description || (h.reminder_time ? h.reminder_time.slice(0, 5) + ' · Daily' : store.getHabitStreak(h.id) + ' day streak') }}</span>
                </button>
                <div class="m-row__right">
                  <app-progress-ring [percent]="pct7" [labelText]="done7 + '/7'" [size]="42" [strokeWidth]="3" />
                  <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="margin-left: 4px" aria-label="Edit habit" (click)="openEdit(h)">
                    <app-icon name="chevron-right" [size]="16" />
                  </button>
                </div>
              </div>
            }
          </div>
        </section>
      }

      <!-- Reminders section with champagne-gold toggle switches (matches mockup) -->
      <section>
        <div class="m-sec-head">
          <h2>Reminders</h2>
          <button type="button" class="m-sec-link" (click)="layout.openCapture('reminder')">+ Add</button>
        </div>
        <div class="m-list-card">
          @if (previewReminders().length === 0) {
            <div class="m-row">
              <div class="m-row__body" style="margin-left: 0">
                <span class="m-row__sub">All caught up. Tap "+ Add" to schedule a reminder.</span>
              </div>
            </div>
          } @else {
            @for (r of previewReminders(); track r.id) {
              @let target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
              @let overdue = isReminderOverdue(r);
              <div class="m-row">
                <span class="m-icon-circle" style="width: 34px; height: 34px">
                  <app-icon [name]="overdue ? 'clock' : 'bell'" [size]="15" />
                </span>
                <div class="m-row__body">
                  <span class="m-row__title" [class.sb-done-text]="r.status === 'done'">{{ r.title }}</span>
                  <span class="m-row__sub" [class.sb-overdue]="overdue">
                    {{ overdue ? 'Overdue · ' : '' }}{{ formatDT(target) }}
                  </span>
                </div>
                <button
                  type="button"
                  class="m-switch"
                  [class.m-switch--on]="r.status !== 'done'"
                  [attr.aria-label]="r.status === 'done' ? 'Reopen reminder' : 'Mark reminder done'"
                  (click)="toggleReminder(r)"
                ></button>
              </div>
            }
          }
        </div>
      </section>

      <!-- Notes 2-column preview grid (matches mockup) -->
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
              <input id="hab-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Morning Reading" />
              @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="hab-desc" class="sb-label">Description</label>
              <textarea id="hab-desc" rows="2" formControlName="description" class="sb-textarea" placeholder="e.g. 10 pages daily"></textarea>
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="hab-time" class="sb-label">Daily reminder time</label>
              <div class="sb-preset-chips" style="margin-top: 0; margin-bottom: 8px">
                @for (pt of timePresets; track pt.value) {
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="form.controls.reminder_time.value === pt.value" (click)="form.controls.reminder_time.setValue(pt.value)">{{ pt.label }}</button>
                }
                @if (form.controls.reminder_time.value) {
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.reminder_time.setValue('')">Off</button>
                }
              </div>
              <input id="hab-time" type="time" formControlName="reminder_time" class="sb-input" />
            </div>
            @if (store.areas().length > 0) {
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Area</span>
                <div class="sb-choice-row">
                  <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="!form.controls.area_id.value" (click)="form.controls.area_id.setValue('')">None</button>
                  @for (a of store.areas(); track a.id) {
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="form.controls.area_id.value === a.id" (click)="form.controls.area_id.setValue(a.id)">
                      <span class="sb-area-dot" [style.background]="a.color"></span>
                      <span>{{ a.name }}</span>
                    </button>
                  }
                </div>
              </div>
            }
            <div class="sb-modal__actions sb-form-grid__full">
              @if (editingId(); as eid) {
                <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" style="margin-right:auto" (click)="deleteHabitById(eid)">Delete</button>
              }
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Habit</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [`.feat-habit__head { display: flex; align-items: center; }`]
})
export class NativeHabitsComponent {
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly timePresets = [
    { value: '06:30', label: '6:30 AM' },
    { value: '08:00', label: '8:00 AM' },
    { value: '12:30', label: '12:30 PM' },
    { value: '18:00', label: '6:00 PM' },
    { value: '21:00', label: '9:00 PM' }
  ];

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'habit') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  readonly today = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;

  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly bestStreak = computed(() =>
    this.activeHabits().reduce((max, h) => Math.max(max, this.store.getHabitStreak(h.id)), 0)
  );
  readonly previewReminders = computed(() => this.store.reminders().slice(0, 3));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 2));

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

  countDone7(habitId: string): number {
    return this.last7.filter((d) => this.isDone(habitId, d)).length;
  }

  isReminderOverdue(r: Reminder): boolean {
    if (r.status === 'done') return false;
    const target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
    return new Date(target).getTime() < Date.now();
  }

  async toggleReminder(r: Reminder): Promise<void> {
    if (r.status === 'done') {
      await this.store.updateReminder(r.id, { status: 'pending', snoozed_until: null });
    } else {
      await this.store.completeReminder(r.id);
      this.toast.success('Reminder completed', r.title);
    }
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

  async deleteHabitById(id: string): Promise<void> {
    const h = this.store.habits().find((x) => x.id === id);
    if (!h) return;
    this.modalOpen.set(false);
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
