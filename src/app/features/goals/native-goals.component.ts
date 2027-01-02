import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Goal, GoalStatus, TaskPriority } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { GoalPrefsService } from '../../core/services/goal-prefs.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';

@Component({
  selector: 'app-native-goals',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, EmptyStateComponent, AppIconComponent, ProgressRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <header class="m-head">
        <div>
          <h1>Goals</h1>
          <span class="sb-muted tabular-nums">{{ activeCount() }} active {{ activeCount() === 1 ? 'goal' : 'goals' }}</span>
        </div>
        <div class="m-head__right">
          <span class="m-pill-gold tabular-nums">{{ activeCount() }} Active</span>
          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="New Goal" (click)="openCreate()"><app-icon name="plus" [size]="20" /></button>
        </div>
      </header>

      <div class="home-task-tabs" role="tablist" style="margin-bottom:0">
        @for (opt of filters; track opt.value) {
          <button type="button" class="home-task-tab" [class.home-task-tab--active]="statusFilter() === opt.value" (click)="statusFilter.set(opt.value)">
            {{ opt.label }}
          </button>
        }
      </div>

      @if (filteredGoals().length === 0) {
        <app-empty-state icon="target" title="No goals yet" description="Break big outcomes into sub-goals and tasks. Progress calculates automatically." actionLabel="Create First Goal" (action)="openCreate()" />
      } @else {
        <!-- Image 8 Stacked Goal Cards with Chunky Gold Rings & Bottom Progress Bars -->
        <div class="sb-stack">
          @for (goal of filteredGoals(); track goal.id) {
            @let prog = store.getGoalProgress(goal.id);
            @let late = goal.due_date ? isOverdue(goal.due_date, goal.status) : false;
            <article class="sb-goal-card-pro">
              <a [routerLink]="['/goals', goal.id]" class="sb-goal-card-pro__top" style="margin-bottom:10px">
                <div class="sb-goal-card-pro__info">
                  <span class="sb-goal-card-pro__kicker">
                    <i [style.background]="getAreaColor(goal.area_id)"></i>
                    {{ getAreaName(goal.area_id) || 'Goal' }}
                  </span>
                  <strong class="sb-goal-card-pro__title">{{ goal.title }}</strong>
                  <span class="sb-goal-card-pro__sub tabular-nums" [class.sb-overdue]="late">
                    {{ prog.completedSubGoals }} of {{ prog.subGoalCount }} {{ prog.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }}{{ goal.due_date ? ' · Due ' + formatDate(goal.due_date) : '' }}
                  </span>
                  <span
                    class="sb-badge"
                    style="margin-top:6px;text-transform:capitalize"
                    [class.sb-badge--high]="goalPrefs.getPriority(goal.id) === 'high'"
                    [class.sb-badge--accent]="goalPrefs.getPriority(goal.id) === 'medium'"
                    [class.sb-badge--low]="goalPrefs.getPriority(goal.id) === 'low'"
                  >
                    {{ goalPrefs.getPriority(goal.id) }} priority
                  </span>
                </div>
                <div class="sb-ring-col">
                  <app-progress-ring [percent]="prog.pct" [size]="56" [strokeWidth]="5" />
                  <span class="sb-ring-caption" [class.sb-ring-caption--done]="goal.status === 'completed'" [class.sb-ring-caption--late]="late && goal.status !== 'completed'">
                    {{ goal.status === 'completed' ? 'Done' : late ? 'Overdue' : 'On track' }}
                  </span>
                </div>
              </a>
              <div class="sb-progress" style="margin-bottom:10px">
                <div class="sb-progress__fill" [style.width.%]="prog.pct"></div>
              </div>
              <div class="sb-sub-mini__foot">
                <span class="tabular-nums">{{ prog.completed }}/{{ prog.total }} {{ prog.total === 1 ? 'task' : 'tasks' }}</span>
                <div class="sb-row-actions">
                  <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:28px;height:28px" aria-label="Edit goal" (click)="openEdit(goal)"><app-icon name="edit" [size]="14" /></button>
                  <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:28px;height:28px" aria-label="Delete goal" (click)="removeGoal(goal)"><app-icon name="trash" [size]="14" /></button>
                </div>
              </div>
            </article>
          }
        </div>
        <button type="button" class="sb-dash-add-btn" (click)="openCreate()">
          <app-icon name="plus" [size]="14" /><span>New Goal</span>
        </button>
      }
    </div>

    <!-- Image 5 Mobile Bottom-Sheet Add Goal Modal -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="target" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Goal' : 'Add Goal' }}</h2>
                <span class="sb-modal__subtitle">Define where you're heading next.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="saveGoal()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="ng-title" class="sb-label">Goal Title</label>
                <input id="ng-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Get a Java Full Stack job" />
                @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
              </div>
              @if (store.areas().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <span class="sb-label">Area</span>
                  <div class="sb-choice-row">
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="!form.controls.area_id.value" (click)="form.controls.area_id.setValue('')">None</button>
                    @for (area of store.areas(); track area.id) {
                      <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="form.controls.area_id.value === area.id" (click)="form.controls.area_id.setValue(area.id)">
                        <span class="sb-area-dot" [style.background]="area.color"></span><span>{{ area.name }}</span>
                      </button>
                    }
                  </div>
                </div>
              }
              <div class="sb-field sb-form-grid__full">
                <label for="ng-due" class="sb-label">Target Date</label>
                <input id="ng-due" type="date" formControlName="due_date" class="sb-input" />
                <div class="sb-preset-chips">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(30)">+30d</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(60)">+60d</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(90)">+90d</button>
                  @if (form.controls.due_date.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_date.setValue('')">Clear</button>
                  }
                </div>
              </div>
              @if (!editingId()) {
                <div class="sb-field sb-form-grid__full">
                  <label for="ng-sub" class="sb-label">First Sub-goal (Optional)</label>
                  <input id="ng-sub" type="text" class="sb-input" placeholder="e.g. Complete 20 LeetCode problems" [value]="firstSubGoalTitle()" (input)="firstSubGoalTitle.set(val($event))" />
                </div>
              }
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Priority</span>
                <div class="sb-step-track sb-step-track--3" role="radiogroup">
                  @for (p of priorityOptions; track p.value) {
                    <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="goalPriority() === p.value" (click)="goalPriority.set(p.value)">
                      <span [class]="'sb-priority-dot sb-priority-dot--' + p.value" style="margin-right:6px"></span><span>{{ p.label }}</span>
                    </button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Status</span>
                <div class="sb-step-track sb-step-track--3">
                  @for (st of goalStatuses; track st.value) {
                    <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="form.controls.status.value === st.value" [class.sb-step-pill--gold]="st.value === 'completed'" (click)="form.controls.status.setValue(st.value)">
                      <span class="sb-step-pill__dot"></span><span>{{ st.label }}</span>
                    </button>
                  }
                </div>
              </div>
              <div class="sb-field sb-form-grid__full">
                <label for="ng-desc" class="sb-label">Description</label>
                <textarea id="ng-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
              </div>
            </div>
            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'target'" [size]="16" />
                <span>{{ editingId() ? 'Save Changes' : 'Create Goal' }}</span>
              </button>
              @if (editingId(); as eid) {
                <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="removeGoalById(eid)">Delete Goal</button>
              }
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [``]
})
export class NativeGoalsComponent {
  readonly store = inject(SecondBrainStore);
  readonly goalPrefs = inject(GoalPrefsService);
  private readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly filters: { value: 'all' | GoalStatus; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'completed', label: 'Completed' },
    { value: 'archived', label: 'Archived' },
    { value: 'all', label: 'All' }
  ];
  readonly goalStatuses: { value: GoalStatus; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'completed', label: 'Completed' },
    { value: 'archived', label: 'Archived' }
  ];
  readonly priorityOptions: { value: TaskPriority; label: string }[] = [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' }
  ];

  readonly statusFilter = signal<'all' | GoalStatus>('active');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly firstSubGoalTitle = signal('');
  readonly goalPriority = signal<TaskPriority>('medium');

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    area_id: [''],
    due_date: [''],
    status: ['active' as GoalStatus]
  });

  readonly activeCount = computed(() => this.store.goals().filter((g) => g.status === 'active').length);
  readonly filteredGoals = computed(() => {
    const f = this.statusFilter();
    const list = f === 'all' ? this.store.goals() : this.store.goals().filter((g) => g.status === f);
    return [...list].sort((a, b) => (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31'));
  });

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'goal') {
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

  val(event: Event): string { return (event.target as HTMLInputElement).value; }
  getAreaName(areaId: string | null): string { return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : ''; }
  getAreaColor(areaId: string | null): string { return areaId ? this.store.areas().find((a) => a.id === areaId)?.color ?? '#c9a86a' : '#c9a86a'; }
  setHorizon(days: number): void { this.form.controls.due_date.setValue(addDays(toIsoDate(), days)); }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.firstSubGoalTitle.set('');
    this.goalPriority.set('medium');
    this.form.reset({ title: '', description: '', area_id: '', due_date: '', status: 'active' });
    this.modalOpen.set(true);
  }

  openEdit(goal: Goal): void {
    this.editingId.set(goal.id);
    this.submitted.set(false);
    this.firstSubGoalTitle.set('');
    this.goalPriority.set(this.goalPrefs.getPriority(goal.id));
    this.form.reset({ title: goal.title, description: goal.description, area_id: goal.area_id ?? '', due_date: goal.due_date ?? '', status: goal.status });
    this.modalOpen.set(true);
  }

  async saveGoal(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const payload = { title: raw.title.trim(), description: raw.description.trim(), area_id: raw.area_id || null, due_date: raw.due_date || null, status: raw.status };
    const id = this.editingId();
    if (id) {
      await this.store.updateGoal(id, payload);
      this.goalPrefs.setPriority(id, this.goalPriority());
      this.toast.success('Goal updated', payload.title);
    } else {
      const created = await this.store.createGoal(payload);
      this.goalPrefs.setPriority(created.id, this.goalPriority());
      const firstSub = this.firstSubGoalTitle().trim();
      if (firstSub) {
        await this.store.createSubGoal({ goal_id: created.id, title: firstSub, description: '', due_date: null, status: 'active' });
      }
      this.toast.success('Goal created', firstSub ? `Added "${firstSub}".` : 'Add sub-goals and tasks to track auto progress.');
    }
    this.modalOpen.set(false);
  }

  async removeGoalById(id: string): Promise<void> {
    const goal = this.store.goals().find((g) => g.id === id);
    if (!goal) return;
    this.modalOpen.set(false);
    await this.removeGoal(goal);
  }

  async removeGoal(goal: Goal): Promise<void> {
    const prog = this.store.getGoalProgress(goal.id);
    const ok = await this.confirm.ask({ title: 'Delete goal?', message: `Delete "${goal.title}" along with ${prog.subGoalCount} ${prog.subGoalCount === 1 ? 'sub-goal' : 'sub-goals'} and ${prog.total} ${prog.total === 1 ? 'task' : 'tasks'}? This cannot be undone.` });
    if (!ok) return;
    await this.store.deleteGoal(goal.id);
    this.toast.info('Goal deleted', goal.title);
  }
}
