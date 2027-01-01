export type IconName =
  | 'home'
  | 'target'
  | 'check-square'
  | 'bell'
  | 'folder-kanban'
  | 'flame'
  | 'file-text'
  | 'pen-tool'
  | 'layers'
  | 'calendar'
  | 'briefcase'
  | 'clipboard-check'
  | 'settings'
  | 'search'
  | 'sun'
  | 'moon'
  | 'plus'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'menu'
  | 'x'
  | 'user'
  | 'check'
  | 'alert-circle'
  | 'info'
  | 'alert-triangle'
  | 'sparkles'
  | 'more-horizontal'
  | 'arrow-right'
  | 'clock'
  | 'panel-left-close'
  | 'panel-left-open'
  | 'inbox'
  | 'command'
  | 'trash'
  | 'edit'
  | 'external-link'
  | 'filter'
  | 'download'
  | 'star'
  | 'log-out'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'mail'
  | 'shield'
  | 'arrow-up'
  | 'arrow-down'
  | 'undo'
  | 'redo'
  | 'eraser'
  | 'circle'
  | 'square'
  | 'minus'
  | 'type'
  | 'move'
  | 'zoom-in'
  | 'zoom-out'
  | 'archive'
  | 'database'
  | 'list'
  | 'layout-grid';

export interface NavItem {
  id: string;
  label: string;
  route: string;
  icon: IconName;
  badge?: string;
}

export interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'overview',
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', route: '/dashboard', icon: 'home' }
    ]
  },
  {
    id: 'execution',
    title: 'Execution',
    items: [
      { id: 'goals', label: 'Goals', route: '/goals', icon: 'target' },
      { id: 'tasks', label: 'Tasks', route: '/tasks', icon: 'check-square' },
      { id: 'reminders', label: 'Reminders', route: '/reminders', icon: 'bell' },
      { id: 'projects', label: 'Projects', route: '/projects', icon: 'folder-kanban' }
    ]
  },
  {
    id: 'knowledge',
    title: 'Knowledge & Rhythm',
    items: [
      { id: 'habits', label: 'Habits', route: '/habits', icon: 'flame' },
      { id: 'notes', label: 'Notes', route: '/notes', icon: 'file-text' },
      { id: 'areas', label: 'Areas', route: '/areas', icon: 'layers' },
      { id: 'calendar', label: 'Calendar', route: '/calendar', icon: 'calendar' }
    ]
  },
  {
    id: 'career',
    title: 'Career & Review',
    items: [
      { id: 'jobs', label: 'Job Search', route: '/jobs', icon: 'briefcase' },
      { id: 'review', label: 'Weekly Review', route: '/review', icon: 'clipboard-check' }
    ]
  }
];

export const MOBILE_PRIMARY_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Home', route: '/dashboard', icon: 'home' },
  { id: 'tasks', label: 'Tasks', route: '/tasks', icon: 'check-square' },
  { id: 'goals', label: 'Goals', route: '/goals', icon: 'target' },
  { id: 'notes', label: 'Notes', route: '/notes', icon: 'file-text' }
];
