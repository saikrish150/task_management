import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { LayoutService } from '../../../core/services/layout.service';
import { SecondBrainStore } from '../../../core/services/data-store.service';
import { ThemeService } from '../../../core/services/theme.service';
import { IconName, NAV_SECTIONS } from '../../../core/models/navigation.model';
import { AppIconComponent } from '../icon/icon.component';

interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  icon: IconName;
  group: string;
  route?: string;
  action?: () => void;
}

@Component({
  selector: 'app-search-palette',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.searchOpen()) {
      <div class="palette-backdrop" (click)="layout.closeSearch()">
        <div class="palette sb-card" role="dialog" aria-modal="true" aria-label="Global search" (click)="$event.stopPropagation()">
          <div class="palette__input-row">
            <app-icon name="search" [size]="18" />
            <input
              #searchInput
              type="text"
              class="palette__input"
              placeholder="Search goals, sub-goals, tasks, projects, notes, reminders..."
              [value]="query()"
              (input)="onQueryChange($event)"
              (keydown)="onKeydown($event)"
            />
            <span class="sb-kbd">ESC</span>
          </div>

          <div class="palette__list">
            @if (filteredItems().length === 0) {
              <div class="palette__empty">No matches for "{{ query() }}".</div>
            } @else {
              @for (item of filteredItems().slice(0, 24); track item.id; let idx = $index) {
                <button
                  type="button"
                  class="palette__item"
                  [class.palette__item--active]="idx === activeIndex()"
                  (mouseenter)="activeIndex.set(idx)"
                  (click)="executeItem(item)"
                >
                  <span class="palette__item-icon"><app-icon [name]="item.icon" [size]="15" /></span>
                  <span class="palette__item-body">
                    <span class="palette__item-title">{{ item.title }}</span>
                    <span class="palette__item-subtitle">{{ item.subtitle }}</span>
                  </span>
                  <span class="sb-badge sb-badge--neutral">{{ item.group }}</span>
                </button>
              }
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .palette-backdrop { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: var(--z-modal); background: var(--backdrop); backdrop-filter: blur(8px); display: flex; align-items: flex-start; justify-content: center; padding: 11vh var(--space-4) var(--space-4); }
      .palette { width: 100%; max-width: 600px; overflow: hidden; background: var(--bg-glass); backdrop-filter: blur(18px); border: 1px solid var(--border-default); border-radius: var(--radius-lg); box-shadow: var(--shadow-lg); }
      .palette__input-row { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--border-subtle); color: var(--accent-text); }
      .palette__input { flex: 1; background: transparent; border: none; font-size: 0.9375rem; color: var(--text-primary); }
      .palette__input:focus { outline: none; }
      .palette__list { max-height: 380px; overflow-y: auto; padding: 8px; }
      .palette__item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 9px 10px; border-radius: 10px; text-align: left; transition: background-color var(--transition-fast); }
      .palette__item--active, .palette__item:hover { background: var(--bg-active); }
      .palette__item-icon { width: 30px; height: 30px; border-radius: 7px; background: var(--bg-subtle); color: var(--text-secondary); display: flex; align-items: center; justify-content: center; }
      .palette__item--active .palette__item-icon { background: var(--accent-soft); color: var(--accent-text); }
      .palette__item-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .palette__item-title { font-size: 0.875rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .palette__item-subtitle { font-size: 0.75rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .palette__empty { padding: 32px; text-align: center; color: var(--text-muted); font-size: 0.875rem; }
    `
  ]
})
export class SearchPaletteComponent {
  readonly layout = inject(LayoutService);
  private readonly store = inject(SecondBrainStore);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly query = signal('');
  readonly activeIndex = signal(0);

  private readonly allItems = computed<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];

    for (const g of this.store.goals()) {
      items.push({ id: `g-${g.id}`, title: g.title, subtitle: g.description || 'Goal', icon: 'target', group: 'Goal', route: `/goals/${g.id}` });
    }
    for (const sg of this.store.subGoals()) {
      items.push({ id: `sg-${sg.id}`, title: sg.title, subtitle: 'Sub-goal', icon: 'layers', group: 'Sub-goal', route: `/goals/${sg.goal_id}` });
    }
    for (const t of this.store.tasks()) {
      const bc = this.store.getTaskBreadcrumb(t);
      items.push({ id: `t-${t.id}`, title: t.title, subtitle: bc.goalTitle ? `${bc.goalTitle} → ${bc.subGoalTitle}` : 'Task', icon: 'check-square', group: 'Task', route: '/tasks' });
    }
    for (const p of this.store.projects()) {
      items.push({ id: `p-${p.id}`, title: p.title, subtitle: p.status.replace('_', ' '), icon: 'folder-kanban', group: 'Project', route: `/projects/${p.id}` });
    }
    for (const n of this.store.notes()) {
      items.push({ id: `n-${n.id}`, title: n.title, subtitle: n.tags.join(', ') || n.note_type, icon: 'file-text', group: 'Note', route: '/notes' });
    }
    for (const r of this.store.reminders()) {
      items.push({ id: `r-${r.id}`, title: r.title, subtitle: r.note || 'Reminder', icon: 'bell', group: 'Reminder', route: '/reminders' });
    }
    for (const sec of NAV_SECTIONS) {
      for (const nav of sec.items) {
        items.push({ id: `nav-${nav.id}`, title: nav.label, subtitle: `Navigate to ${nav.label}`, icon: nav.icon, group: 'Page', route: nav.route });
      }
    }
    items.push({
      id: 'act-theme',
      title: `Switch to ${this.theme.isDark() ? 'Light' : 'Dark'} Theme`,
      subtitle: 'Toggle appearance',
      icon: this.theme.isDark() ? 'sun' : 'moon',
      group: 'Action',
      action: () => this.theme.toggleTheme()
    });
    return items;
  });

  readonly filteredItems = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q
      ? this.allItems().filter((i) => i.title.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q) || i.group.toLowerCase().includes(q))
      : this.allItems().slice(0, 14);
  });

  constructor() {
    effect(() => {
      if (this.layout.searchOpen()) {
        this.query.set('');
        this.activeIndex.set(0);
        queueMicrotask(() => this.searchInput()?.nativeElement.focus());
      }
    });
  }

  onQueryChange(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.activeIndex.set(0);
  }

  onKeydown(event: KeyboardEvent): void {
    const items = this.filteredItems().slice(0, 24);
    if (event.key === 'Escape') { this.layout.closeSearch(); return; }
    if (event.key === 'ArrowDown' && items.length) { event.preventDefault(); this.activeIndex.update((i) => (i + 1) % items.length); }
    if (event.key === 'ArrowUp' && items.length) { event.preventDefault(); this.activeIndex.update((i) => (i - 1 + items.length) % items.length); }
    if (event.key === 'Enter' && items.length) { event.preventDefault(); this.executeItem(items[this.activeIndex()] ?? items[0]); }
  }

  executeItem(item: SearchResultItem): void {
    this.layout.closeSearch();
    if (item.route) void this.router.navigateByUrl(item.route);
    else item.action?.();
  }
}
