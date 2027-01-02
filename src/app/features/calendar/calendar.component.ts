import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SecondBrainStore } from '../../core/services/data-store.service';
import { ToastService } from '../../core/services/toast.service';
import { getLastNDates, getStartOfWeek, toIsoDate } from '../../core/utils/date.util';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

interface CalEvent {
  id: string;
  title: string;
  time: string;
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
    <app-page-header title="Calendar" subtitle="Tasks, reminders, and goal milestones with vertical timeline agenda.">
      <div actions class="sb-row-actions">
        <label class="toggle-label">
          <input type="checkbox" [checked]="showCompleted()" (change)="toggleCompleted($event)" />
          <span>Show done</span>
        </label>
        <div class="sb-seg-toggle" style="width:152px">
          <button type="button" class="sb-seg-btn" style="height:28px;font-size:0.76rem" [class.sb-seg-btn--active]="viewMode() === 'week'" (click)="viewMode.set('week')">Week</button>
          <button type="button" class="sb-seg-btn" style="height:28px;font-size:0.76rem" [class.sb-seg-btn--active]="viewMode() === 'month'" (click)="viewMode.set('month')">Month</button>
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
          @for (day of weekdayNames; track day) { <div class="cal-weekday">{{ day }}</div> }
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
                  <span class="ev-dot" [class.ev-dot--red]="ev.overdue" [class.ev-dot--gold]="!ev.overdue"></span>
                }
              </div>
              <div class="cal-cell__pills">
                @for (ev of evs.slice(0, 2); track ev.id) {
                  <span class="ev-pill" [class]="'ev-pill ev-pill--' + ev.type" [class.ev-pill--overdue]="ev.overdue">{{ ev.title }}</span>
                }
              </div>
            </button>
          }
        </div>
      </section>

      <!-- Image 2 & 7 Agenda Panel with Vertical Timeline Rail -->
      <aside class="sb-card sb-card--padded">
        <div class="sb-section-head">
          <div>
            <h2>{{ selectedDateLabel() }}</h2>
            <p class="tabular-nums">{{ selectedEvents().length }} {{ selectedEvents().length === 1 ? 'item' : 'items' }} scheduled</p>
          </div>
        </div>

        <div class="day-add-wrap">
          <div class="day-add">
            <input type="text" class="sb-input" placeholder="Quick add task for this day..." [value]="quickTitle()" (input)="onQuickInput($event)" (keydown.enter)="addQuickTask()" />
            <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="addQuickTask()">Add</button>
          </div>
          <div class="day-add-rem">
            <button
              type="button"
              class="sb-choice-chip sb-choice-chip--sm"
              [class.sb-choice-chip--active]="quickReminderEnabled()"
              (click)="quickReminderEnabled.set(!quickReminderEnabled())"
            >
              <app-icon name="bell" [size]="12" />
              <span>{{ quickReminderEnabled() ? 'Reminder on' : 'Add reminder' }}</span>
            </button>
            @if (quickReminderEnabled()) {
              <input
                type="time"
                class="sb-input day-add-rem__time"
                aria-label="Reminder time"
                [value]="quickReminderTime()"
                (input)="quickReminderTime.set(val($event))"
              />
            }
          </div>
          @if (quickError()) { <span class="sb-field-error">{{ quickError() }}</span> }
        </div>

        @if (selectedEvents().length === 0) {
          <p class="sb-muted">Nothing scheduled for this day.</p>
        } @else {
          <div class="sb-timeline">
            @for (ev of selectedEvents(); track ev.id) {
              <div class="sb-timeline__item">
                <span class="sb-timeline__time tabular-nums" [class.sb-overdue]="ev.overdue">{{ ev.time || 'All day' }}</span>
                <div class="sb-timeline__rail">
                  <span class="sb-timeline__dot" [class.sb-timeline__dot--red]="ev.overdue"></span>
                </div>
                <div class="sb-timeline__card" [class.sb-timeline__card--overdue]="ev.overdue">
                  <div style="display:flex;align-items:center;justify-content:space-between;">
                    <strong style="font-size:0.86rem" [class.sb-done-text]="ev.done">{{ ev.title }}</strong>
                    <span class="sb-badge" [class.sb-badge--danger]="ev.overdue" [class.sb-badge--accent]="!ev.overdue && (ev.type === 'task' || ev.type === 'reminder')" [class.sb-badge--neutral]="ev.type === 'goal' && !ev.overdue">
                      {{ ev.overdue ? 'Overdue' : ev.type }}
                    </span>
                  </div>
                </div>
              </div>
            }
          </div>
        }
      </aside>
    </div>
  `,
  styles: [
    `
      .toggle-label { display: inline-flex; align-items: center; font-size: 0.78rem; color: var(--text-secondary); margin-right: 10px; }
      .toggle-label input { margin-right: 6px; }
      .cal-layout { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr); grid-gap: 16px; gap: 16px; align-items: start; }
      @media (max-width: 960px) { .cal-layout { grid-template-columns: minmax(0, 1fr); } }
      .cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-gap: 4px; gap: 4px; }
      .cal-weekday { font-size: 0.68rem; font-weight: 600; color: var(--text-muted); text-align: center; padding: 6px 0; }
      .cal-cell { min-height: 66px; padding: 6px 4px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); display: flex; flex-direction: column; align-items: center; text-align: left; overflow: hidden; }
      @media (min-width: 720px) { .cal-cell { min-height: 82px; align-items: flex-start; padding: 6px; } }
      .cal-cell--today .cal-cell__num { width: 24px; height: 24px; border-radius: 999px; background: var(--gold-champagne); color: #0a0a0a; display: inline-flex; align-items: center; justify-content: center; }
      .cal-cell--selected { background: var(--bg-active); border-color: var(--gold-metallic); }
      .cal-cell__num { font-size: 0.76rem; font-weight: 600; color: var(--text-primary); }
      .cal-cell__dots { display: flex; margin-top: 4px; }
      .cal-cell__pills { display: none; width: 100%; margin-top: 4px; }
      @media (min-width: 720px) { .cal-cell__dots { display: none; } .cal-cell__pills { display: flex; flex-direction: column; } }
      .ev-dot { width: 5px; height: 5px; border-radius: 50%; margin: 0 1.5px; }
      .ev-dot--gold { background: var(--gold-champagne); }
      .ev-dot--red { background: var(--red); }
      .ev-pill { display: block; width: 100%; font-size: 0.64rem; padding: 2px 5px; margin-bottom: 2px; border-radius: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ev-pill--task { background: var(--accent-soft); color: var(--accent-text); }
      .ev-pill--reminder { background: rgba(214, 184, 122, 0.22); color: var(--gold-bright); }
      .ev-pill--overdue { background: var(--danger-soft); color: var(--red); }
      .ev-pill--goal { background: rgba(245, 214, 123, 0.14); color: var(--warning); }
      .day-add-wrap { display: flex; flex-direction: column; margin-bottom: 14px; }
      .day-add { display: flex; }
      .day-add .sb-input { flex: 1; min-width: 0; margin-right: 8px; }
      .day-add-rem { display: flex; align-items: center; margin-top: 8px; }
      .day-add-rem__time { width: 118px; height: 28px; padding: 2px 8px; font-size: 0.76rem; margin-left: 4px; }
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
  readonly quickReminderEnabled = signal(false);
  readonly quickReminderTime = signal('09:00');

  readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(this.cursorDate())
  );

  readonly selectedDateLabel = computed(() => {
    const d = new Date(`${this.selectedDate()}T00:00:00`);
    return Number.isNaN(d.getTime())
      ? this.selectedDate()
      : new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).format(d);
  });

  readonly visibleDates = computed(() => {
    const c = this.cursorDate();
    if (this.viewMode() === 'week') {
      const start = new Date(`${getStartOfWeek(c)}T00:00:00`);
      return getLastNDates(7, new Date(start.getTime() + 6 * 86400000));
    }
    const first = new Date(c.getFullYear(), c.getMonth(), 1);
    const daysInMonth = new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7;
    const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startOffset);
    const dates: string[] = [];
    for (let i = 0; i < totalCells; i++) {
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
        out.push({ id: `t-${t.id}`, title: t.title, time: t.due_time ? t.due_time.slice(0, 5) : '', type: 'task', done: t.status === 'done', overdue: t.status !== 'done' && date < this.today });
      }
    }
    for (const r of this.store.reminders()) {
      const rIso = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
      const dt = new Date(rIso);
      const rDate = Number.isNaN(dt.getTime()) ? rIso.slice(0, 10) : toIsoDate(dt);
      if (rDate === date && (incDone || r.status !== 'done')) {
        const time = Number.isNaN(dt.getTime()) ? '' : new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(dt);
        out.push({ id: `r-${r.id}`, title: r.title, time, type: 'reminder', done: r.status === 'done', overdue: r.status !== 'done' && dt.getTime() < Date.now() });
      }
    }
    for (const g of this.store.goals()) {
      if (g.due_date === date && (incDone || g.status !== 'completed')) {
        out.push({ id: `g-${g.id}`, title: g.title, time: '', type: 'goal', done: g.status === 'completed', overdue: g.status !== 'completed' && date < this.today });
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
    const dueTime = this.quickReminderEnabled() ? (this.quickReminderTime() || '09:00').slice(0, 5) : null;
    const created = await this.store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title, description: '', status: 'planned', priority: 'medium', due_date: this.selectedDate(), due_time: dueTime });
    if (this.quickReminderEnabled()) {
      const remindDate = new Date(`${this.selectedDate()}T${dueTime}:00`);
      if (!Number.isNaN(remindDate.getTime())) {
        await this.store.createReminder({ title, note: 'Calendar task reminder', remind_at: remindDate.toISOString(), repeat_rule: 'none', status: 'pending', entity_type: 'task', entity_id: created.task.id });
      }
    }
    this.quickTitle.set('');
    this.quickReminderEnabled.set(false);
    this.toast.success('Scheduled task', dueTime ? `Added to ${this.selectedDate()} · Reminder ${dueTime}` : `Added to ${this.selectedDate()}`);
  }
}
