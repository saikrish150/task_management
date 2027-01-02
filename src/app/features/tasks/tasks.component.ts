import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { DrawingDocument, Note, NoteType, Reminder, RepeatRule, Task, TaskPriority, TaskStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationService } from '../../core/services/notification.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDays,
  formatDateTime,
  formatShortDate,
  getLastNDates,
  getStartOfWeek,
  isInCurrentMonth,
  isInCurrentWeek,
  isOverdueDate,
  toIsoDate,
  toLocalDateTimeInput
} from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { DrawingCanvasComponent } from '../notes/drawing-canvas.component';

interface DraftTaskNote {
  title: string;
  content: string;
  tags: string[];
  note_type: NoteType;
  drawing_data: DrawingDocument | null;
  drawing_thumbnail: string | null;
}

type TaskViewTab = 'today' | 'week' | 'month' | 'upcoming' | 'overdue' | 'inbox' | 'all' | 'completed';
type TaskDisplayMode = 'list' | 'board';
const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CdkDropList, CdkDrag, PageHeaderComponent, EmptyStateComponent, AppIconComponent, ProgressRingComponent, DrawingCanvasComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Tasks"
      [subtitle]="headerSubtitle()"
    >
      <div actions class="sb-row-actions">
        <div class="sb-tabs" role="group" aria-label="Task display mode">
          <button type="button" class="sb-tab" [class.sb-tab--active]="displayMode() === 'list'" (click)="displayMode.set('list')">
            <app-icon name="list" [size]="14" style="margin-right:4px" />List
          </button>
          <button type="button" class="sb-tab" [class.sb-tab--active]="displayMode() === 'board'" (click)="displayMode.set('board')">
            <app-icon name="layout-grid" [size]="14" style="margin-right:4px" />Board
          </button>
        </div>
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
          <app-icon name="plus" [size]="15" />
          <span>New Task</span>
        </button>
      </div>
    </app-page-header>

    <!-- Asymmetric 2-Column Layout in List mode, full-width Kanban in Board mode -->
    <div [class.sb-tasks-2col]="displayMode() === 'list'">
      <div style="min-width: 0">
        <!-- Pill Tabs with Live Counts -->
        <div class="home-task-tabs" role="tablist" aria-label="Task views">
          @for (tab of viewTabs; track tab.id) {
            <button
              type="button"
              class="home-task-tab"
              [class.home-task-tab--active]="activeView() === tab.id"
              [class.home-task-tab--danger]="tab.id === 'overdue' && tabCount(tab.id) > 0"
              (click)="activeView.set(tab.id)"
            >
              {{ tab.label }}
              <span class="tabular-nums">{{ tabCount(tab.id) }}</span>
            </button>
          }
        </div>

        <div class="sb-toolbar">
          <input
            type="search"
            class="sb-input task-search"
            placeholder="Search tasks..."
            [value]="searchQuery()"
            (input)="onSearch($event)"
          />
          <select class="sb-select" style="width:auto;min-width:140px" aria-label="Sort tasks" [value]="sortBy()" (change)="sortBy.set(sortVal($event))">
            <option value="due_date">Sort: Due Date</option>
            <option value="priority">Sort: Priority</option>
          </select>
        </div>

        <div class="filters-row">
          <select class="sb-select" aria-label="Filter by goal" [value]="goalFilter()" (change)="goalFilter.set(val($event))">
            <option value="">All Goals</option>
            @for (g of store.goals(); track g.id) { <option [value]="g.id">{{ g.title }}</option> }
          </select>
          <select class="sb-select" aria-label="Filter by project" [value]="projectFilter()" (change)="projectFilter.set(val($event))">
            <option value="">All Projects</option>
            @for (p of store.projects(); track p.id) { <option [value]="p.id">{{ p.title }}</option> }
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
            <option value="planned">Todo</option>
            <option value="done">Done</option>
          </select>
        </div>

        @if (filteredTasks().length === 0) {
          <app-empty-state
            [icon]="hasActiveSearchOrFilter() ? 'search' : 'check-square'"
            [title]="searchQuery().trim() ? 'No matching tasks' : hasActiveSearchOrFilter() ? 'No tasks match your filters' : 'No tasks in this view'"
            [description]="searchQuery().trim() ? 'No tasks matched your search. Clear filters to see all tasks.' : 'Add a standalone task or link it to a sub-goal, reminder, and note.'"
            [actionLabel]="hasActiveSearchOrFilter() ? 'Clear Search & Filters' : 'Add Task'"
            [actionIcon]="hasActiveSearchOrFilter() ? 'x' : 'plus'"
            (action)="hasActiveSearchOrFilter() ? clearFilters() : openCreate()"
          />
        } @else if (displayMode() === 'board') {
          <div class="sb-task-board" aria-label="Task Kanban board">
            @for (col of statusOptions; track col.value) {
              @let colTasks = tasksInColumn(col.value);
              <section
                class="sb-task-col"
                cdkDropList
                [id]="'task-col-' + col.value"
                [cdkDropListData]="colTasks"
                [cdkDropListConnectedTo]="boardColumnIds"
                (cdkDropListDropped)="onBoardDrop($event, col.value)"
              >
                <header class="sb-task-col__head">
                  <div class="sb-task-col__title">
                    <span [class]="'sb-task-col__dot sb-task-col__dot--' + col.value"></span>
                    <span>{{ col.label }}</span>
                    <span class="sb-badge sb-badge--accent tabular-nums">{{ colTasks.length }}</span>
                  </div>
                  <button
                    type="button"
                    class="sb-btn sb-btn--ghost sb-btn--icon"
                    style="width:26px;height:26px"
                    [attr.aria-label]="'Add task to ' + col.label"
                    (click)="openCreate(col.value)"
                  >
                    <app-icon name="plus" [size]="14" />
                  </button>
                </header>
                <div class="sb-task-col__items">
                  @if (colTasks.length === 0) {
                    <div class="sb-task-col__empty">Drop tasks here</div>
                  } @else {
                    @for (task of colTasks; track task.id) {
                      @let bc = store.getTaskBreadcrumb(task);
                      @let checklist = checklistFor(task.id);
                      @let doneChecks = countDoneChecks(checklist);
                      @let linkedRem = reminderForTask(task.id);
                      @let linkedNoteCount = notesForTask(task.id).length;
                      @let overdue = isOverdue(task.due_date, task.status, task.due_time);
                      <article
                        class="sb-task-kcard"
                        [class.sb-prio-high]="task.status !== 'done' && task.priority === 'high'"
                        [class.sb-prio-medium]="task.status !== 'done' && task.priority === 'medium'"
                        [class.sb-prio-low]="task.status !== 'done' && task.priority === 'low'"
                        [class.sb-row-overdue]="overdue"
                        cdkDrag
                        [cdkDragData]="task"
                      >
                        <div class="sb-task-kcard__top">
                          <button
                            type="button"
                            class="sb-check"
                            [class.sb-check--overdue]="overdue"
                            [class.sb-check--done]="task.status === 'done'"
                            [attr.aria-label]="task.status === 'done' ? 'Mark task incomplete' : 'Mark task complete'"
                            (click)="store.toggleTaskDone(task.id)"
                          >
                            @if (task.status === 'done') { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                          </button>
                          <h3 class="sb-task-kcard__title" [class.sb-done-text]="task.status === 'done'" (click)="openEdit(task)">{{ task.title }}</h3>
                        </div>
                        <div class="sb-task-kcard__meta">
                          @if (overdue) {
                            <span class="sb-badge sb-badge--danger">Overdue</span>
                          }
                          @if (bc.goalTitle && bc.subGoalTitle) {
                            <a class="sb-badge sb-badge--neutral" [routerLink]="['/goals', bc.goalId]" (click)="$event.stopPropagation()">
                              {{ bc.subGoalTitle }}
                            </a>
                          }
                          @if (task.due_date) {
                            <span class="sb-muted" [class.sb-overdue]="overdue" style="font-size:0.74rem">
                              {{ formatDate(task.due_date) }}{{ task.due_time ? ' · ' + task.due_time.slice(0, 5) : '' }}
                            </span>
                          }
                          @if (checklist.length > 0) {
                            <span class="home-mini-badge tabular-nums"><app-icon name="check-square" [size]="11" />{{ doneChecks }}/{{ checklist.length }}</span>
                          }
                          @if (linkedRem) {
                            <span class="home-mini-badge"><app-icon name="bell" [size]="11" /></span>
                          }
                          @if (linkedNoteCount > 0) {
                            <span class="home-mini-badge tabular-nums"><app-icon name="file-text" [size]="11" />{{ linkedNoteCount }}</span>
                          }
                        </div>
                        @if (checklist.length > 0) {
                          <div class="sb-inline-subs" style="margin-top:4px;margin-bottom:6px">
                            @for (sub of checklist; track sub.id) {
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
                          </div>
                        }
                        <div class="sb-task-kcard__foot">
                          <span
                            class="sb-badge"
                            [class.sb-badge--high]="task.priority === 'high'"
                            [class.sb-badge--accent]="task.priority === 'medium'"
                            [class.sb-badge--low]="task.priority === 'low'"
                            style="text-transform:capitalize"
                          >
                            {{ task.priority }}
                          </span>
                          <div class="sb-row-actions">
                            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" style="height:26px;padding:0 8px;font-size:0.7rem" title="Add subtask" (click)="openEdit(task, true)">+ Subtask</button>
                            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Edit task" (click)="openEdit(task)"><app-icon name="edit" [size]="13" /></button>
                            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Delete task" (click)="deleteTask(task)"><app-icon name="trash" [size]="13" /></button>
                          </div>
                        </div>
                      </article>
                    }
                  }
                </div>
              </section>
            }
          </div>
        } @else {
          @for (grp of groupedSections(); track grp.id) {
            <div class="sb-group-bar">
              <div class="sb-group-bar__left" [class.sb-group-bar__left--overdue]="grp.id === 'overdue'">
                <span>{{ grp.label }}</span>
                <span class="sb-group-bar__count tabular-nums" [class.sb-group-bar__count--red]="grp.id === 'overdue'">{{ grp.tasks.length }}</span>
              </div>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Add task" (click)="openCreate()">
                <app-icon name="plus" [size]="14" />
              </button>
            </div>
            <div class="sb-stack">
              @for (task of grp.tasks; track task.id) {
                @let bc = store.getTaskBreadcrumb(task);
                @let checklist = checklistFor(task.id);
                @let doneChecks = countDoneChecks(checklist);
                @let linkedRem = reminderForTask(task.id);
                @let linkedNoteCount = notesForTask(task.id).length;
                @let overdue = isOverdue(task.due_date, task.status, task.due_time);
                <article
                  class="sb-card task-item"
                  [class.sb-prio-high]="task.status !== 'done' && task.priority === 'high'"
                  [class.sb-prio-medium]="task.status !== 'done' && task.priority === 'medium'"
                  [class.sb-prio-low]="task.status !== 'done' && task.priority === 'low'"
                  [class.sb-row-overdue]="overdue"
                >
                  <button
                    type="button"
                    class="sb-check"
                    [class.sb-check--overdue]="overdue"
                    [class.sb-check--done]="task.status === 'done'"
                    [attr.aria-label]="task.status === 'done' ? 'Mark task incomplete' : 'Mark task complete'"
                    (click)="store.toggleTaskDone(task.id)"
                  >
                    @if (task.status === 'done') { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                  </button>

                  <div class="task-item__main" (click)="openEdit(task)">
                    <h3 [class.sb-done-text]="task.status === 'done'">{{ task.title }}</h3>
                    <div class="task-item__meta">
                      @if (overdue) {
                        <span class="sb-badge sb-badge--danger">Overdue</span>
                      }
                      @if (bc.goalTitle && bc.subGoalTitle) {
                        <a class="sb-badge sb-badge--neutral" [routerLink]="['/goals', bc.goalId]" (click)="$event.stopPropagation()">
                          {{ bc.goalTitle }} → {{ bc.subGoalTitle }}
                        </a>
                      }
                      @if (task.due_date) {
                        <span class="sb-muted" [class.sb-overdue]="overdue">
                          {{ formatDate(task.due_date) }}{{ task.due_time ? ' · ' + task.due_time.slice(0, 5) : '' }}
                        </span>
                      }
                      @if (checklist.length > 0) {
                        <span class="home-mini-badge tabular-nums"><app-icon name="check-square" [size]="12" />{{ doneChecks }}/{{ checklist.length }}</span>
                      }
                      @if (linkedRem) {
                        <span class="home-mini-badge"><app-icon name="bell" [size]="12" />{{ formatDT(linkedRem.snoozed_until || linkedRem.remind_at) }}</span>
                      }
                      @if (linkedNoteCount > 0) {
                        <span class="home-mini-badge tabular-nums"><app-icon name="file-text" [size]="12" />{{ linkedNoteCount }}</span>
                      }
                      @if (getProjectName(task.project_id); as proj) {
                        <span class="sb-badge sb-badge--accent">{{ proj }}</span>
                      }
                    </div>
                    @if (checklist.length > 0) {
                      <div class="sb-inline-subs" (click)="$event.stopPropagation()">
                        @for (sub of checklist; track sub.id) {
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
                      </div>
                    }
                  </div>

                  <span
                    class="sb-badge task-item__priority"
                    [class.sb-badge--high]="task.priority === 'high'"
                    [class.sb-badge--accent]="task.priority === 'medium'"
                    [class.sb-badge--low]="task.priority === 'low'"
                    style="align-self:center;text-transform:capitalize"
                  >
                    {{ task.priority }}
                  </span>

                  <div class="sb-row-actions task-item__actions">
                    <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" title="Add or manage subtasks" (click)="openEdit(task, true)">
                      <app-icon name="plus" [size]="12" />
                      <span>Subtask</span>
                    </button>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit task" (click)="openEdit(task)"><app-icon name="edit" [size]="14" /></button>
                    <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete task" (click)="deleteTask(task)"><app-icon name="trash" [size]="14" /></button>
                  </div>
                </article>
              }
            </div>
          }
        }
      </div>

      <!-- RIGHT INSIGHTS RAIL (Image 4: This Week + Mini Calendar + Completion + Overdue + Focus Next) -->
      @if (displayMode() === 'list') {
      <aside class="sb-dash-col">
        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div><h2>This Week</h2><p>{{ monthLabel() }}</p></div>
            <a routerLink="/calendar" class="sb-section-link"><app-icon name="chevron-right" [size]="15" /></a>
          </div>
          <div class="sb-week-strip">
            @for (d of weekStrip(); track d.iso) {
              <div class="sb-week-day" [class.sb-week-day--today]="d.isToday">
                <span>{{ d.label }}</span>
                <strong class="tabular-nums">{{ d.day }}</strong>
              </div>
            }
          </div>
          <div class="sb-cal-mini" aria-label="Mini month calendar">
            @for (hd of ['S', 'M', 'T', 'W', 'T', 'F', 'S']; track $index) {
              <div class="sb-cal-mini__hd">{{ hd }}</div>
            }
            @for (cell of miniMonthCells(); track cell.iso) {
              <div class="sb-cal-mini__cell tabular-nums" [class.sb-cal-mini__cell--muted]="!cell.inMonth" [class.sb-cal-mini__cell--today]="cell.isToday">
                <span>{{ cell.day }}</span>
                @if (cell.hasOverdue || cell.hasTask) {
                  <span class="sb-cal-mini__dot" [class.sb-cal-mini__dot--red]="cell.hasOverdue"></span>
                }
              </div>
            }
          </div>
        </section>

        <section class="sb-card sb-card--padded">
          <div class="sb-section-head">
            <div><h2>Completion</h2><p>Across all tasks</p></div>
          </div>
          <div class="home-donut-wrap">
            <app-progress-ring
              [percent]="completionPct()"
              [overduePercent]="overduePct()"
              [size]="104"
              [strokeWidth]="9"
              subLabel="done"
            />
            <ul class="donut-legend">
              <li><span class="dot dot--gold"></span><span>Completed</span><strong class="tabular-nums">{{ doneCount() }}</strong></li>
              <li><span class="dot dot--champagne"></span><span>Active</span><strong class="tabular-nums">{{ activeCount() }}</strong></li>
              <li><span class="dot" [class.dot--red]="overdueCount() > 0" [class.dot--muted]="overdueCount() === 0"></span><span>Overdue</span><strong class="tabular-nums">{{ overdueCount() }}</strong></li>
            </ul>
          </div>
        </section>

        @if (overdueCount() > 0) {
          <section class="sb-overdue-box">
            <div class="sb-overdue-box__top">
              <div>
                <div class="sb-overdue-box__title"><app-icon name="alert-circle" [size]="16" /><span>Overdue</span></div>
                <small class="sb-muted">Needs attention</small>
              </div>
              <strong class="sb-overdue-box__num tabular-nums">{{ overdueCount() }}</strong>
            </div>
            <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" style="width:100%" (click)="activeView.set('overdue')">
              <span>Review overdue</span>
              <app-icon name="arrow-right" [size]="14" style="margin-left:6px" />
            </button>
          </section>
        }

        @if (focusNextTask(); as next) {
          <section class="sb-card sb-card--padded">
            <div class="sb-section-head" style="margin-bottom:8px">
              <div style="display:flex;align-items:center">
                <app-icon name="sparkles" [size]="15" style="color:var(--accent-text);margin-right:6px" />
                <h2>Focus Next</h2>
              </div>
              <span class="sb-badge" [class.sb-badge--high]="next.priority === 'high'" [class.sb-badge--accent]="next.priority === 'medium'" [class.sb-badge--low]="next.priority === 'low'">{{ next.priority }}</span>
            </div>
            <strong style="font-size:0.9rem;display:block;margin-bottom:4px">{{ next.title }}</strong>
            <small class="sb-muted">{{ next.due_date ? formatDate(next.due_date) : 'No due date' }}{{ next.due_time ? ' · ' + next.due_time.slice(0, 5) : '' }}</small>
          </section>
        }
      </aside>
      }
    </div>

    <!-- Image 1 & 6 Add / Edit Task Modal (Desktop Centered / Mobile Bottom Sheet) -->
    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--wide sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Task editor" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="check-square" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingTaskId() ? 'Edit Task' : 'Add Task' }}</h2>
                <span class="sb-modal__subtitle">Capture what needs to get done.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Close modal" (click)="modalOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <form [formGroup]="form" (ngSubmit)="saveTask()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body">
              <div class="sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="task-title" class="sb-label">Task Title</label>
                <input id="task-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Review Spring Security filter chain" />
                @if (form.controls.title.invalid && submitted()) {
                  <span class="sb-field-error">Task title is required.</span>
                }
              </div>

              <div class="sb-field">
                <label for="task-due" class="sb-label">Due Date</label>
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
                <label for="task-time" class="sb-label">Time</label>
                <input id="task-time" type="time" formControlName="due_time" class="sb-input" />
                <div class="sb-preset-chips">
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('09:00')">9 AM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('14:00')">2 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('18:00')">6 PM</button>
                  <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="form.controls.due_time.setValue('21:00')">9 PM</button>
                </div>
              </div>

              <!-- Standalone Task Repeat Selector (creates next task when marked Done) -->
              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Repeat Task</span>
                <div class="sb-step-track" role="radiogroup" aria-label="Task repeat frequency">
                  @for (rep of repeatOptions; track rep.value) {
                    <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="taskRepeat() === rep.value" (click)="taskRepeat.set(rep.value)">{{ rep.label }}</button>
                  }
                </div>
              </div>

              <!-- Reminder Card always visible; disabled until Due Date & Time (or an existing linked reminder) is set -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="reminderEnabled()" [style.opacity]="(form.controls.due_date.value && form.controls.due_time.value) || editingReminderId() ? 1 : 0.55">
                <button type="button" class="sb-toggle-card__head" [disabled]="!(form.controls.due_date.value && form.controls.due_time.value) && !editingReminderId()" (click)="toggleReminderSection()">
                  <app-icon name="bell" [size]="16" class="sb-toggle-card__icon" />
                  <div class="sb-toggle-card__title" style="display:flex;flex-direction:column;">
                    <span>Reminder</span>
                    <small style="font-weight:400;color:var(--text-muted);font-size:0.7rem">{{ (form.controls.due_date.value && form.controls.due_time.value) || editingReminderId() ? reminderHint() : 'Select due date & time to enable reminder' }}</small>
                  </div>
                  <span class="sb-switch" [class.sb-switch--on]="reminderEnabled()" aria-hidden="true"></span>
                </button>
                @if (reminderEnabled()) {
                  <div class="sb-toggle-card__body">
                    <div class="sb-preset-chips" style="margin-top:0">
                      @if (form.controls.due_date.value) {
                        <button type="button" class="sb-choice-chip sb-choice-chip--sm" [class.sb-choice-chip--active]="reminderUsesDue()" (click)="setReminderPreset('due')">At due time</button>
                      }
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('1h')">In 1 hour</button>
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('tonight')">Tonight 8 PM</button>
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="setReminderPreset('tomorrow')">Tomorrow 9 AM</button>
                    </div>
                    <input type="datetime-local" class="sb-input" aria-label="Reminder date and time" [value]="reminderAt()" (input)="onReminderAtInput($event)" />
                    @if (notifications.permission() === 'default') {
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm sb-choice-chip--active" (click)="requestNotificationPermission()">
                        <app-icon name="bell" [size]="12" /><span>Allow device notifications</span>
                      </button>
                    } @else if (notifications.permission() === 'denied') {
                      <small class="sb-field-error" style="margin-top:0">Notifications are blocked in device settings.</small>
                    }
                    <div class="sb-step-track" role="radiogroup" aria-label="Reminder repeat rule">
                      @for (rep of repeatOptions; track rep.value) {
                        <button type="button" class="sb-step-pill" [class.sb-step-pill--active]="reminderRepeat() === rep.value" (click)="reminderRepeat.set(rep.value)">{{ rep.label }}</button>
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

              <!-- Subtasks Card (Expanded by default & immediately visible on Web & mobile) -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="subtasksOpen()">
                <button type="button" class="sb-toggle-card__head" (click)="subtasksOpen.set(!subtasksOpen())">
                  <app-icon name="check-square" [size]="16" class="sb-toggle-card__icon" />
                  <span class="sb-toggle-card__title">Subtasks / Checklist</span>
                  <span class="sb-toggle-card__sub tabular-nums" style="margin-right:10px">{{ activeSubtaskCount() }} {{ activeSubtaskCount() === 1 ? 'item' : 'items' }}</span>
                  <app-icon [name]="subtasksOpen() ? 'chevron-down' : 'chevron-right'" [size]="15" />
                </button>
                @if (subtasksOpen()) {
                  <div class="sb-toggle-card__body">
                    <div class="checklist-add">
                      <input id="sb-subtask-input" type="text" class="sb-input" placeholder="Add a subtask step and press Enter..." [value]="newCheckTitle()" (input)="newCheckTitle.set(val($event))" (keydown.enter)="addSubtask($event)" />
                      <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="addSubtask()">Add</button>
                    </div>
                    @if (editingTaskId(); as tid) {
                      @for (item of checklistFor(tid); track item.id) {
                        <div class="sb-draft-row">
                          <button type="button" class="sb-check" [class.sb-check--done]="item.is_completed" (click)="store.toggleChecklistItem(item.id)">
                            @if (item.is_completed) { <app-icon name="check" [size]="11" [strokeWidth]="2.8" /> }
                          </button>
                          <span [class.sb-done-text]="item.is_completed">{{ item.title }}</span>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Remove subtask" (click)="store.deleteChecklistItem(item.id)"><app-icon name="x" [size]="14" /></button>
                        </div>
                      }
                    } @else {
                      @for (title of draftSubtasks(); track $index) {
                        <div class="sb-draft-row">
                          <span class="sb-check"></span>
                          <span>{{ title }}</span>
                          <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Remove draft subtask" (click)="removeDraftSubtask($index)"><app-icon name="x" [size]="14" /></button>
                        </div>
                      }
                    }
                  </div>
                }
              </div>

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
                          @if (form.controls.priority.value === opt.value) { <app-icon name="check" [size]="11" [strokeWidth]="3" /> }
                        </span>
                        <span [class]="'sb-priority-dot sb-priority-dot--' + opt.value"></span>
                      </span>
                      <span class="sb-priority-card__title">{{ opt.label }}</span>
                      <span class="sb-priority-card__hint">{{ opt.hint }}</span>
                    </button>
                  }
                </div>
              </div>

              <div class="sb-field sb-form-grid__full">
                <span class="sb-label">Status</span>
                <div class="sb-step-track sb-step-track--3" role="radiogroup" aria-label="Task status">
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

              <div class="sb-field">
                <label for="task-subgoal" class="sb-label">Goal → Sub-goal</label>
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
                      <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="form.controls.area_id.value === a.id" (click)="form.controls.area_id.setValue(a.id)">
                        <span class="sb-area-dot" [style.background]="a.color"></span>
                        <span>{{ a.name }}</span>
                      </button>
                    }
                  </div>
                </div>
              }

              <div class="sb-field sb-form-grid__full">
                <label for="task-desc" class="sb-label">Notes / Context</label>
                <textarea id="task-desc" rows="2" formControlName="description" class="sb-textarea" placeholder="Add context, links, or acceptance criteria..."></textarea>
              </div>

              <!-- Add / Link Note Card with iOS Toggle Switch -->
              <div class="sb-form-grid__full sb-toggle-card" [class.sb-toggle-card--open]="noteEnabled()">
                <button type="button" class="sb-toggle-card__head" (click)="toggleNoteSection()">
                  <app-icon name="file-text" [size]="16" class="sb-toggle-card__icon" />
                  <div class="sb-toggle-card__title" style="display:flex;flex-direction:column;">
                    <span>Add / Link Note</span>
                    <small style="font-weight:400;color:var(--text-muted);font-size:0.7rem">
                      {{ linkedNotesForEdit().length > 0 ? linkedNotesForEdit().length + ' linked' : noteEnabled() ? (noteMode() === 'new' ? 'Writing new note' : 'Linking existing note') : 'Attach context or study notes' }}
                    </small>
                  </div>
                  <span class="sb-switch" [class.sb-switch--on]="noteEnabled() || linkedNotesForEdit().length > 0" aria-hidden="true"></span>
                </button>
                @if (noteEnabled()) {
                  <div class="sb-toggle-card__body">
                    @if (linkedNotesForEdit().length > 0) {
                      <div class="sb-choice-row">
                        @for (ln of linkedNotesForEdit(); track ln.id) {
                          <span class="sb-linked-chip">
                            <app-icon name="file-text" [size]="12" />
                            <span>{{ ln.title }}</span>
                            <button type="button" class="sb-linked-chip__x" aria-label="Unlink note" (click)="unlinkNote(ln)"><app-icon name="x" [size]="12" /></button>
                          </span>
                        }
                      </div>
                    }
                    <div class="sb-seg-toggle">
                      <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="noteMode() === 'new'" (click)="openNotePopup('write')">
                        <app-icon name="plus" [size]="14" /><span>Write New</span>
                      </button>
                      <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="noteMode() === 'existing'" (click)="noteMode.set('existing')">
                        <app-icon name="file-text" [size]="14" /><span>Link Existing</span>
                      </button>
                    </div>
                    @if (noteMode() === 'new') {
                      @if (draftNotes().length > 0) {
                        <div class="sb-choice-row">
                          @for (dn of draftNotes(); track $index) {
                            <span class="sb-linked-chip">
                              <app-icon [name]="dn.note_type === 'drawing' ? 'pen-tool' : 'file-text'" [size]="12" />
                              <span>{{ dn.title }}</span>
                              <button type="button" class="sb-linked-chip__x" aria-label="Remove queued note" (click)="removeDraftNote($index)"><app-icon name="x" [size]="12" /></button>
                            </span>
                          }
                        </div>
                      }
                      <div class="sb-row-actions">
                        <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="openNotePopup('write')">
                          <app-icon name="plus" [size]="13" />
                          <span>New Note Popup</span>
                        </button>
                        <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="openNotePopup('draw')">
                          <app-icon name="pen-tool" [size]="13" />
                          <span>Draw Note</span>
                        </button>
                      </div>
                    } @else {
                      @if (availableNotesToLink().length === 0) {
                        <p class="sb-muted">No other notes available yet. Switch to "Write New" to create one.</p>
                      } @else {
                        <div class="sb-choice-row">
                          @for (n of availableNotesToLink(); track n.id) {
                            <button type="button" class="sb-choice-chip" [class.sb-choice-chip--active]="linkExistingNoteId() === n.id" (click)="linkExistingNoteId.set(linkExistingNoteId() === n.id ? '' : n.id)">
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
            </div>

            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingTaskId() ? 'check' : 'plus'" [size]="16" />
                <span>{{ editingTaskId() ? 'Save Changes' : 'Add Task' }}</span>
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- Stacked Full Notes Popup (opened from Add/Edit Task -> Write New) -->
    @if (notePopupOpen()) {
      <div class="sb-modal-backdrop sb-modal-backdrop--top" (click)="notePopupOpen.set(false)">
        <div class="sb-modal sb-modal--wide sb-modal--scroll" role="dialog" aria-modal="true" aria-label="New task note" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon [name]="notePopupTab() === 'draw' ? 'pen-tool' : 'file-text'" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>New Linked Note</h2>
                <span class="sb-modal__subtitle">Will be linked to {{ form.controls.title.value.trim() || 'this task' }}.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Close note popup" (click)="notePopupOpen.set(false)">
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <div class="sb-modal__scroll-form">
            <div class="sb-modal__scroll-body">
              <div class="sb-form-grid">
                <div class="sb-field sb-form-grid__full">
                  <label for="task-popup-note-title" class="sb-label">Title</label>
                  <input
                    id="task-popup-note-title"
                    type="text"
                    class="sb-input"
                    placeholder="e.g. Approach & Edge Cases"
                    [value]="newNoteTitle()"
                    (input)="newNoteTitle.set(val($event))"
                  />
                </div>

                <div class="sb-form-grid__full">
                  <div class="sb-seg-toggle" role="tablist" aria-label="Note mode">
                    <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="notePopupTab() === 'write'" (click)="notePopupTab.set('write')">
                      <app-icon name="file-text" [size]="15" />
                      <span>Write</span>
                    </button>
                    <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="notePopupTab() === 'draw'" (click)="notePopupTab.set('draw')">
                      <app-icon name="pen-tool" [size]="15" />
                      <span>Draw Canvas</span>
                    </button>
                  </div>
                </div>

                @if (notePopupTab() === 'write') {
                  <div class="sb-field sb-form-grid__full">
                    <label for="task-popup-note-content" class="sb-label">Markdown / Text Content</label>
                    <textarea
                      id="task-popup-note-content"
                      rows="7"
                      class="sb-textarea"
                      placeholder="Write notes, interview prep bullets, code snippets..."
                      [value]="newNoteContent()"
                      (input)="newNoteContent.set(val($event))"
                    ></textarea>
                  </div>
                } @else {
                  <div class="sb-form-grid__full">
                    <app-drawing-canvas [initialDoc]="notePopupDoc()" (docChange)="onNotePopupDrawing($event)" />
                  </div>
                }

                <div class="sb-field sb-form-grid__full">
                  <label for="task-popup-tag" class="sb-label">Tags</label>
                  <div class="checklist-add">
                    <input
                      id="task-popup-tag"
                      type="text"
                      class="sb-input"
                      placeholder="Type a tag and press Enter..."
                      [value]="notePopupTagDraft()"
                      (input)="notePopupTagDraft.set(val($event))"
                      (keydown.enter)="addNotePopupTag($event)"
                    />
                    <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="addNotePopupTag()">Add</button>
                  </div>
                  @if (notePopupTags().length > 0) {
                    <div class="sb-tag-chips">
                      @for (tag of notePopupTags(); track tag) {
                        <span class="sb-tag-chip">
                          #{{ tag }}
                          <button type="button" [attr.aria-label]="'Remove tag ' + tag" (click)="removeNotePopupTag(tag)">
                            <app-icon name="x" [size]="12" />
                          </button>
                        </span>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>

            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="button" class="sb-btn sb-btn--primary sb-btn--cta-full" (click)="saveNoteFromPopup()">
                <app-icon name="check" [size]="16" />
                <span>Save &amp; Link Note</span>
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="notePopupOpen.set(false)">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .task-search { max-width: 280px; }
      .filters-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-gap: 8px; gap: 8px; margin-bottom: var(--space-3); }
      @media (max-width: 720px) { .filters-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .task-item { display: flex; align-items: flex-start; padding: 13px 14px; }
      .task-item > .sb-check { flex-shrink: 0; margin-right: 10px; margin-top: 2px; }
      .task-item:hover { border-color: var(--border-strong); }
      .task-item__main { flex: 1; min-width: 0; cursor: pointer; }
      .task-item__main h3 { font-size: 0.91rem; font-weight: 600; margin-bottom: 5px; overflow-wrap: break-word; }
      .task-item__meta { display: flex; align-items: center; flex-wrap: wrap; }
      .task-item__meta > * { margin: 0 6px 4px 0; }
      .task-item__priority { flex-shrink: 0; margin-left: 10px; }
      .task-item__actions { opacity: 0.72; align-self: center; flex-shrink: 0; margin-left: 10px; }
      .task-item:hover .task-item__actions { opacity: 1; }
      @media (max-width: 640px) {
        .task-item { flex-wrap: wrap; }
        .task-item__main { flex: 1 1 calc(100% - 34px); }
        .task-item__priority { align-self: center; margin: 8px 0 0 30px; }
        .task-item__actions { opacity: 1; margin: 8px 0 0 auto; }
      }
      .checklist-add { display: flex; align-items: center; }
      .checklist-add .sb-input { flex: 1; min-width: 0; margin-right: 8px; }
    `
  ]
})
export class TasksComponent {
  readonly store = inject(SecondBrainStore);
  readonly notifications = inject(NotificationService);
  private readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly pendingEditId = signal<string | null>(null);

  readonly todayIso = toIsoDate();
  readonly tomorrowIso = addDays(this.todayIso, 1);

  readonly viewTabs: { id: TaskViewTab; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'week', label: 'This Week' },
    { id: 'month', label: 'This Month' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'inbox', label: 'Inbox' },
    { id: 'all', label: 'All' },
    { id: 'completed', label: 'Done' }
  ];

  readonly priorityOptions: { value: TaskPriority; label: string; hint: string }[] = [
    { value: 'low', label: 'Low', hint: 'Backlog' },
    { value: 'medium', label: 'Medium', hint: 'Normal' },
    { value: 'high', label: 'High', hint: 'Urgent' }
  ];

  readonly statusOptions: { value: TaskStatus; label: string }[] = [
    { value: 'inbox', label: 'Inbox' },
    { value: 'planned', label: 'Todo' },
    { value: 'done', label: 'Done' }
  ];

  readonly repeatOptions: { value: RepeatRule; label: string }[] = [
    { value: 'none', label: 'Once' },
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' }
  ];

  readonly activeView = signal<TaskViewTab>('all');
  readonly displayMode = signal<TaskDisplayMode>(
    (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) || this.layout.isNativeApp()
      ? 'list'
      : 'board'
  );
  readonly boardColumnIds = ['task-col-inbox', 'task-col-planned', 'task-col-done'];
  readonly searchQuery = signal('');
  readonly goalFilter = signal('');
  readonly projectFilter = signal('');
  readonly priorityFilter = signal('');
  readonly statusFilter = signal('');
  readonly sortBy = signal<'due_date' | 'priority'>('due_date');
  readonly modalOpen = signal(false);
  readonly editingTaskId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly subtasksOpen = signal(true);
  readonly newCheckTitle = signal('');
  readonly draftSubtasks = signal<string[]>([]);
  readonly reminderEnabled = signal(false);
  readonly reminderUsesDue = signal(true);
  readonly editingReminderId = signal<string | null>(null);
  readonly reminderAt = signal('');
  readonly reminderRepeat = signal<RepeatRule>('none');
  readonly taskRepeat = signal<RepeatRule>('none');
  readonly reminderHint = computed(() => {
    if (!this.reminderEnabled()) {
      return this.form.controls.due_date.value
        ? 'Notify on due date & time'
        : 'Notify me with +1h / +2h / +1d / Done actions';
    }
    const at = this.reminderAt();
    if (!at) return 'Pick a reminder date & time';
    const d = new Date(at);
    return Number.isNaN(d.getTime()) ? 'Pick a valid date & time' : `Alert at ${formatDateTime(d.toISOString())}`;
  });
  readonly noteEnabled = signal(false);
  readonly noteMode = signal<'new' | 'existing'>('new');
  readonly newNoteTitle = signal('');
  readonly newNoteContent = signal('');
  readonly linkExistingNoteId = signal('');
  readonly draftNotes = signal<DraftTaskNote[]>([]);
  readonly notePopupOpen = signal(false);
  readonly notePopupTab = signal<'write' | 'draw'>('write');
  readonly notePopupDoc = signal<DrawingDocument | null>(null);
  private notePopupThumbnail: string | null = null;
  readonly notePopupTags = signal<string[]>(['task']);
  readonly notePopupTagDraft = signal('');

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

  readonly doneCount = computed(() => this.store.tasks().filter((t) => t.status === 'done').length);
  readonly activeCount = computed(() => this.store.tasks().filter((t) => t.status !== 'done').length);
  readonly overdueCount = computed(() => this.store.tasks().filter((t) => isOverdueDate(t.due_date, t.status, t.due_time)).length);
  readonly completionPct = computed(() => {
    const total = this.store.tasks().length;
    return total === 0 ? 0 : Math.round((this.doneCount() / total) * 100);
  });
  readonly overduePct = computed(() => {
    const total = this.store.tasks().length;
    return total === 0 ? 0 : Math.round((this.overdueCount() / total) * 100);
  });

  readonly headerSubtitle = computed(() => {
    const dueToday = this.store.tasks().filter((t) => t.due_date === this.todayIso && t.status !== 'done').length;
    return `${this.activeCount()} open · ${this.doneCount()} done · ${this.store.tasks().length} total · ${dueToday} due today`;
  });

  hasActiveSearchOrFilter(): boolean {
    return Boolean(this.searchQuery().trim() || this.goalFilter() || this.projectFilter() || this.priorityFilter() || this.statusFilter());
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.goalFilter.set('');
    this.projectFilter.set('');
    this.priorityFilter.set('');
    this.statusFilter.set('');
  }

  readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date())
  );

  readonly weekStrip = computed(() => {
    const start = getStartOfWeek();
    const days = getLastNDates(7, new Date(new Date(`${start}T00:00:00`).getTime() + 6 * 86400000));
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    return days.map((iso, i) => ({ iso, label: labels[i], day: Number(iso.slice(8)), isToday: iso === this.todayIso }));
  });

  readonly miniMonthCells = computed(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const totalCells = first.getDay() + daysInMonth > 35 ? 42 : 35;
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    const out: { iso: string; day: number; inMonth: boolean; isToday: boolean; hasTask: boolean; hasOverdue: boolean }[] = [];
    const tasks = this.store.tasks();
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = toIsoDate(d);
      const onDay = tasks.filter((t) => t.due_date === iso && t.status !== 'done');
      out.push({
        iso,
        day: d.getDate(),
        inMonth: d.getMonth() === now.getMonth(),
        isToday: iso === this.todayIso,
        hasTask: onDay.length > 0,
        hasOverdue: onDay.some((t) => iso < this.todayIso)
      });
    }
    return out;
  });

  readonly focusNextTask = computed(() => {
    const open = this.store.tasks().filter((t) => t.status !== 'done');
    return [...open].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])[0] ?? null;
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
      if (view === 'today' && (t.due_date !== today || t.status === 'done' || isOverdueDate(t.due_date, t.status, t.due_time))) return false;
      if (view === 'week' && !isInCurrentWeek(t.due_date, t.status)) return false;
      if (view === 'month' && !isInCurrentMonth(t.due_date, t.status)) return false;
      if (view === 'upcoming' && (!t.due_date || t.due_date <= today || t.status === 'done')) return false;
      if (view === 'overdue' && !isOverdueDate(t.due_date, t.status, t.due_time)) return false;
      if (view === 'inbox' && (t.status !== 'inbox' || t.sub_goal_id)) return false;
      if (view === 'completed' && t.status !== 'done') return false;
      if (subGoalIdsForGoal && (!t.sub_goal_id || !subGoalIdsForGoal.has(t.sub_goal_id))) return false;
      if (projectId && t.project_id !== projectId) return false;
      if (priority && t.priority !== priority) return false;
      if (status && (status === 'planned' ? t.status !== 'planned' && t.status !== 'in_progress' : t.status !== status)) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sort === 'priority') {
        const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (diff !== 0) return diff;
      }
      const aKey = `${a.due_date || '9999-12-31'}T${a.due_time || '23:59'}`;
      const bKey = `${b.due_date || '9999-12-31'}T${b.due_time || '23:59'}`;
      return aKey.localeCompare(bKey);
    });
  });

  readonly groupedSections = computed(() => {
    const view = this.activeView();
    const list = this.filteredTasks();
    if (view !== 'all') {
      return [{ id: view, label: this.viewTabs.find((x) => x.id === view)?.label ?? 'Tasks', tasks: list }];
    }
    const today = this.todayIso;
    const overdue = list.filter((t) => isOverdueDate(t.due_date, t.status, t.due_time));
    const dueToday = list.filter((t) => t.status !== 'done' && t.due_date === today && !isOverdueDate(t.due_date, t.status, t.due_time));
    const backlog = list.filter((t) => t.status !== 'done' && !t.due_date);
    const upcoming = list.filter((t) => t.status !== 'done' && Boolean(t.due_date && t.due_date > today));
    const done = list.filter((t) => t.status === 'done');
    return [
      { id: 'overdue', label: 'Overdue', tasks: overdue },
      { id: 'today', label: 'Today', tasks: dueToday },
      { id: 'inbox', label: 'Inbox / Anytime', tasks: backlog },
      { id: 'upcoming', label: 'Upcoming', tasks: upcoming },
      { id: 'done', label: 'Completed', tasks: done }
    ].filter((g) => g.tasks.length > 0);
  });

  formatDate = formatShortDate;
  formatDT = formatDateTime;
  isOverdue = isOverdueDate;

  constructor() {
    this.route.queryParamMap.subscribe((params) => {
      const editId = params.get('edit');
      if (editId) {
        this.pendingEditId.set(editId);
      }
    });
    effect(() => {
      const editId = this.pendingEditId();
      if (!editId) return;
      const target = this.store.tasks().find((t) => t.id === editId);
      if (target) {
        this.pendingEditId.set(null);
        this.openEdit(target, true);
        void this.router.navigate([], { queryParams: {}, replaceUrl: true });
      }
    });
    effect(() => {
      if (this.layout.captureIntent() === 'task') {
        this.layout.clearCaptureIntent();
        this.openCreate();
      }
    });
    this.form.controls.due_date.valueChanges.subscribe(() => this.syncReminderToDueIfAuto());
    this.form.controls.due_time.valueChanges.subscribe(() => this.syncReminderToDueIfAuto());
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.notePopupOpen()) {
      this.notePopupOpen.set(false);
    } else if (this.modalOpen()) {
      this.modalOpen.set(false);
    }
  }

  private syncReminderToDueIfAuto(): void {
    const hasDue = Boolean(this.form.controls.due_date.value && this.form.controls.due_time.value);
    if (!hasDue && !this.editingReminderId()) {
      this.reminderEnabled.set(false);
      this.reminderAt.set('');
      return;
    }
    if (this.reminderEnabled() && this.reminderUsesDue() && this.form.controls.due_date.value) {
      this.setReminderPreset('due');
    }
  }

  onReminderAtInput(event: Event): void {
    this.reminderUsesDue.set(false);
    this.reminderAt.set(this.val(event));
  }

  async requestNotificationPermission(): Promise<void> {
    const res = await this.notifications.requestPermission();
    this.toast.info('Notifications', res === 'granted' ? 'Device alerts enabled.' : `Status: ${res}`);
  }

  tabCount(tab: TaskViewTab): number {
    const all = this.store.tasks();
    if (tab === 'today') return all.filter((t) => t.due_date === this.todayIso && t.status !== 'done' && !isOverdueDate(t.due_date, t.status, t.due_time)).length;
    if (tab === 'week') return all.filter((t) => isInCurrentWeek(t.due_date, t.status)).length;
    if (tab === 'month') return all.filter((t) => isInCurrentMonth(t.due_date, t.status)).length;
    if (tab === 'upcoming') return all.filter((t) => Boolean(t.due_date && t.due_date > this.todayIso && t.status !== 'done')).length;
    if (tab === 'overdue') return all.filter((t) => isOverdueDate(t.due_date, t.status, t.due_time)).length;
    if (tab === 'inbox') return all.filter((t) => t.status === 'inbox' && !t.sub_goal_id).length;
    if (tab === 'completed') return all.filter((t) => t.status === 'done').length;
    return all.length;
  }

  tasksInColumn(status: TaskStatus): Task[] {
    return this.filteredTasks().filter((t) =>
      status === 'planned' ? t.status === 'planned' || t.status === 'in_progress' : t.status === status
    );
  }

  async onBoardDrop(event: CdkDragDrop<Task[]>, newStatus: TaskStatus): Promise<void> {
    const task = event.item.data as Task;
    if (!task || (newStatus === 'planned' ? task.status === 'planned' || task.status === 'in_progress' : task.status === newStatus)) {
      return;
    }
    const rollup = await this.store.updateTask(task.id, { status: newStatus });
    const colLabel = this.statusOptions.find((s) => s.value === newStatus)?.label ?? newStatus;
    if (rollup.goalCompleted && rollup.goalTitle) {
      this.toast.success('Goal Completed!', `All sub-goals under "${rollup.goalTitle}" are complete.`);
    } else if (rollup.subGoalCompleted) {
      this.toast.success('Sub-goal completed', 'Every task inside this sub-goal is done.');
    } else {
      this.toast.info('Task moved', `${task.title} → ${colLabel}`);
    }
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

  subGoalOptionLabel(subGoalId: string): string {
    const sub = this.store.subGoals().find((s) => s.id === subGoalId);
    const goal = sub ? this.store.goals().find((g) => g.id === sub.goal_id) : null;
    return goal && sub ? `${goal.title} → ${sub.title}` : sub?.title ?? '';
  }

  getProjectName(projectId: string | null): string {
    return projectId ? this.store.projects().find((p) => p.id === projectId)?.title ?? '' : '';
  }

  checklistFor(taskId: string) {
    return this.store.checklistItems().filter((c) => c.task_id === taskId).sort((a, b) => a.sort_order - b.sort_order);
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
    const add = ((8 - d.getDay()) % 7) || 7;
    this.form.controls.due_date.setValue(addDays(this.todayIso, add));
  }

  setReminderPreset(mode: 'due' | '1h' | 'tonight' | 'tomorrow'): void {
    const target = new Date();
    if (mode === 'due' && this.form.controls.due_date.value) {
      const time = (this.form.controls.due_time.value || '09:00').slice(0, 5);
      const parsed = new Date(`${this.form.controls.due_date.value}T${time}:00`);
      if (!Number.isNaN(parsed.getTime())) {
        this.reminderUsesDue.set(true);
        this.reminderAt.set(toLocalDateTimeInput(parsed.toISOString()));
        return;
      }
    }
    this.reminderUsesDue.set(false);
    if (mode === '1h') {
      target.setHours(target.getHours() + 1, target.getMinutes(), 0, 0);
    } else if (mode === 'tonight') {
      target.setHours(20, 0, 0, 0);
      if (target.getTime() < Date.now()) target.setDate(target.getDate() + 1);
    } else {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    }
    this.reminderAt.set(toLocalDateTimeInput(target.toISOString()));
  }

  toggleReminderSection(): void {
    const next = !this.reminderEnabled();
    this.reminderEnabled.set(next);
    if (next) {
      if (this.form.controls.due_date.value) {
        this.setReminderPreset('due');
      } else if (!this.reminderAt()) {
        this.setReminderPreset('1h');
      }
      if (this.notifications.permission() === 'default') {
        void this.notifications.requestPermission();
      }
    }
  }

  toggleNoteSection(): void {
    const next = !this.noteEnabled();
    this.noteEnabled.set(next);
  }

  openNotePopup(tab: 'write' | 'draw' = 'write'): void {
    this.noteMode.set('new');
    this.noteEnabled.set(true);
    this.notePopupTab.set(tab);
    this.newNoteTitle.set(this.form.controls.title.value.trim() ? `${this.form.controls.title.value.trim()} — Notes` : '');
    this.newNoteContent.set('');
    this.notePopupDoc.set(null);
    this.notePopupThumbnail = null;
    this.notePopupTags.set(['task']);
    this.notePopupTagDraft.set('');
    this.notePopupOpen.set(true);
  }

  onNotePopupDrawing(event: { doc: DrawingDocument; thumbnail: string }): void {
    this.notePopupDoc.set(event.doc);
    this.notePopupThumbnail = event.thumbnail;
  }

  addNotePopupTag(event?: Event): void {
    event?.preventDefault();
    const parts = this.notePopupTagDraft().split(',').map((t) => t.trim().toLowerCase().replace(/^#+/, '')).filter(Boolean);
    if (parts.length === 0) return;
    this.notePopupTags.update((curr) => Array.from(new Set([...curr, ...parts])));
    this.notePopupTagDraft.set('');
  }

  removeNotePopupTag(tag: string): void {
    this.notePopupTags.update((curr) => curr.filter((t) => t !== tag));
  }

  removeDraftNote(index: number): void {
    this.draftNotes.update((list) => list.filter((_, i) => i !== index));
  }

  async saveNoteFromPopup(): Promise<void> {
    const title = this.newNoteTitle().trim() || `${this.form.controls.title.value.trim() || 'Task'} — Notes`;
    const content = this.newNoteContent().trim();
    const hasDrawing = Boolean(this.notePopupDoc()?.strokes?.length || this.notePopupDoc()?.texts?.length);
    const note_type: NoteType = hasDrawing && content ? 'mixed' : hasDrawing ? 'drawing' : 'text';
    const notePayload: DraftTaskNote = {
      title,
      content,
      tags: this.notePopupTags().length > 0 ? [...this.notePopupTags()] : ['task'],
      note_type,
      drawing_data: hasDrawing ? this.notePopupDoc() : null,
      drawing_thumbnail: hasDrawing ? this.notePopupThumbnail : null
    };

    const existingTaskId = this.editingTaskId();
    if (existingTaskId) {
      const raw = this.form.getRawValue();
      const subGoal = raw.sub_goal_id ? this.store.subGoals().find((sg) => sg.id === raw.sub_goal_id) : undefined;
      await this.store.createNote({
        ...notePayload,
        area_id: raw.area_id || null,
        goal_id: subGoal?.goal_id ?? null,
        sub_goal_id: raw.sub_goal_id || null,
        task_id: existingTaskId,
        project_id: raw.project_id || null,
        is_favorite: false,
        is_archived: false
      });
      this.toast.success('Note created & linked', title);
    } else {
      this.draftNotes.update((list) => [...list, notePayload]);
      this.toast.info('Note queued', 'Will link when task is saved.');
    }
    this.notePopupOpen.set(false);
    this.newNoteTitle.set('');
    this.newNoteContent.set('');
  }

  openCreate(presetStatus?: TaskStatus): void {
    this.editingTaskId.set(null);
    this.submitted.set(false);
    this.newCheckTitle.set('');
    this.draftSubtasks.set([]);
    this.subtasksOpen.set(true);
    this.reminderEnabled.set(false);
    this.reminderUsesDue.set(true);
    this.editingReminderId.set(null);
    this.reminderAt.set('');
    this.reminderRepeat.set('none');
    this.taskRepeat.set('none');
    this.noteEnabled.set(false);
    this.noteMode.set('new');
    this.newNoteTitle.set('');
    this.newNoteContent.set('');
    this.linkExistingNoteId.set('');
    this.draftNotes.set([]);
    this.notePopupOpen.set(false);
    this.form.reset({
      title: '',
      description: '',
      status: presetStatus ?? (this.activeView() === 'inbox' ? 'inbox' : 'planned'),
      priority: 'medium',
      due_date: this.activeView() === 'today' ? toIsoDate() : '',
      due_time: '',
      sub_goal_id: '',
      project_id: '',
      area_id: ''
    });
    this.modalOpen.set(true);
  }

  openEdit(task: Task, focusSubtask = false): void {
    this.editingTaskId.set(task.id);
    this.submitted.set(false);
    this.newCheckTitle.set('');
    this.draftSubtasks.set([]);
    this.subtasksOpen.set(true);
    if (focusSubtask) {
      setTimeout(() => document.getElementById('sb-subtask-input')?.focus(), 60);
    }
    const existingRem = this.reminderForTask(task.id);
    this.editingReminderId.set(existingRem?.id ?? null);
    this.reminderEnabled.set(Boolean(existingRem));
    this.reminderUsesDue.set(!existingRem);
    this.reminderAt.set(
      existingRem
        ? toLocalDateTimeInput(existingRem.status === 'snoozed' && existingRem.snoozed_until ? existingRem.snoozed_until : existingRem.remind_at)
        : ''
    );
    this.reminderRepeat.set(existingRem?.repeat_rule ?? 'none');
    this.taskRepeat.set(this.store.getTaskRepeat(task.id));
    const linkedNotes = this.notesForTask(task.id);
    this.noteEnabled.set(linkedNotes.length > 0);
    this.noteMode.set('new');
    this.newNoteTitle.set('');
    this.newNoteContent.set('');
    this.linkExistingNoteId.set('');
    this.draftNotes.set([]);
    this.notePopupOpen.set(false);
    this.form.reset({
      title: task.title,
      description: task.description,
      status: task.status === 'in_progress' ? 'planned' : task.status,
      priority: task.priority,
      due_date: task.due_date ?? '',
      due_time: task.due_time ? task.due_time.slice(0, 5) : '',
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
    if (tid) await this.store.addChecklistItem(tid, title);
    else this.draftSubtasks.update((list) => [...list, title]);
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
    if (this.form.invalid) return;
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

    const hasValidReminder =
      this.reminderEnabled() &&
      Boolean(this.reminderAt()) &&
      !Number.isNaN(new Date(this.reminderAt()).getTime());

    let taskId = this.editingTaskId();
    if (taskId) {
      await this.store.updateTask(taskId, payload);
    } else {
      const created = await this.store.createTask(
        payload,
        hasValidReminder ? { skipOverdueSync: true } : undefined
      );
      taskId = created.task.id;
      for (const subTitle of this.draftSubtasks()) {
        await this.store.addChecklistItem(taskId, subTitle);
      }
    }
    this.store.setTaskRepeat(taskId, this.taskRepeat());

    if (hasValidReminder) {
      const remindDate = new Date(this.reminderAt());
      const remind_at = remindDate.toISOString();
      const existingRemId = this.editingReminderId();
      if (existingRemId) {
        await this.store.updateReminder(existingRemId, { title: payload.title, remind_at, repeat_rule: this.reminderRepeat(), status: 'pending', snoozed_until: null });
      } else {
        await this.store.createReminder({ title: payload.title, note: payload.description ? payload.description.slice(0, 140) : 'Task reminder', remind_at, repeat_rule: this.reminderRepeat(), status: 'pending', entity_type: 'task', entity_id: taskId });
      }
    }

    const subGoal = payload.sub_goal_id ? this.store.subGoals().find((sg) => sg.id === payload.sub_goal_id) : undefined;
    for (const dn of this.draftNotes()) {
      await this.store.createNote({
        ...dn,
        area_id: payload.area_id,
        goal_id: subGoal?.goal_id ?? null,
        sub_goal_id: payload.sub_goal_id,
        task_id: taskId,
        project_id: payload.project_id,
        is_favorite: false,
        is_archived: false
      });
    }

    if (this.noteEnabled()) {
      if (this.noteMode() === 'existing' && this.linkExistingNoteId()) {
        await this.store.updateNote(this.linkExistingNoteId(), { task_id: taskId, sub_goal_id: payload.sub_goal_id, project_id: payload.project_id, area_id: payload.area_id });
      } else if (this.noteMode() === 'new' && (this.newNoteTitle().trim() || this.newNoteContent().trim())) {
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
    const ok = await this.confirm.ask({ title: 'Delete task?', message: `Delete "${task.title}"? This cannot be undone.` });
    if (!ok) return;
    await this.store.deleteTask(task.id);
    this.toast.info('Task deleted', task.title);
  }
}
