import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { HabitPrefsService } from '../../core/services/habit-prefs.service';
import { LayoutService } from '../../core/services/layout.service';
import {
  addDays,
  formatDateTime,
  formatShortDate,
  getLastNDates,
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

type HomeTaskTab = 'today' | 'upcoming' | 'overdue';

@Component({
  selector: 'app-native-today',
  standalone: true,
  imports: [RouterLink, AppIconComponent, ProgressRingComponent, SkeletonLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <section class="m-head">
        <h1>Today</h1>
        <div class="m-head__right">
          @if (!store.hasAnyData()) {
            <button type="button" class="m-pill-btn" (click)="store.loadSampleData()">Load Demo</button>
          }
          <span class="m-head__date">{{ shortTodayLabel() }}</span>
        </div>
      </section>

      <!-- Scrollbar-free direct-popup quick strip -->
      <div class="home-quick-strip" aria-label="Quick add actions">
        <button type="button" class="sb-choice-chip sb-choice-chip--active" (click)="layout.openCapture('task')">
          <app-icon name="plus" [size]="12" /><span>Task</span>
        </button>
        <button type="button" class="sb-choice-chip" (click)="layout.openCapture('reminder')">
          <app-icon name="bell" [size]="12" /><span>Reminder</span>
        </button>
        <button type="button" class="sb-choice-chip" (click)="layout.openCapture('note')">
          <app-icon name="file-text" [size]="12" /><span>Note</span>
        </button>
        <button type="button" class="sb-choice-chip" (click)="layout.openCapture('drawing')">
          <app-icon name="pen-tool" [size]="12" /><span>Draw</span>
        </button>
        <button type="button" class="sb-choice-chip" (click)="layout.openCapture('habit')">
          <app-icon name="flame" [size]="12" /><span>Habit</span>
        </button>
      </div>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader variant="stats" [count]="3" />
        <app-skeleton-loader variant="list" [count]="4" />
      } @else {
        <!-- 1. DAILY HABITS -->
        <section>
          <div class="m-sec-head">
            <h2>Daily Habits</h2>
            <button type="button" class="m-sec-link" (click)="layout.openCapture('habit')">+ Habit</button>
          </div>
          <div class="m-card habits-hero">
            @if (activeHabits().length === 0) {
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <span class="sb-muted">No habits yet. Build a daily streak!</span>
                <button type="button" class="m-pill-btn" (click)="layout.openCapture('habit')">Add Habit</button>
              </div>
            } @else {
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:0.74rem;color:var(--text-muted);">
                <span class="tabular-nums">{{ doneHabitsToday() }} of {{ activeHabits().length }} done today</span>
                <span class="tabular-nums" style="color:var(--accent-text);display:inline-flex;align-items:center;">
                  <app-icon name="flame" [size]="12" class="sb-streak-flame" style="margin-right:3px" />{{ bestStreak() }}d best
                </span>
              </div>
              <div class="sb-progress" style="margin-bottom: 10px">
                <div class="sb-progress__fill" [style.width.%]="store.todayHabitCompletionPct()"></div>
              </div>
              @for (h of activeHabits().slice(0, 5); track h.id) {
                @let done = isHabitDone(h.id, todayIso);
                @let pref = habitPrefs.get(h.id);
                <div class="habits-hero__row">
                  <button
                    type="button"
                    class="sb-check"
                    [class.sb-check--done]="done"
                    [attr.aria-label]="'Toggle ' + h.title + ' today'"
                    (click)="store.toggleHabitLog(h.id, todayIso)"
                  >
                    @if (done) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <div class="habits-hero__main">
                    <strong [class.sb-done-text]="done">{{ h.title }}</strong>
                    <span class="habits-hero__meta tabular-nums">
                      <app-icon [name]="pref.icon" [size]="11" [style.color]="pref.color" />
                      {{ store.getHabitStreak(h.id) }}d streak
                    </span>
                  </div>
                  <div class="mini-7">
                    @for (d of last7; track d) {
                      <span
                        class="mini-7__dot"
                        [class.mini-7__dot--done]="isHabitDone(h.id, d)"
                        [class.mini-7__dot--today]="d === todayIso"
                      ></span>
                    }
                  </div>
                </div>
              }
            }
          </div>
        </section>

        <!-- 2. GOALS (Donut Chart + Image 8 Stacked Cards with progress rings) -->
        <section>
          <div class="m-sec-head">
            <h2>Goals</h2>
            <a routerLink="/goals" class="m-sec-link">All Goals <app-icon name="chevron-right" [size]="14" /></a>
          </div>
          <div class="m-card" style="margin-bottom: 10px">
            <div class="home-donut-wrap">
              <app-progress-ring
                [percent]="overallGoalPct()"
                [overduePercent]="overdueTaskRatio()"
                [size]="102"
                [strokeWidth]="9"
                subLabel="goals"
              />
              <ul class="donut-legend">
                <li><span class="dot dot--gold"></span><span>Goals avg</span><strong class="tabular-nums">{{ overallGoalPct() }}%</strong></li>
                <li><span class="dot dot--champagne"></span><span>Habits</span><strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong></li>
                <li><span class="dot dot--red"></span><span>Overdue</span><strong class="tabular-nums">{{ overdueTasks().length }}</strong></li>
              </ul>
            </div>
          </div>

          @for (g of activeGoals().slice(0, 3); track g.id) {
            @let gp = store.getGoalProgress(g.id);
            <a [routerLink]="['/goals', g.id]" class="sb-goal-card-pro" style="margin-bottom: 8px; padding: 13px 14px">
              <div class="sb-goal-card-pro__top" style="margin-bottom: 8px">
                <div class="sb-goal-card-pro__info">
                  <span class="sb-goal-card-pro__kicker">
                    <i [style.background]="areaColor(g.area_id)"></i>
                    {{ areaName(g.area_id) || 'Goal' }}
                  </span>
                  <strong class="sb-goal-card-pro__title" style="font-size:0.94rem">{{ g.title }}</strong>
                  <span class="sb-goal-card-pro__sub tabular-nums">
                    {{ gp.subGoalCount }} {{ gp.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }}{{ g.due_date ? ' · Due ' + formatShort(g.due_date) : '' }}
                  </span>
                </div>
                <app-progress-ring [percent]="gp.pct" [size]="48" [strokeWidth]="4.5" />
              </div>
              <div class="sb-progress">
                <div class="sb-progress__fill" [style.width.%]="gp.pct"></div>
              </div>
            </a>
          }
        </section>

        <!-- 3. TASKS: TODAY / UPCOMING / OVERDUE (Image 8 style) -->
        <section>
          <div class="m-sec-head">
            <h2>Tasks</h2>
            <button type="button" class="m-sec-link" (click)="layout.openCapture('task')">+ Add</button>
          </div>
          <div class="home-task-tabs" role="tablist">
            <button type="button" class="home-task-tab" [class.home-task-tab--active]="taskTab() === 'today'" (click)="taskTab.set('today')">
              Today <span class="tabular-nums">{{ todayTasksList().length }}</span>
            </button>
            <button type="button" class="home-task-tab" [class.home-task-tab--active]="taskTab() === 'upcoming'" (click)="taskTab.set('upcoming')">
              Upcoming <span class="tabular-nums">{{ upcomingTasksList().length }}</span>
            </button>
            <button
              type="button"
              class="home-task-tab"
              [class.home-task-tab--danger]="overdueTasks().length > 0"
              [class.home-task-tab--active]="taskTab() === 'overdue'"
              (click)="taskTab.set('overdue')"
            >
              Overdue <span class="tabular-nums">{{ overdueTasks().length }}</span>
            </button>
          </div>

          <div class="m-list-card">
            @if (activeTabTasks().length === 0) {
              <div class="m-row">
                <div class="m-row__body" style="margin-left: 0">
                  <span class="m-row__title">
                    {{ taskTab() === 'overdue' ? 'No overdue tasks' : taskTab() === 'upcoming' ? 'Nothing upcoming yet' : 'Clear schedule for today' }}
                  </span>
                  <span class="m-row__sub">Tap "+ Add" to capture a task with subtasks &amp; reminder.</span>
                </div>
              </div>
            } @else {
              @for (t of activeTabTasks().slice(0, 6); track t.id) {
                @let bc = store.getTaskBreadcrumb(t);
                @let overdue = isOverdue(t.due_date, t.status);
                <div class="m-row" [class.sb-row-overdue]="overdue">
                  <button
                    type="button"
                    class="sb-check"
                    [class.sb-check--overdue]="overdue"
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
                    @if (hasTaskReminder(t.id)) {
                      <app-icon name="bell" [size]="13" style="color:var(--accent-text);margin-right:4px" />
                    }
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

        <!-- 4. WEEKLY PROGRESS -->
        <section>
          <div class="m-sec-head">
            <h2>Weekly Progress</h2>
            <a routerLink="/calendar" class="m-sec-link">Calendar <app-icon name="chevron-right" [size]="14" /></a>
          </div>
          <div class="m-bars-card">
            <div class="m-bars-meta">
              <span class="m-bars-legend"><i></i> Tasks done</span>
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
                  ></div>
                  <span class="m-bar-lbl" [class.m-bar-lbl--today]="b.isToday">{{ b.label }}</span>
                </div>
              }
            </div>
          </div>
        </section>

        <!-- 5. REMINDERS (Image 7 Vertical Timeline) -->
        <section>
          <div class="m-sec-head">
            <h2>Reminders</h2>
            <button type="button" class="m-sec-link" (click)="layout.openCapture('reminder')">+ Add</button>
          </div>
          @if (upcomingReminders().length === 0) {
            <div class="m-card"><span class="sb-muted">All caught up.</span></div>
          } @else {
            <div class="sb-timeline">
              @for (r of upcomingReminders(); track r.id) {
                @let target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
                @let rLate = isReminderOverdue(target);
                <div class="sb-timeline__item">
                  <span class="sb-timeline__time tabular-nums" [class.sb-overdue]="rLate">{{ shortTime(target) }}</span>
                  <div class="sb-timeline__rail">
                    <span class="sb-timeline__dot" [class.sb-timeline__dot--red]="rLate"></span>
                  </div>
                  <div class="sb-timeline__card" [class.sb-timeline__card--overdue]="rLate">
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                      <strong style="font-size:0.86rem">{{ r.title }}</strong>
                      <button
                        type="button"
                        class="sb-switch"
                        [class.sb-switch--on]="r.status !== 'done'"
                        aria-label="Mark reminder done"
                        (click)="store.completeReminder(r.id)"
                      ></button>
                    </div>
                    <small class="sb-muted" [class.sb-overdue]="rLate">{{ rLate ? 'Overdue · ' : '' }}{{ formatDT(target) }}</small>
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <!-- 6. NOTES -->
        @if (recentNotes().length > 0) {
          <section>
            <div class="m-sec-head">
              <h2>Notes</h2>
              <div class="sb-row-actions">
                <button type="button" class="m-sec-link" (click)="layout.openCapture('drawing')" style="margin-right:10px">+ Draw</button>
                <button type="button" class="m-sec-link" (click)="layout.openCapture('note')">+ Note</button>
              </div>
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
      }
    </div>
  `,
  styles: [``]
})
export class NativeTodayComponent {
  readonly store = inject(SecondBrainStore);
  readonly habitPrefs = inject(HabitPrefsService);
  readonly layout = inject(LayoutService);

  readonly todayIso = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;
  readonly isOverdue = isOverdueDate;

  readonly taskTab = signal<HomeTaskTab>('today');

  readonly activeGoals = computed(() => this.store.goals().filter((g) => g.status === 'active'));
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly doneHabitsToday = computed(() => this.activeHabits().filter((h) => this.isHabitDone(h.id, this.todayIso)).length);
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 3));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 2));

  readonly shortTodayLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())
  );

  readonly todayTasksList = computed(() =>
    this.store.tasks().filter((t) => t.due_date === this.todayIso && t.status !== 'done')
  );
  readonly upcomingTasksList = computed(() =>
    this.store
      .tasks()
      .filter((t) => Boolean(t.due_date && t.due_date > this.todayIso && t.status !== 'done'))
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
  );
  readonly overdueTasks = computed(() =>
    this.store
      .tasks()
      .filter((t) => isOverdueDate(t.due_date, t.status))
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
  );

  readonly activeTabTasks = computed(() => {
    const tab = this.taskTab();
    if (tab === 'upcoming') return this.upcomingTasksList();
    if (tab === 'overdue') return this.overdueTasks();
    return this.todayTasksList();
  });

  readonly overdueTaskRatio = computed(() => {
    const all = this.store.tasks().length;
    return all === 0 ? 0 : Math.round((this.overdueTasks().length / all) * 100);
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

  areaName(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : '';
  }

  areaColor(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.color ?? '#c9a86a' : '#c9a86a';
  }

  isHabitDone(habitId: string, date: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === date && l.completed);
  }

  hasTaskReminder(taskId: string): boolean {
    return this.store.reminders().some((r) => r.entity_type === 'task' && r.entity_id === taskId && r.status !== 'done');
  }

  shortTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(d);
  }

  taskSubline(dueTime: string | null, dueDate: string | null, goalTitle?: string, overdue?: boolean): string {
    const parts: string[] = [];
    if (overdue) parts.push('Overdue');
    if (dueDate) parts.push(formatShortDate(dueDate));
    if (dueTime) parts.push(dueTime.slice(0, 5));
    if (goalTitle) parts.push(goalTitle);
    return parts.join(' · ') || 'Personal';
  }

  isReminderOverdue(iso: string): boolean {
    const ms = new Date(iso).getTime();
    return !Number.isNaN(ms) && ms < Date.now();
  }
}
