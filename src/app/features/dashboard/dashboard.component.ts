import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { HabitPrefsService } from '../../core/services/habit-prefs.service';
import { CaptureIntent, LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { IconName } from '../../core/models/navigation.model';
import {
  addDays,
  formatDateTime,
  formatShortDate,
  getLastNDates,
  getNextWeekRange,
  getStartOfWeek,
  isInNextWeek,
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

type HomeTaskTab = 'all' | 'overdue' | 'today' | 'upcoming';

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
              {{ auth.localMode() ? 'Local Device' : 'Synced' }}
            </span>
            <span class="dash-hero__date">{{ formattedDate() }}</span>
          </div>
          <h1 class="dash-hero__title">{{ greeting() }}, {{ auth.displayName() }}</h1>
        </div>

        <div class="hero-stats-strip" aria-label="Workspace overview statistics">
          <button
            type="button"
            class="hero-stat"
            [class.hero-stat--danger]="overdueTasks().length > 0"
            (click)="taskTab.set('overdue')"
          >
            <span class="hero-stat__lbl">Overdue</span>
            <strong class="hero-stat__val tabular-nums" [class.hero-stat__val--red]="overdueTasks().length > 0">{{ overdueTasks().length }}</strong>
            <span class="hero-stat__sub">{{ overdueTasks().length > 0 ? '3h alerts on' : 'All clear' }}</span>
          </button>

          <button type="button" class="hero-stat" (click)="taskTab.set('today')">
            <span class="hero-stat__lbl">Due Today</span>
            <strong class="hero-stat__val hero-stat__val--gold tabular-nums">{{ todayTasksList().length }}</strong>
            <span class="hero-stat__sub tabular-nums">{{ upcomingAndInboxTasks().length }} next wk</span>
          </button>

          <a routerLink="/tasks" class="hero-stat">
            <span class="hero-stat__lbl">Done Today</span>
            <strong class="hero-stat__val tabular-nums">{{ store.tasksDoneTodayCount() }}</strong>
            <span class="hero-stat__sub tabular-nums">{{ allTasksDonePct() }}% total</span>
          </a>

          <a routerLink="/habits" class="hero-stat">
            <span class="hero-stat__lbl">Habits</span>
            <strong class="hero-stat__val hero-stat__val--gold tabular-nums">{{ doneHabitsToday() }}/{{ activeHabits().length }}</strong>
            <span class="hero-stat__sub tabular-nums">{{ store.todayHabitCompletionPct() }}% today</span>
          </a>

          <a routerLink="/goals" class="hero-stat">
            <span class="hero-stat__lbl">Goals</span>
            <strong class="hero-stat__val hero-stat__val--gold tabular-nums">{{ overallGoalPct() }}%</strong>
            <div class="hero-stat__bar"><span [style.width.%]="overallGoalPct()"></span></div>
          </a>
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
            <span>New</span>
          </button>
        </div>
      </section>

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
        <!-- Image 9 Asymmetric 2-Column Command Center -->
        <div class="sb-dash-2col">
          <!-- LEFT MAIN COLUMN: Tasks → Goals → Daily Habits → Weekly Progress -->
          <div class="sb-dash-col">
            <!-- 1. TASKS: TODAY / UPCOMING / OVERDUE -->
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div>
                  <h2>Tasks</h2>
                  <p>Check off today's work, peek ahead, and clear overdue items.</p>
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
                <button type="button" class="home-task-tab" [class.home-task-tab--active]="taskTab() === 'all'" (click)="taskTab.set('all')" title="Overdue + Today + Next week">
                  In View <span class="tabular-nums">{{ openTasksTotal() }}</span>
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
                <button type="button" class="home-task-tab" [class.home-task-tab--active]="taskTab() === 'today'" (click)="taskTab.set('today')">
                  Today <span class="tabular-nums">{{ todayTasksList().length }}</span>
                </button>
                <button type="button" class="home-task-tab" [class.home-task-tab--active]="taskTab() === 'upcoming'" (click)="taskTab.set('upcoming')">
                  Upcoming / Inbox <span class="tabular-nums">{{ upcomingAndInboxTasks().length }}</span>
                </button>
                @if (allOpenTasksCount() > openTasksTotal()) {
                  <a routerLink="/tasks" class="sb-section-link tabular-nums" style="margin:0 0 6px 6px;font-size:0.74rem">
                    +{{ allOpenTasksCount() - openTasksTotal() }} more open ({{ allOpenTasksCount() }} total) →
                  </a>
                }
              </div>

              @if (taskSections().length === 0) {
                <p class="sb-muted">
                  {{ taskTab() === 'overdue' ? 'No overdue tasks — nicely caught up!' : taskTab() === 'upcoming' ? 'No tasks due next week (' + nextWeekRange.label + ').' : taskTab() === 'today' ? 'Clear schedule for today.' : 'No open tasks right now. Tap "Add Task" to capture one.' }}
                </p>
              } @else {
                @for (sec of taskSections(); track sec.id) {
                  <div class="sb-group-bar">
                    <div class="sb-group-bar__left" [class.sb-group-bar__left--overdue]="sec.id === 'overdue'">
                      <span>{{ sec.label }}@if (sec.id === 'upcoming') { · {{ nextWeekRange.label }}}</span>
                      <span class="sb-group-bar__count tabular-nums" [class.sb-group-bar__count--red]="sec.id === 'overdue'">{{ sec.tasks.length }}</span>
                    </div>
                  </div>
                  <div class="dash-list" style="margin-bottom: 10px">
                    @for (t of sec.tasks.slice(0, 8); track t.id) {
                      @let bc = store.getTaskBreadcrumb(t);
                      @let overdue = isOverdue(t.due_date, t.status, t.due_time);
                      <div
                        class="dash-row"
                        [class.sb-prio-high]="t.status !== 'done' && t.priority === 'high'"
                        [class.sb-prio-medium]="t.status !== 'done' && t.priority === 'medium'"
                        [class.sb-prio-low]="t.status !== 'done' && t.priority === 'low'"
                        [class.sb-row-overdue]="overdue"
                      >
                        <button type="button" class="sb-check" [class.sb-check--overdue]="overdue" [class.sb-check--done]="t.status === 'done'" (click)="store.toggleTaskDone(t.id)" aria-label="Toggle task">
                          @if (t.status === 'done') { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                        </button>
                        <div class="dash-row__main">
                          <a [routerLink]="['/tasks']" [queryParams]="{ edit: t.id }" [class.sb-done-text]="t.status === 'done'"><strong>{{ t.title }}</strong></a>
                          @if (bc.goalTitle) {
                            <span class="sb-breadcrumb">{{ bc.goalTitle }} → {{ bc.subGoalTitle }}</span>
                          }
                          @if (checklistFor(t.id); as subs) {
                            @if (subs.length > 0) {
                              <div class="sb-inline-subs">
                                @for (sub of subs.slice(0, 5); track sub.id) {
                                  <div class="sb-inline-sub">
                                    <button
                                      type="button"
                                      class="sb-inline-sub__check"
                                      [class.sb-inline-sub__check--done]="sub.is_completed"
                                      [attr.aria-label]="sub.is_completed ? 'Mark subtask incomplete' : 'Mark subtask complete'"
                                      (click)="store.toggleChecklistItem(sub.id)"
                                    >
                                      @if (sub.is_completed) { <app-icon name="check" [size]="9" [strokeWidth]="3" /> }
                                    </button>
                                    <span class="sb-inline-sub__text" [class.sb-done-text]="sub.is_completed">{{ sub.title }}</span>
                                  </div>
                                }
                                @if (subs.length > 5) {
                                  <a [routerLink]="['/tasks']" [queryParams]="{ edit: t.id }" class="sb-inline-sub__more">+{{ subs.length - 5 }} more</a>
                                }
                              </div>
                            }
                          }
                        </div>
                        <a
                          [routerLink]="['/tasks']"
                          [queryParams]="{ edit: t.id }"
                          class="sb-btn sb-btn--ghost sb-btn--sm"
                          style="height:26px;padding:0 8px;font-size:0.72rem"
                          title="Add or edit subtasks"
                        >
                          <app-icon name="plus" [size]="11" />
                          <span>{{ checklistCount(t.id) ? checklistCount(t.id) : 'Subtask' }}</span>
                        </a>
                        @if (overdue) {
                          <span class="sb-badge sb-badge--danger">Overdue</span>
                        }
                        <span
                          class="sb-badge"
                          [class.sb-badge--high]="t.priority === 'high'"
                          [class.sb-badge--accent]="t.priority === 'medium'"
                          [class.sb-badge--low]="t.priority === 'low'"
                        >
                          {{ t.priority }}
                        </span>
                        @if (checklistCount(t.id); as sc) {
                          <span class="home-mini-badge tabular-nums"><app-icon name="check-square" [size]="12" />{{ sc }}</span>
                        }
                        @if (hasTaskReminder(t.id)) {
                          <span class="home-mini-badge"><app-icon name="bell" [size]="12" /></span>
                        }
                        @if (taskNoteCount(t.id); as nc) {
                          <span class="home-mini-badge tabular-nums"><app-icon name="file-text" [size]="12" />{{ nc }}</span>
                        }
                        <span class="dash-row__time" [class.sb-overdue]="overdue">
                          {{ taskDateLabel(t.due_date, t.due_time) || 'Inbox' }}
                        </span>
                      </div>
                    }
                  </div>
                }
              }
            </section>

            <!-- 2. GOALS (3-col Image 9/3 cards with chunky gold rings + sub-goal mini bars) -->
            <section>
              <div class="sb-section-head">
                <div>
                  <h2>Goals</h2>
                  <p>Goal → Sub-goal → Task with automatic rollup.</p>
                </div>
                <div class="sb-row-actions">
                  <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="layout.openCapture('goal')">
                    <app-icon name="plus" [size]="14" />
                    <span>New Goal</span>
                  </button>
                  <a routerLink="/goals" class="sb-section-link">View all <app-icon name="arrow-right" [size]="14" /></a>
                </div>
              </div>

              @if (activeGoals().length === 0) {
                <div class="sb-card sb-card--padded">
                  <p class="sb-muted">No active goals yet. Create your first goal to anchor sub-goals and tasks.</p>
                  <button type="button" class="sb-dash-add-btn" (click)="layout.openCapture('goal')">
                    <app-icon name="plus" [size]="14" />
                    <span>Create Goal</span>
                  </button>
                </div>
              } @else {
                <div class="sb-goals-3col">
                  @for (g of activeGoals().slice(0, 3); track g.id) {
                    @let gp = store.getGoalProgress(g.id);
                    @let gOverdue = g.due_date ? isOverdue(g.due_date, g.status) : false;
                    @let subs = subGoalsFor(g.id);
                    <a [routerLink]="['/goals', g.id]" class="sb-goal-card-pro">
                      <div class="sb-goal-card-pro__top">
                        <div class="sb-goal-card-pro__info">
                          <span class="sb-goal-card-pro__kicker">
                            <i [style.background]="areaColor(g.area_id)"></i>
                            {{ areaName(g.area_id) || 'Goal' }}
                          </span>
                          <strong class="sb-goal-card-pro__title">{{ g.title }}</strong>
                          <span class="sb-goal-card-pro__sub tabular-nums">
                            {{ gp.subGoalCount }} {{ gp.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }} · {{ gp.completed }}/{{ gp.total }} tasks
                          </span>
                        </div>
                        <div class="sb-ring-col">
                          <app-progress-ring [percent]="gp.pct" [size]="60" [strokeWidth]="5.5" />
                          <span class="sb-ring-caption" [class.sb-ring-caption--late]="gOverdue">{{ gOverdue ? 'Overdue' : 'On track' }}</span>
                        </div>
                      </div>

                      @if (subs.length > 0) {
                        <div class="sb-goal-card-pro__subs">
                          @for (sg of subs.slice(0, 3); track sg.id) {
                            @let sp = store.getSubGoalProgress(sg.id);
                            <div class="sb-sub-mini">
                              <div class="sb-sub-mini__row">
                                <span class="sb-sub-mini__name">{{ sg.title }}</span>
                                <span class="tabular-nums">{{ sp.pct }}%</span>
                              </div>
                              <div class="sb-progress" style="height: 3.5px">
                                <div class="sb-progress__fill" [style.width.%]="sp.pct"></div>
                              </div>
                            </div>
                          }
                        </div>
                      }

                      <div class="sb-sub-mini__foot">
                        <span [class.sb-overdue]="gOverdue">
                          {{ g.due_date ? (gOverdue ? 'Overdue · ' : 'Due ') + formatShort(g.due_date) : 'No due date' }}
                        </span>
                        <span [style.color]="gOverdue ? 'var(--danger-text)' : 'var(--accent-text)'">
                          {{ gOverdue ? 'Needs focus' : 'On track' }}
                        </span>
                      </div>
                    </a>
                  }
                </div>
              }
            </section>

            <!-- 3. WEEKLY PROGRESS BAR CHART -->
            <section class="sb-card sb-card--padded">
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
            </section>
          </div>

          <!-- RIGHT INSIGHTS RAIL: Completion → Reminders → Habits → Recent Notes -->
          <aside class="sb-dash-col">
            <!-- Overall Progress Donut -->
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div>
                  <h2>Completion</h2>
                  <p>Goals &amp; tasks overview.</p>
                </div>
              </div>
              <div class="home-donut-wrap">
                <app-progress-ring
                  [percent]="overallGoalPct()"
                  [overduePercent]="overdueTaskRatio()"
                  [size]="116"
                  [strokeWidth]="10"
                  subLabel="goals"
                />
                <ul class="donut-legend">
                  <li><span class="dot dot--gold"></span><span>Goals</span><strong class="tabular-nums">{{ overallGoalPct() }}%</strong></li>
                  <li><span class="dot dot--champagne"></span><span>Habits</span><strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong></li>
                  <li><span class="dot dot--muted"></span><span>Tasks</span><strong class="tabular-nums">{{ allTasksDonePct() }}%</strong></li>
                  <li><span class="dot" [class.dot--red]="overdueTasks().length > 0" [class.dot--muted]="overdueTasks().length === 0"></span><span>Overdue</span><strong class="tabular-nums">{{ overdueTasks().length }}</strong></li>
                </ul>
              </div>
            </section>

            <!-- Reminders Vertical Timeline Card -->
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div>
                  <h2>Reminders</h2>
                  <p>Upcoming alerts</p>
                </div>
                <a routerLink="/reminders" class="sb-section-link">All <app-icon name="arrow-right" [size]="13" /></a>
              </div>

              @if (upcomingReminders().length === 0) {
                <p class="sb-muted">All caught up. No pending alerts.</p>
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
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:2px;">
                          <strong style="font-size:0.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:6px;">{{ r.title }}</strong>
                          @if (rLate) {
                            <span class="sb-badge sb-badge--danger" style="padding:1px 6px;font-size:0.62rem;">Overdue</span>
                          }
                        </div>
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;">
                          <small class="sb-muted" style="font-size:0.7rem">{{ formatDT(target) }}</small>
                          <div class="sb-row-actions">
                            <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" style="height:24px;padding:0 7px;font-size:0.68rem" (click)="snoozeOneHour(r.id)">+1h</button>
                            <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" style="height:24px;padding:0 8px;font-size:0.68rem" (click)="store.completeReminder(r.id)">Done</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
              <button type="button" class="sb-dash-add-btn" (click)="layout.openCapture('reminder')">
                <app-icon name="plus" [size]="14" />
                <span>Add reminder</span>
              </button>
            </section>

            <!-- Habits Right-Rail Card (matched to reference snippet) -->
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head" style="margin-bottom: 10px">
                <div>
                  <h2>Habits</h2>
                  <p>This week</p>
                </div>
                <a routerLink="/habits" class="sb-section-link">All <app-icon name="arrow-right" [size]="13" /></a>
              </div>

              @if (activeHabits().length === 0) {
                <p class="sb-muted">No habits yet. Start building streaks.</p>
              } @else {
                <div class="sb-habit-rail">
                  @for (h of activeHabits().slice(0, 5); track h.id) {
                    @let pref = habitPrefs.get(h.id);
                    <div class="sb-habit-rail__row">
                      <span class="sb-habit-rail__icon" [style.color]="pref.color">
                        <app-icon [name]="pref.icon" [size]="17" />
                      </span>
                      <div class="sb-habit-rail__mid">
                        <span class="sb-habit-rail__title">{{ h.title }}</span>
                        <div class="sb-habit-rail__days">
                          @for (d of weekDates; track d) {
                            <button
                              type="button"
                              class="sb-habit-rail__dot"
                              [class.sb-habit-rail__dot--done]="isHabitDone(h.id, d)"
                              [class.sb-habit-rail__dot--today]="d === todayIso"
                              [attr.aria-label]="'Toggle ' + h.title + ' on ' + d"
                              (click)="store.toggleHabitLog(h.id, d)"
                            >
                              {{ dayLetter(d) }}
                            </button>
                          }
                        </div>
                      </div>
                      <div class="sb-habit-rail__streak">
                        <strong class="tabular-nums">{{ store.getHabitStreak(h.id) }}</strong>
                        <small>day streak</small>
                      </div>
                    </div>
                  }
                </div>
              }
            </section>

            <!-- Recent Notes Card -->
            <section class="sb-card sb-card--padded">
              <div class="sb-section-head">
                <div>
                  <h2>Recent Notes</h2>
                  <p>Writing &amp; sketches</p>
                </div>
                <a routerLink="/notes" class="sb-section-link">All <app-icon name="arrow-right" [size]="13" /></a>
              </div>

              @if (recentNotes().length === 0) {
                <p class="sb-muted">No notes captured yet.</p>
              } @else {
                <div class="dash-list">
                  @for (n of recentNotes(); track n.id) {
                    <a routerLink="/notes" class="dash-row">
                      <span class="m-icon-tile" style="width: 32px; height: 32px; border-radius: 9px">
                        <app-icon [name]="n.note_type === 'drawing' ? 'pen-tool' : 'file-text'" [size]="14" />
                      </span>
                      <div class="dash-row__main">
                        <strong>{{ n.title }}</strong>
                        <small class="sb-muted">{{ formatShort(n.updated_at.slice(0, 10)) }}{{ n.tags[0] ? ' · #' + n.tags[0] : '' }}</small>
                      </div>
                    </a>
                  }
                </div>
              }
              <div style="display:grid;grid-template-columns:1fr 1fr;grid-gap:8px;gap:8px;">
                <button type="button" class="sb-dash-add-btn" (click)="layout.openCapture('note')">
                  <app-icon name="plus" [size]="13" />
                  <span>New note</span>
                </button>
                <button type="button" class="sb-dash-add-btn" (click)="layout.openCapture('drawing')">
                  <app-icon name="pen-tool" [size]="13" />
                  <span>Draw</span>
                </button>
              </div>
            </section>
          </aside>
        </div>
      }
    </div>
    }
  `,
  styles: [``]
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  readonly store = inject(SecondBrainStore);
  readonly habitPrefs = inject(HabitPrefsService);
  readonly layout = inject(LayoutService);
  private readonly toast = inject(ToastService);

  readonly todayIso = toIsoDate();
  readonly last7 = getLastNDates(7);
  readonly weekDates = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(getStartOfWeek(), i));
  readonly formatDT = formatDateTime;
  readonly formatShort = formatShortDate;
  readonly isOverdue = isOverdueDate;

  readonly taskTab = signal<HomeTaskTab>('all');

  readonly quickActions: QuickAction[] = [
    { id: 'task', label: 'Add Task', icon: 'check-square' },
    { id: 'habit', label: 'Add Habit', icon: 'flame' },
    { id: 'reminder', label: 'Add Reminder', icon: 'bell' },
    { id: 'goal', label: 'Add Goal', icon: 'target' },
    { id: 'note', label: 'Add Note', icon: 'file-text' },
    { id: 'drawing', label: 'Draw Note', icon: 'pen-tool' }
  ];

  readonly activeGoals = computed(() => this.store.goals().filter((g) => g.status === 'active'));
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly doneHabitsToday = computed(() => this.activeHabits().filter((h) => this.isHabitDone(h.id, this.todayIso)).length);
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 4));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 4));

  readonly todayTasksList = computed(() =>
    this.store
      .tasks()
      .filter((t) => t.due_date === this.todayIso && t.status !== 'done' && !isOverdueDate(t.due_date, t.status, t.due_time))
  );
  readonly nextWeekRange = getNextWeekRange();
  readonly upcomingAndInboxTasks = computed(() =>
    this.store
      .tasks()
      .filter((t) => t.status !== 'done' && !isOverdueDate(t.due_date, t.status, t.due_time) && t.due_date !== this.todayIso)
      .sort((a, b) => {
        if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
        if (a.due_date) return -1;
        if (b.due_date) return 1;
        return 0;
      })
  );
  readonly overdueTasks = computed(() =>
    this.store
      .tasks()
      .filter((t) => isOverdueDate(t.due_date, t.status, t.due_time))
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
  );
  readonly openTasksTotal = computed(
    () => this.overdueTasks().length + this.todayTasksList().length + this.upcomingAndInboxTasks().length
  );
  readonly allOpenTasksCount = computed(
    () => this.store.tasks().filter((t) => t.status !== 'done').length
  );

  readonly taskSections = computed(() => {
    const tab = this.taskTab();
    const groups = [
      { id: 'overdue', label: 'Overdue', tasks: this.overdueTasks() },
      { id: 'today', label: 'Today', tasks: this.todayTasksList() },
      { id: 'upcoming', label: 'Upcoming / Inbox', tasks: this.upcomingAndInboxTasks() }
    ];
    if (tab !== 'all') {
      return groups.filter((g) => g.id === tab && g.tasks.length > 0);
    }
    return groups.filter((g) => g.tasks.length > 0);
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

  subGoalsFor(goalId: string) {
    return this.store.subGoals().filter((sg) => sg.goal_id === goalId).sort((a, b) => a.sort_order - b.sort_order);
  }

  areaName(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : '';
  }

  areaColor(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.color ?? '#c9a86a' : '#c9a86a';
  }

  isHabitDone(habitId: string, date: string): boolean {
    return this.store.habitLogs().some((l) => l.habit_id === habitId && l.log_date === date && l.completed);
  }

  dayLetter(iso: string): string {
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(new Date(`${iso}T00:00:00`)).slice(0, 1);
  }

  checklistFor(taskId: string) {
    return this.store.checklistItems().filter((c) => c.task_id === taskId).sort((a, b) => a.sort_order - b.sort_order);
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

  taskDateLabel(dueDate: string | null, dueTime: string | null): string {
    const parts: string[] = [];
    if (dueDate) parts.push(formatShortDate(dueDate));
    if (dueTime) parts.push(dueTime.slice(0, 5));
    return parts.join(' · ');
  }

  shortTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(d);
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
