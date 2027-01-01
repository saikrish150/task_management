import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-project-detail',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!project()) {
      <app-empty-state icon="folder-kanban" title="Project not found" description="It may have been deleted." actionLabel="All Projects" (action)="back()" />
    } @else {
      @let p = project()!;
      @let prog = store.getProjectProgress(p.id);
      <app-page-header [title]="p.title" [subtitle]="p.description || 'Linked tasks and delivery progress.'" backRoute="/projects" backLabel="All Projects">
        <a actions routerLink="/tasks" class="sb-btn sb-btn--secondary sb-btn--sm">Manage Tasks</a>
      </app-page-header>
      <section class="sb-card sb-card--padded" style="margin-bottom: var(--space-4)">
        <div class="sb-section-head">
          <div><h2>Progress</h2><p class="tabular-nums">{{ prog.completed }} / {{ prog.total }} tasks complete ({{ prog.pct }}%)</p></div>
          <span class="sb-badge sb-badge--accent">{{ p.status.replace('_', ' ') }}</span>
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
  private readonly router = inject(Router);

  readonly project = computed(() => this.store.projects().find((p) => p.id === this.id()) ?? null);
  readonly projectTasks = computed(() => this.store.tasks().filter((t) => t.project_id === this.id()));

  back(): void { void this.router.navigateByUrl('/projects'); }
  goTasks(): void { void this.router.navigateByUrl('/tasks'); }
}
