import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';

@Component({
  selector: 'app-area-detail',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, EmptyStateComponent, SkeletonLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!store.loaded() || (store.loading() && !area())) {
      <app-skeleton-loader variant="card" [count]="2" />
    } @else if (!area()) {
      <app-empty-state icon="layers" title="Area not found" description="Return to all areas." actionLabel="All Areas" (action)="back()" />
    } @else {
      @let a = area()!;
      <app-page-header [title]="a.name" [subtitle]="a.description || 'All goals, sub-goals, projects, tasks, and notes linked to this area.'" backRoute="/areas" backLabel="All Areas" />
      <div class="area-detail-grid">
        <section class="sb-card sb-card--padded">
          <h2>Goals ({{ goals().length }})</h2>
          @for (g of goals(); track g.id) {
            <a [routerLink]="['/goals', g.id]" class="detail-item">{{ g.title }}</a>
          } @empty { <p class="sb-muted">No goals linked.</p> }
        </section>
        <section class="sb-card sb-card--padded">
          <h2>Projects ({{ projects().length }})</h2>
          @for (p of projects(); track p.id) {
            <a [routerLink]="['/projects', p.id]" class="detail-item">{{ p.title }}</a>
          } @empty { <p class="sb-muted">No projects linked.</p> }
        </section>
        <section class="sb-card sb-card--padded">
          <h2>Tasks ({{ tasks().length }})</h2>
          @for (t of tasks(); track t.id) {
            <div class="detail-item">{{ t.title }}</div>
          } @empty { <p class="sb-muted">No tasks linked.</p> }
        </section>
        <section class="sb-card sb-card--padded">
          <h2>Notes ({{ notes().length }})</h2>
          @for (n of notes(); track n.id) {
            <a routerLink="/notes" class="detail-item">{{ n.title }}</a>
          } @empty { <p class="sb-muted">No notes linked.</p> }
        </section>
      </div>
    }
  `,
  styles: [
    `
      .area-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
      @media (max-width: 760px) { .area-detail-grid { grid-template-columns: 1fr; } }
      h2 { font-size: 0.95rem; margin-bottom: var(--space-3); }
      .detail-item { display: block; padding: 8px 10px; border-radius: 6px; background: var(--bg-subtle); margin-bottom: 6px; font-size: 0.875rem; }
    `
  ]
})
export class AreaDetailComponent {
  readonly id = input.required<string>();
  readonly store = inject(SecondBrainStore);
  private readonly router = inject(Router);

  readonly area = computed(() => this.store.areas().find((a) => a.id === this.id()) ?? null);
  readonly goals = computed(() => this.store.goals().filter((g) => g.area_id === this.id()));
  readonly projects = computed(() => this.store.projects().filter((p) => p.area_id === this.id()));
  readonly tasks = computed(() => this.store.tasks().filter((t) => t.area_id === this.id()));
  readonly notes = computed(() => this.store.notes().filter((n) => n.area_id === this.id()));

  back(): void { void this.router.navigateByUrl('/areas'); }
}
