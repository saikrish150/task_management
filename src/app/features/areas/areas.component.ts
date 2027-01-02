import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Area } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-areas',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, EmptyStateComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Areas" subtitle="Ongoing domains of life & career linking goals, projects, tasks, and notes.">
      <button actions type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate()">
        <app-icon name="plus" [size]="15" />
        <span>New Area</span>
      </button>
    </app-page-header>

    @if (store.areas().length === 0) {
      <app-empty-state
        icon="layers"
        title="No areas defined"
        description="Create life areas like Business, Health & Fitness, Investing, Learning, Personal, Trading, and Travel — or load sample data on the Dashboard."
        actionLabel="Create Area"
        (action)="openCreate()"
      />
    } @else {
      <div class="sb-grid-cards">
        @for (area of store.areas(); track area.id) {
          <article class="sb-card sb-card--padded sb-card--interactive area-card">
            <div class="area-card__head">
              <span class="area-dot" [style.background]="area.color"></span>
              <a [routerLink]="['/areas', area.id]" class="area-card__title"><strong>{{ area.name }}</strong></a>
              <div class="sb-row-actions">
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Edit area" (click)="openEdit(area)"><app-icon name="edit" [size]="14" /></button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete area" (click)="deleteArea(area)"><app-icon name="trash" [size]="14" /></button>
              </div>
            </div>
            <p class="sb-muted">{{ area.description || 'No description yet.' }}</p>
            <div class="area-card__stats">
              @let gc = countGoals(area.id);
              @let pc = countProjects(area.id);
              @let tc = countTasks(area.id);
              @let nc = countNotes(area.id);
              <span class="sb-badge sb-badge--neutral">{{ gc }} {{ gc === 1 ? 'goal' : 'goals' }}</span>
              <span class="sb-badge sb-badge--neutral">{{ pc }} {{ pc === 1 ? 'project' : 'projects' }}</span>
              <span class="sb-badge sb-badge--neutral">{{ tc }} {{ tc === 1 ? 'task' : 'tasks' }}</span>
              <span class="sb-badge sb-badge--neutral">{{ nc }} {{ nc === 1 ? 'note' : 'notes' }}</span>
            </div>
            <a [routerLink]="['/areas', area.id]" class="sb-btn sb-btn--secondary sb-btn--sm">Open Area</a>
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--scroll" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon name="layers" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Area' : 'New Area' }}</h2>
                <span class="sb-modal__subtitle">Organize goals, projects, and notes by domain.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>
          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
            <div class="sb-field sb-form-grid__full">
              <label for="area-name" class="sb-label">Name</label>
              <input id="area-name" type="text" formControlName="name" class="sb-input" placeholder="e.g. Learning" />
              @if (form.controls.name.invalid && submitted()) { <span class="sb-field-error">Area name is required.</span> }
            </div>
            <div class="sb-field sb-form-grid__full">
              <label for="area-desc" class="sb-label">Description</label>
              <textarea id="area-desc" rows="2" formControlName="description" class="sb-textarea"></textarea>
            </div>
            <div class="sb-field sb-form-grid__full">
              <span class="sb-label">Accent Color</span>
              <div class="sb-swatch-grid">
                @for (sw of colorPalette; track sw) {
                  <button
                    type="button"
                    class="sb-color-swatch"
                    [class.sb-color-swatch--active]="form.controls.color.value.toLowerCase() === sw.toLowerCase()"
                    [style.background]="sw"
                    [attr.aria-label]="'Select color ' + sw"
                    (click)="form.controls.color.setValue(sw)"
                  >
                    @if (form.controls.color.value.toLowerCase() === sw.toLowerCase()) {
                      <app-icon name="check" [size]="14" [strokeWidth]="3" />
                    }
                  </button>
                }
                <input id="area-color" type="color" formControlName="color" class="color-picker-dot" aria-label="Custom color" />
              </div>
            </div>
            </div>
            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon [name]="editingId() ? 'check' : 'plus'" [size]="16" /><span>Save Area</span>
              </button>
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .area-card { display: flex; flex-direction: column; }
      .area-card > * + * { margin-top: var(--space-3); }
      .area-card__head { display: flex; align-items: center; }
      .area-card__head > * + * { margin-left: var(--space-2); }
      .area-card__title { flex: 1; font-size: 1rem; }
      .area-dot { width: 10px; height: 10px; border-radius: 999px; flex-shrink: 0; }
      .area-card__stats { display: flex; flex-wrap: wrap; margin-bottom: -6px; }
      .area-card__stats > * { margin: 0 6px 6px 0; }
      .color-picker-dot { width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 1px solid var(--border-default); background: transparent; cursor: pointer; margin: 0 8px 8px 0; }
    `
  ]
})
export class AreasComponent {
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly colorPalette = ['#c9a86a', '#e6cc8c', '#b8860b', '#e5484d', '#10b981', '#60a5fa', '#a78bfa', '#9c9588'];

  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly submitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    color: ['#c9a86a']
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen() && !this.confirm.active()) {
      this.modalOpen.set(false);
    }
  }

  countGoals(id: string) { return this.store.goals().filter((g) => g.area_id === id).length; }
  countProjects(id: string) { return this.store.projects().filter((p) => p.area_id === id).length; }
  countTasks(id: string) { return this.store.tasks().filter((t) => t.area_id === id).length; }
  countNotes(id: string) { return this.store.notes().filter((n) => n.area_id === id).length; }

  openCreate(): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.form.reset({ name: '', description: '', color: '#c9a86a' });
    this.modalOpen.set(true);
  }

  openEdit(a: Area): void {
    this.editingId.set(a.id);
    this.submitted.set(false);
    this.form.reset({ name: a.name, description: a.description, color: a.color });
    this.modalOpen.set(true);
  }

  async deleteArea(area: Area): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete area?',
      message: `Delete "${area.name}"? Linked goals, projects, tasks, and notes will be kept without an area.`
    });
    if (!ok) return;
    await this.store.deleteArea(area.id);
    this.toast.info('Area deleted', area.name);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const id = this.editingId();
    if (id) {
      await this.store.updateArea(id, { name: raw.name.trim(), description: raw.description.trim(), color: raw.color });
      this.toast.success('Area updated', raw.name.trim());
    } else {
      await this.store.createArea({ name: raw.name.trim(), description: raw.description.trim(), color: raw.color, icon: 'layers' });
      this.toast.success('Area created', raw.name.trim());
    }
    this.modalOpen.set(false);
  }
}
