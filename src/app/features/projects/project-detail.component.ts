import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { ProgressRingComponent } from '../../shared/components/progress-ring/progress-ring.component';
import { formatShortDate, isOverdueDate } from '../../core/utils/date.util';

@Component({
  selector: 'app-project-detail',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, SkeletonLoaderComponent, AppIconComponent, ProgressRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!store.loaded() || (store.loading() && !project())) {
      <app-skeleton-loader variant="card" [count]="2" />
    } @else if (!project()) {
      <app-empty-state icon="folder-kanban" title="Project not found" description="It may have been deleted." actionLabel="All Projects" (action)="back()" />
    } @else {
      @let p = project()!;
      @let prog = store.getProjectProgress(p.id);
      <app-page-header [title]="p.title" [subtitle]="p.description || 'Linked tasks and delivery progress.'" backRoute="/projects" backLabel="All Projects">
        <div actions class="sb-row-actions">
          <a routerLink="/tasks" class="sb-btn sb-btn--secondary sb-btn--sm">Manage Tasks</a>
          <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="toggleArchive()">
            <app-icon name="archive" [size]="14" />
            <span>{{ p.is_archived ? 'Restore' : 'Archive' }}</span>
          </button>
          <button type="button" class="sb-btn sb-btn--danger sb-btn--sm" (click)="deleteProject()">
            <app-icon name="trash" [size]="14" />
            <span>Delete</span>
          </button>
        </div>
      </app-page-header>
      <section class="sb-card sb-card--padded" style="margin-bottom: var(--space-4)">
        <div class="sb-section-head">
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            <app-progress-ring [percent]="prog.pct" [size]="64" [strokeWidth]="5.5" />
            <div>
              <h2>Progress</h2>
              <p class="tabular-nums">{{ prog.completed }} / {{ prog.total }} {{ prog.total === 1 ? 'task' : 'tasks' }} complete</p>
            </div>
          </div>
          <div class="sb-row-actions">
            @if (p.end_date) {
              <span class="sb-badge" [class.sb-badge--danger]="isOverdue(p.end_date, p.status)" [class.sb-badge--neutral]="!isOverdue(p.end_date, p.status)">
                Due {{ formatDate(p.end_date) }}
              </span>
            }
            <span class="sb-badge sb-badge--accent">{{ p.status.replace('_', ' ') }}</span>
          </div>
        </div>
        <div class="sb-progress"><div class="sb-progress__fill" [style.width.%]="prog.pct"></div></div>
      </section>
      @if (projectTasks().length === 0) {
        <app-empty-state icon="check-square" title="No tasks linked yet" description="Assign tasks to this project from the Tasks page." actionLabel="Open Tasks" (action)="goTasks()" />
      } @else {
        <div class="sb-stack">
          @for (t of projectTasks(); track t.id) {
            <div class="sb-card proj-task">
              <button type="button" class="sb-check" [class.sb-check--done]="t.status === 'done'" (click)="store.toggleTaskDone(t.id)">
                @if (t.status === 'done') { <app-icon name="check" [size]="12" /> }
              </button>
              <span [class.sb-done-text]="t.status === 'done'">{{ t.title }}</span>
            </div>
          }
        </div>
      }
    }
  `,
  styles: [`.proj-task { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4); }`]
})
export class ProjectDetailComponent {
  readonly id = input.required<string>();
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly project = computed(() => this.store.projects().find((p) => p.id === this.id()) ?? null);
  readonly projectTasks = computed(() => this.store.tasks().filter((t) => t.project_id === this.id()));
  readonly formatDate = formatShortDate;
  readonly isOverdue = isOverdueDate;

  back(): void { void this.router.navigateByUrl('/projects'); }
  goTasks(): void { void this.router.navigateByUrl('/tasks'); }

  async toggleArchive(): Promise<void> {
    const p = this.project();
    if (!p) return;
    await this.store.updateProject(p.id, { is_archived: !p.is_archived });
    this.toast.info(p.is_archived ? 'Project restored' : 'Project archived', p.title);
  }

  async deleteProject(): Promise<void> {
    const p = this.project();
    if (!p) return;
    const ok = await this.confirm.ask({
      title: 'Delete project permanently?',
      message: `Permanently delete "${p.title}"? Linked tasks will remain as standalone tasks.`
    });
    if (!ok) return;
    await this.store.deleteProject(p.id);
    this.toast.info('Project deleted', p.title);
    await this.router.navigateByUrl('/projects');
  }
}
