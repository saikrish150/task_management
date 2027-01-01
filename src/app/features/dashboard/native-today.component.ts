import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDays,
  formatDateTime,
  formatShortDate,
  getStartOfWeek,
  isOverdueDate,
  toIsoDate
} from '../../core/utils/date.util';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';

interface WeekBar {
  iso: string;
  label: string;
  completed: number;
  overdue: number;
  heightPx: number;
  isToday: boolean;
}

@Component({
  selector: 'app-native-today',
  standalone: true,
  imports: [RouterLink, AppIconComponent, ProgressRingComponent, SkeletonLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <section class="m-head">
        <div>
          <h1>Today</h1>
        </div>
        <div class="m-head__right">
          @if (!store.hasAnyData()) {
            <button type="button" class="m-pill-btn" (click)="store.loadSampleData()">
              Load Demo
            </button>
          }
          <span class="m-head__date">{{ shortTodayLabel() }}</span>
        </div>
      </section>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader variant="stats" [count]="3" />
        <app-skeleton-loader variant="list" [count]="4" />
      } @else {
        <div class="m-desktop-cols">
          <div class="m-page">
            <!-- Hero DAILY FOCUS card (compact luxury card with Edit modal) -->
            <section class="focus-hero">
              <div class="focus-hero__top">
                <span class="focus-hero__kicker">Daily Focus</span>
                <app-icon name="sun" [size]="22" [strokeWidth]="1.4" class="focus-hero__icon" />
              </div>
              <p class="focus-hero__headline">
                {{ focusTopTask() || 'Set your main focus for today and clear the inbox.' }}
              </p>
              <div class="focus-hero__foot">
                <span class="focus-hero__meta">
                  <app-icon name="clock" [size]="14" />
                  <span>{{ focusDeepWork() || 'Plan deep work & job search' }}</span>
                </span>
                <button type="button" class="m-pill-btn" (click)="focusModalOpen.set(true)">
                  <span>Edit</span>
                  <app-icon name="chevron-right" [size]="13" />
                </button>
              </div>
            </section>

            <!-- 3 Compact Stat Tiles (always horizontal 3-column even on mobile) -->
            <section class="m-stats-3" aria-label="Today summary metrics">
              <a routerLink="/tasks" class="m-stat">
                <span class="m-stat__icon"><app-icon name="check-square" [size]="18" [strokeWidth]="1.6" /></span>
                <strong class="m-stat__val tabular-nums">{{ store.tasksDoneTodayCount() }}/{{ tasksTotalToday() }}</strong>
                <span class="m-stat__lbl">Tasks done</span>
                <span class="m-stat__sub tabular-nums">{{ todayTaskPct() }}%</span>
              </a>

              <a routerLink="/goals" class="m-stat">
                <span class="m-stat__icon"><app-icon name="target" [size]="18" [strokeWidth]="1.6" /></span>
                <strong class="m-stat__val tabular-nums">{{ overallGoalPct() }}%</strong>
                <span class="m-stat__lbl">Goals avg</span>
                <span class="m-stat__sub tabular-nums">{{ activeGoals().length }} active</span>
              </a>

              <a routerLink="/habits" class="m-stat">
                <span class="m-stat__icon"><app-icon name="flame" [size]="18" [strokeWidth]="1.6" /></span>
                <strong class="m-stat__val tabular-nums">{{ bestStreak() }}</strong>
                <span class="m-stat__lbl">Day streak</span>
                <span class="m-stat__sub">{{ activeHabits().length }} {{ activeHabits().length === 1 ? 'habit' : 'habits' }}</span>
              </a>
            </section>

            <!-- Weekly Activity rounded capsule bars -->
            <section>
              <div class="m-sec-head">
                <h2>Weekly Activity</h2>
                <a routerLink="/calendar" class="m-sec-link">See all <app-icon name="chevron-right" [size]="14" /></a>
              </div>
              <div class="m-bars-card">
                <div class="m-bars-meta">
                  <span class="m-bars-legend"><i></i> Focus</span>
                  <span>{{ weekRangeLabel() }}</span>
                </div>
                <div class="m-bars" role="img" aria-label="Weekly task completion bars">
                  @for (b of weekBars(); track b.iso) {
                    <div class="m-bar-col">
                      <div
                        class="m-bar-pill"
                        [class.m-bar-pill--active]="b.completed > 0 && !b.isToday"
                        [class.m-bar-pill--today]="b.isToday && b.completed > 0"
                        [class.m-bar-pill--overdue]="b.overdue > 0 && b.completed === 0 && !b.isToday"
                        [style.height.px]="b.heightPx"
                        [title]="b.label + ': ' + b.completed + ' done'"
                      ></div>
                      <span class="m-bar-lbl" [class.m-bar-lbl--today]="b.isToday">{{ b.label }}</span>
                    </div>
                  }
                </div>
              </div>
            </section>
          </div>

          <div class="m-page">
            <!-- Today's Tasks unified hairline-divider card -->
            <section>
              <div class="m-sec-head">
                <h2>Today's Tasks</h2>
                <span class="m-sec-muted tabular-nums">{{ store.todayTasks().length }} remaining</span>
              </div>
              <div class="m-list-card">
                @if (todayDisplayTasks().length === 0) {
                  <div class="m-row">
                    <div class="m-row__body" style="margin-left: 0">
                      <span class="m-row__title">Clear schedule for today</span>
                      <span class="m-row__sub">Tap + below to add a task or plan a goal.</span>
                    </div>
                    <a routerLink="/tasks" class="m-pill-btn">Tasks</a>
                  </div>
                } @else {
                  @for (t of todayDisplayTasks(); track t.id) {
                    @let bc = store.getTaskBreadcrumb(t);
                    @let overdue = isOverdue(t.due_date, t.status);
                    <div class="m-row">
                      <button
                        type="button"
                        class="sb-check"
                        [class.sb-check--done]="t.status === 'done'"
                        [attr.aria-label]="t.status === 'done' ? 'Mark incomplete' : 'Mark complete'"
                        (click)="store.toggleTaskDone(t.id)"
                      >
                        @if (t.status === 'done') { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                      </button>
                      <a routerLink="/tasks" class="m-row__body">
                        <span class="m-row__title" [class.sb-done-text]="t.status === 'done'">{{ t.title }}</span>
                        <span class="m-row__sub" [class.sb-overdue]="overdue">
                          {{ taskSubline(t.due_time, t.due_date, bc.goalTitle, overdue) }}
                        </span>
                      </a>
                      <div class="m-row__right">
                        <span
                          class="m-row__dot"
                          [class.m-row__dot--red]="overdue || t.priority === 'high'"
                          [class.m-row__dot--gold]="!overdue && t.priority === 'medium'"
                          [class.m-row__dot--muted]="!overdue && t.priority === 'low'"
                        ></span>
                      </div>
                    </div>
                  }
                }
              </div>
            </section>

            <!-- Compact Active Goals preview -->
            @if (activeGoals().length > 0) {
              <section>
                <div class="m-sec-head">
                  <h2>Active Goals</h2>
                  <a routerLink="/goals" class="m-sec-link">All Goals <app-icon name="chevron-right" [size]="14" /></a>
                </div>
                <div class="m-list-card">
                  @for (g of activeGoals().slice(0, 3); track g.id) {
                    @let gp = store.getGoalProgress(g.id);
                    <a [routerLink]="['/goals', g.id]" class="m-row">
                      <app-progress-ring [percent]="gp.pct" [size]="42" [strokeWidth]="3.5" />
                      <div class="m-row__body">
                        <span class="m-row__title">{{ g.title }}</span>
                        <span class="m-row__sub tabular-nums">{{ gp.subGoalCount }} {{ gp.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }} · {{ gp.completed }}/{{ gp.total }} tasks</span>
                      </div>
                      <app-icon name="chevron-right" [size]="16" class="sb-muted" />
                    </a>
                  }
                </div>
              </section>
            }

            <!-- Upcoming Reminders compact -->
            @if (upcomingReminders().length > 0) {
              <section>
                <div class="m-sec-head">
                  <h2>Reminders</h2>
                  <a routerLink="/reminders" class="m-sec-link">See all <app-icon name="chevron-right" [size]="14" /></a>
                </div>
                <div class="m-list-card">
                  @for (r of upcomingReminders(); track r.id) {
                    @let target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
                    <div class="m-row">
                      <span class="m-icon-circle" style="width: 34px; height: 34px"><app-icon name="bell" [size]="15" /></span>
                      <div class="m-row__body">
                        <span class="m-row__title">{{ r.title }}</span>
                        <span class="m-row__sub" [class.sb-overdue]="isReminderOverdue(target)">{{ formatDT(target) }}</span>
                      </div>
                      <button
                        type="button"
                        class="m-switch"
                        [class.m-switch--on]="r.status !== 'done'"
                        aria-label="Mark reminder done"
                        (click)="store.completeReminder(r.id)"
                      ></button>
                    </div>
                  }
                </div>
              </section>
            }
          </div>
        </div>
      }

      <!-- Edit Daily Focus Modal -->
      @if (focusModalOpen()) {
        <div class="sb-modal-backdrop" (click)="focusModalOpen.set(false)">
          <div class="sb-modal" role="dialog" aria-modal="true" aria-label="Edit Daily Focus" (click)="$event.stopPropagation()">
            <div class="sb-modal__header">
              <h2>Edit Daily Focus</h2>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="focusModalOpen.set(false)">
                <app-icon name="x" [size]="18" />
              </button>
            </div>

            <div class="sb-auth-form">
              <div class="sb-field">
                <label class="sb-label">Top Task</label>
                <div style="display:flex;align-items:center;">
                  <button type="button" class="sb-check" style="margin-right:10px" [class.sb-check--done]="topTaskDone()" (click)="topTaskDone.set(!topTaskDone())">
                    @if (topTaskDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <input class="sb-input" placeholder="Finish the portfolio case study" [value]="focusTopTask()" (input)="focusTopTask.set(val($event))" />
                </div>
              </div>

              <div class="sb-field">
                <label class="sb-label">Deep Work Block</label>
                <div style="display:flex;align-items:center;">
                  <button type="button" class="sb-check" style="margin-right:10px" [class.sb-check--done]="deepWorkDone()" (click)="deepWorkDone.set(!deepWorkDone())">
                    @if (deepWorkDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <input class="sb-input" placeholder="2h 30m deep work" [value]="focusDeepWork()" (input)="focusDeepWork.set(val($event))" />
                </div>
              </div>

              <div class="sb-field">
                <label class="sb-label">Job-Search Action</label>
                <div style="display:flex;align-items:center;">
                  <button type="button" class="sb-check" style="margin-right:10px" [class.sb-check--done]="jobActionDone()" (click)="jobActionDone.set(!jobActionDone())">
                    @if (jobActionDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <input class="sb-input" placeholder="Apply to 3 full-stack roles" [value]="focusJobAction()" (input)="focusJobAction.set(val($event))" />
                </div>
              </div>

              <div class="sb-field">
                <label class="sb-label">Habits &amp; Journal</label>
                <div style="display:flex;align-items:center;">
                  <button type="button" class="sb-check" style="margin-right:10px" [class.sb-check--done]="habitNoteDone()" (click)="habitNoteDone.set(!habitNoteDone())">
                    @if (habitNoteDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <input class="sb-input" placeholder="Workout + 3-line log" [value]="focusHabitNote()" (input)="focusHabitNote.set(val($event))" />
                </div>
              </div>
            </div>

            <div class="sb-modal__actions">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="focusModalOpen.set(false)">Cancel</button>
              <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="saveFocus()">Save Focus</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [``]
})
export class NativeTodayComponent {
  readonly auth = inject(AuthService);
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  private readonly toast = inject(ToastService);

  readonly todayIso = toIsoDate();
  readonly formatDT = formatDateTime;
  readonly isOverdue = isOverdueDate;

  readonly focusModalOpen = signal(false);
  readonly focusTopTask = signal('');
  readonly focusJobAction = signal('');
  readonly focusDeepWork = signal('');
  readonly focusHabitNote = signal('');
  readonly topTaskDone = signal(false);
  readonly jobActionDone = signal(false);
  readonly deepWorkDone = signal(false);
  readonly habitNoteDone = signal(false);

  readonly activeGoals = computed(() => this.store.goals().filter((g) => g.status === 'active'));
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 3));

  readonly shortTodayLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())
  );

  readonly tasksTotalToday = computed(() => this.store.tasksDoneTodayCount() + this.store.todayTasks().length);

  readonly todayTaskPct = computed(() => {
    const total = this.tasksTotalToday();
    return total === 0 ? 0 : Math.round((this.store.tasksDoneTodayCount() / total) * 100);
  });

  readonly overallGoalPct = computed(() => {
    const goals = this.activeGoals();
    if (goals.length === 0) return 0;
    const sum = goals.reduce((acc, g) => acc + this.store.getGoalProgress(g.id).pct, 0);
    return Math.round(sum / goals.length);
  });

  readonly bestStreak = computed(() =>
    this.activeHabits().reduce((max, h) => Math.max(max, this.store.getHabitStreak(h.id)), 0)
  );

  readonly todayDisplayTasks = computed(() => {
    const today = this.todayIso;
    return this.store
      .tasks()
      .filter((t) => t.due_date === today || isOverdueDate(t.due_date, t.status))
      .slice(0, 6);
  });

  readonly weekRangeLabel = computed(() => {
    const start = getStartOfWeek();
    const end = addDays(start, 6);
    const fmt = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${iso}T00:00:00`));
    return `${fmt(start)} – ${fmt(end)}`;
  });

  readonly weekBars = computed<WeekBar[]>(() => {
    const start = getStartOfWeek();
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const raw = labels.map((label, idx) => {
      const iso = addDays(start, idx);
      const completed = this.store.tasks().filter(
        (t) => t.status === 'done' && (t.completed_at?.slice(0, 10) === iso || t.due_date === iso)
      ).length;
      const overdue = this.store.tasks().filter(
        (t) => t.status !== 'done' && t.due_date === iso && iso < this.todayIso
      ).length;
      return { iso, label, completed, overdue, isToday: iso === this.todayIso };
    });
    const maxVal = Math.max(1, ...raw.map((d) => d.completed));
    return raw.map((d) => ({
      ...d,
      heightPx: d.completed > 0 ? Math.max(18, Math.round((d.completed / maxVal) * 68)) : d.overdue > 0 ? 16 : 8
    }));
  });

  constructor() {
    effect(() => {
      const df = this.auth.profile()?.daily_focus;
      if (!df) return;
      this.focusTopTask.set(df.topTask ?? '');
      this.focusJobAction.set(df.jobAction ?? '');
      this.focusDeepWork.set(df.deepWork ?? '');
      this.focusHabitNote.set(df.habitNote ?? '');
      this.topTaskDone.set(Boolean(df.topTaskDone));
      this.jobActionDone.set(Boolean(df.jobActionDone));
      this.deepWorkDone.set(Boolean(df.deepWorkDone));
      this.habitNoteDone.set(Boolean(df.habitNoteDone));
    });
  }

  val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  taskSubline(dueTime: string | null, dueDate: string | null, goalTitle?: string, overdue?: boolean): string {
    const parts: string[] = [];
    if (overdue) parts.push('Overdue');
    if (dueTime) parts.push(dueTime.slice(0, 5));
    else if (dueDate) parts.push(formatShortDate(dueDate));
    if (goalTitle) parts.push(goalTitle);
    return parts.join(' · ') || 'Personal';
  }

  isReminderOverdue(iso: string): boolean {
    const ms = new Date(iso).getTime();
    return !Number.isNaN(ms) && ms < Date.now();
  }

  async saveFocus(): Promise<void> {
    await this.auth.updateProfile({
      daily_focus: {
        topTask: this.focusTopTask().trim(),
        topTaskDone: this.topTaskDone(),
        jobAction: this.focusJobAction().trim(),
        jobActionDone: this.jobActionDone(),
        deepWork: this.focusDeepWork().trim(),
        deepWorkDone: this.deepWorkDone(),
        habitNote: this.focusHabitNote().trim(),
        habitNoteDone: this.habitNoteDone()
      }
    });
    this.focusModalOpen.set(false);
    this.toast.success('Daily Focus saved', 'Your focus is locked in.');
  }
}
