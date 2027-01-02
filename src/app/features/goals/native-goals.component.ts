import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Goal, GoalStatus, SubGoal, Task } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-native-goals',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="m-page">
      <header class="m-head">
        <h1>Goals</h1>
        <div class="m-head__right">
          <span class="m-pill-gold tabular-nums">{{ activeCount() }} Active</span>
          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="New Goal" (click)="openCreate()">
            <app-icon name="plus" [size]="20" />
          </button>
        </div>
      </header>

      <div class="sb-toolbar" style="margin-bottom: 0">
        <div class="sb-tabs" role="tablist" aria-label="Filter goals">
          @for (opt of filters; track opt.value) {
            <button
              type="button"
              class="sb-tab"
              [class.sb-tab--active]="statusFilter() === opt.value"
              (click)="statusFilter.set(opt.value)"
            >
              {{ opt.label }}
            </button>
          }
        </div>
      </div>

      @if (filteredGoals().length === 0) {
        <app-empty-state
          icon="target"
          title="No goals yet"
          description="Break big outcomes into sub-goals and tasks. Progress calculates automatically."
          actionLabel="Create First Goal"
          (action)="openCreate()"
        />
      } @else {
        @let hero = featuredGoal()!;
        @let hProg = store.getGoalProgress(hero.id);
        @let hOverdue = hero.due_date ? isOverdue(hero.due_date, hero.status) : false;

        <!-- Featured Hero Goal Card (exact match to mockup) -->
        <section class="m-card hero-goal">
          <div class="hero-goal__top">
            <a [routerLink]="['/goals', hero.id]" class="m-icon-tile">
              <app-icon name="briefcase" [size]="20" [strokeWidth]="1.6" />
            </a>
            <a [routerLink]="['/goals', hero.id]" class="hero-goal__meta">
              <strong>{{ hero.title }}</strong>
              <small>
                @if (hero.due_date) { Due {{ formatDate(hero.due_date) }} }
                @if (getAreaName(hero.area_id); as area) { {{ hero.due_date ? ' · ' : '' }}{{ area }} }
              </small>
            </a>
            <div class="hero-goal__pct">
              <strong class="tabular-nums">{{ hProg.pct }}%</strong>
              <small>Complete</small>
            </div>
          </div>

          <div class="m-pbar" style="margin: 16px 0 12px">
            <div class="m-pbar__fill" [style.width.%]="hProg.pct">
              <span class="m-pbar__knob"></span>
            </div>
          </div>

          <div class="hero-goal__foot">
            <span class="sb-muted tabular-nums">{{ hProg.completed }} of {{ hProg.total }} {{ hProg.total === 1 ? 'task' : 'tasks' }}</span>
            <div class="hero-goal__status">
              <span [class.sb-overdue]="hOverdue" [class.status-track]="!hOverdue">
                {{ hero.status === 'completed' ? 'Completed' : hOverdue ? 'Overdue' : 'On track' }}
              </span>
              <span class="m-row__dot" [class.m-row__dot--red]="hOverdue" [class.m-row__dot--gold]="!hOverdue"></span>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit goal" (click)="openEdit(hero)">
                <app-icon name="more-horizontal" [size]="16" />
              </button>
            </div>
          </div>
        </section>

        <!-- Sub-goals & Tasks grouped inside unified hairline-divider card -->
        <section>
          <div class="m-sec-head">
            <h2>Sub-goals</h2>
            <button type="button" class="m-sec-link" (click)="openSubGoalCreate(hero.id)">
              Add new <app-icon name="plus" [size]="14" />
            </button>
          </div>

          <div class="m-list-card">
            @let subs = subGoalsFor(hero.id);
            @if (subs.length === 0) {
              <div class="m-row">
                <div class="m-row__body" style="margin-left: 0">
                  <span class="m-row__title">No sub-goals yet</span>
                  <span class="m-row__sub">Tap "Add new +" to break "{{ hero.title }}" into milestones.</span>
                </div>
              </div>
            } @else {
              @for (sub of subs; track sub.id) {
                <div class="m-list-label">{{ sub.title }}</div>
                @let sTasks = tasksFor(sub.id);
                @if (sTasks.length === 0) {
                  <a [routerLink]="['/goals', hero.id]" class="m-row">
                    <div class="m-row__body" style="margin-left: 0">
                      <span class="m-row__sub">No tasks in this sub-goal yet — tap to add.</span>
                    </div>
                    <app-icon name="chevron-right" [size]="15" class="sb-muted" />
                  </a>
                } @else {
                  @for (t of sTasks; track t.id) {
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
                      <a [routerLink]="['/goals', hero.id]" class="m-row__body">
                        <span class="m-row__title" [class.sb-done-text]="t.status === 'done'">{{ t.title }}</span>
                      </a>
                      <div class="m-row__right">
                        <div class="m-row__date">
                          @if (overdue) { <strong>Overdue</strong> }
                          @if (t.due_date) { <span>{{ formatDate(t.due_date) }}</span> }
                        </div>
                        @if (t.priority === 'high' && t.status !== 'done' && !overdue) {
                          <span class="m-row__dot m-row__dot--gold"></span>
                        }
                      </div>
                    </div>
                  }
                }
              }
            }
          </div>
        </section>

        <!-- Secondary Goals compact cards -->
        @for (goal of otherGoals(); track goal.id) {
          @let prog = store.getGoalProgress(goal.id);
          <article class="m-card mini-goal">
            <a [routerLink]="['/goals', goal.id]" class="mini-goal__head">
              <span class="m-icon-tile" style="width: 38px; height: 38px">
                <app-icon name="target" [size]="18" />
              </span>
              <div class="m-row__body">
                <span class="m-row__title">{{ goal.title }}</span>
                <span class="m-row__sub tabular-nums">
                  {{ getAreaName(goal.area_id) || 'Goal' }} · {{ prog.completed }} of {{ prog.total }}
                </span>
              </div>
              <div class="sb-row-actions" (click)="$event.preventDefault(); $event.stopPropagation()">
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit goal" (click)="openEdit(goal)"><app-icon name="edit" [size]="14" /></button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete goal" (click)="removeGoal(goal)"><app-icon name="trash" [size]="14" /></button>
              </div>
            </a>
            <div class="mini-goal__bar">
              <div class="m-pbar" style="flex: 1">
                <div class="m-pbar__fill" [style.width.%]="prog.pct"></div>
              </div>
              <span class="mini-goal__pct tabular-nums">{{ prog.pct }}%</span>
            </div>
          </article>
        }
      }
    </div>

    <!-- Create / Edit Goal Modal -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Goal' : 'New Goal' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <form [formGroup]="form" (ngSubmit)="saveGoal()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="goal-title" class="sb-label">Goal title</label>
              <input id="goal-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Get a Java Full Stack job" />
              @if (form.controls.title.invalid && submitted()) {
                <span class="sb-field-error">Title is required (min 2 characters).</span>
              }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="goal-desc" class="sb-label">Description</label>
              <textarea id="goal-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
            </div>
            @if (store.areas().length > 0) {
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Area</span>
                <div class="sb-choice-row">
                  <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="!form.controls.area_id.value" (click)="form.controls.area_id.setValue('')">None</button>
                  @for (area of store.areas(); track area.id) {
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="form.controls.area_id.value === area.id" (click)="form.controls.area_id.setValue(area.id)">
                      <span class="sb-area-dot" [style.background]="area.color"></span>
                      <span>{{ area.name }}</span>
                    </button>
                  }
                </div>
              </div>
            }
            <div class="sb-field sb-form-grid__full">
              <label for="goal-due" class="sb-label">Target due date</label>
              <input id="goal-due" type="date" formControlName="due_date" class="sb-input" />
              <div class="sb-preset-chips">
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(30)">+30d</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(60)">+60d</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(90)">+90d</button>
                @if (form.controls.due_date.value) {
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_date.setValue('')">Clear</button>
                }
              </div>
            </div>
            <div class="sb-field sb-form-grid__full">
              <span class="sb-label">Status</span>
              <div class="sb-step-track sb-step-track--3" role="radiogroup">
                @for (st of goalStatuses; track st.value) {
                  <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="form.controls.status.value === st.value" [class.sb-step-pill--gold]="st.value === 'completed'" (click)="form.controls.status.setValue(st.value)">
                    <span class="sb-step-pill__dot"></span>
                    <span>{{ st.label }}</span>
                  </button>
                }
              </div>
            </div>
            <div class="sb-modal__actions sb-form-grid__full">
              @if (editingId(); as eid) {
                <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" style="margin-right:auto" (click)="removeGoalById(eid)">Delete</button>
              }
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">{{ editingId() ? 'Save Changes' : 'Create Goal' }}</button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Quick Add Sub-goal Modal -->
    @if (subModalOpen()) {
      <div class="sb-modal-backdrop" (click)="subModalOpen.set(false)">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>Add Sub-goal</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="subModalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="subForm" (ngSubmit)="saveSubGoal()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="qsg-title" class="sb-label">Sub-goal title</label>
              <input id="qsg-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Milestones" />
              @if (subForm.controls.title.invalid && subSubmitted()) { <span class="sb-field-error">Title is required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="qsg-due" class="sb-label">Due date</label>
              <input id="qsg-due" type="date" formControlName="due_date" class="sb-input" />
            </div>
            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="subModalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Add Sub-goal</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .hero-goal__top, .hero-goal__foot, .hero-goal__status, .mini-goal__head, .mini-goal__bar { display: flex; align-items: center; }
      .hero-goal__meta { flex: 1; min-width: 0; margin: 0 12px; display: flex; flex-direction: column; }
      .hero-goal__meta strong { font-size: 1rem; font-weight: 600; color: var(--text-primary); }
      .hero-goal__meta small { font-size: 0.74rem; color: var(--text-muted); margin-top: 2px; }
      .hero-goal__pct { display: flex; flex-direction: column; align-items: flex-end; flex-shrink: 0; }
      .hero-goal__pct strong { font-size: 1.5rem; font-weight: 600; color: var(--text-primary); line-height: 1.05; }
      .hero-goal__pct small { font-size: 0.68rem; color: var(--text-muted); }
      .hero-goal__foot { justify-content: space-between; font-size: 0.76rem; }
      .status-track { font-weight: 500; color: var(--accent-text); }
      .mini-goal__bar { margin-top: 12px; }
      .mini-goal__pct { font-size: 0.76rem; font-weight: 600; color: var(--accent-text); margin-left: 10px; }
    `
  ]
})
export class NativeGoalsComponent {
  readonly store = inject(SecondBrainStore);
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

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'goal') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  setHorizon(days: number): void {
    this.form.controls.due_date.setValue(addDays(toIsoDate(), days));
  }

  readonly statusFilter = signal<'all' | GoalStatus>('active');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly subModalOpen = signal(false);
  readonly subGoalTargetGoalId = signal<string | null>(null);
  readonly subSubmitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    area_id: [''],
    due_date: [''],
    status: ['active' as GoalStatus]
  });

  readonly subForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    due_date: ['']
  });

  readonly activeCount = computed(() => this.store.goals().filter((g) => g.status === 'active').length);

  readonly filteredGoals = computed(() => {
    const filter = this.statusFilter();
    const list = filter === 'all' ? this.store.goals() : this.store.goals().filter((g) => g.status === filter);
    return [...list].sort((a, b) => (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31'));
  });

  readonly featuredGoal = computed(() => this.filteredGoals()[0] ?? null);
  readonly otherGoals = computed(() => this.filteredGoals().slice(1));

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  getAreaName(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : '';
  }

  subGoalsFor(goalId: string): SubGoal[] {
    return this.store.subGoals().filter((sg) => sg.goal_id === goalId).sort((a, b) => a.sort_order - b.sort_order);
  }

  tasksFor(subGoalId: string): Task[] {
    return this.store.tasks().filter((t) => t.sub_goal_id === subGoalId).sort((a, b) => a.sort_order - b.sort_order);
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.form.reset({ title: '', description: '', area_id: '', due_date: '', status: 'active' });
    this.modalOpen.set(true);
  }

  openEdit(goal: Goal): void {
    this.editingId.set(goal.id);
    this.submitted.set(false);
    this.form.reset({
      title: goal.title,
      description: goal.description,
      area_id: goal.area_id ?? '',
      due_date: goal.due_date ?? '',
      status: goal.status
    });
    this.modalOpen.set(true);
  }

  openSubGoalCreate(goalId: string): void {
    this.subGoalTargetGoalId.set(goalId);
    this.subSubmitted.set(false);
    this.subForm.reset({ title: '', due_date: '' });
    this.subModalOpen.set(true);
  }

  async saveGoal(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const payload = {
      title: raw.title.trim(),
      description: raw.description.trim(),
      area_id: raw.area_id || null,
      due_date: raw.due_date || null,
      status: raw.status
    };
    const id = this.editingId();
    if (id) {
      await this.store.updateGoal(id, payload);
      this.toast.success('Goal updated', payload.title);
    } else {
      await this.store.createGoal(payload);
      this.toast.success('Goal created', 'Add sub-goals and tasks to track auto progress.');
    }
    this.modalOpen.set(false);
  }

  async saveSubGoal(): Promise<void> {
    this.subSubmitted.set(true);
    const goalId = this.subGoalTargetGoalId();
    if (this.subForm.invalid || !goalId) return;
    const raw = this.subForm.getRawValue();
    await this.store.createSubGoal({
      goal_id: goalId,
      title: raw.title.trim(),
      description: '',
      due_date: raw.due_date || null,
      status: 'active'
    });
    this.subModalOpen.set(false);
    this.toast.success('Sub-goal added', raw.title.trim());
  }

  async removeGoalById(id: string): Promise<void> {
    const goal = this.store.goals().find((g) => g.id === id);
    if (!goal) return;
    this.modalOpen.set(false);
    await this.removeGoal(goal);
  }

  async removeGoal(goal: Goal): Promise<void> {
    const prog = this.store.getGoalProgress(goal.id);
    const ok = await this.confirm.ask({
      title: 'Delete goal?',
      message: `Delete "${goal.title}" along with ${prog.subGoalCount} ${prog.subGoalCount === 1 ? 'sub-goal' : 'sub-goals'} and ${prog.total} ${prog.total === 1 ? 'task' : 'tasks'}? This cannot be undone.`
    });
    if (!ok) return;
    await this.store.deleteGoal(goal.id);
    this.toast.info('Goal deleted', goal.title);
  }
}
