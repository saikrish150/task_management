import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { IconName } from '../../core/models/navigation.model';
import { formatDateTime } from '../../core/utils/date.util';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';

interface QuickAction {
  id: string;
  label: string;
  icon: IconName;
  route: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, AppIconComponent, SkeletonLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dashboard">
      <section class="hero sb-card sb-card--padded">
        <div class="hero__top">
          <div>
            <div class="hero__meta">
              <span class="sb-badge sb-badge--accent">
                {{ auth.localMode() ? 'Local Device Mode' : 'Supabase Synced' }}
              </span>
              <span class="hero__date">{{ formattedDate() }}</span>
            </div>
            <h1 class="hero__title">{{ greeting() }}, {{ auth.displayName() }}</h1>
            <p class="hero__subtitle">Your full-stack developer command center for goals, execution, notes, and job hunting.</p>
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
        </div>

        <div class="quick-bar">
          @for (action of quickActions; track action.id) {
            <button type="button" class="quick-chip" (click)="goTo(action.route)">
              <app-icon [name]="action.icon" [size]="14" />
              <span>{{ action.label }}</span>
            </button>
          }
        </div>
      </section>

      @if (store.loading() && !store.loaded()) {
        <app-skeleton-loader variant="stats" [count]="4" />
        <app-skeleton-loader variant="list" [count]="4" />
      } @else {
        <section class="stats-grid" aria-label="Dashboard metrics">
          <a routerLink="/tasks" class="stat-card sb-card sb-card--padded sb-card--interactive">
            <div class="stat-card__head"><span>Tasks Done Today</span><app-icon name="check-square" [size]="16" /></div>
            <strong class="tabular-nums">{{ store.tasksDoneTodayCount() }}</strong>
            <small>{{ store.todayTasks().length }} pending for today</small>
          </a>
          <a routerLink="/habits" class="stat-card sb-card sb-card--padded sb-card--interactive">
            <div class="stat-card__head"><span>Habit Completion</span><app-icon name="flame" [size]="16" /></div>
            <strong class="tabular-nums">{{ store.todayHabitCompletionPct() }}%</strong>
            <small>{{ activeHabits().length }} active {{ activeHabits().length === 1 ? 'habit' : 'habits' }}</small>
          </a>
          <a routerLink="/projects" class="stat-card sb-card sb-card--padded sb-card--interactive">
            <div class="stat-card__head"><span>Active Projects</span><app-icon name="folder-kanban" [size]="16" /></div>
            <strong class="tabular-nums">{{ store.activeProjectsCount() }}</strong>
            <small>{{ store.projects().length }} total tracked</small>
          </a>
          <a routerLink="/jobs" class="stat-card sb-card sb-card--padded sb-card--interactive">
            <div class="stat-card__head"><span>Applications This Week</span><app-icon name="briefcase" [size]="16" /></div>
            <strong class="tabular-nums">{{ store.applicationsThisWeekCount() }}</strong>
            <small>{{ interviewCount() }} in interview stage</small>
          </a>
        </section>

        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div>
              <h2>Daily Focus</h2>
              <p>Lock in today's top outcomes for deep work and job hunting.</p>
            </div>
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="saveFocus()">Save Focus</button>
          </div>
          <div class="focus-grid">
            <label class="focus-slot">
              <span>Top Task</span>
              <input class="sb-input" placeholder="e.g. Finish JWT filter review" [value]="focusTopTask()" (input)="focusTopTask.set(val($event))" />
            </label>
            <label class="focus-slot">
              <span>Job-Search Action</span>
              <input class="sb-input" placeholder="e.g. Apply to 3 roles" [value]="focusJobAction()" (input)="focusJobAction.set(val($event))" />
            </label>
            <label class="focus-slot">
              <span>Deep-Work Block</span>
              <input class="sb-input" placeholder="e.g. 90m System Design" [value]="focusDeepWork()" (input)="focusDeepWork.set(val($event))" />
            </label>
            <label class="focus-slot">
              <span>Habits &amp; Journal</span>
              <input class="sb-input" placeholder="e.g. Workout + 3-line journal" [value]="focusHabitNote()" (input)="focusHabitNote.set(val($event))" />
            </label>
          </div>
        </section>

        <div class="dash-cols">
          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div><h2>Today's Tasks</h2><p>Inline completion auto-updates sub-goals &amp; goals.</p></div>
              <a routerLink="/tasks" class="sb-section-link">All Tasks <app-icon name="arrow-right" [size]="14" /></a>
            </div>
            @if (store.todayTasks().length === 0) {
              <p class="sb-muted">Clear schedule for today! Add tasks or load sample data above.</p>
            } @else {
              <div class="dash-list">
                @for (t of store.todayTasks().slice(0, 6); track t.id) {
                  @let bc = store.getTaskBreadcrumb(t);
                  <div class="dash-row">
                    <button type="button" class="sb-check" (click)="store.toggleTaskDone(t.id)" aria-label="Complete task"></button>
                    <div class="dash-row__main">
                      @if (bc.goalTitle) {
                        <span class="sb-breadcrumb">{{ bc.goalTitle }} → {{ bc.subGoalTitle }}</span>
                      }
                      <strong>{{ t.title }}</strong>
                    </div>
                    <span class="sb-badge" [class.sb-badge--danger]="t.priority === 'high'" [class.sb-badge--neutral]="t.priority !== 'high'">{{ t.priority }}</span>
                  </div>
                }
              </div>
            }
          </section>

          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div><h2>Active Goals</h2><p>Progress calculated live from tasks.</p></div>
              <a routerLink="/goals" class="sb-section-link">View Goals <app-icon name="arrow-right" [size]="14" /></a>
            </div>
            @if (activeGoals().length === 0) {
              <p class="sb-muted">No active goals yet.</p>
            } @else {
              <div class="dash-list">
                @for (g of activeGoals().slice(0, 3); track g.id) {
                  @let gp = store.getGoalProgress(g.id);
                  <a [routerLink]="['/goals', g.id]" class="goal-mini">
                    <div class="goal-mini__head"><strong>{{ g.title }}</strong><span class="tabular-nums">{{ gp.pct }}%</span></div>
                    <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="gp.pct"></div></div>
                    <div class="goal-mini__subs">
                      @for (sg of subGoalsFor(g.id).slice(0, 3); track sg.id) {
                        <span class="sb-badge sb-badge--neutral">{{ sg.title }}</span>
                      }
                    </div>
                  </a>
                }
              </div>
            }
          </section>

          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div><h2>Upcoming Reminders</h2><p>Due and scheduled alerts.</p></div>
              <a routerLink="/reminders" class="sb-section-link">Reminders <app-icon name="arrow-right" [size]="14" /></a>
            </div>
            @if (upcomingReminders().length === 0) {
              <p class="sb-muted">No pending reminders.</p>
            } @else {
              <div class="dash-list">
                @for (r of upcomingReminders(); track r.id) {
                  <div class="dash-row">
                    <app-icon name="bell" [size]="15" />
                    <div class="dash-row__main"><strong>{{ r.title }}</strong><small class="sb-muted">{{ formatDT(r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at) }}</small></div>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="store.completeReminder(r.id)">Done</button>
                  </div>
                }
              </div>
            }
          </section>

          <section class="sb-card sb-card--padded">
            <div class="sb-section-head">
              <div><h2>Recent Notes &amp; Sketches</h2><p>Includes drawing thumbnails.</p></div>
              <a routerLink="/notes" class="sb-section-link">Open Notes <app-icon name="arrow-right" [size]="14" /></a>
            </div>
            @if (recentNotes().length === 0) {
              <p class="sb-muted">No notes captured yet.</p>
            } @else {
              <div class="notes-mini-grid">
                @for (n of recentNotes(); track n.id) {
                  <a routerLink="/notes" class="note-mini">
                    @if (n.drawing_thumbnail) {
                      <img [src]="n.drawing_thumbnail" [alt]="n.title" />
                    }
                    <strong>{{ n.title }}</strong>
                    <span class="sb-badge sb-badge--neutral">{{ n.note_type }}</span>
                  </a>
                }
              </div>
            }
          </section>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .dashboard { display: flex; flex-direction: column; gap: var(--space-5); }
      .hero { display: flex; flex-direction: column; gap: var(--space-4); }
      .hero__top { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-4); flex-wrap: wrap; }
      .hero__meta { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-2); flex-wrap: wrap; }
      .hero__date { font-size: 0.8125rem; color: var(--text-muted); }
      .hero__title { font-size: 1.55rem; font-weight: 700; letter-spacing: -0.02em; }
      .hero__subtitle { margin-top: 4px; font-size: 0.875rem; color: var(--text-secondary); }
      .quick-bar { display: flex; gap: var(--space-2); flex-wrap: wrap; padding-top: var(--space-3); border-top: 1px solid var(--border-subtle); }
      .quick-chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: var(--radius-full); background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 0.8125rem; color: var(--text-secondary); }
      .quick-chip:hover { border-color: var(--accent-border); color: var(--accent-text); background: var(--accent-soft); }
      .stats-grid, .focus-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-4); }
      @media (max-width: 1100px) { .stats-grid, .focus-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 560px) { .stats-grid, .focus-grid { grid-template-columns: 1fr; } }
      .stat-card { display: flex; flex-direction: column; gap: 6px; }
      .stat-card__head { display: flex; justify-content: space-between; font-size: 0.8125rem; color: var(--text-secondary); }
      .stat-card strong { font-size: 1.7rem; }
      .stat-card small { font-size: 0.75rem; color: var(--text-muted); }
      .focus-slot { display: flex; flex-direction: column; gap: 6px; font-size: 0.75rem; font-weight: 600; color: var(--accent-text); }
      .dash-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
      @media (max-width: 900px) { .dash-cols { grid-template-columns: 1fr; } }
      .dash-list { display: flex; flex-direction: column; gap: var(--space-2); }
      .dash-row { display: flex; align-items: center; gap: var(--space-3); padding: 10px 12px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
      .dash-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 0.875rem; }
      .goal-mini { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
      .goal-mini__head { display: flex; justify-content: space-between; font-size: 0.875rem; }
      .goal-mini__subs { display: flex; gap: 6px; flex-wrap: wrap; }
      .notes-mini-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
      .note-mini { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 0.8125rem; }
      .note-mini img { width: 100%; height: 78px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-subtle); }
    `
  ]
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly quickActions: QuickAction[] = [
    { id: 'task', label: 'New Task', icon: 'check-square', route: '/tasks' },
    { id: 'goal', label: 'New Goal', icon: 'target', route: '/goals' },
    { id: 'reminder', label: 'New Reminder', icon: 'bell', route: '/reminders' },
    { id: 'note', label: 'New Note', icon: 'file-text', route: '/notes' },
    { id: 'drawing', label: 'New Drawing Note', icon: 'pen-tool', route: '/notes' }
  ];

  readonly focusTopTask = signal(this.auth.profile()?.daily_focus?.topTask ?? '');
  readonly focusJobAction = signal(this.auth.profile()?.daily_focus?.jobAction ?? '');
  readonly focusDeepWork = signal(this.auth.profile()?.daily_focus?.deepWork ?? '');
  readonly focusHabitNote = signal(this.auth.profile()?.daily_focus?.habitNote ?? '');

  readonly activeGoals = computed(() => this.store.goals().filter((g) => g.status === 'active'));
  readonly activeHabits = computed(() => this.store.habits().filter((h) => !h.is_archived));
  readonly interviewCount = computed(() => this.store.jobApplications().filter((j) => j.status === 'interview').length);
  readonly upcomingReminders = computed(() => this.store.reminders().filter((r) => r.status !== 'done').slice(0, 4));
  readonly recentNotes = computed(() => this.store.notes().filter((n) => !n.is_archived).slice(0, 4));

  readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });

  readonly formattedDate = computed(() =>
    new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date())
  );

  formatDT = formatDateTime;

  val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  subGoalsFor(goalId: string) {
    return this.store.subGoals().filter((sg) => sg.goal_id === goalId);
  }

  goTo(route: string): void {
    void this.router.navigateByUrl(route);
  }

  async saveFocus(): Promise<void> {
    await this.auth.updateProfile({
      daily_focus: {
        topTask: this.focusTopTask().trim(),
        jobAction: this.focusJobAction().trim(),
        deepWork: this.focusDeepWork().trim(),
        habitNote: this.focusHabitNote().trim()
      }
    });
    this.toast.success('Daily Focus saved', 'Your priorities are locked in.');
  }
}
