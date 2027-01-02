import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DrawingDocument, Note, NoteType } from '../../core/models/domain.model';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { LayoutService } from '../../core/services/layout.service';
import { MAX_ATTACHMENT_BYTES, NoteAttachment, NoteAttachmentsService } from '../../core/services/note-attachments.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';
import { DrawingCanvasComponent } from './drawing-canvas.component';

const SUGGESTED_TAGS = ['angular', 'java', 'spring', 'interview', 'system-design', 'idea'];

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
      @if (search().trim()) {
        <app-empty-state
          icon="search"
          title="No matching notes"
          [description]="noMatchDescription()"
          actionLabel="Clear Search"
          [actionIcon]="'x'"
          (action)="search.set('')"
        />
      } @else {
        <app-empty-state
          icon="file-text"
          [title]="showArchived() ? 'No archived notes' : 'No notes yet'"
          [description]="showArchived() ? 'Archived notes will appear here.' : 'Capture markdown study notes or draw system architecture sketches.'"
          [actionLabel]="showArchived() ? '' : 'Create Note'"
          (action)="openCreate('mixed')"
        />
      }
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
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" [attr.aria-label]="n.is_archived ? 'Restore note' : 'Archive note'" (click)="toggleArchive(n)"><app-icon name="archive" [size]="14" /></button>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete note" (click)="deleteNote(n)"><app-icon name="trash" [size]="14" /></button>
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
        <div class="sb-modal sb-modal--wide sb-modal--scroll" role="dialog" aria-modal="true" aria-label="Note editor" (click)="$event.stopPropagation()">
          <span class="sb-modal__handle" aria-hidden="true"></span>
          <div class="sb-modal__header">
            <div class="sb-modal__head-left">
              <span class="sb-modal__icon"><app-icon [name]="editorTab() === 'draw' ? 'pen-tool' : 'file-text'" [size]="18" /></span>
              <div class="sb-modal__title-group">
                <h2>{{ editingId() ? 'Edit Note' : 'New Note' }}</h2>
                <span class="sb-modal__subtitle">Capture thoughts, code, or canvas sketches.</span>
              </div>
            </div>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="modalOpen.set(false)"><app-icon name="x" [size]="18" /></button>
          </div>

          <form [formGroup]="form" (ngSubmit)="save()" class="sb-modal__scroll-form" novalidate>
            <div class="sb-modal__scroll-body sb-form-grid">
              <div class="sb-field sb-form-grid__full">
                <label for="note-title" class="sb-label">Title</label>
                <input id="note-title" type="text" formControlName="title" class="sb-input" placeholder="e.g. Spring Security Request Flow" />
                @if (form.controls.title.invalid && submitted()) { <span class="sb-field-error">Title is required.</span> }
              </div>

              <!-- Write / Draw Mode Toggle -->
              <div class="sb-form-grid__full">
                <div class="sb-seg-toggle" role="tablist" aria-label="Note mode">
                  <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="editorTab() === 'write'" (click)="editorTab.set('write')">
                    <app-icon name="file-text" [size]="15" />
                    <span>Write</span>
                  </button>
                  <button type="button" class="sb-seg-btn" [class.sb-seg-btn--active]="editorTab() === 'draw'" (click)="editorTab.set('draw')">
                    <app-icon name="pen-tool" [size]="15" />
                    <span>Draw Canvas</span>
                  </button>
                </div>
              </div>

              @if (editorTab() === 'write') {
                <div class="sb-field sb-form-grid__full">
                  <label for="note-content" class="sb-label">Markdown / Text Content</label>
                  <textarea id="note-content" rows="7" formControlName="content" class="sb-textarea" placeholder="Write notes, interview prep bullets, code snippets..."></textarea>
                </div>
              } @else {
                <div class="sb-form-grid__full">
                  <app-drawing-canvas [initialDoc]="drawingDoc()" (docChange)="onDrawingChange($event)" />
                </div>
              }

              <!-- Interactive Tag Chip Builder -->
              <div class="sb-field sb-form-grid__full">
                <label for="note-tag-input" class="sb-label">Tags</label>
                <div class="tag-add-row">
                  <input
                    id="note-tag-input"
                    type="text"
                    class="sb-input"
                    placeholder="Type a tag and press Enter..."
                    [value]="tagDraft()"
                    (input)="tagDraft.set(val($event))"
                    (keydown.enter)="addDraftTag($event)"
                  />
                  <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="addDraftTag()">Add</button>
                </div>
                @if (selectedTags().length > 0) {
                  <div class="sb-tag-chips">
                    @for (tag of selectedTags(); track tag) {
                      <span class="sb-tag-chip">
                        #{{ tag }}
                        <button type="button" [attr.aria-label]="'Remove tag ' + tag" (click)="removeTag(tag)">
                          <app-icon name="x" [size]="12" />
                        </button>
                      </span>
                    }
                  </div>
                }
                <div class="sb-preset-chips">
                  @for (sTag of suggestedTags; track sTag) {
                    @if (!selectedTags().includes(sTag)) {
                      <button type="button" class="sb-choice-chip sb-choice-chip--sm" (click)="toggleSuggestedTag(sTag)">+ #{{ sTag }}</button>
                    }
                  }
                </div>
              </div>

              <!-- File Attachments (Excel, Word, PDF, PPT, TXT, images, ZIP) -->
              <div class="sb-field sb-form-grid__full">
                <div class="attach-head">
                  <span class="sb-label" style="margin:0">Attachments</span>
                  <label class="sb-btn sb-btn--secondary sb-btn--sm attach-pick-btn">
                    <app-icon name="plus" [size]="13" />
                    <span>{{ uploadingFile() ? 'Uploading...' : 'Add File' }}</span>
                    <input
                      type="file"
                      multiple
                      accept=".xlsx,.xls,.csv,.doc,.docx,.pdf,.ppt,.pptx,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.zip"
                      [disabled]="uploadingFile()"
                      (change)="onFilesSelected($event)"
                      hidden
                    />
                  </label>
                </div>
                <small class="sb-muted" style="font-size:0.7rem">Excel, Word, PDF, PPT, TXT, images, or ZIP (max 10 MB each).</small>

                @if (attachments().length > 0 || pendingFiles().length > 0) {
                  <div class="attach-list">
                    @for (att of attachments(); track att.path) {
                      <div class="attach-item">
                        <app-icon name="file-text" [size]="14" />
                        <button type="button" class="attach-item__name" (click)="openAttachment(att)">
                          <span>{{ att.displayName }}</span>
                          @if (att.size) { <small class="sb-muted">{{ formatSize(att.size) }}</small> }
                        </button>
                        <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Open file" (click)="openAttachment(att)">
                          <app-icon name="external-link" [size]="13" />
                        </button>
                        <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Remove file" (click)="deleteAttachment(att)">
                          <app-icon name="trash" [size]="13" />
                        </button>
                      </div>
                    }
                    @for (pf of pendingFiles(); track $index) {
                      <div class="attach-item attach-item--pending">
                        <app-icon name="file-text" [size]="14" />
                        <div class="attach-item__name">
                          <span>{{ pf.name }}</span>
                          <small class="sb-muted">{{ formatSize(pf.size) }} · Will upload on save</small>
                        </div>
                        <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" style="width:26px;height:26px" aria-label="Remove queued file" (click)="removePendingFile($index)">
                          <app-icon name="x" [size]="13" />
                        </button>
                      </div>
                    }
                  </div>
                }
              </div>

              @if (store.areas().length > 0) {
                <div class="sb-field sb-form-grid__full">
                  <span class="sb-label">Area link</span>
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
            </div>

            <div class="sb-modal__actions sb-modal__actions--stack">
              <button type="submit" class="sb-btn sb-btn--primary sb-btn--cta-full">
                <app-icon name="check" [size]="16" /><span>Save Note</span>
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
      .note-search { max-width: 260px; }
      .note-card { display: flex; flex-direction: column; }
      .note-card > * + * { margin-top: 8px; }
      .note-card__head { display: flex; align-items: center; justify-content: space-between; }
      .note-card h3 { font-size: 0.98rem; cursor: pointer; }
      .note-thumb { width: 100%; height: 140px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border-subtle); cursor: pointer; }
      .note-excerpt { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; white-space: pre-line; }
      .tags-row { display: flex; flex-wrap: wrap; }
      .tags-row > * { margin: 0 6px 4px 0; }
      .fav-star { color: var(--gold-metallic); }
      .tag-add-row { display: flex; align-items: center; }
      .tag-add-row .sb-input { flex: 1; min-width: 0; margin-right: 8px; }
      .attach-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
      .attach-pick-btn { cursor: pointer; }
      .attach-list { display: flex; flex-direction: column; margin-top: 8px; }
      .attach-item { display: flex; align-items: center; padding: 7px 10px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); margin-bottom: 6px; }
      .attach-item app-icon { flex-shrink: 0; color: var(--accent-text); margin-right: 8px; }
      .attach-item__name { flex: 1; min-width: 0; display: flex; flex-direction: column; text-align: left; background: none; border: none; color: var(--text-primary); font-size: 0.8rem; padding: 0; cursor: pointer; }
      .attach-item__name span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .attach-item--pending { border-style: dashed; }
    `
  ]
})
export class NotesComponent {
  readonly store = inject(SecondBrainStore);
  private readonly noteAttachments = inject(NoteAttachmentsService);
  private readonly layout = inject(LayoutService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly suggestedTags = SUGGESTED_TAGS;
  readonly viewMode = signal<'grid' | 'list'>('grid');
  readonly showArchived = signal(false);
  readonly search = signal('');
  readonly modalOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly editorTab = signal<'write' | 'draw'>('write');
  readonly submitted = signal(false);
  readonly selectedTags = signal<string[]>([]);
  readonly tagDraft = signal('');
  readonly attachments = signal<NoteAttachment[]>([]);
  readonly pendingFiles = signal<File[]>([]);
  readonly uploadingFile = signal(false);
  readonly formatSize = (bytes: number) => this.noteAttachments.formatSize(bytes);

  readonly drawingDoc = signal<DrawingDocument | null>(null);
  private drawingThumbnail: string | null = null;
  private editingExistingMeta: { is_favorite: boolean; is_archived: boolean; goal_id: string | null; sub_goal_id: string | null; task_id: string | null; project_id: string | null } = {
    is_favorite: false,
    is_archived: false,
    goal_id: null,
    sub_goal_id: null,
    task_id: null,
    project_id: null
  };

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(2)]],
    content: [''],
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

  constructor() {
    effect(() => {
      const intent = this.layout.captureIntent();
      if (intent === 'note' || intent === 'drawing') {
        this.layout.clearCaptureIntent();
        this.openCreate(intent === 'drawing' ? 'drawing' : 'text');
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.modalOpen()) {
      this.modalOpen.set(false);
    }
  }

  noMatchDescription(): string {
    return `No notes matched "${this.search().trim()}". Try another keyword or clear your search.`;
  }

  val(event: Event): string { return (event.target as HTMLInputElement).value; }

  onDrawingChange(event: { doc: DrawingDocument; thumbnail: string }): void {
    this.drawingDoc.set(event.doc);
    this.drawingThumbnail = event.thumbnail;
  }

  addDraftTag(event?: Event): void {
    event?.preventDefault();
    const parts = this.tagDraft().split(',').map((t) => t.trim().toLowerCase().replace(/^#+/, '')).filter(Boolean);
    if (parts.length === 0) return;
    this.selectedTags.update((curr) => Array.from(new Set([...curr, ...parts])));
    this.tagDraft.set('');
  }

  toggleSuggestedTag(tag: string): void {
    this.selectedTags.update((curr) => (curr.includes(tag) ? curr.filter((t) => t !== tag) : [...curr, tag]));
  }

  removeTag(tag: string): void {
    this.selectedTags.update((curr) => curr.filter((t) => t !== tag));
  }

  openCreate(mode: NoteType): void {
    this.editingId.set(null);
    this.submitted.set(false);
    this.drawingDoc.set(null);
    this.drawingThumbnail = null;
    this.selectedTags.set([]);
    this.tagDraft.set('');
    this.attachments.set([]);
    this.pendingFiles.set([]);
    this.editingExistingMeta = { is_favorite: false, is_archived: false, goal_id: null, sub_goal_id: null, task_id: null, project_id: null };
    this.editorTab.set(mode === 'drawing' ? 'draw' : 'write');
    this.form.reset({ title: '', content: '', area_id: '' });
    this.modalOpen.set(true);
  }

  openEdit(n: Note): void {
    this.editingId.set(n.id);
    this.submitted.set(false);
    this.drawingDoc.set(n.drawing_data);
    this.drawingThumbnail = n.drawing_thumbnail;
    this.selectedTags.set([...n.tags]);
    this.tagDraft.set('');
    this.attachments.set([]);
    this.pendingFiles.set([]);
    void this.loadAttachments(n.id);
    this.editingExistingMeta = {
      is_favorite: n.is_favorite,
      is_archived: n.is_archived,
      goal_id: n.goal_id,
      sub_goal_id: n.sub_goal_id,
      task_id: n.task_id,
      project_id: n.project_id
    };
    this.editorTab.set(n.note_type === 'drawing' ? 'draw' : 'write');
    this.form.reset({
      title: n.title,
      content: n.content,
      area_id: n.area_id ?? ''
    });
    this.modalOpen.set(true);
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    if (this.tagDraft().trim()) {
      this.addDraftTag();
    }
    const raw = this.form.getRawValue();
    const content = raw.content.trim();
    const hasDraw = Boolean(this.drawingDoc() && (this.drawingDoc()!.strokes.length > 0 || this.drawingDoc()!.texts.length > 0));
    const note_type: NoteType = content && hasDraw ? 'mixed' : hasDraw ? 'drawing' : 'text';
    const payload = {
      title: raw.title.trim(),
      content,
      tags: this.selectedTags(),
      area_id: raw.area_id || null,
      goal_id: this.editingExistingMeta.goal_id,
      sub_goal_id: this.editingExistingMeta.sub_goal_id,
      task_id: this.editingExistingMeta.task_id,
      project_id: this.editingExistingMeta.project_id,
      drawing_data: hasDraw ? this.drawingDoc() : null,
      drawing_thumbnail: hasDraw ? this.drawingThumbnail : null,
      note_type,
      is_favorite: this.editingExistingMeta.is_favorite,
      is_archived: this.editingExistingMeta.is_archived
    };
    const id = this.editingId();
    if (id) {
      await this.store.updateNote(id, payload);
      this.toast.success('Note saved', payload.title);
    } else {
      const created = await this.store.createNote(payload);
      if (this.pendingFiles().length > 0) {
        await this.uploadQueuedFiles(created.id);
      }
      // Clear any active search/archive filter so the newly created note is immediately visible.
      if (this.search().trim()) {
        this.search.set('');
      }
      if (this.showArchived()) {
        this.showArchived.set(false);
      }
      this.toast.success('Note created', payload.title);
    }
    this.modalOpen.set(false);
  }

  private async loadAttachments(noteId: string): Promise<void> {
    const items = await this.noteAttachments.list(noteId);
    if (this.editingId() === noteId) {
      this.attachments.set(items);
    }
  }

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;

    const valid: File[] = [];
    for (const f of files) {
      if (f.size > MAX_ATTACHMENT_BYTES) {
        this.toast.error('File too large', `"${f.name}" exceeds the 10 MB limit.`);
      } else {
        valid.push(f);
      }
    }
    if (valid.length === 0) return;

    const noteId = this.editingId();
    if (!noteId) {
      this.pendingFiles.update((curr) => [...curr, ...valid]);
      return;
    }

    if (!this.noteAttachments.isAvailable) {
      this.toast.error('Not available', 'Sign in with Supabase to upload files.');
      return;
    }

    this.uploadingFile.set(true);
    try {
      for (const f of valid) {
        const res = await this.noteAttachments.upload(noteId, f);
        if (res.error) {
          this.toast.error('Upload failed', res.error);
        } else if (res.attachment) {
          this.attachments.update((curr) => [res.attachment!, ...curr]);
          this.toast.success('File attached', f.name);
        }
      }
    } finally {
      this.uploadingFile.set(false);
    }
  }

  removePendingFile(index: number): void {
    this.pendingFiles.update((curr) => curr.filter((_, i) => i !== index));
  }

  private async uploadQueuedFiles(noteId: string): Promise<void> {
    const files = this.pendingFiles();
    this.pendingFiles.set([]);
    if (!this.noteAttachments.isAvailable) {
      this.toast.error('Files not uploaded', 'Sign in with Supabase to upload attachments.');
      return;
    }
    this.uploadingFile.set(true);
    try {
      for (const f of files) {
        const res = await this.noteAttachments.upload(noteId, f);
        if (res.error) {
          this.toast.error('Upload failed', `${f.name}: ${res.error}`);
        }
      }
    } finally {
      this.uploadingFile.set(false);
    }
  }

  async openAttachment(att: NoteAttachment): Promise<void> {
    const url = await this.noteAttachments.getSignedUrl(att.path);
    if (!url) {
      this.toast.error('Could not open file', 'Unable to create download link.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async deleteAttachment(att: NoteAttachment): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete attachment?',
      message: `Remove "${att.displayName}" from this note?`
    });
    if (!ok) return;
    const res = await this.noteAttachments.remove(att.path);
    if (res.error) {
      this.toast.error('Delete failed', res.error);
      return;
    }
    this.attachments.update((curr) => curr.filter((a) => a.path !== att.path));
    this.toast.info('Attachment removed', att.displayName);
  }

  async toggleFavorite(n: Note): Promise<void> {
    await this.store.updateNote(n.id, { is_favorite: !n.is_favorite });
  }

  async toggleArchive(n: Note): Promise<void> {
    await this.store.updateNote(n.id, { is_archived: !n.is_archived });
  }

  async deleteNote(n: Note): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete note?',
      message: `Permanently delete "${n.title}"?`
    });
    if (!ok) return;
    await this.store.deleteNote(n.id);
    this.toast.info('Note deleted', n.title);
  }
}
