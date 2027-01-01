import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { getStartOfWeek } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

const CHECKLIST_ITEMS = [
  { key: 'inbox', label: 'Clear Inbox tasks and assign dates or sub-goals' },
  { key: 'goals', label: 'Review active Goals and Sub-goal progress bars' },
  { key: 'projects', label: 'Audit Projects board statuses and next milestones' },
  { key: 'habits', label: 'Inspect 7-day habit streaks and friction points' },
  { key: 'jobs', label: 'Check Job Search follow-ups, replies, and interviews' },
  { key: 'outcomes', label: 'Lock in next week’s Top 3 Outcomes' }
];

@Component({
  selector: 'app-review',
  standalone: true,
  imports: [PageHeaderComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Weekly Review" subtitle="Reflect on execution, review job metrics, and plan next week's top 3 outcomes.">
      <button actions type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="saveReview()">
        <app-icon name="check" [size]="15" />
        <span>Save Review</span>
      </button>
    </app-page-header>

    <div class="review-layout">
      <section class="sb-card sb-card--padded">
        <div class="sb-section-head"><div><h2>Week of {{ weekStart }}</h2><p>Work through your weekly reset checklist.</p></div></div>
        <div class="sb-stack">
          @for (item of checklistDefs; track item.key) {
            <button type="button" class="check-row" (click)="toggleItem(item.key)">
              <span class="sb-check" [class.sb-check--done]="checklist()[item.key]">
                @if (checklist()[item.key]) { <app-icon name="check" [size]="12" /> }
              </span>
              <span [class.sb-done-text]="checklist()[item.key]">{{ item.label }}</span>
            </button>
          }
        </div>
      </section>

      <section class="sb-card sb-card--padded">
        <div class="sb-section-head"><div><h2>Job Search Snapshot</h2><p>Auto-counted from your pipeline + manual replies.</p></div></div>
        <div class="metrics-row">
          <div class="sb-field"><label class="sb-label">Applications this week</label><input type="number" class="sb-input tabular-nums" [value]="appsCount()" (input)="appsCount.set(+val($event))" /></div>
          <div class="sb-field"><label class="sb-label">Replies received</label><input type="number" class="sb-input tabular-nums" [value]="repliesCount()" (input)="repliesCount.set(+val($event))" /></div>
          <div class="sb-field"><label class="sb-label">Interviews</label><input type="number" class="sb-input tabular-nums" [value]="interviewsCount()" (input)="interviewsCount.set(+val($event))" /></div>
        </div>
      </section>

      <section class="sb-card sb-card--padded review-wide">
        <h2>Next Week's Top 3 Outcomes</h2>
        <div class="outcomes-grid">
          <input class="sb-input" placeholder="Outcome 1" [value]="outcome1()" (input)="outcome1.set(val($event))" />
          <input class="sb-input" placeholder="Outcome 2" [value]="outcome2()" (input)="outcome2.set(val($event))" />
          <input class="sb-input" placeholder="Outcome 3" [value]="outcome3()" (input)="outcome3.set(val($event))" />
        </div>
        <div class="sb-field" style="margin-top: var(--space-4)">
          <label for="rev-notes" class="sb-label">Reflection &amp; Journal Notes</label>
          <textarea id="rev-notes" rows="5" class="sb-textarea" placeholder="What went well? What slowed you down? What will you change?" [value]="notes()" (input)="notes.set(val($event))"></textarea>
        </div>
      </section>

      @if (store.reviews().length > 0) {
        <section class="sb-card sb-card--padded review-wide">
          <h2>Saved Review History</h2>
          <div class="sb-stack">
            @for (r of store.reviews(); track r.id) {
              <div class="hist-row">
                <div>
                  <strong>Week of {{ r.week_start }}</strong>
                  <p class="sb-muted">
                    {{ r.applications_count }} {{ r.applications_count === 1 ? 'app' : 'apps' }} ·
                    {{ r.replies_count }} {{ r.replies_count === 1 ? 'reply' : 'replies' }} ·
                    {{ r.interviews_count }} {{ r.interviews_count === 1 ? 'interview' : 'interviews' }}
                  </p>
                  @if (r.top_outcomes.length > 0) {
                    <p class="sb-muted">Outcomes: {{ r.top_outcomes.join(' • ') }}</p>
                  }
                  @if (r.notes) { <p class="sb-muted">{{ r.notes }}</p> }
                </div>
                <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" aria-label="Delete review" (click)="deleteReview(r.id, r.week_start)">
                  <app-icon name="trash" [size]="15" />
                </button>
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: [
    `
      .review-layout { display: grid; grid-template-columns: 1.2fr 1fr; gap: var(--space-4); }
      @media (max-width: 900px) { .review-layout { grid-template-columns: 1fr; } }
      .review-wide { grid-column: 1 / -1; }
      .check-row { display: flex; align-items: center; padding: 10px 12px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 0.875rem; text-align: left; transition: border-color var(--transition-fast); }
      .check-row .sb-check { margin-right: 10px; }
      .check-row:hover { border-color: var(--border-strong); }
      .metrics-row { display: grid; gap: var(--space-3); }
      .outcomes-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3); margin-top: var(--space-3); }
      @media (max-width: 720px) { .outcomes-grid { grid-template-columns: 1fr; } }
      .hist-row { display: flex; justify-content: space-between; align-items: flex-start; padding: 14px; border-radius: 12px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
      h2 { font-size: 1rem; margin-bottom: var(--space-2); }
    `
  ]
})
export class ReviewComponent {
  readonly store = inject(SecondBrainStore);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly weekStart = getStartOfWeek();
  readonly checklistDefs = CHECKLIST_ITEMS;

  readonly checklist = signal<Record<string, boolean>>({});
  readonly appsCount = signal(0);
  readonly repliesCount = signal(0);
  readonly interviewsCount = signal(0);
  readonly outcome1 = signal('');
  readonly outcome2 = signal('');
  readonly outcome3 = signal('');
  readonly notes = signal('');

  private hydratedForWeek = false;

  constructor() {
    effect(() => {
      if (!this.store.loaded() || this.hydratedForWeek) {
        return;
      }
      this.hydratedForWeek = true;
      const saved = this.store.reviews().find((r) => r.week_start === this.weekStart);
      if (saved) {
        this.checklist.set({ ...(saved.checklist ?? {}) });
        this.appsCount.set(saved.applications_count);
        this.repliesCount.set(saved.replies_count);
        this.interviewsCount.set(saved.interviews_count);
        this.outcome1.set(saved.top_outcomes?.[0] ?? '');
        this.outcome2.set(saved.top_outcomes?.[1] ?? '');
        this.outcome3.set(saved.top_outcomes?.[2] ?? '');
        this.notes.set(saved.notes ?? '');
      } else {
        this.appsCount.set(this.store.applicationsThisWeekCount());
        this.repliesCount.set(
          this.store.jobApplications().filter((j) => j.status === 'interview' || j.status === 'offer').length
        );
        this.interviewsCount.set(this.store.jobApplications().filter((j) => j.status === 'interview').length);
      }
    });
  }

  val(event: Event): string { return (event.target as HTMLInputElement | HTMLTextAreaElement).value; }

  toggleItem(key: string): void {
    this.checklist.update((m) => ({ ...m, [key]: !m[key] }));
  }

  async saveReview(): Promise<void> {
    await this.store.saveReview({
      week_start: this.weekStart,
      checklist: this.checklist(),
      top_outcomes: [this.outcome1(), this.outcome2(), this.outcome3()].map((s) => s.trim()).filter(Boolean),
      notes: this.notes().trim(),
      applications_count: this.appsCount(),
      replies_count: this.repliesCount(),
      interviews_count: this.interviewsCount()
    });
    this.toast.success('Weekly review saved', `Saved for week of ${this.weekStart}.`);
  }

  async deleteReview(id: string, week: string): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete weekly review?',
      message: `Remove the saved review entry for the week of ${week}? This cannot be undone.`
    });
    if (!ok) {
      return;
    }
    await this.store.deleteReview(id);
    if (week === this.weekStart) {
      this.checklist.set({});
      this.outcome1.set('');
      this.outcome2.set('');
      this.outcome3.set('');
      this.notes.set('');
    }
    this.toast.info('Review deleted', `Week of ${week}`);
  }
}
