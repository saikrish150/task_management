import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Task, TaskPriority, TaskStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

type TaskViewTab = 'today' | 'upcoming' | 'inbox' | 'all' | 'completed';
const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Tasks"
      subtitle="Execute daily work across Goal → Sub-goal hierarchies, projects, and inbox quick capture."
    >
      <div actions class="sb-row-actions">
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
          <app-icon name="plus" [size]="15" />
          <span>New Task</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
      <div class="sb-tabs" role="tablist" aria-label="Task views">
        @for (tab of viewTabs; track tab.id) {
          <button
            type="button"
            class="sb-tab"
            [class.sb-tab--active]="activeView() === tab.id"
            (click)="activeView.set(tab.id)"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      <input
        type="search"
        class="sb-input task-search"
        placeholder="Search tasks..."
        [value]="searchQuery()"
        (input)="onSearch($event)"
      />
    </div>

    <div class="filters-row">
      <select class="sb-select" aria-label="Filter by goal" [value]="goalFilter()" (change)="goalFilter.set(val($event))">
        <option value="">All Goals</option>
        @for (g of store.goals(); track g.id) {
          <option [value]="g.id">{{ g.title }}</option>
        }
      </select>

      <select class="sb-select" aria-label="Filter by project" [value]="projectFilter()" (change)="projectFilter.set(val($event))">
        <option value="">All Projects</option>
        @for (p of store.projects(); track p.id) {
          <option [value]="p.id">{{ p.title }}</option>
        }
      </select>

      <select class="sb-select" aria-label="Filter by priority" [value]="priorityFilter()" (change)="priorityFilter.set(val($event))">
        <option value="">All Priorities</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>

      <select class="sb-select" aria-label="Filter by status" [value]="statusFilter()" (change)="statusFilter.set(val($event))">
        <option value="">All Statuses</option>
        <option value="inbox">Inbox</option>
        <option value="planned">Planned</option>
        <option value="in_progress">In Progress</option>
        <option value="done">Done</option>
      </select>

      <select class="sb-select" aria-label="Sort tasks" [value]="sortBy()" (change)="sortBy.set(sortVal($event))">
        <option value="due_date">Sort: Due Date</option>
        <option value="priority">Sort: Priority</option>
      </select>
    </div>

    @if (filteredTasks().length === 0) {
      <app-empty-state
        icon="check-square"
        title="No matching tasks"
        description="Add a standalone inbox task or link it to a sub-goal and project."
        actionLabel="Add Task"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-stack">
        @for (task of filteredTasks(); track task.id) {
          @let bc = store.getTaskBreadcrumb(task);
          @let checklist = checklistFor(task.id);
          @let doneChecks = countDoneChecks(checklist);
          <article class="sb-card task-item" [class.task-item--overdue]="isOverdue(task.due_date, task.status)">
            <button
              type="button"
              class="sb-check"
              [class.sb-check--done]="task.status === 'done'"
              [attr.aria-label]="task.status === 'done' ? 'Mark task incomplete' : 'Mark task complete'"
              (click)="store.toggleTaskDone(task.id)"
            >
              @if (task.status === 'done') {
                <app-icon name="check" [size]="11" [strokeWidth]="2.8" />
              }
            </button>
            <span class="sb-priority-dot task-item__dot" [class]="'sb-priority-dot task-item__dot sb-priority-dot--' + task.priority" [title]="task.priority + ' priority'"></span>

            <div class="task-item__main" (click)="openEdit(task)">
              @if (bc.goalTitle && bc.subGoalTitle) {
                <a class="sb-breadcrumb" [routerLink]="['/goals', bc.goalId]" (click)="$event.stopPropagation()">
                  <span>{{ bc.goalTitle }}</span>
                  <span>→</span>
                  <span>{{ bc.subGoalTitle }}</span>
                </a>
              }
              <h3 [class.sb-done-text]="task.status === 'done'">{{ task.title }}</h3>
              <div class="task-item__meta">
                <span
                  class="sb-badge"
                  [class.sb-badge--danger]="task.priority === 'high'"
                  [class.sb-badge--bright-gold]="task.priority === 'medium'"
                  [class.sb-badge--neutral]="task.priority === 'low'"
                >
                  {{ task.priority }}
                </span>
                <span class="sb-badge sb-badge--neutral">{{ statusLabel(task.status) }}</span>
                @if (task.due_date) {
                  <span class="sb-muted" [class.sb-overdue]="isOverdue(task.due_date, task.status)">
                    {{ formatDate(task.due_date) }}{{ task.due_time ? ' · ' + task.due_time.slice(0, 5) : '' }}
                  </span>
                }
                @if (checklist.length > 0) {
                  <span class="sb-muted tabular-nums">{{ doneChecks }}/{{ checklist.length }} {{ checklist.length === 1 ? 'subtask' : 'subtasks' }}</span>
                }
                @if (getProjectName(task.project_id); as proj) {
                  <span class="sb-badge sb-badge--accent">{{ proj }}</span>
                }
              </div>
            </div>

            <div class="sb-row-actions task-item__actions">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit task" (click)="openEdit(task)">
                <app-icon name="edit" [size]="15" />
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete task" (click)="deleteTask(task)">
                <app-icon name="trash" [size]="15" />
              </button>
            </div>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingTaskId() ? 'Edit Task' : 'New Task' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <form [formGroup]="form" (ngSubmit)="saveTask()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="task-title" class="sb-label">Title</label>
              <input id="task-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Revise Spring Security filter chain" />
              @if (form.controls.title.invalid && submitted()) {
                <span class="sb-field-error">Task title is required.</span>
              }
            </div>

            <div class="sb-field sb-form-grid__full">
              <label for="task-desc" class="sb-label">Description</label>
              <textarea id="task-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
            </div>

            <div class="sb-field">
              <label for="task-status" class="sb-label">Status</label>
              <select id="task-status" formControlName="status" class="sb-select">
                <option value="inbox">Inbox</option>
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>

            <div class="sb-field">
              <label for="task-priority" class="sb-label">Priority</label>
              <select id="task-priority" formControlName="priority" class="sb-select">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div class="sb-field">
              <label for="task-due" class="sb-label">Due date</label>
              <input id="task-due" type="date" formControlName="due_date" class="sb-input" />
            </div>

            <div class="sb-field">
              <label for="task-time" class="sb-label">Due time</label>
              <input id="task-time" type="time" formControlName="due_time" class="sb-input" />
            </div>

            <div class="sb-field">
              <label for="task-subgoal" class="sb-label">Sub-goal (Goal link)</label>
              <select id="task-subgoal" formControlName="sub_goal_id" class="sb-select">
                <option value="">Standalone task</option>
                @for (sg of store.subGoals(); track sg.id) {
                  <option [value]="sg.id">{{ subGoalOptionLabel(sg.id) }}</option>
                }
              </select>
            </div>

            <div class="sb-field">
              <label for="task-project" class="sb-label">Project</label>
              <select id="task-project" formControlName="project_id" class="sb-select">
                <option value="">No project</option>
                @for (p of store.projects(); track p.id) {
                  <option [value]="p.id">{{ p.title }}</option>
                }
              </select>
            </div>

            <div class="sb-field sb-form-grid__full">
              <label for="task-area" class="sb-label">Area</label>
              <select id="task-area" formControlName="area_id" class="sb-select">
                <option value="">No area</option>
                @for (a of store.areas(); track a.id) {
                  <option [value]="a.id">{{ a.name }}</option>
                }
              </select>
            </div>

            @if (editingTaskId(); as tid) {
              <div class="sb-field sb-form-grid__full checklist-box">
                <span class="sb-label">Subtasks / Checklist</span>
                <div class="checklist-add">
                  <input
                    type="text"
                    class="sb-input"
                    placeholder="Add subtask step..."
                    [value]="newCheckTitle()"
                    (input)="newCheckTitle.set(val($event))"
                    (keydown.enter)="addCheck(tid, $event)"
                  />
                  <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="addCheck(tid)">Add</button>
                </div>
                @for (item of checklistFor(tid); track item.id) {
                  <div class="checklist-row">
                    <button
                      type="button"
                      class="sb-check"
                      [class.sb-check--done]="item.is_completed"
                      (click)="store.toggleChecklistItem(item.id)"
                    >
                      @if (item.is_completed) {
                        <app-icon name="check" [size]="12" />
                      }
                    </button>
                    <span [class.sb-done-text]="item.is_completed" class="checklist-row__text">{{ item.title }}</span>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="store.deleteChecklistItem(item.id)">
                      <app-icon name="x" [size]="14" />
                    </button>
                  </div>
                }
              </div>
            }

            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">
                {{ editingTaskId() ? 'Save Changes' : 'Create Task' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .task-search { max-width: 260px; }
      .filters-row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-2); margin-bottom: var(--space-4); }
      @media (max-width: 960px) { .filters-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 480px) { .filters-row { grid-template-columns: 1fr; } }
      .task-item { display: flex; align-items: flex-start; gap: var(--space-3); padding: var(--space-4); }
      .task-item:hover { border-color: var(--border-strong); }
      .task-item--overdue { border-color: rgba(225, 29, 46, 0.34); }
      .task-item__dot { margin-top: 7px; }
      .task-item__main { flex: 1; min-width: 0; cursor: pointer; }
      .task-item__main h3 { font-size: 0.9375rem; font-weight: 600; margin: 2px 0 6px; }
      .task-item__meta { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
      .task-item__actions { opacity: 0.72; transition: opacity var(--transition-fast); }
      .task-item:hover .task-item__actions { opacity: 1; }
      .checklist-box { padding: var(--space-3); background: var(--bg-subtle); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); }
      .checklist-add, .checklist-row { display: flex; align-items: center; gap: var(--space-2); }
      .checklist-row__text { flex: 1; font-size: 0.8125rem; }
    `
  ]
})
export class TasksComponent {
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly viewTabs: { id: TaskViewTab; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'inbox', label: 'Inbox' },
    { id: 'all', label: 'All' },
    { id: 'completed', label: 'Completed' }
  ];

  readonly activeView = signal<TaskViewTab>('all');
  readonly searchQuery = signal('');
  readonly goalFilter = signal('');
  readonly projectFilter = signal('');
  readonly priorityFilter = signal('');
  readonly statusFilter = signal('');
  readonly sortBy = signal<'due_date' | 'priority'>('due_date');
  readonly modalOpen = signal(false);
  readonly editingTaskId = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly newCheckTitle = signal('');

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    status: ['planned' as TaskStatus],
    priority: ['medium' as TaskPriority],
    due_date: [''],
    due_time: [''],
    sub_goal_id: [''],
    project_id: [''],
    area_id: ['']
  });

  readonly filteredTasks = computed(() => {
    const today = toIsoDate();
    const view = this.activeView();
    const q = this.searchQuery().trim().toLowerCase();
    const goalId = this.goalFilter();
    const projectId = this.projectFilter();
    const priority = this.priorityFilter();
    const status = this.statusFilter();
    const sort = this.sortBy();

    const subGoalIdsForGoal = goalId
      ? new Set(this.store.subGoals().filter((sg) => sg.goal_id === goalId).map((sg) => sg.id))
      : null;

    const list = this.store.tasks().filter((t) => {
      if (view === 'today' && (t.due_date !== today || t.status === 'done')) return false;
      if (view === 'upcoming' && (!t.due_date || t.due_date <= today || t.status === 'done')) return false;
      if (view === 'inbox' && (t.status !== 'inbox' || t.sub_goal_id)) return false;
      if (view === 'completed' && t.status !== 'done') return false;
      if (subGoalIdsForGoal && (!t.sub_goal_id || !subGoalIdsForGoal.has(t.sub_goal_id))) return false;
      if (projectId && t.project_id !== projectId) return false;
      if (priority && t.priority !== priority) return false;
      if (status && t.status !== status) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) =>
      sort === 'priority'
        ? PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
        : (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31')
    );
  });

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  val(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  sortVal(event: Event): 'due_date' | 'priority' {
    return (event.target as HTMLSelectElement).value as 'due_date' | 'priority';
  }

  onSearch(event: Event): void {
    this.searchQuery.set(this.val(event));
  }

  statusLabel(status: TaskStatus): string {
    return status === 'in_progress' ? 'In Progress' : status[0].toUpperCase() + status.slice(1);
  }

  subGoalOptionLabel(subGoalId: string): string {
    const sub = this.store.subGoals().find((s) => s.id === subGoalId);
    const goal = sub ? this.store.goals().find((g) => g.id === sub.goal_id) : null;
    return goal && sub ? `${goal.title} → ${sub.title}` : sub?.title ?? '';
  }

  getProjectName(projectId: string | null): string {
    return projectId ? this.store.projects().find((p) => p.id === projectId)?.title ?? '' : '';
  }

  checklistFor(taskId: string) {
    return this.store
      .checklistItems()
      .filter((c) => c.task_id === taskId)
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  countDoneChecks(items: { is_completed: boolean }[]): number {
    return items.filter((i) => i.is_completed).length;
  }

  openCreate(): void {
    this.editingTaskId.set(null);
    this.submitted.set(false);
    this.newCheckTitle.set('');
    this.form.reset({
      title: '',
      description: '',
      status: this.activeView() === 'inbox' ? 'inbox' : 'planned',
      priority: 'medium',
      due_date: this.activeView() === 'today' ? toIsoDate() : '',
      due_time: '',
      sub_goal_id: '',
      project_id: '',
      area_id: ''
    });
    this.modalOpen.set(true);
  }

  openEdit(task: Task): void {
    this.editingTaskId.set(task.id);
    this.submitted.set(false);
    this.newCheckTitle.set('');
    this.form.reset({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      due_date: task.due_date ?? '',
      due_time: task.due_time ?? '',
      sub_goal_id: task.sub_goal_id ?? '',
      project_id: task.project_id ?? '',
      area_id: task.area_id ?? ''
    });
    this.modalOpen.set(true);
  }

  async saveTask(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) {
      return;
    }
    const raw = this.form.getRawValue();
    const payload = {
      title: raw.title.trim(),
      description: raw.description.trim(),
      status: raw.status,
      priority: raw.priority,
      due_date: raw.due_date || null,
      due_time: raw.due_time || null,
      sub_goal_id: raw.sub_goal_id || null,
      project_id: raw.project_id || null,
      area_id: raw.area_id || null
    };

    const id = this.editingTaskId();
    if (id) {
      await this.store.updateTask(id, payload);
      this.toast.success('Task updated', payload.title);
    } else {
      await this.store.createTask(payload);
      this.toast.success('Task created', payload.title);
    }
    this.modalOpen.set(false);
  }

  async addCheck(taskId: string, event?: Event): Promise<void> {
    event?.preventDefault();
    const title = this.newCheckTitle().trim();
    if (!title) {
      return;
    }
    await this.store.addChecklistItem(taskId, title);
    this.newCheckTitle.set('');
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
}
