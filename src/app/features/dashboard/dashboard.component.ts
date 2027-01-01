import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { IconName } from '../../core/models/navigation.model';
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
import { NativeTodayComponent } from './native-today.component';

interface QuickAction {
  id: string;
  label: string;
  icon: IconName;
  route: string;
}

interface WeekBar {
  iso: string;
  label: string;
  completed: number;
  overdue: number;
  heightPct: number;
  isToday: boolean;
}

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

      <div class="quick-row">
        @for (a of quickActions; track a.id) {
          <button type="button" class="quick-chip" (click)="goTo(a.route)">
            <app-icon [name]="a.icon" [size]="13" />
            <span>{{ a.label }}</span>
          </button>
        }
      </div>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader variant="stats" [count]="4" />
        <app-skeleton-loader variant="list" [count]="4" />
      } @else {
        <section class="focus-card sb-card">
          <div class="sb-section-head">
            <div>
              <h2>Daily Focus</h2>
              <p>Lock in four high-leverage outcomes for today.</p>
            </div>
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="saveFocus()">Save Focus</button>
          </div>
          <div class="focus-grid">
            <div class="focus-item">
              <button type="button" class="sb-check" [class.sb-check--done]="topTaskDone()" (click)="topTaskDone.set(!topTaskDone())" aria-label="Toggle top task">
                @if (topTaskDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
              </button>
              <div class="focus-item__field">
                <span>Top Task</span>
                <input class="sb-input" [class.sb-done-text]="topTaskDone()" placeholder="Finish JWT filter review" [value]="focusTopTask()" (input)="focusTopTask.set(val($event))" />
              </div>
            </div>
            <div class="focus-item">
              <button type="button" class="sb-check" [class.sb-check--done]="jobActionDone()" (click)="jobActionDone.set(!jobActionDone())" aria-label="Toggle job action">
                @if (jobActionDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
              </button>
              <div class="focus-item__field">
                <span>Job Search</span>
                <input class="sb-input" [class.sb-done-text]="jobActionDone()" placeholder="Apply to 3 roles" [value]="focusJobAction()" (input)="focusJobAction.set(val($event))" />
              </div>
            </div>
            <div class="focus-item">
              <button type="button" class="sb-check" [class.sb-check--done]="deepWorkDone()" (click)="deepWorkDone.set(!deepWorkDone())" aria-label="Toggle deep work">
                @if (deepWorkDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
              </button>
              <div class="focus-item__field">
                <span>Deep Work</span>
                <input class="sb-input" [class.sb-done-text]="deepWorkDone()" placeholder="90m System Design" [value]="focusDeepWork()" (input)="focusDeepWork.set(val($event))" />
              </div>
            </div>
            <div class="focus-item">
              <button type="button" class="sb-check" [class.sb-check--done]="habitNoteDone()" (click)="habitNoteDone.set(!habitNoteDone())" aria-label="Toggle habits and journal">
                @if (habitNoteDone()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
              </button>
              <div class="focus-item__field">
                <span>Habits &amp; Journal</span>
                <input class="sb-input" [class.sb-done-text]="habitNoteDone()" placeholder="Workout + 3-line log" [value]="focusHabitNote()" (input)="focusHabitNote.set(val($event))" />
              </div>
            </div>
          </div>
        </section>

        <section class="stats-grid" aria-label="Dashboard metrics">
          <a routerLink="/tasks" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top">
              <span class="stat-icon"><app-icon name="check-square" [size]="16" /></span>
              @if (overdueTasksCount() > 0) {
                <span class="sb-badge sb-badge--danger tabular-nums">{{ overdueTasksCount() }} overdue</span>
              }
            </div>
            <strong class="tabular-nums">{{ store.tasksDoneTodayCount() }}</strong>
            <span class="stat-card__label">Tasks Done Today</span>
            <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="todayTaskPct()"></div></div>
            <small>{{ store.todayTasks().length }} pending today</small>
          </a>

          <a routerLink="/habits" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top">
              <span class="stat-icon"><app-icon name="flame" [size]="16" /></span>
              <span class="stat-card__pct sb-streak-flame tabular-nums">{{ bestStreak() }}d best</span>
            </div>
            <strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong>
            <span class="stat-card__label">Habit Completion</span>
            <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="store.todayHabitCompletionPct()"></div></div>
            <small>{{ activeHabits().length }} active {{ activeHabits().length === 1 ? 'habit' : 'habits' }}</small>
          </a>

          <a routerLink="/goals" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top">
              <span class="stat-icon"><app-icon name="target" [size]="16" /></span>
              <span class="sb-muted tabular-nums">{{ overallGoalPct() }}% avg</span>
            </div>
            <strong class="tabular-nums">{{ activeGoals().length }}</strong>
            <span class="stat-card__label">Active {{ activeGoals().length === 1 ? 'Goal' : 'Goals' }}</span>
            <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="overallGoalPct()"></div></div>
            <small>{{ store.subGoals().length }} {{ store.subGoals().length === 1 ? 'sub-goal' : 'sub-goals' }} tracked</small>
          </a>

          <a routerLink="/jobs" class="stat-card sb-card sb-card--interactive">
            <div class="stat-card__top">
              <span class="stat-icon"><app-icon name="briefcase" [size]="16" /></span>
              <span class="sb-badge sb-badge--accent tabular-nums">{{ interviewCount() }} intv</span>
            </div>
            <strong class="tabular-nums">{{ store.applicationsThisWeekCount() }}</strong>
            <span class="stat-card__label">Apps This Week</span>
            <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="appsBarPct()"></div></div>
            <small>{{ store.jobApplications().length }} total tracked</small>
          </a>
        </section>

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

          <div class="sb-card sb-card--padded donut-card">
            <div class="sb-section-head">
              <div>
                <h2>Progress Overview</h2>
                <p>Overall goal completion &amp; overdue ratio.</p>
              </div>
            </div>
            <div class="donut-body">
              <app-progress-ring
                [percent]="overallGoalPct()"
                [overduePercent]="overdueTaskRatio()"
                [size]="132"
                [strokeWidth]="10"
                subLabel="goals"
              />
              <ul class="donut-legend">
                <li><span class="dot dot--gold"></span><span>Goals</span><strong class="tabular-nums">{{ overallGoalPct() }}%</strong></li>
                <li><span class="dot dot--champagne"></span><span>Habits</span><strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong></li>
                <li><span class="dot dot--muted"></span><span>Tasks done</span><strong class="tabular-nums">{{ allTasksDonePct() }}%</strong></li>
                <li><span class="dot dot--red"></span><span>Overdue</span><strong class="tabular-nums">{{ overdueTasksCount() }}</strong></li>
              </ul>
            </div>
          </div>
        </section>

        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div>
              <h2>Active Goals</h2>
              <p>Hierarchy: Goal → Sub-goal → Task with automatic rollup.</p>
            </div>
            <a routerLink="/goals" class="sb-section-link">All Goals <app-icon name="arrow-right" [size]="14" /></a>
          </div>
          @if (activeGoals().length === 0) {
            <p class="sb-muted">No active goals yet. Create your first goal to anchor sub-goals and tasks.</p>
          } @else {
            <div class="goals-row">
              @for (g of activeGoals().slice(0, 3); track g.id) {
                @let gp = store.getGoalProgress(g.id);
                <a [routerLink]="['/goals', g.id]" class="goal-card sb-card--interactive">
                  <div class="goal-card__head">
                    <app-progress-ring [percent]="gp.pct" [size]="50" [strokeWidth]="4.5" />
                    <div class="goal-card__meta">
                      <strong>{{ g.title }}</strong>
                      <small class="tabular-nums">{{ gp.subGoalCount }} {{ gp.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }} · {{ gp.completed }}/{{ gp.total }} {{ gp.total === 1 ? 'task' : 'tasks' }}</small>
                    </div>
                  </div>
                  <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="gp.pct"></div></div>
                  <div class="goal-card__foot">
                    <div class="goal-card__subs">
                      @for (sg of subGoalsFor(g.id).slice(0, 2); track sg.id) {
                        <span class="sb-badge sb-badge--neutral">{{ sg.title }}</span>
                      }
                    </div>
                    @if (g.due_date) {
                      <span class="sb-badge" [class.sb-badge--danger]="isOverdue(g.due_date, g.status)" [class.sb-badge--bright-gold]="isDueSoon(g.due_date, g.status)" [class.sb-badge--neutral]="!isOverdue(g.due_date, g.status) && !isDueSoon(g.due_date, g.status)">
                        {{ formatShort(g.due_date) }}
                      </span>
                    }
                  </div>
                </a>
              }
            </div>
          }
        </section>

        <div class="lower-grid">
          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div><h2>Today's Tasks</h2><p>Tap to complete and roll up goal progress.</p></div>
              <a routerLink="/tasks" class="sb-section-link">Tasks <app-icon name="arrow-right" [size]="14" /></a>
            </div>
            @if (todayDisplayTasks().length === 0) {
              <p class="sb-muted">Clear schedule for today.</p>
            } @else {
              <div class="dash-list">
                @for (t of todayDisplayTasks(); track t.id) {
                  @let bc = store.getTaskBreadcrumb(t);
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
                    <span class="dash-row__time" [class.sb-overdue]="isOverdue(t.due_date, t.status)">
                      {{ t.due_time || formatShort(t.due_date) }}
                    </span>
                  </div>
                }
              </div>
            }
          </section>

          <div class="side-stack">
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div><h2>Habits Today</h2><p>Daily pills &amp; active streaks.</p></div>
                <a routerLink="/habits" class="sb-section-link">Habits <app-icon name="arrow-right" [size]="14" /></a>
              </div>
              @if (activeHabits().length === 0) {
                <p class="sb-muted">No habits yet.</p>
              } @else {
                <div class="habit-pills">
                  @for (h of activeHabits().slice(0, 6); track h.id) {
                    @let done = isHabitDoneToday(h.id);
                    <button type="button" class="habit-pill" [class.habit-pill--done]="done" (click)="store.toggleHabitLog(h.id, todayIso)">
                      <span class="habit-pill__check">@if (done) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }</span>
                      <span class="habit-pill__name">{{ h.title }}</span>
                      <span class="habit-pill__streak tabular-nums"><app-icon name="flame" [size]="12" class="sb-streak-flame" />{{ store.getHabitStreak(h.id) }}</span>
                    </button>
                  }
                </div>
              }
            </section>

            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div><h2>Upcoming Reminders</h2><p>Snooze or complete inline.</p></div>
                <a routerLink="/reminders" class="sb-section-link">All <app-icon name="arrow-right" [size]="14" /></a>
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
          </div>
        </div>

        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div><h2>Recent Notes &amp; Sketches</h2><p>Drawing thumbnails and recent thoughts.</p></div>
            <a routerLink="/notes" class="sb-section-link">Notes <app-icon name="arrow-right" [size]="14" /></a>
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
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly todayIso = toIsoDate();
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;
  readonly isOverdue = isOverdueDate;

  readonly quickActions: QuickAction[] = [
    { id: 'task', label: 'New Task', icon: 'check-square', route: '/tasks' },
    { id: 'goal', label: 'New Goal', icon: 'target', route: '/goals' },
    { id: 'reminder', label: 'New Reminder', icon: 'bell', route: '/reminders' },
    { id: 'note', label: 'New Note', icon: 'file-text', route: '/notes' },
    { id: 'drawing', label: 'New Drawing', icon: 'pen-tool', route: '/notes' }
  ];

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
  readonly interviewCount = computed(() => this.store.jobApplications().filter((j) => j.status === 'interview').length);
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 4));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 4));

  readonly overdueTasksCount = computed(() =>
    this.store.tasks().filter((t) => isOverdueDate(t.due_date, t.status)).length
  );

  readonly todayTaskPct = computed(() => {
    const done = this.store.tasksDoneTodayCount();
    const total = done + this.store.todayTasks().length;
    return total === 0 ? 0 : Math.round((done / total) * 100);
  });

  readonly allTasksDonePct = computed(() => {
    const all = this.store.tasks();
    if (all.length === 0) return 0;
    return Math.round((all.filter((t) => t.status === 'done').length / all.length) * 100);
  });

  readonly overdueTaskRatio = computed(() => {
    const all = this.store.tasks().length;
    return all === 0 ? 0 : Math.round((this.overdueTasksCount() / all) * 100);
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

  readonly appsBarPct = computed(() => Math.min(100, this.store.applicationsThisWeekCount() * 14));

  readonly todayDisplayTasks = computed(() => {
    const today = this.todayIso;
    return this.store
      .tasks()
      .filter((t) => t.due_date === today || isOverdueDate(t.due_date, t.status))
      .slice(0, 7);
  });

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

  subGoalsFor(goalId: string) {
    return this.store.subGoals().filter((sg) => sg.goal_id === goalId);
  }

  isHabitDoneToday(habitId: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === this.todayIso && l.completed);
  }

  isDueSoon(dueDate: string | null, status: string): boolean {
    if (!dueDate || status === 'completed' || isOverdueDate(dueDate, status)) return false;
    return dueDate <= addDays(this.todayIso, 3);
  }

  isReminderOverdue(iso: string): boolean {
    const ms = new Date(iso).getTime();
    return !Number.isNaN(ms) && ms < Date.now();
  }

  goTo(route: string): void {
    void this.router.navigateByUrl(route);
  }

  async snoozeOneHour(id: string): Promise<void> {
    await this.store.snoozeReminder(id, '1h');
    this.toast.info('Snoozed +1 hour');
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
    this.toast.success('Daily Focus saved', 'Your priorities are locked in.');
  }
}
