import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Note, Reminder, RepeatRule, Task, TaskPriority, TaskStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDays,
  formatDateTime,
  formatShortDate,
  isOverdueDate,
  toIsoDate,
  toLocalDateTimeInput
} from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

type TaskViewTab = 'today' | 'upcoming' | 'overdue' | 'inbox' | 'all' | 'completed';
const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Tasks"
      subtitle="Execute daily work with subtasks, reminders, linked notes, and Goal → Sub-goal rollups."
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
        [title]="searchQuery().trim() ? 'No matching tasks' : 'No tasks in this view'"
        description="Add a standalone inbox task or link it to a sub-goal, reminder, and note."
        actionLabel="Add Task"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-stack">
        @for (task of filteredTasks(); track task.id) {
          @let bc = store.getTaskBreadcrumb(task);
          @let checklist = checklistFor(task.id);
          @let doneChecks = countDoneChecks(checklist);
          @let linkedRem = reminderForTask(task.id);
          @let linkedNoteCount = notesForTask(task.id).length;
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
                  <span class="home-mini-badge tabular-nums">
                    <app-icon name="check-square" [size]="12" />{{ doneChecks }}/{{ checklist.length }}
                  </span>
                }
                @if (linkedRem) {
                  <span class="home-mini-badge" [title]="'Reminder: ' + formatDT(linkedRem.remind_at)">
                    <app-icon name="bell" [size]="12" />{{ formatDT(linkedRem.snoozed_until || linkedRem.remind_at) }}
                  </span>
                }
                @if (linkedNoteCount > 0) {
                  <span class="home-mini-badge tabular-nums" [title]="linkedNoteCount + ' linked note(s)'">
                    <app-icon name="file-text" [size]="12" />{{ linkedNoteCount }}
                  </span>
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
        <div class="sb-modal sb-modal--wide sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Task editor" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingTaskId() ? 'Edit Task' : 'New Task' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Close modal" (click)="modalOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <form [formGroup]="form" (ngSubmit)="saveTask()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="task-title" class="sb-label">Title</label>
                <input id="task-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Revise Spring Security filter chain" />
                @if (form.controls.title.invalid && submitted()) {
                  <span class="sb-field-error">Task title is required.</span>
                }
              </div>

              <!-- Visual Priority Checkboxes -->
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Priority</span>
                <div class="sb-priority-grid" role="radiogroup" aria-label="Task priority">
                  @for (opt of priorityOptions; track opt.value) {
                    <button
                      type="button"
                      class="sb-priority-card"
                      [class]="'sb-priority-card sb-priority-card--' + opt.value"
                      [class.sb-priority-card--active]="form.controls.priority.value === opt.value"
                      (click)="form.controls.priority.setValue(opt.value)"
                    >
                      <span class="sb-priority-card__top">
                        <span class="sb-priority-card__check">
                          @if (form.controls.priority.value === opt.value) {
                            <app-icon name="check" [size]="11" [strokeWidth]="3" />
                          }
                        </span>
                        <span [class]="'sb-priority-dot sb-priority-dot--' + opt.value"></span>
                      </span>
                      <span class="sb-priority-card__title">{{ opt.label }}</span>
                      <span class="sb-priority-card__hint">{{ opt.hint }}</span>
                    </button>
                  }
                </div>
              </div>

              <!-- Status Step Track -->
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Status</span>
                <div class="sb-step-track" role="radiogroup" aria-label="Task status">
                  @for (st of statusOptions; track st.value) {
                    <button
                      type="button"
                      class="sb-step-pill"
                      [class.sb-step-pill--active]="form.controls.status.value === st.value"
                      [class.sb-step-pill--gold]="st.value === 'done'"
                      (click)="form.controls.status.setValue(st.value)"
                    >
                      <span class="sb-step-pill__dot"></span>
                      <span>{{ st.label }}</span>
                    </button>
                  }
                </div>
              </div>

              <!-- Due Date + Quick Chips -->
              <div class="sb-field">
                <label for="task-due" class="sb-label">Due date</label>
                <input id="task-due" type="date" formControlName="due_date" class="sb-input" />
                <div class="sb-preset-chips">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="form.controls.due_date.value === todayIso" (click)="setDuePreset(0)">Today</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="form.controls.due_date.value === tomorrowIso" (click)="setDuePreset(1)">Tomorrow</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setDuePreset(3)">+3d</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setNextMonday()">Next Mon</button>
                  @if (form.controls.due_date.value) {
                    <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_date.setValue('')">Clear</button>
                  }
                </div>
              </div>

              <div class="sb-field">
                <label for="task-time" class="sb-label">Due time</label>
                <input id="task-time" type="time" formControlName="due_time" class="sb-input" />
                <div class="sb-preset-chips">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('09:00')">9 AM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('14:00')">2 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('18:00')">6 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('21:00')">9 PM</button>
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <label for="task-desc" class="sb-label">Description</label>
                <textarea id="task-desc" rows="2" formControlName="description" class="sb-textarea" placeholder="Key context, links, or acceptance criteria..."></textarea>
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

              @if (store.areas().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <span class="sb-label">Area</span>
                  <div class="sb-choice-row">
                    <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="!form.controls.area_id.value" (click)="form.controls.area_id.setValue('')">None</button>
                    @for (a of store.areas(); track a.id) {
                      <button
                        type="button"
                        class="sb-choice-chip"
                        [class.sb-choice-chip--active]="form.controls.area_id.value === a.id"
                        (click)="form.controls.area_id.setValue(a.id)"
                      >
                        <span class="sb-area-dot" [style.background]="a.color"></span>
                        <span>{{ a.name }}</span>
                      </button>
                    }
                  </div>
                </div>
              }

              <!-- Collapsible Checkbox Card: Subtasks (works in BOTH Create and Edit) -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="subtasksOpen()">
                <button type="button" class="sb-toggle-card__head" (click)="subtasksOpen.set(!subtasksOpen())">
                  <span class="sb-check" [class.sb-check--done]="activeSubtaskCount() > 0">
                    @if (activeSubtaskCount() > 0) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </span>
                  <app-icon name="check-square" [size]="16" class="sb-toggle-card__icon" />
                  <span class="sb-toggle-card__title">Subtasks / Checklist</span>
                  <span class="sb-toggle-card__sub tabular-nums">{{ activeSubtaskCount() }} {{ activeSubtaskCount() === 1 ? 'item' : 'items' }}</span>
                </button>
                @if (subtasksOpen()) {
                  <div class="sb-toggle-card__body">
                    <div class="checklist-add">
                      <input
                        type="text"
                        class="sb-input"
                        placeholder="Add a subtask step and press Enter..."
                        [value]="newCheckTitle()"
                        (input)="newCheckTitle.set(val($event))"
                        (keydown.enter)="addSubtask($event)"
                      />
                      <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="addSubtask()">Add</button>
                    </div>

                    @if (editingTaskId(); as tid) {
                      @for (item of checklistFor(tid); track item.id) {
                        <div class="sb-draft-row">
                          <button type="button" class="sb-check" [class.sb-check--done]="item.is_completed" (click)="store.toggleChecklistItem(item.id)">
                            @if (item.is_completed) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                          </button>
                          <span [class.sb-done-text]="item.is_completed">{{ item.title }}</span>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Remove subtask" (click)="store.deleteChecklistItem(item.id)">
                            <app-icon name="x" [size]="14" />
                          </button>
                        </div>
                      }
                    } @else {
                      @for (title of draftSubtasks(); track $index) {
                        <div class="sb-draft-row">
                          <span class="sb-check"></span>
                          <span>{{ title }}</span>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Remove draft subtask" (click)="removeDraftSubtask($index)">
                            <app-icon name="x" [size]="14" />
                          </button>
                        </div>
                      }
                    }
                  </div>
                }
              </div>

              <!-- Collapsible Checkbox Card: Reminder -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="reminderEnabled()">
                <button type="button" class="sb-toggle-card__head" (click)="toggleReminderSection()">
                  <span class="sb-check" [class.sb-check--done]="reminderEnabled()">
                    @if (reminderEnabled()) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </span>
                  <app-icon name="bell" [size]="16" class="sb-toggle-card__icon" />
                  <span class="sb-toggle-card__title">Set Reminder</span>
                  <span class="sb-toggle-card__sub">{{ reminderEnabled() ? 'Alert scheduled' : 'Optional' }}</span>
                </button>
                @if (reminderEnabled()) {
                  <div class="sb-toggle-card__body">
                    <div class="sb-preset-chips" style="margin-top: 0">
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('1h')">In 1 hour</button>
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('tonight')">Tonight 8 PM</button>
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('tomorrow')">Tomorrow 9 AM</button>
                    </div>
                    <input
                      type="datetime-local"
                      class="sb-input"
                      aria-label="Reminder date and time"
                      [value]="reminderAt()"
                      (input)="reminderAt.set(val($event))"
                    />
                    <div class="sb-step-track" role="radiogroup" aria-label="Reminder repeat rule">
                      @for (rep of repeatOptions; track rep.value) {
                        <button
                          type="button"
                          class="sb-step-pill"
                          [class.sb-step-pill--active]="reminderRepeat() === rep.value"
                          (click)="reminderRepeat.set(rep.value)"
                        >
                          {{ rep.label }}
                        </button>
                      }
                    </div>
                    @if (editingReminderId()) {
                      <div class="sb-row-actions">
                        <span class="sb-badge sb-badge--accent">Linked reminder active</span>
                        <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="removeLinkedReminder()">Remove</button>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- Collapsible Checkbox Card: Add / Link Note -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="noteEnabled()">
                <button type="button" class="sb-toggle-card__head" (click)="toggleNoteSection()">
                  <span class="sb-check" [class.sb-check--done]="noteEnabled() || linkedNotesForEdit().length > 0">
                    @if (noteEnabled() || linkedNotesForEdit().length > 0) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </span>
                  <app-icon name="file-text" [size]="16" class="sb-toggle-card__icon" />
                  <span class="sb-toggle-card__title">Add / Link Note</span>
                  <span class="sb-toggle-card__sub">
                    {{ linkedNotesForEdit().length > 0 ? linkedNotesForEdit().length + ' linked' : noteEnabled() ? (noteMode() === 'new' ? 'Drafting' : 'Linking') : 'Optional' }}
                  </span>
                </button>
                @if (noteEnabled()) {
                  <div class="sb-toggle-card__body">
                    @if (linkedNotesForEdit().length > 0) {
                      <div class="sb-choice-row">
                        @for (ln of linkedNotesForEdit(); track ln.id) {
                          <span class="sb-linked-chip">
                            <app-icon name="file-text" [size]="12" />
                            <span>{{ ln.title }}</span>
                            <button type="button" class="sb-linked-chip__x" aria-label="Unlink note" (click)="unlinkNote(ln)">
                              <app-icon name="x" [size]="12" />
                            </button>
                          </span>
                        }
                      </div>
                    }

                    <div class="sb-seg-toggle">
                      <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="noteMode() === 'new'" (click)="noteMode.set('new')">
                        <app-icon name="plus" [size]="14" />
                        <span>Write New</span>
                      </button>
                      <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="noteMode() === 'existing'" (click)="noteMode.set('existing')">
                        <app-icon name="file-text" [size]="14" />
                        <span>Link Existing</span>
                      </button>
                    </div>

                    @if (noteMode() === 'new') {
                      <input
                        type="text"
                        class="sb-input"
                        placeholder="Note title (defaults to task title if blank)"
                        [value]="newNoteTitle()"
                        (input)="newNoteTitle.set(val($event))"
                      />
                      <textarea
                        rows="3"
                        class="sb-textarea"
                        placeholder="Quick notes, code snippets, or interview points linked to this task..."
                        [value]="newNoteContent()"
                        (input)="newNoteContent.set(val($event))"
                      ></textarea>
                    } @else {
                      @if (availableNotesToLink().length === 0) {
                        <p class="sb-muted">No other notes available yet. Switch to "Write New" to create one.</p>
                      } @else {
                        <div class="sb-choice-row">
                          @for (n of availableNotesToLink(); track n.id) {
                            <button
                              type="button"
                              class="sb-choice-chip"
                              [class.sb-choice-chip--active]="linkExistingNoteId() === n.id"
                              (click)="linkExistingNoteId.set(linkExistingNoteId() === n.id ? '' : n.id)"
                            >
                              <app-icon [name]="n.note_type === 'drawing' ? 'pen-tool' : 'file-text'" [size]="12" />
                              <span>{{ n.title }}</span>
                            </button>
                          }
                        </div>
                      }
                    }
                  </div>
                }
              </div>
            </div>

            <div class="sb-modal__actions">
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
      .filters-row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); grid-gap: 8px; gap: 8px; margin-bottom: var(--space-4); }
      @media (max-width: 960px) { .filters-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 480px) { .filters-row { grid-template-columns: 1fr; } }
      .task-item { display: flex; align-items: flex-start; padding: var(--space-4); }
      .task-item > * + * { margin-left: 10px; }
      .task-item:hover { border-color: var(--border-strong); }
      .task-item--overdue { border-color: rgba(225, 29, 46, 0.34); }
      .task-item__dot { margin-top: 7px; }
      .task-item__main { flex: 1; min-width: 0; cursor: pointer; }
      .task-item__main h3 { font-size: 0.9375rem; font-weight: 600; margin: 2px 0 6px; }
      .task-item__meta { display: flex; align-items: center; flex-wrap: wrap; }
      .task-item__meta > * { margin: 0 6px 4px 0; }
      .task-item__actions { opacity: 0.78; transition: opacity var(--transition-fast); }
      .task-item:hover .task-item__actions { opacity: 1; }
      .checklist-add { display: flex; align-items: center; }
      .checklist-add .sb-input { flex: 1; min-width: 0; margin-right: 8px; }
    `
  ]
})
export class TasksComponent {
  readonly store = inject(SecondBrainStore);
  private readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly todayIso = toIsoDate();
  readonly tomorrowIso = addDays(this.todayIso, 1);

  readonly viewTabs: { id: TaskViewTab; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'inbox', label: 'Inbox' },
    { id: 'all', label: 'All' },
    { id: 'completed', label: 'Completed' }
  ];

  readonly priorityOptions: { value: TaskPriority; label: string; hint: string }[] = [
    { value: 'low', label: 'Low', hint: 'Backlog' },
    { value: 'medium', label: 'Medium', hint: 'Normal' },
    { value: 'high', label: 'High', hint: 'Urgent' }
  ];

  readonly statusOptions: { value: TaskStatus; label: string }[] = [
    { value: 'inbox', label: 'Inbox' },
    { value: 'planned', label: 'Planned' },
    { value: 'in_progress', label: 'Active' },
    { value: 'done', label: 'Done' }
  ];

  readonly repeatOptions: { value: RepeatRule; label: string }[] = [
    { value: 'none', label: 'Once' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' }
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

  // Subtasks (works in both Create & Edit)
  readonly subtasksOpen = signal(false);
  readonly newCheckTitle = signal('');
  readonly draftSubtasks = signal<string[]>([]);

  // Linked reminder inside Task modal
  readonly reminderEnabled = signal(false);
  readonly editingReminderId = signal<string | null>(null);
  readonly reminderAt = signal('');
  readonly reminderRepeat = signal<RepeatRule>('none');

  // Linked note inside Task modal
  readonly noteEnabled = signal(false);
  readonly noteMode = signal<'new' | 'existing'>('new');
  readonly newNoteTitle = signal('');
  readonly newNoteContent = signal('');
  readonly linkExistingNoteId = signal('');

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

  readonly activeSubtaskCount = computed(() => {
    const tid = this.editingTaskId();
    return tid ? this.checklistFor(tid).length : this.draftSubtasks().length;
  });

  readonly linkedNotesForEdit = computed(() => {
    const tid = this.editingTaskId();
    return tid ? this.notesForTask(tid) : [];
  });

  readonly availableNotesToLink = computed(() => {
    const tid = this.editingTaskId();
    return this.store.notes().filter((n) => !n.is_archived && (!tid || n.task_id !== tid)).slice(0, 18);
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
      if (view === 'overdue' && !isOverdueDate(t.due_date, t.status)) return false;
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
  formatDT = formatDateTime;
  isOverdue = isOverdueDate;

  constructor() {
    effect(() => {
      if (this.layout.captureIntent() === 'task') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
  }

  val(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;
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

  reminderForTask(taskId: string): Reminder | undefined {
    return this.store.reminders().find((r) => r.entity_type === 'task' && r.entity_id === taskId && r.status !== 'done');
  }

  notesForTask(taskId: string): Note[] {
    return this.store.notes().filter((n) => n.task_id === taskId);
  }

  countDoneChecks(items: { is_completed: boolean }[]): number {
    return items.filter((i) => i.is_completed).length;
  }

  setDuePreset(offsetDays: number): void {
    this.form.controls.due_date.setValue(addDays(this.todayIso, offsetDays));
  }

  setNextMonday(): void {
    const d = new Date();
    const day = d.getDay();
    const add = ((8 - day) % 7) || 7;
    this.form.controls.due_date.setValue(addDays(this.todayIso, add));
  }

  setReminderPreset(mode: '1h' | 'tonight' | 'tomorrow'): void {
    const target = new Date();
    if (mode === '1h') {
      target.setHours(target.getHours() + 1, target.getMinutes(), 0, 0);
    } else if (mode === 'tonight') {
      target.setHours(20, 0, 0, 0);
      if (target.getTime() < Date.now()) {
        target.setDate(target.getDate() + 1);
      }
    } else {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    }
    this.reminderAt.set(toLocalDateTimeInput(target.toISOString()));
  }

  toggleReminderSection(): void {
    const next = !this.reminderEnabled();
    this.reminderEnabled.set(next);
    if (next && !this.reminderAt()) {
      this.setReminderPreset('1h');
    }
  }

  toggleNoteSection(): void {
    this.noteEnabled.update((v) => !v);
  }

  openCreate(): void {
    this.editingTaskId.set(null);
    this.submitted.set(false);
    this.newCheckTitle.set('');
    this.draftSubtasks.set([]);
    this.subtasksOpen.set(false);
    this.reminderEnabled.set(false);
    this.editingReminderId.set(null);
    this.reminderAt.set('');
    this.reminderRepeat.set('none');
    this.noteEnabled.set(false);
    this.noteMode.set('new');
    this.newNoteTitle.set('');
    this.newNoteContent.set('');
    this.linkExistingNoteId.set('');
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
    this.draftSubtasks.set([]);
    this.subtasksOpen.set(this.checklistFor(task.id).length > 0);

    const existingRem = this.reminderForTask(task.id);
    this.editingReminderId.set(existingRem?.id ?? null);
    this.reminderEnabled.set(Boolean(existingRem));
    this.reminderAt.set(
      existingRem
        ? toLocalDateTimeInput(existingRem.status === 'snoozed' && existingRem.snoozed_until ? existingRem.snoozed_until : existingRem.remind_at)
        : ''
    );
    this.reminderRepeat.set(existingRem?.repeat_rule ?? 'none');

    const linkedNotes = this.notesForTask(task.id);
    this.noteEnabled.set(linkedNotes.length > 0);
    this.noteMode.set('new');
    this.newNoteTitle.set('');
    this.newNoteContent.set('');
    this.linkExistingNoteId.set('');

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

  async addSubtask(event?: Event): Promise<void> {
    event?.preventDefault();
    const title = this.newCheckTitle().trim();
    if (!title) return;
    const tid = this.editingTaskId();
    if (tid) {
      await this.store.addChecklistItem(tid, title);
    } else {
      this.draftSubtasks.update((list) => [...list, title]);
    }
    this.newCheckTitle.set('');
  }

  removeDraftSubtask(index: number): void {
    this.draftSubtasks.update((list) => list.filter((_, i) => i !== index));
  }

  async removeLinkedReminder(): Promise<void> {
    const rid = this.editingReminderId();
    if (!rid) return;
    await this.store.deleteReminder(rid);
    this.editingReminderId.set(null);
    this.reminderEnabled.set(false);
    this.reminderAt.set('');
    this.toast.info('Linked reminder removed');
  }

  async unlinkNote(note: Note): Promise<void> {
    await this.store.updateNote(note.id, { task_id: null });
    this.toast.info('Note unlinked', note.title);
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

    let taskId = this.editingTaskId();
    if (taskId) {
      await this.store.updateTask(taskId, payload);
    } else {
      const created = await this.store.createTask(payload);
      taskId = created.task.id;
      for (const subTitle of this.draftSubtasks()) {
        await this.store.addChecklistItem(taskId, subTitle);
      }
    }

    // Save/update linked reminder if enabled
    if (this.reminderEnabled() && this.reminderAt()) {
      const remindDate = new Date(this.reminderAt());
      if (!Number.isNaN(remindDate.getTime())) {
        const remind_at = remindDate.toISOString();
        const existingRemId = this.editingReminderId();
        if (existingRemId) {
          await this.store.updateReminder(existingRemId, {
            title: payload.title,
            remind_at,
            repeat_rule: this.reminderRepeat(),
            status: 'pending',
            snoozed_until: null
          });
        } else {
          await this.store.createReminder({
            title: payload.title,
            note: payload.description ? payload.description.slice(0, 140) : 'Task reminder',
            remind_at,
            repeat_rule: this.reminderRepeat(),
            status: 'pending',
            entity_type: 'task',
            entity_id: taskId
          });
        }
      }
    }

    // Save/link note if enabled
    if (this.noteEnabled()) {
      if (this.noteMode() === 'existing' && this.linkExistingNoteId()) {
        await this.store.updateNote(this.linkExistingNoteId(), {
          task_id: taskId,
          sub_goal_id: payload.sub_goal_id,
          project_id: payload.project_id,
          area_id: payload.area_id
        });
      } else if (this.noteMode() === 'new' && (this.newNoteTitle().trim() || this.newNoteContent().trim())) {
        const subGoal = payload.sub_goal_id
          ? this.store.subGoals().find((sg) => sg.id === payload.sub_goal_id)
          : undefined;
        await this.store.createNote({
          title: this.newNoteTitle().trim() || `${payload.title} — Notes`,
          content: this.newNoteContent().trim(),
          tags: ['task'],
          area_id: payload.area_id,
          goal_id: subGoal?.goal_id ?? null,
          sub_goal_id: payload.sub_goal_id,
          task_id: taskId,
          project_id: payload.project_id,
          drawing_data: null,
          drawing_thumbnail: null,
          note_type: 'text',
          is_favorite: false,
          is_archived: false
        });
      }
    }

    this.toast.success(this.editingTaskId() ? 'Task updated' : 'Task created', payload.title);
    this.modalOpen.set(false);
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
