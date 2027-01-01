import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { getLastNDates, getStartOfWeek, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

interface CalEvent {
  id: string;
  title: string;
  type: 'task' | 'reminder' | 'goal';
  done: boolean;
  overdue: boolean;
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [PageHeaderComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Calendar" subtitle="Tasks, timed reminders, and goal milestones on a weekly or monthly grid.">
      <div actions class="sb-row-actions">
        <label class="toggle-label">
          <input type="checkbox" [checked]="showCompleted()" (change)="toggleCompleted($event)" />
          <span>Show completed</span>
        </label>
        <div class="sb-tabs">
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'month'" (click)="viewMode.set('month')">Month</button>
          <button type="button" class="sb-tab" [class.sb-tab--active]="viewMode() === 'week'" (click)="viewMode.set('week')">Week</button>
        </div>
      </div>
    </app-page-header>

    <div class="cal-layout">
      <section class="sb-card sb-card--padded">
        <div class="sb-section-head">
          <h2>{{ monthLabel() }}</h2>
          <div class="sb-row-actions">
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="shiftPeriod(-1)"><app-icon name="chevron-left" [size]="16" /></button>
            <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="jumpToday()">Today</button>
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--icon" (click)="shiftPeriod(1)"><app-icon name="chevron-right" [size]="16" /></button>
          </div>
        </div>

        <div class="cal-grid">
          @for (day of weekdayNames; track day) {
            <div class="cal-weekday">{{ day }}</div>
          }
          @for (date of visibleDates(); track date) {
            @let evs = eventsFor(date);
            <button
              type="button"
              class="cal-cell"
              [class.cal-cell--today]="date === today"
              [class.cal-cell--selected]="date === selectedDate()"
              (click)="selectedDate.set(date)"
            >
              <span class="cal-cell__num tabular-nums">{{ +date.slice(8) }}</span>
              <div class="cal-cell__dots">
                @for (ev of evs.slice(0, 3); track ev.id) {
                  <span class="ev-pill" [class]="'ev-pill ev-pill--' + ev.type" [class.ev-pill--overdue]="ev.overdue">{{ ev.title }}</span>
                }
                @if (evs.length > 3) { <small class="sb-muted">+{{ evs.length - 3 }} more</small> }
              </div>
            </button>
          }
        </div>
      </section>

      <aside class="sb-card sb-card--padded day-panel">
        <div class="sb-section-head">
          <div><h2>{{ selectedDate() }}</h2><p>{{ selectedEvents().length }} {{ selectedEvents().length === 1 ? 'item' : 'items' }} scheduled</p></div>
        </div>

        <div class="day-add-wrap">
          <div class="day-add">
            <input type="text" class="sb-input" placeholder="Quick add task for this day..." [value]="quickTitle()" (input)="onQuickInput($event)" (keydown.enter)="addQuickTask()" />
            <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="addQuickTask()">Add</button>
          </div>
          @if (quickError()) {
            <span class="sb-field-error">{{ quickError() }}</span>
          }
        </div>

        <div class="sb-stack">
          @for (ev of selectedEvents(); track ev.id) {
            <div class="day-ev">
              <span class="sb-badge" [class.sb-badge--danger]="ev.overdue || ev.type === 'reminder'" [class.sb-badge--accent]="ev.type === 'task' && !ev.overdue" [class.sb-badge--neutral]="ev.type === 'goal' && !ev.overdue">
                {{ ev.type }}
              </span>
              <span [class.sb-done-text]="ev.done">{{ ev.title }}</span>
            </div>
          } @empty {
            <p class="sb-muted">Nothing scheduled for this day.</p>
          }
        </div>
      </aside>
    </div>
  `,
  styles: [
    `
      .toggle-label { display: inline-flex; align-items: center; font-size: 0.8125rem; color: var(--text-secondary); margin-right: 10px; }
      .toggle-label input { margin-right: 6px; }
      .cal-layout { display: grid; grid-template-columns: 1.8fr 1fr; gap: var(--space-4); align-items: start; }
      @media (max-width: 960px) { .cal-layout { grid-template-columns: 1fr; } }
      .cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
      .cal-weekday { font-size: 0.7rem; font-weight: 600; color: var(--text-muted); text-align: center; padding: 6px 0; }
      .cal-cell { min-height: 78px; padding: 6px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left; overflow: hidden; transition: border-color var(--transition-fast); }
      .cal-cell:hover { border-color: var(--border-strong); }
      .cal-cell--today { border-color: var(--gold-metallic); }
      .cal-cell--today .cal-cell__num { width: 22px; height: 22px; border-radius: 999px; background: var(--gold-champagne); color: #0a0a0a; display: inline-flex; align-items: center; justify-content: center; }
      .cal-cell--selected { background: var(--bg-active); border-color: var(--gold-metallic); }
      .cal-cell__num { font-size: 0.75rem; font-weight: 600; color: var(--text-primary); }
      .cal-cell__dots { width: 100%; display: flex; flex-direction: column; gap: 2px; }
      .ev-pill { display: block; width: 100%; font-size: 0.65rem; padding: 2px 5px; border-radius: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ev-pill--task { background: var(--accent-soft); color: var(--accent-text); }
      .ev-pill--reminder, .ev-pill--overdue { background: var(--danger-soft); color: var(--red); }
      .ev-pill--goal { background: rgba(245, 214, 123, 0.14); color: var(--warning); }
      .day-add-wrap { display: flex; flex-direction: column; gap: 6px; margin-bottom: var(--space-4); }
      .day-add { display: flex; gap: 8px; }
      .day-ev { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px; background: var(--bg-subtle); font-size: 0.85rem; }
    `
  ]
})
export class CalendarComponent {
  readonly store = inject(SecondBrainStore);
  private readonly toast = inject(ToastService);

  readonly today = toIsoDate();
  readonly weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  readonly viewMode = signal<'month' | 'week'>('month');
  readonly showCompleted = signal(false);
  readonly cursorDate = signal(new Date());
  readonly selectedDate = signal(this.today);
  readonly quickTitle = signal('');
  readonly quickError = signal('');

  readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(this.cursorDate())
  );

  readonly visibleDates = computed(() => {
    const c = this.cursorDate();
    if (this.viewMode() === 'week') {
      const start = new Date(`${getStartOfWeek(c)}T00:00:00`);
      return getLastNDates(7, new Date(start.getTime() + 6 * 86400000));
    }
    const first = new Date(c.getFullYear(), c.getMonth(), 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startOffset);
    const dates: string[] = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      dates.push(toIsoDate(d));
    }
    return dates;
  });

  readonly selectedEvents = computed(() => this.eventsFor(this.selectedDate()));

  val(event: Event): string { return (event.target as HTMLInputElement).value; }
  onQuickInput(event: Event): void {
    this.quickTitle.set(this.val(event));
    if (this.quickError()) this.quickError.set('');
  }
  toggleCompleted(event: Event): void { this.showCompleted.set((event.target as HTMLInputElement).checked); }

  eventsFor(date: string): CalEvent[] {
    const incDone = this.showCompleted();
    const out: CalEvent[] = [];
    for (const t of this.store.tasks()) {
      if (t.due_date === date && (incDone || t.status !== 'done')) {
        out.push({ id: `t-${t.id}`, title: t.title, type: 'task', done: t.status === 'done', overdue: t.status !== 'done' && date < this.today });
      }
    }
    for (const r of this.store.reminders()) {
      const rDate = (r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at).slice(0, 10);
      if (rDate === date && (incDone || r.status !== 'done')) {
        out.push({ id: `r-${r.id}`, title: r.title, type: 'reminder', done: r.status === 'done', overdue: r.status !== 'done' && new Date(r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at).getTime() < Date.now() });
      }
    }
    for (const g of this.store.goals()) {
      if (g.due_date === date && (incDone || g.status !== 'completed')) {
        out.push({ id: `g-${g.id}`, title: g.title, type: 'goal', done: g.status === 'completed', overdue: g.status !== 'completed' && date < this.today });
      }
    }
    return out;
  }

  shiftPeriod(dir: number): void {
    const c = new Date(this.cursorDate());
    if (this.viewMode() === 'week') c.setDate(c.getDate() + dir * 7);
    else c.setMonth(c.getMonth() + dir);
    this.cursorDate.set(c);
  }

  jumpToday(): void {
    this.cursorDate.set(new Date());
    this.selectedDate.set(this.today);
  }

  async addQuickTask(): Promise<void> {
    const title = this.quickTitle().trim();
    if (!title) {
      this.quickError.set('Enter a task title before adding.');
      return;
    }
    this.quickError.set('');
    await this.store.createTask({
      sub_goal_id: null,
      project_id: null,
      area_id: null,
      title,
      description: '',
      status: 'planned',
      priority: 'medium',
      due_date: this.selectedDate(),
      due_time: null
    });
    this.quickTitle.set('');
    this.toast.success('Scheduled task', `Added to ${this.selectedDate()}`);
  }
}
