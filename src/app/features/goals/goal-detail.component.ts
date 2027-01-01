import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { SubGoal, Task, TaskPriority } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { formatShortDate, isOverdueDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';

@Component({
  selector: 'app-goal-detail',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    CdkDropList,
    CdkDrag,
    PageHeaderComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    AppIconComponent,
    ProgressRingComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!store.loaded() || (store.loading() && !goal())) {
      <app-skeleton-loader variant="card" [count]="3" />
    } @else if (!goal()) {
      <app-empty-state
        icon="target"
        title="Goal not found"
        description="This goal may have been deleted."
        actionLabel="Back to Goals"
        (action)="goBack()"
      />
    } @else {
      @let g = goal()!;
      @let gProg = store.getGoalProgress(g.id);
      <app-page-header
        [title]="g.title"
        [subtitle]="g.description || 'Expand sub-goals to manage tasks and track automatic progress.'"
        backRoute="/goals"
        backLabel="All Goals"
      >
        <div actions class="sb-row-actions">
          <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openSubGoalCreate()">
            <app-icon name="plus" [size]="15" />
            <span>Add Sub-goal</span>
          </button>
          <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="deleteGoal()">
            <app-icon name="trash" [size]="15" />
            <span>Delete</span>
          </button>
        </div>
      </app-page-header>

      @if (g.status === 'completed') {
        <div class="sb-alert sb-alert--success goal-complete-banner">
          <app-icon name="sparkles" [size]="18" />
          <span><strong>Goal achieved!</strong> Every sub-goal and task under "{{ g.title }}" is complete.</span>
        </div>
      }

      <section class="sb-card sb-card--padded goal-overview">
        <div class="goal-overview__row">
          <div class="goal-overview__hero">
            <app-progress-ring [percent]="gProg.pct" [size]="86" [strokeWidth]="7" subLabel="done" />
            <div>
              <span class="sb-muted">Automatic Progress</span>
              <h2 class="tabular-nums">{{ gProg.completed }} / {{ gProg.total }} {{ gProg.total === 1 ? 'task' : 'tasks' }} complete</h2>
              <div class="goal-overview__stats">
                <span class="sb-badge sb-badge--neutral tabular-nums">{{ gProg.completedSubGoals }} / {{ gProg.subGoalCount }} {{ gProg.subGoalCount === 1 ? 'sub-goal' : 'sub-goals' }}</span>
                <span class="sb-badge sb-badge--accent">{{ g.status }}</span>
                @if (g.due_date) {
                  <span class="sb-badge" [class.sb-badge--danger]="isOverdue(g.due_date, g.status)" [class.sb-badge--neutral]="!isOverdue(g.due_date, g.status)">
                    Due {{ formatDate(g.due_date) }}
                  </span>
                }
              </div>
            </div>
          </div>
        </div>
        <div class="sb-progress">
          <div
            class="sb-progress__fill"
            [class.sb-progress__fill--success]="gProg.pct === 100 && gProg.total > 0"
            [style.width.%]="gProg.pct"
          ></div>
        </div>
      </section>

      @if (subGoals().length === 0) {
        <app-empty-state
          icon="layers"
          title="No sub-goals yet"
          description="Break this goal into actionable milestones like 'Angular preparation', 'Java/Spring preparation', and 'Apply to companies'."
          actionLabel="Add First Sub-goal"
          (action)="openSubGoalCreate()"
        />
      } @else {
        <div class="sb-stack">
          @for (sub of subGoals(); track sub.id) {
            @let sProg = store.getSubGoalProgress(sub.id);
            @let sTasks = tasksFor(sub.id);
            @let expanded = isExpanded(sub.id);
            <section class="subgoal-card sb-card">
              <div class="subgoal-card__header" (click)="toggleExpand(sub.id)">
                <div class="subgoal-card__left">
                  <app-icon [name]="expanded ? 'chevron-down' : 'chevron-right'" [size]="16" />
                  <div>
                    <div class="subgoal-card__title-row">
                      <h3 [class.sb-done-text]="sub.status === 'completed'">{{ sub.title }}</h3>
                      <span
                        class="sb-badge"
                        [class.sb-badge--success]="sub.status === 'completed'"
                        [class.sb-badge--accent]="sub.status === 'active'"
                      >
                        {{ sub.status }}
                      </span>
                    </div>
                    <div class="subgoal-card__meta">
                      <span class="sb-muted tabular-nums">{{ sProg.completed }} / {{ sProg.total }} tasks ({{ sProg.pct }}%)</span>
                      @if (sub.due_date) {
                        <span class="sb-muted" [class.sb-overdue]="isOverdue(sub.due_date, sub.status)">
                          Due {{ formatDate(sub.due_date) }}
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <div class="sb-row-actions" (click)="$event.stopPropagation()">
                  <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="openTaskCreate(sub.id)">
                    <app-icon name="plus" [size]="14" />
                    <span>Add Task</span>
                  </button>
                  <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit sub-goal" (click)="openSubGoalEdit(sub)">
                    <app-icon name="edit" [size]="15" />
                  </button>
                  <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete sub-goal" (click)="deleteSubGoal(sub)">
                    <app-icon name="trash" [size]="15" />
                  </button>
                </div>
              </div>

              <div class="subgoal-card__bar">
                <div class="sb-progress">
                  <div
                    class="sb-progress__fill"
                    [class.sb-progress__fill--success]="sProg.pct === 100 && sProg.total > 0"
                    [style.width.%]="sProg.pct"
                  ></div>
                </div>
              </div>

              @if (expanded) {
                <div
                  class="subgoal-tasks"
                  cdkDropList
                  (cdkDropListDropped)="onDropTask(sub.id, sTasks, $event)"
                >
                  @if (sTasks.length === 0) {
                    <p class="sb-muted subgoal-tasks__empty">No tasks in this sub-goal yet. Click "Add Task" above.</p>
                  } @else {
                    @for (task of sTasks; track task.id; let idx = $index) {
                      <div class="task-row" cdkDrag>
                        <button
                          type="button"
                          class="sb-check"
                          [class.sb-check--done]="task.status === 'done'"
                          [attr.aria-label]="task.status === 'done' ? 'Mark incomplete' : 'Mark complete'"
                          (click)="store.toggleTaskDone(task.id)"
                        >
                          @if (task.status === 'done') {
                            <app-icon name="check" [size]="11" [strokeWidth]="2.8" />
                          }
                        </button>
                        <span class="sb-priority-dot" [class]="'sb-priority-dot sb-priority-dot--' + task.priority"></span>

                        <div class="task-row__body">
                          <span [class.sb-done-text]="task.status === 'done'">{{ task.title }}</span>
                          <div class="task-row__meta">
                            <span
                              class="sb-badge"
                              [class.sb-badge--danger]="task.priority === 'high'"
                              [class.sb-badge--warning]="task.priority === 'medium'"
                              [class.sb-badge--neutral]="task.priority === 'low'"
                            >
                              {{ task.priority }}
                            </span>
                            @if (task.due_date) {
                              <span class="sb-muted" [class.sb-overdue]="isOverdue(task.due_date, task.status)">
                                {{ formatDate(task.due_date) }}
                              </span>
                            }
                          </div>
                        </div>

                        <div class="sb-row-actions">
                          <button
                            type="button"
                            class="sb-btn sb-btn--ghost sb-btn--icon"
                            [disabled]="idx === 0"
                            aria-label="Move task up"
                            (click)="moveTask(sub.id, sTasks, idx, -1)"
                          >
                            <app-icon name="arrow-up" [size]="14" />
                          </button>
                          <button
                            type="button"
                            class="sb-btn sb-btn--ghost sb-btn--icon"
                            [disabled]="idx === sTasks.length - 1"
                            aria-label="Move task down"
                            (click)="moveTask(sub.id, sTasks, idx, 1)"
                          >
                            <app-icon name="arrow-down" [size]="14" />
                          </button>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete task" (click)="deleteTask(task)">
                            <app-icon name="trash" [size]="14" />
                          </button>
                        </div>
                      </div>
                    }
                  }
                </div>
              }
            </section>
          }
        </div>
      }

      @if (subGoalModalOpen()) {
        <div class="sb-modal-backdrop" (click)="subGoalModalOpen.set(false)">
          <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
            <div class="sb-modal__header">
              <h2>{{ editingSubGoalId() ? 'Edit Sub-goal' : 'New Sub-goal' }}</h2>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="subGoalModalOpen.set(false)">
                <app-icon name="x" [size]="18" />
              </button>
            </div>
            <form [formGroup]="subGoalForm" (ngSubmit)="saveSubGoal()" class="sb-form-grid" novalidate>
              <div class="sb-field sb-form-grid__full">
                <label for="sg-title" class="sb-label">Sub-goal title</label>
                <input id="sg-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Angular preparation" />
                @if (subGoalForm.controls.title.invalid && subSubmitted()) {
                  <span class="sb-field-error">Title is required.</span>
                }
              </div>
              <div class="sb-field sb-form-grid__full">
                <label for="sg-desc" class="sb-label">Description</label>
                <textarea id="sg-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
              </div>
              <div class="sb-field sb-form-grid__full">
                <label for="sg-due" class="sb-label">Due date</label>
                <input id="sg-due" type="date" formControlName="due_date" class="sb-input" />
              </div>
              <div class="sb-modal__actions sb-form-grid__full">
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="subGoalModalOpen.set(false)">Cancel</button>
                <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Sub-goal</button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (taskModalOpen()) {
        <div class="sb-modal-backdrop" (click)="taskModalOpen.set(false)">
          <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
            <div class="sb-modal__header">
              <h2>Add Task to Sub-goal</h2>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="taskModalOpen.set(false)">
                <app-icon name="x" [size]="18" />
              </button>
            </div>
            <form [formGroup]="taskForm" (ngSubmit)="saveTask()" class="sb-form-grid" novalidate>
              <div class="sb-field sb-form-grid__full">
                <label for="gt-title" class="sb-label">Task title</label>
                <input id="gt-title" type="text" formControlName="title" class="sb-input" placeholder="What needs to get done?" />
                @if (taskForm.controls.title.invalid && taskSubmitted()) {
                  <span class="sb-field-error">Title is required.</span>
                }
              </div>
              <div class="sb-field">
                <label for="gt-priority" class="sb-label">Priority</label>
                <select id="gt-priority" formControlName="priority" class="sb-select">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div class="sb-field">
                <label for="gt-due" class="sb-label">Due date</label>
                <input id="gt-due" type="date" formControlName="due_date" class="sb-input" />
              </div>
              <div class="sb-modal__actions sb-form-grid__full">
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="taskModalOpen.set(false)">Cancel</button>
                <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Add Task</button>
              </div>
            </form>
          </div>
        </div>
      }
    }
  `,
  styles: [
    `
      .goal-complete-banner {
        margin-bottom: var(--space-4);
      }

      .goal-overview {
        margin-bottom: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);

        &__row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-3);
          flex-wrap: wrap;

          h2 {
            font-size: 1.35rem;
            font-weight: 700;
          }
        }

        &__hero {
          display: flex;
          align-items: center;
          gap: var(--space-4);
          flex-wrap: wrap;
        }

        &__stats {
          display: flex;
          gap: var(--space-2);
          flex-wrap: wrap;
          margin-top: 8px;
        }
      }

      .subgoal-card {
        overflow: hidden;

        &__header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-3);
          padding: var(--space-4);
          cursor: pointer;
          flex-wrap: wrap;
        }

        &__left {
          display: flex;
          align-items: flex-start;
          gap: var(--space-3);
        }

        &__title-row {
          display: flex;
          align-items: center;
          gap: var(--space-2);
          flex-wrap: wrap;

          h3 {
            font-size: 0.96875rem;
            font-weight: 600;
          }
        }

        &__meta {
          display: flex;
          gap: var(--space-3);
          margin-top: 2px;
        }

        &__bar {
          padding: 0 var(--space-4) var(--space-3);
        }
      }

      .subgoal-tasks {
        border-top: 1px solid var(--border-subtle);
        background: var(--bg-subtle);
        padding: var(--space-2);

        &__empty {
          padding: var(--space-3);
          text-align: center;
        }
      }

      .task-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background: var(--bg-card);
        border: 1px solid var(--border-subtle);
        margin-bottom: 6px;
        cursor: grab;

        &:last-child {
          margin-bottom: 0;
        }

        &__body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
          font-size: 0.875rem;
        }

        &__meta {
          display: flex;
          align-items: center;
          gap: var(--space-2);
        }
      }
    `
  ]
})
export class GoalDetailComponent {
  readonly id = input.required<string>();
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly goal = computed(() => this.store.goals().find((g) => g.id === this.id()) ?? null);
  readonly subGoals = computed(() =>
    this.store
      .subGoals()
      .filter((sg) => sg.goal_id === this.id())
      .sort((a, b) => a.sort_order - b.sort_order)
  );

  private readonly collapsedMap = signal<Record<string, boolean>>({});
  readonly subGoalModalOpen = signal(false);
  readonly editingSubGoalId = signal<string | null>(null);
  readonly subSubmitted = signal(false);

  readonly taskModalOpen = signal(false);
  readonly targetSubGoalId = signal<string | null>(null);
  readonly taskSubmitted = signal(false);

  readonly subGoalForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    due_date: ['']
  });

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    priority: ['medium' as TaskPriority],
    due_date: ['']
  });

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  tasksFor(subGoalId: string): Task[] {
    return this.store
      .tasks()
      .filter((t) => t.sub_goal_id === subGoalId)
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  isExpanded(subGoalId: string): boolean {
    return !this.collapsedMap()[subGoalId];
  }

  toggleExpand(subGoalId: string): void {
    this.collapsedMap.update((m) => ({ ...m, [subGoalId]: !m[subGoalId] }));
  }

  goBack(): void {
    void this.router.navigateByUrl('/goals');
  }

  openSubGoalCreate(): void {
    this.editingSubGoalId.set(null);
    this.subSubmitted.set(false);
    this.subGoalForm.reset({ title: '', description: '', due_date: '' });
    this.subGoalModalOpen.set(true);
  }

  openSubGoalEdit(sub: SubGoal): void {
    this.editingSubGoalId.set(sub.id);
    this.subSubmitted.set(false);
    this.subGoalForm.reset({
      title: sub.title,
      description: sub.description,
      due_date: sub.due_date ?? ''
    });
    this.subGoalModalOpen.set(true);
  }

  async saveSubGoal(): Promise<void> {
    this.subSubmitted.set(true);
    if (this.subGoalForm.invalid) {
      return;
    }
    const raw = this.subGoalForm.getRawValue();
    const editingId = this.editingSubGoalId();
    if (editingId) {
      await this.store.updateSubGoal(editingId, {
        title: raw.title.trim(),
        description: raw.description.trim(),
        due_date: raw.due_date || null
      });
      this.toast.success('Sub-goal updated', raw.title.trim());
    } else {
      await this.store.createSubGoal({
        goal_id: this.id(),
        title: raw.title.trim(),
        description: raw.description.trim(),
        due_date: raw.due_date || null,
        status: 'active'
      });
      this.toast.success('Sub-goal added', raw.title.trim());
    }
    this.subGoalModalOpen.set(false);
  }

  async deleteSubGoal(sub: SubGoal): Promise<void> {
    const taskCount = this.tasksFor(sub.id).length;
    const ok = await this.confirm.ask({
      title: 'Delete sub-goal?',
      message: `Delete "${sub.title}"${taskCount ? ` and its ${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}` : ''}? This cannot be undone.`
    });
    if (!ok) return;
    await this.store.deleteSubGoal(sub.id);
    this.toast.info('Sub-goal removed', sub.title);
  }

  async deleteTask(task: Task): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete task?',
      message: `Delete "${task.title}"? This cannot be undone.`
    });
    if (!ok) return;
    await this.store.deleteTask(task.id);
    this.toast.info('Task deleted', task.title);
  }

  openTaskCreate(subGoalId: string): void {
    this.targetSubGoalId.set(subGoalId);
    this.taskSubmitted.set(false);
    this.taskForm.reset({ title: '', priority: 'medium', due_date: '' });
    this.taskModalOpen.set(true);
  }

  async saveTask(): Promise<void> {
    this.taskSubmitted.set(true);
    const subId = this.targetSubGoalId();
    if (this.taskForm.invalid || !subId) {
      return;
    }
    const raw = this.taskForm.getRawValue();
    await this.store.createTask({
      sub_goal_id: subId,
      project_id: null,
      area_id: this.goal()?.area_id ?? null,
      title: raw.title.trim(),
      description: '',
      status: 'planned',
      priority: raw.priority,
      due_date: raw.due_date || null,
      due_time: null
    });
    this.taskModalOpen.set(false);
    this.toast.success('Task added', raw.title.trim());
  }

  async onDropTask(subGoalId: string, tasks: Task[], event: CdkDragDrop<Task[]>): Promise<void> {
    const ids = tasks.map((t) => t.id);
    moveItemInArray(ids, event.previousIndex, event.currentIndex);
    await this.store.reorderTasksInSubGoal(subGoalId, ids);
  }

  async moveTask(subGoalId: string, tasks: Task[], index: number, delta: number): Promise<void> {
    const ids = tasks.map((t) => t.id);
    moveItemInArray(ids, index, index + delta);
    await this.store.reorderTasksInSubGoal(subGoalId, ids);
  }

  async deleteGoal(): Promise<void> {
    const g = this.goal();
    if (!g) {
      return;
    }
    const prog = this.store.getGoalProgress(g.id);
    const ok = await this.confirm.ask({
      title: 'Delete goal?',
      message: `Delete "${g.title}" along with ${prog.subGoalCount} ${prog.subGoalCount === 1 ? 'sub-goal' : 'sub-goals'} and ${prog.total} ${prog.total === 1 ? 'task' : 'tasks'}? This cannot be undone.`
    });
    if (!ok) return;
    await this.store.deleteGoal(g.id);
    this.toast.info('Goal deleted', g.title);
    await this.router.navigateByUrl('/goals');
  }
}
