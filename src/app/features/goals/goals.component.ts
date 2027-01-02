import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Goal, GoalStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { NativeGoalsComponent } from './native-goals.component';

@Component({
  selector: 'app-goals',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, EmptyStateComponent, AppIconComponent, ProgressRingComponent, NativeGoalsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.isNativeApp()) {
      <app-native-goals />
    } @else {
    <app-page-header
      title="Goals"
      subtitle="Outcome hierarchy: Goals → Sub-goals → Tasks with automatic completion progress."
    >
      <div actions class="sb-row-actions">
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
          <app-icon name="plus" [size]="15" />
          <span>New Goal</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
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

      <select
        class="sb-select sort-select"
        aria-label="Sort goals"
        [value]="sortBy()"
        (change)="onSortChange($event)"
      >
        <option value="due_date">Sort: Due Date</option>
        <option value="progress">Sort: Progress</option>
        <option value="newest">Sort: Newest</option>
      </select>
    </div>

    @if (filteredGoals().length === 0) {
      <app-empty-state
        icon="target"
        title="No goals yet"
        description="Break big outcomes like 'Get a Java Full Stack job' into sub-goals and tasks. Progress calculates automatically."
        actionLabel="Create First Goal"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-grid-cards">
        @for (goal of filteredGoals(); track goal.id) {
          @let prog = store.getGoalProgress(goal.id);
          @let areaName = getAreaName(goal.area_id);
          <article class="goal-card sb-card sb-card--padded sb-card--interactive">
            <div class="goal-card__top">
              <app-progress-ring [percent]="prog.pct" [size]="56" [strokeWidth]="4.5" />
              <div class="goal-card__title-wrap">
                <div class="goal-card__badges">
                  <span
                    class="sb-badge"
                    [class.sb-badge--solid-gold]="goal.status === 'completed'"
                    [class.sb-badge--accent]="goal.status === 'active'"
                    [class.sb-badge--neutral]="goal.status === 'archived'"
                  >
                    {{ goal.status }}
                  </span>
                  @if (goal.due_date && isOverdue(goal.due_date, goal.status)) {
                    <span class="sb-badge sb-badge--danger">Overdue</span>
                  }
                </div>
                <a [routerLink]="['/goals', goal.id]" class="goal-card__body">
                  <h2>{{ goal.title }}</h2>
                </a>
              </div>
              <div class="sb-row-actions">
                <button
                  type="button"
                  class="sb-btn sb-btn--ghost sb-btn--icon"
                  aria-label="Edit goal"
                  (click)="openEdit(goal)"
                >
                  <app-icon name="edit" [size]="15" />
                </button>
                <button
                  type="button"
                  class="sb-btn sb-btn--ghost sb-btn--icon"
                  aria-label="Delete goal"
                  (click)="removeGoal(goal)"
                >
                  <app-icon name="trash" [size]="15" />
                </button>
              </div>
            </div>

            @if (goal.description) {
              <p class="goal-card__desc">{{ goal.description }}</p>
            }

            <div class="goal-card__progress">
              <div class="goal-card__progress-row">
                <span class="sb-muted tabular-nums">{{ prog.completed }} / {{ prog.total }} {{ prog.total === 1 ? 'task' : 'tasks' }} done</span>
                <strong class="tabular-nums goal-card__subcount">{{ prog.subGoalCount }} {{ prog.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }}</strong>
              </div>
              <div class="sb-progress">
                <div
                  class="sb-progress__fill"
                  [class.sb-progress__fill--success]="prog.pct === 100 && prog.total > 0"
                  [style.width.%]="prog.pct"
                ></div>
              </div>
            </div>

            <div class="goal-card__foot">
              @if (areaName) {
                <span class="sb-badge sb-badge--neutral">{{ areaName }}</span>
              }
              @if (goal.due_date) {
                <span class="sb-muted" [class.sb-overdue]="isOverdue(goal.due_date, goal.status)">
                  Due {{ formatDate(goal.due_date) }}
                </span>
              }
            </div>

            <a [routerLink]="['/goals', goal.id]" class="sb-btn sb-btn--secondary sb-btn--sm goal-card__open">
              <span>Manage Sub-goals &amp; Tasks</span>
              <app-icon name="arrow-right" [size]="14" />
            </a>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="closeModal()">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Goal' : 'New Goal' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="closeModal()">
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
              <textarea id="goal-desc" rows="3" formControlName="description" class="sb-textarea" placeholder="Why this goal matters and what success looks like"></textarea>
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
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(30)">+30 days</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(60)">+60 days</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setHorizon(90)">+90 days</button>
                @if (form.controls.due_date.value) {
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_date.setValue('')">Clear</button>
                }
              </div>
            </div>

            <div class="sb-field sb-form-grid__full">
              <span class="sb-label">Status</span>
              <div class="sb-step-track sb-step-track--3" role="radiogroup" aria-label="Goal status">
                @for (st of goalStatuses; track st.value) {
                  <button
                    type="button"
                    class="sb-step-pill"
                    [class.sb-step-pill--active]="form.controls.status.value === st.value"
                    [class.sb-step-pill--gold]="st.value === 'completed'"
                    (click)="form.controls.status.setValue(st.value)"
                  >
                    <span class="sb-step-pill__dot"></span>
                    <span>{{ st.label }}</span>
                  </button>
                }
              </div>
            </div>

            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="closeModal()">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">
                {{ editingId() ? 'Save Changes' : 'Create Goal' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
    }
  `,
  styles: [
    `
      .sort-select { width: auto; min-width: 165px; }
      .goal-card { display: flex; flex-direction: column; gap: var(--space-3); }
      .goal-card__top { display: flex; align-items: flex-start; gap: 12px; }
      .goal-card__title-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .goal-card__badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .goal-card__progress-row, .goal-card__foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
      .goal-card__body h2 { font-size: 1.02rem; font-weight: 600; line-height: 1.3; }
      .goal-card__desc { font-size: 0.8125rem; color: var(--text-secondary); line-height: 1.45; }
      .goal-card__subcount { font-size: 0.78rem; color: var(--accent-text); }
      .goal-card__progress { display: flex; flex-direction: column; gap: 6px; }
      .goal-card__open { width: 100%; margin-top: 2px; }
    `
  ]
})
export class GoalsComponent {
  readonly store = inject(SecondBrainStore);
  readonly layout = inject(LayoutService);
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
      if (!this.layout.isNativeApp() && this.layout.captureIntent() === 'goal') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  setHorizon(days: number): void {
    this.form.controls.due_date.setValue(addDays(toIsoDate(), days));
  }

  readonly statusFilter = signal<'all' | GoalStatus>('all');
  readonly sortBy = signal<'due_date' | 'progress' | 'newest'>('due_date');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    area_id: [''],
    due_date: [''],
    status: ['active' as GoalStatus]
  });

  readonly filteredGoals = computed(() => {
    const filter = this.statusFilter();
    const sort = this.sortBy();
    let list = this.store.goals();
    if (filter !== 'all') {
      list = list.filter((g) => g.status === filter);
    }
    return [...list].sort((a, b) => {
      if (sort === 'progress') {
        return this.store.getGoalProgress(b.id).pct - this.store.getGoalProgress(a.id).pct;
      }
      if (sort === 'due_date') {
        return (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31');
      }
      return b.created_at.localeCompare(a.created_at);
    });
  });

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  getAreaName(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : '';
  }

  onSortChange(event: Event): void {
    this.sortBy.set((event.target as HTMLSelectElement).value as 'due_date' | 'progress' | 'newest');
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

  closeModal(): void {
    this.modalOpen.set(false);
  }

  async saveGoal(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) {
      return;
    }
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
    this.closeModal();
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
