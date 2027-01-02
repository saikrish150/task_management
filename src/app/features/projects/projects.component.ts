import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Project, TaskStatus } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { addDays, formatShortDate, isOverdueDate, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CdkDropList, CdkDrag, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Projects" subtitle="Track multi-step builds across Kanban columns or a clean list view.">
      <div actions class="sb-row-actions">
        <div class="sb-tabs">
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'board'" (click)="viewMode.set('board')">Board</button>
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'list'" (click)="viewMode.set('list')">List</button>
        </div>
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
          <app-icon name="plus" [size]="15" />
          <span>New Project</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
      <div class="sb-tabs">
        <button type="button" class="sb-tab" [class.sb-tab--active]="!showArchived()" (click)="showArchived.set(false)">Active</button>
        <button type="button" class="sb-tab" [class.sb-tab--active]="showArchived()" (click)="showArchived.set(true)">Archived</button>
      </div>
    </div>

    @if (visibleProjects().length === 0) {
      <app-empty-state
        icon="folder-kanban"
        title="No projects here"
        description="Group related tasks, deadlines, and notes into focused projects."
        actionLabel="Create Project"
        (action)="openCreate()"
      />
    } @else if (viewMode() === 'board') {
      <div class="kanban-board">
        @for (col of columns; track col.id) {
          <section
            class="kanban-col sb-card"
            cdkDropList
            [id]="col.id"
            [cdkDropListData]="projectsInColumn(col.id)"
            [cdkDropListConnectedTo]="columnIds"
            (cdkDropListDropped)="onDrop($event, col.id)"
          >
            <header class="kanban-col__head">
              <strong>{{ col.label }}</strong>
              <span class="sb-badge sb-badge--accent tabular-nums">{{ projectsInColumn(col.id).length }}</span>
            </header>
            <div class="kanban-col__items">
              @for (p of projectsInColumn(col.id); track p.id) {
                @let prog = store.getProjectProgress(p.id);
                @let areaName = getAreaName(p.area_id);
                <article class="proj-card" cdkDrag [cdkDragData]="p">
                  <div class="proj-card__head">
                    <a [routerLink]="['/projects', p.id]"><strong>{{ p.title }}</strong></a>
                    <div class="sb-row-actions">
                      <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" title="Edit project" aria-label="Edit project" (click)="openEdit(p)"><app-icon name="edit" [size]="14" /></button>
                      <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" [title]="p.is_archived ? 'Restore project' : 'Archive project'" [attr.aria-label]="p.is_archived ? 'Restore project' : 'Archive project'" (click)="toggleArchive(p)"><app-icon name="archive" [size]="14" /></button>
                      <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" title="Delete permanently" aria-label="Delete project permanently" (click)="deleteProject(p)"><app-icon name="trash" [size]="14" /></button>
                    </div>
                  </div>
                  @if (p.description) { <p class="sb-muted">{{ p.description }}</p> }
                  <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="prog.pct"></div></div>
                  <div class="proj-card__meta">
                    <span class="sb-muted tabular-nums">{{ prog.pct }}% ({{ prog.completed }}/{{ prog.total }})</span>
                    @if (areaName) { <span class="sb-badge sb-badge--neutral">{{ areaName }}</span> }
                    @if (p.end_date) {
                      <span class="sb-badge" [class.sb-badge--danger]="isOverdue(p.end_date, p.status)" [class.sb-badge--neutral]="!isOverdue(p.end_date, p.status)">
                        {{ formatDate(p.end_date) }}
                      </span>
                    }
                  </div>
                </article>
              }
            </div>
          </section>
        }
      </div>
    } @else {
      <div class="sb-stack">
        @for (p of visibleProjects(); track p.id) {
          @let prog = store.getProjectProgress(p.id);
          <article class="sb-card proj-list-row">
            <div class="proj-list-row__main">
              <a [routerLink]="['/projects', p.id]"><strong>{{ p.title }}</strong></a>
              <span class="sb-badge sb-badge--accent">{{ labelFor(p.status) }}</span>
              <span class="sb-muted tabular-nums">{{ prog.pct }}%</span>
              @if (p.end_date) { <span class="sb-muted">Due {{ formatDate(p.end_date) }}</span> }
            </div>
            <div class="sb-row-actions">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" title="Edit project" aria-label="Edit project" (click)="openEdit(p)"><app-icon name="edit" [size]="15" /></button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" [title]="p.is_archived ? 'Restore project' : 'Archive project'" [attr.aria-label]="p.is_archived ? 'Restore project' : 'Archive project'" (click)="toggleArchive(p)"><app-icon name="archive" [size]="15" /></button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" title="Delete permanently" aria-label="Delete project permanently" (click)="deleteProject(p)"><app-icon name="trash" [size]="15" /></button>
            </div>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Project' : 'New Project' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="proj-title" class="sb-label">Title</label>
              <input id="proj-title" type="text" formControlName="title" class="sb-input" />
              @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="proj-desc" class="sb-label">Description</label>
              <textarea id="proj-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
            </div>
            <div class="sb-field sb-form-grid__full">
              <span class="sb-label">Stage</span>
              <div class="sb-step-track" role="radiogroup" aria-label="Project stage">
                @for (col of columns; track col.id) {
                  <button
                    type="button"
                    class="sb-step-pill"
                    [class.sb-step-pill--active]="form.controls.status.value === col.id"
                    [class.sb-step-pill--gold]="col.id === 'done'"
                    (click)="form.controls.status.setValue(col.id)"
                  >
                    <span class="sb-step-pill__dot"></span>
                    <span>{{ col.label === 'In Progress' ? 'Active' : col.label }}</span>
                  </button>
                }
              </div>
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
            <div class="sb-field">
              <label for="proj-start" class="sb-label">Start date</label>
              <input id="proj-start" type="date" formControlName="start_date" class="sb-input" />
            </div>
            <div class="sb-field">
              <label for="proj-end" class="sb-label">End date</label>
              <input id="proj-end" type="date" formControlName="end_date" class="sb-input" />
            </div>
            <div class="sb-field sb-form-grid__full">
              <div class="sb-preset-chips" style="margin-top: 0">
                <span class="sb-muted" style="margin-right: 8px; line-height: 26px">Quick sprint:</span>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyDuration(7)">1 week</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyDuration(14)">2 weeks</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyDuration(30)">1 month</button>
                <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="applyDuration(90)">3 months</button>
              </div>
            </div>
            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Project</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .kanban-board { display: grid; grid-template-columns: repeat(4, minmax(230px, 1fr)); gap: var(--space-3); overflow-x: auto; padding-bottom: var(--space-2); }
      .kanban-col { padding: var(--space-3); min-height: 260px; display: flex; flex-direction: column; gap: var(--space-3); background: var(--bg-surface); }
      .kanban-col__head { display: flex; align-items: center; justify-content: space-between; font-size: 0.875rem; color: var(--accent-text); }
      .kanban-col__items { display: flex; flex-direction: column; gap: var(--space-2); flex: 1; }
      .proj-card { padding: var(--space-3); border-radius: var(--radius-md); background: var(--bg-card); border: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: 9px; cursor: grab; transition: border-color var(--transition-fast); }
      .proj-card:hover { border-color: var(--border-strong); }
      .proj-card__head, .proj-card__meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .proj-list-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-4); flex-wrap: wrap; }
      .proj-list-row__main { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
    `
  ]
})
export class ProjectsComponent {
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly columns: { id: TaskStatus; label: string }[] = [
    { id: 'inbox', label: 'Inbox' },
    { id: 'planned', label: 'Planned' },
    { id: 'in_progress', label: 'In Progress' },
    { id: 'done', label: 'Done' }
  ];
  readonly columnIds = this.columns.map((c) => c.id);

  readonly viewMode = signal<'board' | 'list'>('board');
  readonly showArchived = signal(false);
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly visibleProjects = computed(() =>
    this.store.projects().filter((p) => p.is_archived === this.showArchived())
  );

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    status: ['planned' as TaskStatus],
    area_id: [''],
    start_date: [''],
    end_date: ['']
  });

  formatDate = formatShortDate;
  isOverdue = isOverdueDate;

  getAreaName(areaId: string | null): string {
    return areaId ? this.store.areas().find((a) => a.id === areaId)?.name ?? '' : '';
  }

  applyDuration(days: number): void {
    const start = this.form.controls.start_date.value || toIsoDate();
    this.form.controls.start_date.setValue(start);
    this.form.controls.end_date.setValue(addDays(start, days));
  }

  projectsInColumn(status: TaskStatus): Project[] {
    return this.visibleProjects().filter((p) => p.status === status);
  }

  labelFor(status: TaskStatus): string {
    return this.columns.find((c) => c.id === status)?.label ?? status;
  }

  async onDrop(event: CdkDragDrop<Project[]>, newStatus: TaskStatus): Promise<void> {
    const project = event.item.data as Project;
    if (project && project.status !== newStatus) {
      await this.store.updateProject(project.id, { status: newStatus });
      this.toast.info('Project moved', `${project.title} → ${this.labelFor(newStatus)}`);
    }
  }

  async toggleArchive(p: Project): Promise<void> {
    await this.store.updateProject(p.id, { is_archived: !p.is_archived });
    this.toast.info(p.is_archived ? 'Project restored' : 'Project archived', p.title);
  }

  async deleteProject(p: Project): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete project permanently?',
      message: `Permanently delete "${p.title}"? Linked tasks will remain as standalone tasks.`
    });
    if (!ok) return;
    await this.store.deleteProject(p.id);
    this.toast.info('Project deleted', p.title);
  }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.form.reset({ title: '', description: '', status: 'planned', area_id: '', start_date: '', end_date: '' });
    this.modalOpen.set(true);
  }

  openEdit(p: Project): void {
    this.editingId.set(p.id);
    this.submitted.set(false);
    this.form.reset({
      title: p.title,
      description: p.description,
      status: p.status,
      area_id: p.area_id ?? '',
      start_date: p.start_date ?? '',
      end_date: p.end_date ?? ''
    });
    this.modalOpen.set(true);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const payload = {
      title: raw.title.trim(),
      description: raw.description.trim(),
      status: raw.status,
      area_id: raw.area_id || null,
      start_date: raw.start_date || null,
      end_date: raw.end_date || null,
      is_archived: false
    };
    const id = this.editingId();
    if (id) {
      await this.store.updateProject(id, payload);
      this.toast.success('Project updated', payload.title);
    } else {
      await this.store.createProject(payload);
      this.toast.success('Project created', payload.title);
    }
    this.modalOpen.set(false);
  }
}
