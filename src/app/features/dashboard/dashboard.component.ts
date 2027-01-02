import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { CaptureIntent, LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { IconName } from '../../core/models/navigation.model';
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
import { NativeTodayComponent } from './native-today.component';

interface QuickAction {
  id: CaptureIntent;
  label: string;
  icon: IconName;
}

interface WeekBar {
  iso: string;
  label: string;
  completed: number;
  overdue: number;
  heightPct: number;
  isToday: boolean;
}

type HomeTaskTab = 'today' | 'upcoming' | 'overdue';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, AppIconComponent, ProgressRingComponent, SkeletonLoaderComponent, NativeTodayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.isNativeApp()) {
      <app-native-today />
    } @else {
    <div class="dash">
      <section class="dash-hero">
        <div>
          <div class="dash-hero__meta">
            <span class="sb-badge sb-badge--accent">
              <span class="sync-dot" [class.sync-dot--on]="!auth.localMode() && auth.isConfigured()"></span>
              {{ auth.localMode() ? 'Local Device' : 'Supabase Synced' }}
            </span>
            <span class="dash-hero__date">{{ formattedDate() }}</span>
          </div>
          <h1 class="dash-hero__title">{{ greeting() }}, {{ auth.displayName() }}</h1>
        </div>
        <div class="sb-row-actions">
          @if (!store.hasAnyData()) {
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="store.loadSampleData()">
              <app-icon name="database" [size]="15" />
              <span>Load Sample Data</span>
            </button>
          }
          <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="layout.toggleQuickCapture()">
            <app-icon name="plus" [size]="15" />
            <span>Quick Capture</span>
          </button>
        </div>
      </section>

      <!-- Direct-popup quick actions -->
      <div class="quick-row">
        @for (a of quickActions; track a.id) {
          <button type="button" class="quick-chip" (click)="layout.openCapture(a.id)">
            <app-icon [name]="a.icon" [size]="13" />
            <span>{{ a.label }}</span>
          </button>
        }
      </div>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader variant="stats" [count]="4" />
        <app-skeleton-loader variant="list" [count]="4" />
      } @else {
        <!-- 1. DAILY HABITS (replaces Daily Focus) -->
        <section class="sb-card sb-card--padded habits-hero">
          <div class="sb-section-head">
            <div>
              <h2>Daily Habits</h2>
              <p class="tabular-nums">{{ store.todayHabitCompletionPct() }}% completed today · {{ bestStreak() }}d best streak</p>
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('habit')">
                <app-icon name="plus" [size]="14" />
                <span>Add Habit</span>
              </button>
              <a routerLink="/habits" class="sb-section-link">All <app-icon name="arrow-right" [size]="14" /></a>
            </div>
          </div>

          @if (activeHabits().length === 0) {
            <p class="sb-muted">No habits yet. Tap "Add Habit" to start tracking daily streaks.</p>
          } @else {
            <div>
              @for (h of activeHabits().slice(0, 6); track h.id) {
                @let done = isHabitDone(h.id, todayIso);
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
                      <app-icon name="flame" [size]="12" class="sb-streak-flame" />
                      {{ store.getHabitStreak(h.id) }}d streak · {{ store.getHabitCompletionRate(h.id, 7) }}% (7d)
                    </span>
                  </div>
                  <div class="mini-7" aria-label="Last 7 days">
                    @for (d of last7; track d) {
                      <span
                        class="mini-7__dot"
                        [class.mini-7__dot--done]="isHabitDone(h.id, d)"
                        [class.mini-7__dot--today]="d === todayIso"
                        [title]="d"
                      ></span>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <!-- 2. GOALS (BRIEF) + DONUT CHART -->
        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div>
              <h2>Goals Overview</h2>
              <p>Overall completion rollup across sub-goals and tasks.</p>
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('goal')">
                <app-icon name="plus" [size]="14" />
                <span>Add Goal</span>
              </button>
              <a routerLink="/goals" class="sb-section-link">All Goals <app-icon name="arrow-right" [size]="14" /></a>
            </div>
          </div>

          <div class="home-goals-grid">
            <div class="home-donut-wrap">
              <app-progress-ring
                [percent]="overallGoalPct()"
                [overduePercent]="overdueTaskRatio()"
                [size]="136"
                [strokeWidth]="11"
                subLabel="goals avg"
              />
              <ul class="donut-legend">
                <li><span class="dot dot--gold"></span><span>Goals avg</span><strong class="tabular-nums">{{ overallGoalPct() }}%</strong></li>
                <li><span class="dot dot--champagne"></span><span>Habits</span><strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong></li>
                <li><span class="dot dot--muted"></span><span>Tasks done</span><strong class="tabular-nums">{{ allTasksDonePct() }}%</strong></li>
                <li><span class="dot dot--red"></span><span>Overdue</span><strong class="tabular-nums">{{ overdueTasks().length }}</strong></li>
              </ul>
            </div>

            <div class="home-goals-brief">
              @if (activeGoals().length === 0) {
                <p class="sb-muted">No active goals yet. Create your first goal to anchor sub-goals and tasks.</p>
              } @else {
                @for (g of activeGoals().slice(0, 4); track g.id) {
                  @let gp = store.getGoalProgress(g.id);
                  <a [routerLink]="['/goals', g.id]" class="home-goal-item">
                    <div class="home-goal-item__top">
                      <strong>{{ g.title }}</strong>
                      <span class="sb-badge sb-badge--accent tabular-nums">{{ gp.pct }}%</span>
                    </div>
                    <div class="sb-progress">
                      <div class="sb-progress__fill" [style.width.%]="gp.pct"></div>
                    </div>
                    <div class="home-goal-item__meta tabular-nums">
                      <span>{{ gp.subGoalCount }} {{ gp.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }} · {{ gp.completed }}/{{ gp.total }} {{ gp.total === 1 ? 'task' : 'tasks' }}</span>
                      @if (g.due_date) {
                        <span [class.sb-overdue]="isOverdue(g.due_date, g.status)">Due {{ formatShort(g.due_date) }}</span>
                      }
                    </div>
                  </a>
                }
              }
            </div>
          </div>
        </section>

        <!-- 3. TASKS: TODAY / UPCOMING / OVERDUE -->
        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div>
              <h2>Tasks</h2>
              <p>Focus on today, preview upcoming deadlines, and clear overdue items.</p>
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="layout.openCapture('task')">
                <app-icon name="plus" [size]="14" />
                <span>Add Task</span>
              </button>
              <a routerLink="/tasks" class="sb-section-link">All <app-icon name="arrow-right" [size]="14" /></a>
            </div>
          </div>

          <div class="home-task-tabs" role="tablist" aria-label="Task timeline filter">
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

          @if (activeTabTasks().length === 0) {
            <p class="sb-muted">
              {{ taskTab() === 'overdue' ? 'No overdue tasks — nicely caught up!' : taskTab() === 'upcoming' ? 'No upcoming tasks scheduled yet.' : 'Clear schedule for today.' }}
            </p>
          } @else {
            <div class="dash-list">
              @for (t of activeTabTasks().slice(0, 8); track t.id) {
                @let bc = store.getTaskBreadcrumb(t);
                @let overdue = isOverdue(t.due_date, t.status);
                @let subCount = checklistCount(t.id);
                @let hasRem = hasTaskReminder(t.id);
                @let noteCount = taskNoteCount(t.id);
                <div class="dash-row">
                  <button type="button" class="sb-check" [class.sb-check--done]="t.status === 'done'" (click)="store.toggleTaskDone(t.id)" aria-label="Toggle task">
                    @if (t.status === 'done') { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>
                  <span class="sb-priority-dot" [class]="'sb-priority-dot sb-priority-dot--' + t.priority"></span>
                  <div class="dash-row__main">
                    @if (bc.goalTitle) {
                      <span class="sb-breadcrumb">{{ bc.goalTitle }} → {{ bc.subGoalTitle }}</span>
                    }
                    <strong [class.sb-done-text]="t.status === 'done'">{{ t.title }}</strong>
                  </div>
                  @if (subCount > 0) {
                    <span class="home-mini-badge tabular-nums"><app-icon name="check-square" [size]="12" />{{ subCount }}</span>
                  }
                  @if (hasRem) {
                    <span class="home-mini-badge"><app-icon name="bell" [size]="12" /></span>
                  }
                  @if (noteCount > 0) {
                    <span class="home-mini-badge tabular-nums"><app-icon name="file-text" [size]="12" />{{ noteCount }}</span>
                  }
                  <span class="dash-row__time" [class.sb-overdue]="overdue">
                    {{ t.due_time ? t.due_time.slice(0, 5) : formatShort(t.due_date) }}
                  </span>
                </div>
              }
            </div>
          }
        </section>

        <!-- 4. WEEKLY PROGRESS + REMINDERS & OTHERS -->
        <section class="analytics-grid">
          <div class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div>
                <h2>Weekly Progress</h2>
                <p>Tasks completed Mon–Sun. Overdue days marked in red.</p>
              </div>
              <span class="sb-badge sb-badge--accent tabular-nums">{{ weeklyCompletedTotal() }} done</span>
            </div>
            <div class="bar-chart" role="img" aria-label="Weekly task completion bar chart">
              @for (b of weekBars(); track b.iso) {
                <div class="bar-col">
                  <span class="bar-col__val tabular-nums">{{ b.completed || '' }}</span>
                  <div class="bar-col__track">
                    <div
                      class="bar-col__fill"
                      [class.bar-col__fill--today]="b.isToday"
                      [class.bar-col__fill--overdue]="b.overdue > 0 && !b.isToday"
                      [style.height.%]="b.heightPct"
                    ></div>
                  </div>
                  <span class="bar-col__lbl" [class.bar-col__lbl--today]="b.isToday">{{ b.label }}</span>
                </div>
              }
            </div>
          </div>

          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div>
                <h2>Upcoming Reminders</h2>
                <p>Snooze or complete inline.</p>
              </div>
              <div class="sb-row-actions">
                <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('reminder')">
                  <app-icon name="plus" [size]="13" />
                  <span>Add</span>
                </button>
                <a routerLink="/reminders" class="sb-section-link">All</a>
              </div>
            </div>
            @if (upcomingReminders().length === 0) {
              <p class="sb-muted">No pending reminders.</p>
            } @else {
              <div class="dash-list">
                @for (r of upcomingReminders(); track r.id) {
                  @let target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
                  <div class="dash-row">
                    <div class="dash-row__main">
                      <strong>{{ r.title }}</strong>
                      <small class="rem-time" [class.sb-overdue]="isReminderOverdue(target)">{{ formatDT(target) }}</small>
                    </div>
                    <div class="sb-row-actions">
                      <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="snoozeOneHour(r.id)" title="Snooze 1 hour">+1h</button>
                      <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="store.completeReminder(r.id)" aria-label="Complete reminder"><app-icon name="check" [size]="15" /></button>
                    </div>
                  </div>
                }
              </div>
            }
          </section>
        </section>

        <!-- Recent Notes + Compact Metrics -->
        <section class="stats-grid" aria-label="Workspace snapshot">
          <a routerLink="/tasks" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top"><span class="stat-icon"><app-icon name="check-square" [size]="16" /></span></div>
            <strong class="tabular-nums">{{ store.tasksDoneTodayCount() }}</strong>
            <span class="stat-card__label">Tasks Done Today</span>
          </a>
          <a routerLink="/habits" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top"><span class="stat-icon"><app-icon name="flame" [size]="16" /></span></div>
            <strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong>
            <span class="stat-card__label">Habits Today</span>
          </a>
          <a routerLink="/goals" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top"><span class="stat-icon"><app-icon name="target" [size]="16" /></span></div>
            <strong class="tabular-nums">{{ activeGoals().length }}</strong>
            <span class="stat-card__label">Active {{ activeGoals().length === 1 ? 'Goal' : 'Goals' }}</span>
          </a>
          <a routerLink="/jobs" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top"><span class="stat-icon"><app-icon name="briefcase" [size]="16" /></span></div>
            <strong class="tabular-nums">{{ store.applicationsThisWeekCount() }}</strong>
            <span class="stat-card__label">Apps This Week</span>
          </a>
        </section>

        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div>
              <h2>Recent Notes &amp; Sketches</h2>
              <p>Drawing thumbnails and recent thoughts.</p>
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('drawing')">
                <app-icon name="pen-tool" [size]="13" />
                <span>Draw</span>
              </button>
              <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('note')">
                <app-icon name="plus" [size]="13" />
                <span>Note</span>
              </button>
              <a routerLink="/notes" class="sb-section-link">All <app-icon name="arrow-right" [size]="14" /></a>
            </div>
          </div>
          @if (recentNotes().length === 0) {
            <p class="sb-muted">No notes captured yet.</p>
          } @else {
            <div class="notes-row">
              @for (n of recentNotes(); track n.id) {
                <a routerLink="/notes" class="note-card sb-card--interactive">
                  @if (n.drawing_thumbnail) {
                    <img [src]="n.drawing_thumbnail" [alt]="n.title" />
                  } @else {
                    <div class="note-card__preview">{{ n.content || 'Empty note' }}</div>
                  }
                  <div class="note-card__body">
                    <strong>{{ n.title }}</strong>
                    <div class="note-card__tags">
                      @for (tag of n.tags.slice(0, 2); track tag) {
                        <span class="sb-badge sb-badge--accent">{{ tag }}</span>
                      }
                      <span class="sb-muted">{{ formatShort(n.updated_at.slice(0, 10)) }}</span>
                    </div>
                  </div>
                </a>
              }
            </div>
          }
        </section>
      }
    </div>
    }
  `,
  styles: [``]
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  private readonly toast = inject(ToastService);

  readonly todayIso = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;
  readonly isOverdue = isOverdueDate;

  readonly taskTab = signal<HomeTaskTab>('today');

  readonly quickActions: QuickAction[] = [
    { id: 'task', label: 'Add Task', icon: 'check-square' },
    { id: 'reminder', label: 'Add Reminder', icon: 'bell' },
    { id: 'note', label: 'Add Note', icon: 'file-text' },
    { id: 'drawing', label: 'Draw Note', icon: 'pen-tool' },
    { id: 'habit', label: 'Add Habit', icon: 'flame' },
    { id: 'goal', label: 'Add Goal', icon: 'target' }
  ];

  readonly activeGoals = computed(() => this.store.goals().filter((g) => g.status === 'active'));
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 4));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 4));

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

  readonly allTasksDonePct = computed(() => {
    const all = this.store.tasks();
    if (all.length === 0) return 0;
    return Math.round((all.filter((t) => t.status === 'done').length / all.length) * 100);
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

  readonly weekBars = computed<WeekBar[]>(() => {
    const start = getStartOfWeek();
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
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
      heightPct: d.completed > 0 ? Math.max(14, Math.round((d.completed / maxVal) * 100)) : d.overdue > 0 ? 18 : 4
    }));
  });

  readonly weeklyCompletedTotal = computed(() => this.weekBars().reduce((s, b) => s + b.completed, 0));

  readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });

  readonly formattedDate = computed(() =>
    new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date())
  );

  isHabitDone(habitId: string, date: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === date && l.completed);
  }

  checklistCount(taskId: string): number {
    return this.store.checklistItems().filter((c) => c.task_id === taskId).length;
  }

  hasTaskReminder(taskId: string): boolean {
    return this.store.reminders().some((r) => r.entity_type === 'task' && r.entity_id === taskId && r.status !== 'done');
  }

  taskNoteCount(taskId: string): number {
    return this.store.notes().filter((n) => n.task_id === taskId).length;
  }

  isReminderOverdue(iso: string): boolean {
    const ms = new Date(iso).getTime();
    return !Number.isNaN(ms) && ms < Date.now();
  }

  async snoozeOneHour(id: string): Promise<void> {
    await this.store.snoozeReminder(id, '1h');
    this.toast.info('Snoozed +1 hour');
  }
}
