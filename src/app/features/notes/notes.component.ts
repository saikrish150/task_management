import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DrawingDocument, Note, NoteType } from '../../core/models/domain.model';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { DrawingCanvasComponent } from './drawing-canvas.component';

@Component({
  selector: 'app-notes',
  standalone: true,
  imports: [ReactiveFormsModule, PageHeaderComponent, EmptyStateComponent, AppIconComponent, DrawingCanvasComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Notes &amp; Canvas" subtitle="Write notes, sketch diagrams, or combine both with tags, favorites, and PNG export.">
      <div actions class="sb-row-actions">
        <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="openCreate('drawing')">
          <app-icon name="pen-tool" [size]="14" />
          <span>New Drawing</span>
        </button>
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="openCreate('text')">
          <app-icon name="plus" [size]="15" />
          <span>New Note</span>
        </button>
      </div>
    </app-page-header>

    <div class="sb-toolbar">
      <div class="sb-row-actions">
        <div class="sb-tabs">
          <button type="button" class="sb-tab" [class.sb-tab--active]="!showArchived()" (click)="showArchived.set(false)">Active</button>
          <button type="button" class="sb-tab" [class.sb-tab--active]="showArchived()" (click)="showArchived.set(true)">Archived</button>
        </div>
        <div class="sb-tabs">
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'grid'" (click)="viewMode.set('grid')"><app-icon name="layout-grid" [size]="14" /></button>
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'list'" (click)="viewMode.set('list')"><app-icon name="list" [size]="14" /></button>
        </div>
      </div>
      <input type="search" class="sb-input note-search" placeholder="Search notes or tags..." [value]="search()" (input)="search.set(val($event))" />
    </div>

    @if (filteredNotes().length === 0) {
      <app-empty-state
        icon="file-text"
        title="No notes yet"
        description="Capture markdown study notes or draw system architecture sketches."
        actionLabel="Create Note"
        (action)="openCreate('mixed')"
      />
    } @else {
      <div [class]="viewMode() === 'grid' ? 'sb-grid-cards' : 'sb-stack'">
        @for (n of filteredNotes(); track n.id) {
          <article class="sb-card sb-card--padded sb-card--interactive note-card">
            @if (n.drawing_thumbnail && viewMode() === 'grid') {
              <img class="note-thumb" [src]="n.drawing_thumbnail" [alt]="n.title" (click)="openEdit(n)" />
            }
            <div class="note-card__head">
              <span class="sb-badge sb-badge--neutral">
                <app-icon [name]="n.note_type === 'drawing' ? 'pen-tool' : 'file-text'" [size]="12" />
                <span>{{ n.note_type }}</span>
              </span>
              <div class="sb-row-actions">
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" [attr.aria-label]="n.is_favorite ? 'Unfavorite' : 'Favorite'" (click)="toggleFavorite(n)">
                  <app-icon name="star" [size]="14" [class.fav-star]="n.is_favorite" />
                </button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="toggleArchive(n)"><app-icon name="archive" [size]="14" /></button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="store.deleteNote(n.id)"><app-icon name="trash" [size]="14" /></button>
              </div>
            </div>
            <h3 (click)="openEdit(n)">{{ n.title }}</h3>
            @if (n.content) { <p class="sb-muted note-excerpt" (click)="openEdit(n)">{{ n.content }}</p> }
            @if (n.tags.length > 0) {
              <div class="tags-row">
                @for (tag of n.tags; track tag) { <span class="sb-badge sb-badge--accent">#{{ tag }}</span> }
              </div>
            }
          </article>
        }
      </div>
    }

    @if (modalOpen()) {
      <div class="sb-modal-backdrop" (click)="modalOpen.set(false)">
        <div class="sb-modal sb-modal--wide" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="sb-modal__header">
            <h2>{{ editingId() ? 'Edit Note' : 'New Note' }}</h2>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>

          <form [formGroup]="form" (ngSubmit)="save()" class="sb-form-grid" novalidate>
            <div class="sb-field sb-form-grid__full">
              <label for="note-title" class="sb-label">Title</label>
              <input id="note-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Spring Security Request Flow" />
              @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
            </div>

            <div class="sb-field">
              <label for="note-tags" class="sb-label">Tags (comma separated)</label>
              <input id="note-tags" type="text" formControlName="tags" class="sb-input" placeholder="angular, java, diagram" />
            </div>

            <div class="sb-field">
              <label for="note-area" class="sb-label">Area link</label>
              <select id="note-area" formControlName="area_id" class="sb-select">
                <option value="">No area</option>
                @for (a of store.areas(); track a.id) { <option [value]="a.id">{{ a.name }}</option> }
              </select>
            </div>

            <div class="sb-form-grid__full">
              <div class="sb-tabs">
                <button type="button" class="sb-tab" [class.sb-tab--active]="editorTab() === 'write'" (click)="editorTab.set('write')">Write</button>
                <button type="button" class="sb-tab" [class.sb-tab--active]="editorTab() === 'draw'" (click)="editorTab.set('draw')">Draw</button>
              </div>
            </div>

            @if (editorTab() === 'write') {
              <div class="sb-field sb-form-grid__full">
                <label for="note-content" class="sb-label">Markdown / Text Content</label>
                <textarea id="note-content" rows="9" formControlName="content" class="sb-textarea" placeholder="Write notes, interview prep bullets, code snippets..."></textarea>
              </div>
            } @else {
              <div class="sb-form-grid__full">
                <app-drawing-canvas [initialDoc]="drawingDoc()" (docChange)="onDrawingChange($event)" />
              </div>
            }

            <div class="sb-modal__actions sb-form-grid__full">
              <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="modalOpen.set(false)">Cancel</button>
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--sm">Save Note</button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .note-search { max-width: 260px; }
      .note-card { display: flex; flex-direction: column; gap: 8px; }
      .note-card__head { display: flex; align-items: center; justify-content: space-between; }
      .note-card h3 { font-size: 0.98rem; cursor: pointer; }
      .note-thumb { width: 100%; height: 140px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border-subtle); cursor: pointer; }
      .note-excerpt { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; white-space: pre-line; }
      .tags-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .fav-star { color: var(--accent); }
    `
  ]
})
export class NotesComponent {
  readonly store = inject(SecondBrainStore);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly viewMode = signal<'grid' | 'list'>('grid');
  readonly showArchived = signal(false);
  readonly search = signal('');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly editorTab = signal<'write' | 'draw'>('write');
  readonly submitted = signal(false);

  readonly drawingDoc = signal<DrawingDocument | null>(null);
  private drawingThumbnail: string | null = null;

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    content: [''],
    tags: [''],
    area_id: ['']
  });

  readonly filteredNotes = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.store
      .notes()
      .filter((n) => n.is_archived === this.showArchived())
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite) || b.updated_at.localeCompare(a.updated_at));
  });

  val(event: Event): string { return (event.target as HTMLInputElement).value; }

  onDrawingChange(event: { doc: DrawingDocument; thumbnail: string }): void {
    this.drawingDoc.set(event.doc);
    this.drawingThumbnail = event.thumbnail;
  }

  openCreate(mode: NoteType): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.drawingDoc.set(null);
    this.drawingThumbnail = null;
    this.editorTab.set(mode === 'drawing' ? 'draw' : 'write');
    this.form.reset({ title: '', content: '', tags: '', area_id: '' });
    this.modalOpen.set(true);
  }

  openEdit(n: Note): void {
    this.editingId.set(n.id);
    this.submitted.set(false);
    this.drawingDoc.set(n.drawing_data);
    this.drawingThumbnail = n.drawing_thumbnail;
    this.editorTab.set(n.note_type === 'drawing' ? 'draw' : 'write');
    this.form.reset({
      title: n.title,
      content: n.content,
      tags: n.tags.join(', '),
      area_id: n.area_id ?? ''
    });
    this.modalOpen.set(true);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const content = raw.content.trim();
    const hasDraw = Boolean(this.drawingDoc() && (this.drawingDoc()!.strokes.length > 0 || this.drawingDoc()!.texts.length > 0));
    const note_type: NoteType = content && hasDraw ? 'mixed' : hasDraw ? 'drawing' : 'text';
    const tags = raw.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const payload = {
      title: raw.title.trim(),
      content,
      tags,
      area_id: raw.area_id || null,
      goal_id: null,
      sub_goal_id: null,
      task_id: null,
      project_id: null,
      drawing_data: hasDraw ? this.drawingDoc() : null,
      drawing_thumbnail: hasDraw ? this.drawingThumbnail : null,
      note_type,
      is_favorite: false,
      is_archived: false
    };
    const id = this.editingId();
    if (id) {
      await this.store.updateNote(id, payload);
      this.toast.success('Note saved', payload.title);
    } else {
      await this.store.createNote(payload);
      this.toast.success('Note created', payload.title);
    }
    this.modalOpen.set(false);
  }

  async toggleFavorite(n: Note): Promise<void> {
    await this.store.updateNote(n.id, { is_favorite: !n.is_favorite });
  }

  async toggleArchive(n: Note): Promise<void> {
    await this.store.updateNote(n.id, { is_archived: !n.is_archived });
  }
}
