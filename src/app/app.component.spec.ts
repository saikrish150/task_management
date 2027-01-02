import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { ThemeService } from './core/services/theme.service';
import { ToastService } from './core/services/toast.service';
import { LayoutService } from './core/services/layout.service';
import { NotificationService } from './core/services/notification.service';
import { AuthService } from './core/services/auth.service';
import { SecondBrainStore } from './core/services/data-store.service';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { addDays, getNextWeekRange, hashToNotificationId, isInCurrentMonth, isInCurrentWeek, isInNextWeek, isOverdueDate, makeId, toIsoDate } from './core/utils/date.util';
import { LoginComponent } from './features/auth/login/login.component';
import { SignupComponent } from './features/auth/signup/signup.component';
import { JobsComponent } from './features/jobs/jobs.component';
import { CalendarComponent } from './features/calendar/calendar.component';
import { ReviewComponent } from './features/review/review.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { GoalsComponent } from './features/goals/goals.component';
import { HabitsComponent } from './features/habits/habits.component';
import { GoalDetailComponent } from './features/goals/goal-detail.component';
import { TasksComponent } from './features/tasks/tasks.component';
import { cloneDrawingDoc } from './features/notes/drawing-canvas.component';
import { ConfirmDialogService } from './core/services/confirm-dialog.service';
import { GoalPrefsService } from './core/services/goal-prefs.service';
import { HabitPrefsService } from './core/services/habit-prefs.service';
import { NotesComponent } from './features/notes/notes.component';
import { RemindersComponent } from './features/reminders/reminders.component';
import { SidebarComponent } from './shared/layout/sidebar/sidebar.component';
import { NAV_SECTIONS } from './core/models/navigation.model';
import { getStartOfWeek } from './core/utils/date.util';
import { routes } from './app.routes';

describe('Second Brain — Full Functional Test Suite', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AppComponent, LoginComponent, SignupComponent],
      providers: [provideRouter(routes)]
    }).compileComponents();
  });

  function enableIsolatedStoreMode(): { auth: AuthService; store: SecondBrainStore } {
    const auth = TestBed.inject(AuthService);
    const store = TestBed.inject(SecondBrainStore);
    // Simulate isolated in-memory local user mode for unit tests without writing to live Supabase
    auth.localMode.set(true);
    spyOn(auth, 'currentUserId').and.returnValue('test-user-id');
    return { auth, store };
  }

  it('creates the root application component', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('ThemeService defaults to dark and persists light mode toggle', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.theme()).toBe('dark');
    theme.toggleTheme();
    TestBed.flushEffects();
    expect(theme.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('sb_theme')).toBe('light');
  });

  it('ToastService adds and dismisses notifications', () => {
    const toast = TestBed.inject(ToastService);
    const id = toast.success('Saved', 'Deep test');
    expect(toast.toasts().length).toBe(1);
    toast.dismiss(id);
    expect(toast.toasts().length).toBe(0);
  });

  it('LayoutService manages sidebar collapse and mutually exclusive overlays', () => {
    const layout = TestBed.inject(LayoutService);
    layout.toggleSidebar();
    expect(layout.sidebarCollapsed()).toBeTrue();
    layout.openSearch();
    expect(layout.searchOpen()).toBeTrue();
    layout.toggleQuickCapture();
    expect(layout.searchOpen()).toBeFalse();
    expect(layout.quickCaptureOpen()).toBeTrue();
    layout.closeAllOverlays();
    expect(layout.quickCaptureOpen()).toBeFalse();
  });

  it('authGuard strictly blocks unauthenticated users and refuses Local Device Mode when Supabase is configured', async () => {
    const auth = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    await auth.initialize();

    expect(auth.isConfigured()).toBeTrue();
    await auth.enterLocalMode();
    expect(auth.localMode()).toBeFalse();
    expect(auth.isAuthenticated()).toBeFalse();

    const route = {} as ActivatedRouteSnapshot;
    const state = { url: '/dashboard' } as RouterStateSnapshot;

    const blocked = await TestBed.runInInjectionContext(() => authGuard(route, state));
    expect(blocked instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(blocked as UrlTree)).toContain('/auth/login');

    const guestOk = await TestBed.runInInjectionContext(() => guestGuard(route, state));
    expect(guestOk).toBeTrue();
  });

  it('LoginComponent and SignupComponent enforce form validation', () => {
    const loginFix = TestBed.createComponent(LoginComponent);
    loginFix.detectChanges();
    loginFix.componentInstance.form.setValue({ email: 'bad', password: '123' });
    expect(loginFix.componentInstance.form.invalid).toBeTrue();
    loginFix.componentInstance.form.setValue({ email: 'me@example.com', password: 'secretPassword' });
    expect(loginFix.componentInstance.form.valid).toBeTrue();

    const signupFix = TestBed.createComponent(SignupComponent);
    signupFix.detectChanges();
    signupFix.componentInstance.form.setValue({
      fullName: 'Dev',
      email: 'me@example.com',
      password: 'password123',
      confirmPassword: 'wrong'
    });
    expect(signupFix.componentInstance.form.errors?.['passwordMismatch']).toBeTrue();
    signupFix.componentInstance.form.patchValue({ confirmPassword: 'password123' });
    expect(signupFix.componentInstance.form.valid).toBeTrue();
  });

  it('SecondBrainStore enforces Goal -> Sub-goal -> Task automatic progress and completion rollups', async () => {
    const { store } = enableIsolatedStoreMode();

    const goal = await store.createGoal({ area_id: null, title: 'Land Java Job', description: '', due_date: null, status: 'active' });
    const sub = await store.createSubGoal({ goal_id: goal.id, title: 'Angular Prep', description: '', due_date: null, status: 'active' });
    const { task: t1 } = await store.createTask({ sub_goal_id: sub.id, project_id: null, area_id: null, title: 'Signals', description: '', status: 'planned', priority: 'high', due_date: toIsoDate(), due_time: null });
    const { task: t2 } = await store.createTask({ sub_goal_id: sub.id, project_id: null, area_id: null, title: 'Guards', description: '', status: 'planned', priority: 'medium', due_date: null, due_time: null });

    expect(store.getSubGoalProgress(sub.id).pct).toBe(0);
    await store.toggleTaskDone(t1.id);
    expect(store.getSubGoalProgress(sub.id).pct).toBe(50);
    expect(store.getGoalProgress(goal.id).pct).toBe(50);
    expect(store.goals().find((g) => g.id === goal.id)?.status).toBe('active');

    const rollup = await store.toggleTaskDone(t2.id);
    expect(rollup.subGoalCompleted).toBeTrue();
    expect(rollup.goalCompleted).toBeTrue();
    expect(store.getGoalProgress(goal.id).pct).toBe(100);
    expect(store.goals().find((g) => g.id === goal.id)?.status).toBe('completed');

    await store.createTask({ sub_goal_id: sub.id, project_id: null, area_id: null, title: 'RxJS', description: '', status: 'planned', priority: 'low', due_date: null, due_time: null });
    expect(store.getGoalProgress(goal.id).pct).toBe(67);
    expect(store.goals().find((g) => g.id === goal.id)?.status).toBe('active');

    await store.deleteGoal(goal.id);
    expect(store.subGoals().length).toBe(0);
    expect(store.tasks().length).toBe(0);
  });

  it('SecondBrainStore loads and deletes sample data without touching user records', async () => {
    const { store } = enableIsolatedStoreMode();

    await store.createArea({ name: 'Custom Area', description: 'Keep me', color: '#f97316', icon: 'layers' });
    await store.loadSampleData();
    expect(store.areas().length).toBe(8);
    expect(store.hasSampleData()).toBeTrue();
    expect(store.goals().length).toBe(1);
    expect(store.notes().some((n) => Boolean(n.drawing_thumbnail))).toBeTrue();

    await store.clearSampleData();
    expect(store.hasSampleData()).toBeFalse();
    expect(store.areas().length).toBe(1);
    expect(store.areas()[0].name).toBe('Custom Area');
  });

  it('SecondBrainStore handles checklists, habits streaks, recurring reminders, jobs, and reviews', async () => {
    const { store } = enableIsolatedStoreMode();

    const { task } = await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Checklist Test', description: '', status: 'inbox', priority: 'high', due_date: toIsoDate(), due_time: null });
    const chk = await store.addChecklistItem(task.id, 'Step 1');
    await store.toggleChecklistItem(chk.id);
    expect(store.checklistItems().find((c) => c.id === chk.id)?.is_completed).toBeTrue();

    const habit = await store.createHabit({ area_id: null, title: 'Code Daily', description: '', reminder_time: '09:00', is_archived: false });
    await store.toggleHabitLog(habit.id, toIsoDate());
    await store.toggleHabitLog(habit.id, addDays(toIsoDate(), -1));
    expect(store.getHabitStreak(habit.id)).toBe(2);
    expect(store.todayHabitCompletionPct()).toBe(100);

    const rem = await store.createReminder({ title: 'Daily standup', note: '', remind_at: new Date().toISOString(), repeat_rule: 'daily', status: 'pending', entity_type: 'standalone', entity_id: null });
    await store.completeReminder(rem.id);
    expect(store.reminders().filter((r) => r.status === 'pending').length).toBe(1);
    expect(store.reminders().filter((r) => r.status === 'done').length).toBe(1);

    const proj = await store.createProject({ area_id: null, title: 'API Project', description: '', status: 'in_progress', start_date: null, end_date: null, is_archived: false });
    await store.updateTask(task.id, { project_id: proj.id, status: 'done' });
    expect(store.getProjectProgress(proj.id).pct).toBe(100);

    await store.createJobApplication({ company: 'TechCo', role: 'Full Stack Dev', location: 'Remote', applied_date: toIsoDate(), status: 'interview', job_url: '', notes: '', follow_up_date: null });
    expect(store.applicationsThisWeekCount()).toBe(1);

    await store.saveReview({ week_start: toIsoDate(), checklist: { inbox: true }, top_outcomes: ['Ship app'], notes: 'Solid week', applications_count: 1, replies_count: 1, interviews_count: 1 });
    expect(store.reviews().length).toBe(1);
  });

  it('Date and notification utilities compute overdue and deterministic integer IDs', () => {
    const yesterday = addDays(toIsoDate(), -1);
    expect(isOverdueDate(yesterday, 'planned')).toBeTrue();
    expect(isOverdueDate(yesterday, 'done')).toBeFalse();
    expect(isOverdueDate(toIsoDate(), 'planned', '00:00')).toBeTrue();
    expect(isOverdueDate(toIsoDate(), 'planned', '23:59')).toBeFalse();
    expect(hashToNotificationId('abc-123')).toBe(hashToNotificationId('abc-123'));
    expect(hashToNotificationId('abc-123')).toBeGreaterThanOrEqual(0);
    expect(makeId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('ConfirmDialogService resolves true/false cleanly', async () => {
    const confirm = TestBed.inject(ConfirmDialogService);
    const p1 = confirm.ask({ title: 'Delete?', message: 'Sure?' });
    confirm.respond(true);
    expect(await p1).toBeTrue();

    const p2 = confirm.ask({ title: 'Delete?', message: 'Sure?' });
    confirm.respond(false);
    expect(await p2).toBeFalse();
  });

  it('snoozeReminder 1h advances cumulatively on repeated snoozes', async () => {
    const { store } = enableIsolatedStoreMode();
    const start = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const r = await store.createReminder({
      title: 'Test Snooze',
      note: '',
      remind_at: start,
      repeat_rule: 'none',
      status: 'pending',
      entity_type: 'standalone',
      entity_id: null
    });

    await store.snoozeReminder(r.id, '1h');
    const firstMs = new Date(store.reminders().find((x) => x.id === r.id)!.snoozed_until!).getTime();
    await store.snoozeReminder(r.id, '1h');
    const secondMs = new Date(store.reminders().find((x) => x.id === r.id)!.snoozed_until!).getTime();
    await store.snoozeReminder(r.id, '2h');
    const thirdMs = new Date(store.reminders().find((x) => x.id === r.id)!.snoozed_until!).getTime();
    await store.snoozeReminder(r.id, '1d');
    const fourthMs = new Date(store.reminders().find((x) => x.id === r.id)!.snoozed_until!).getTime();

    expect(Math.round((secondMs - firstMs) / 60000)).toBe(60);
    expect(Math.round((thirdMs - secondMs) / 60000)).toBe(120);
    expect(Math.round((fourthMs - thirdMs) / 60000)).toBe(1440);
  });

  it('TasksComponent supports Kanban board view and This Week / This Month filters', async () => {
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);
    const today = toIsoDate();
    const startOfWeek = getStartOfWeek();
    const inWeekDate = addDays(startOfWeek, 2);
    const nextMonthDate = toIsoDate(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 15));

    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Week task', description: '', status: 'in_progress', priority: 'high', due_date: inWeekDate, due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Later month task', description: '', status: 'planned', priority: 'low', due_date: nextMonthDate, due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Today overdue check', description: '', status: 'inbox', priority: 'medium', due_date: addDays(today, -1), due_time: null });

    expect(isInCurrentWeek(inWeekDate, 'planned')).toBeTrue();
    expect(isInCurrentMonth(nextMonthDate, 'planned')).toBeFalse();

    const fix = TestBed.createComponent(TasksComponent);
    fix.detectChanges();

    fix.componentInstance.activeView.set('week');
    fix.detectChanges();
    expect(fix.componentInstance.filteredTasks().some((t) => t.title === 'Week task')).toBeTrue();
    expect(fix.componentInstance.filteredTasks().some((t) => t.title === 'Later month task')).toBeFalse();

    fix.componentInstance.activeView.set('month');
    fix.detectChanges();
    expect(fix.componentInstance.filteredTasks().some((t) => t.title === 'Later month task')).toBeFalse();

    expect(fix.componentInstance.statusOptions.map((s) => s.label)).toEqual(['Inbox', 'Todo', 'Done']);
    expect(fix.componentInstance.displayMode()).toBe('board');
    expect(fix.componentInstance.sortBy()).toBe('due_date');
    fix.componentInstance.activeView.set('all');
    fix.componentInstance.displayMode.set('board');
    fix.detectChanges();
    const text = fix.nativeElement.textContent as string;
    expect(text).toContain('Todo');
    expect(text).toContain('Week task');
    expect(fix.componentInstance.tasksInColumn('planned').some((t) => t.title === 'Week task')).toBeTrue();
    expect(fix.nativeElement.querySelector('.sb-task-kcard.sb-prio-high')).toBeTruthy();
    expect(fix.nativeElement.querySelector('.sb-task-kcard.sb-prio-low')).toBeTruthy();
    expect(fix.nativeElement.querySelector('.sb-task-kcard.sb-row-overdue')).toBeTruthy();

    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Due today task', description: '', status: 'planned', priority: 'medium', due_date: today, due_time: '23:59' });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Undated inbox task', description: '', status: 'inbox', priority: 'low', due_date: null, due_time: null });
    fix.componentInstance.displayMode.set('list');
    fix.detectChanges();
    expect(fix.componentInstance.groupedSections().map((s) => s.label).slice(0, 3)).toEqual(['Overdue', 'Today', 'Inbox / Anytime']);
  });

  it('JobsComponent validates job_url format and allows empty or http/https URLs', () => {
    const fix = TestBed.createComponent(JobsComponent);
    fix.detectChanges();
    const form = fix.componentInstance.form;
    form.patchValue({ company: 'Acme', role: 'Dev', job_url: 'not a url' });
    expect(form.controls.job_url.invalid).toBeTrue();

    form.patchValue({ job_url: 'ftp://bad.example.com' });
    expect(form.controls.job_url.invalid).toBeTrue();

    form.patchValue({ job_url: 'https://example.com/jobs/1' });
    expect(form.controls.job_url.valid).toBeTrue();

    form.patchValue({ job_url: '' });
    expect(form.controls.job_url.valid).toBeTrue();
  });

  it('CalendarComponent shows inline validation on empty quick-add submit and supports optional reminder', async () => {
    const { store } = enableIsolatedStoreMode();
    const fix = TestBed.createComponent(CalendarComponent);
    fix.detectChanges();
    fix.componentInstance.quickTitle.set('   ');
    await fix.componentInstance.addQuickTask();
    expect(fix.componentInstance.quickError()).toBe('Enter a task title before adding.');

    fix.componentInstance.quickTitle.set('Call recruiter');
    fix.componentInstance.quickReminderEnabled.set(true);
    fix.componentInstance.quickReminderTime.set('15:30');
    await fix.componentInstance.addQuickTask();
    const created = store.tasks().find((t) => t.title === 'Call recruiter');
    expect(created).toBeTruthy();
    expect(store.reminders().some((r) => r.entity_type === 'task' && r.entity_id === created!.id)).toBeTrue();
  });

  it('GoalDetailComponent adds a linked reminder when creating a sub-goal task with Reminder enabled', async () => {
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);
    const goal = await store.createGoal({ area_id: null, title: 'Ship App', description: '', due_date: null, status: 'active' });
    const sub = await store.createSubGoal({ goal_id: goal.id, title: 'Polish', description: '', due_date: null, status: 'active' });

    const fix = TestBed.createComponent(GoalDetailComponent);
    fix.componentRef.setInput('id', goal.id);
    fix.detectChanges();
    fix.componentInstance.openTaskCreate(sub.id);
    fix.componentInstance.taskForm.patchValue({ title: 'Test notifications', priority: 'high', due_date: toIsoDate(), due_time: '11:00' });
    fix.componentInstance.toggleTaskReminder();
    await fix.componentInstance.saveTask();

    const task = store.tasks().find((t) => t.title === 'Test notifications');
    expect(task).toBeTruthy();
    const goalRem = store.reminders().find((r) => r.entity_type === 'task' && r.entity_id === task!.id);
    expect(goalRem).toBeTruthy();
    const expectedGoalMs = new Date(`${toIsoDate()}T11:00:00`).getTime();
    expect(new Date(goalRem!.remind_at).getTime()).toBe(expectedGoalMs);
  });

  it('TasksComponent syncs reminder time automatically to due date and time when Notify is enabled', async () => {
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);

    const fix = TestBed.createComponent(TasksComponent);
    fix.detectChanges();
    fix.componentInstance.openCreate();
    const tomorrow = addDays(toIsoDate(), 1);
    fix.componentInstance.form.patchValue({ title: 'Demo pitch', due_date: tomorrow, due_time: '14:30' });
    fix.componentInstance.toggleReminderSection();
    expect(fix.componentInstance.reminderAt()).toBe(`${tomorrow}T14:30`);

    // Updating due time while auto-synced updates reminder time automatically
    fix.componentInstance.form.patchValue({ due_time: '16:45' });
    expect(fix.componentInstance.reminderAt()).toBe(`${tomorrow}T16:45`);

    await fix.componentInstance.saveTask();
    const created = store.tasks().find((t) => t.title === 'Demo pitch');
    const rem = store.reminders().find((r) => r.entity_type === 'task' && r.entity_id === created!.id);
    expect(rem).toBeTruthy();
    expect(new Date(rem!.remind_at).getTime()).toBe(new Date(`${tomorrow}T16:45:00`).getTime());
  });

  it('ReviewComponent restores saved review for the current week on load', async () => {
    const { store } = enableIsolatedStoreMode();
    await store.saveReview({
      week_start: getStartOfWeek(),
      checklist: { goals: true },
      top_outcomes: ['Land interview', 'Finish DSA'],
      notes: 'Great momentum',
      applications_count: 5,
      replies_count: 2,
      interviews_count: 1
    });
    store.loaded.set(true);

    const fix = TestBed.createComponent(ReviewComponent);
    fix.detectChanges();
    TestBed.flushEffects();

    expect(fix.componentInstance.checklist()['goals']).toBeTrue();
    expect(fix.componentInstance.outcome1()).toBe('Land interview');
    expect(fix.componentInstance.outcome2()).toBe('Finish DSA');
    expect(fix.componentInstance.notes()).toBe('Great momentum');
    expect(fix.componentInstance.appsCount()).toBe(5);
  });

  it('Dashboard, Goals, and Habits switch cleanly between web and native Android layouts', () => {
    const layout = TestBed.inject(LayoutService);
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);

    layout.isNativeApp.set(true);
    const dashNative = TestBed.createComponent(DashboardComponent);
    dashNative.detectChanges();
    const nativeText = dashNative.nativeElement.textContent as string;
    expect(nativeText).toContain('Tasks');
    expect(nativeText).toContain('Habits');
    expect(nativeText.indexOf('Tasks')).toBeLessThan(nativeText.indexOf('Habits'));
    expect(nativeText).toContain('This week');
    expect(nativeText).toContain('Goals');
    expect(nativeText).toContain('Overdue');
    expect(nativeText).toContain('Weekly Progress');
    expect(nativeText).not.toContain('Daily Focus');

    const goalsNative = TestBed.createComponent(GoalsComponent);
    goalsNative.detectChanges();
    expect(goalsNative.nativeElement.textContent).toContain('0 Active');

    const habitsNative = TestBed.createComponent(HabitsComponent);
    habitsNative.detectChanges();
    expect(habitsNative.nativeElement.textContent).toContain('day streak');
    expect(habitsNative.nativeElement.textContent).toContain('Reminders');

    layout.isNativeApp.set(false);
    const dashWeb = TestBed.createComponent(DashboardComponent);
    dashWeb.detectChanges();
    expect(dashWeb.nativeElement.textContent).toContain('Habits');
    expect(dashWeb.nativeElement.textContent).toContain('This week');
    expect(dashWeb.nativeElement.textContent).toContain('Goals');
    expect(dashWeb.nativeElement.textContent).toContain('Completion');
    expect(dashWeb.nativeElement.textContent).toContain('Weekly Progress');
    expect(dashWeb.nativeElement.textContent).not.toContain('Daily Focus');
    expect(NAV_SECTIONS.some((s) => s.title === 'Career & System')).toBeFalse();
  });

  it('Home defaults to grouped Tasks view ordered Overdue -> Today -> Upcoming / Inbox (next week only)', async () => {
    const layout = TestBed.inject(LayoutService);
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);
    const nextWeekDay = addDays(getNextWeekRange().start, 2);
    const farFutureDay = addDays(getNextWeekRange().end, 14);
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Late task', description: '', status: 'planned', priority: 'high', due_date: addDays(toIsoDate(), -2), due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Today task', description: '', status: 'planned', priority: 'medium', due_date: toIsoDate(), due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Next week task', description: '', status: 'planned', priority: 'low', due_date: nextWeekDay, due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Far future task', description: '', status: 'planned', priority: 'low', due_date: farFutureDay, due_time: null });

    expect(isInNextWeek(nextWeekDay, 'planned')).toBeTrue();
    expect(isInNextWeek(farFutureDay, 'planned')).toBeFalse();

    layout.isNativeApp.set(false);
    const webFix = TestBed.createComponent(DashboardComponent);
    webFix.detectChanges();
    expect(webFix.componentInstance.taskTab()).toBe('all');
    expect(webFix.componentInstance.taskSections().map((s) => s.label)).toEqual(['Overdue', 'Today', 'Upcoming / Inbox']);
    expect(webFix.componentInstance.upcomingAndInboxTasks().map((t) => t.title)).toEqual(['Next week task']);
    expect(webFix.nativeElement.querySelector('.hero-stats-strip')).toBeTruthy();

    layout.isNativeApp.set(true);
    const appFix = TestBed.createComponent(DashboardComponent);
    appFix.detectChanges();
    const text = appFix.nativeElement.textContent as string;
    expect(text.indexOf('Late task')).toBeLessThan(text.indexOf('Today task'));
    expect(text.indexOf('Today task')).toBeLessThan(text.indexOf('Next week task'));
    expect(text).not.toContain('Far future task');
  });

  it('NotificationService fires overdue task alert once per 3-hour window', async () => {
    const { store } = enableIsolatedStoreMode();
    const toast = TestBed.inject(ToastService);
    const notif = TestBed.inject(NotificationService);
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Nag me', description: '', status: 'planned', priority: 'high', due_date: addDays(toIsoDate(), -1), due_time: '09:00' });

    notif.startPolling(() => [], () => store.tasks());
    notif.checkDueReminders();
    expect(toast.toasts().filter((t) => t.title === 'Overdue: Nag me').length).toBe(1);
    notif.checkDueReminders();
    expect(toast.toasts().filter((t) => t.title === 'Overdue: Nag me').length).toBe(1);
    notif.stopPolling();

    // Confirm linked task reminder fired < 3h ago suppresses immediate duplicate Overdue alert
    const { task: linkedTask } = await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Linked due', description: '', status: 'planned', priority: 'medium', due_date: toIsoDate(), due_time: '00:00' });
    const recentRemIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    await store.createReminder({ title: 'Linked due', note: 'Task reminder', remind_at: recentRemIso, repeat_rule: 'none', status: 'pending', entity_type: 'task', entity_id: linkedTask.id });
    notif.startPolling(() => store.reminders(), () => store.tasks());
    notif.checkDueReminders();
    expect(toast.toasts().filter((t) => t.title === 'Overdue: Linked due').length).toBe(0);
    notif.stopPolling();
  });

  it('HabitPrefsService persists visual metadata and GoalsComponent creates optional first sub-goal', async () => {
    const prefs = TestBed.inject(HabitPrefsService);
    prefs.set('hab-1', { icon: 'sparkles', color: '#10b981', frequency: 'weekdays', days: [0, 1, 2, 3, 4] });
    expect(prefs.get('hab-1').icon).toBe('sparkles');
    expect(prefs.get('hab-1').days.length).toBe(5);
    prefs.remove('hab-1');
    expect(prefs.get('hab-1').icon).toBe('flame');

    const layout = TestBed.inject(LayoutService);
    layout.isNativeApp.set(false);
    const { store } = enableIsolatedStoreMode();
    const gFix = TestBed.createComponent(GoalsComponent);
    gFix.detectChanges();
    gFix.componentInstance.openCreate();
    gFix.componentInstance.form.patchValue({ title: 'Ship v2', status: 'active' });
    gFix.componentInstance.firstSubGoalTitle.set('Design tokens');
    await gFix.componentInstance.saveGoal();
    const goal = store.goals().find((g) => g.title === 'Ship v2');
    expect(goal).toBeTruthy();
    expect(store.subGoals().some((sg) => sg.goal_id === goal!.id && sg.title === 'Design tokens')).toBeTrue();
  });

  it('cloneDrawingDoc deep-clones strokes and texts without structuredClone (WebView 83 safe)', () => {
    const original = {
      version: 1,
      width: 880,
      height: 480,
      strokes: [{ id: 's1', tool: 'pen' as const, color: '#d4af37', size: 4, points: [{ x: 10, y: 20 }] }],
      texts: [{ id: 't1', x: 50, y: 60, text: 'API', color: '#faf6ed', fontSize: 20 }]
    };
    const copy = cloneDrawingDoc(original);
    copy.strokes[0].points.push({ x: 30, y: 40 });
    copy.texts[0].text = 'DB';
    expect(original.strokes[0].points.length).toBe(1);
    expect(original.texts[0].text).toBe('API');
  });

  it('LayoutService.openCapture opens TasksComponent modal directly and saves reminder, note, and draft subtasks', async () => {
    const layout = TestBed.inject(LayoutService);
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);

    const fix = TestBed.createComponent(TasksComponent);
    fix.detectChanges();
    layout.openCapture('task');
    TestBed.flushEffects();
    fix.detectChanges();
    expect(fix.componentInstance.modalOpen()).toBeTrue();
    expect(layout.captureIntent()).toBeNull();

    fix.componentInstance.form.patchValue({
      title: 'Ship Auth Guard',
      description: 'Verify protected routes',
      priority: 'high',
      status: 'planned',
      due_date: toIsoDate()
    });
    fix.componentInstance.draftSubtasks.set(['Write guard test', 'Check redirect URL']);
    fix.componentInstance.reminderEnabled.set(true);
    fix.componentInstance.setReminderPreset('1h');
    fix.componentInstance.reminderRepeat.set('daily');
    fix.componentInstance.noteEnabled.set(true);
    fix.componentInstance.openNotePopup('write');
    expect(fix.componentInstance.notePopupOpen()).toBeTrue();
    fix.componentInstance.newNoteTitle.set('Auth Guard Notes');
    fix.componentInstance.newNoteContent.set('Ensure unauthenticated users hit /auth/login');
    await fix.componentInstance.saveNoteFromPopup();
    expect(fix.componentInstance.notePopupOpen()).toBeFalse();
    expect(fix.componentInstance.draftNotes().length).toBe(1);

    await fix.componentInstance.saveTask();

    const createdTask = store.tasks().find((t) => t.title === 'Ship Auth Guard');
    expect(createdTask).toBeTruthy();
    expect(store.checklistItems().filter((c) => c.task_id === createdTask!.id).length).toBe(2);
    expect(store.reminders().some((r) => r.entity_type === 'task' && r.entity_id === createdTask!.id && r.repeat_rule === 'daily')).toBeTrue();
    expect(store.notes().some((n) => n.task_id === createdTask!.id && n.title === 'Auth Guard Notes')).toBeTrue();
    expect(fix.componentInstance.modalOpen()).toBeFalse();

    // Confirm inline subtasks render directly under the task row in the list
    fix.detectChanges();
    expect(fix.nativeElement.textContent).toContain('Write guard test');
    expect(fix.nativeElement.textContent).toContain('Check redirect URL');
  });

  it('QA fixes: ring caption, In View counts, Board no-match, popup metadata, snoozed Done time, new note clears filter, and red reserved for overdue', async () => {
    const { store } = enableIsolatedStoreMode();
    store.loaded.set(true);

    // 1. GoalPrefsService + "On track" caption below ring (no truncation)
    const goalPrefs = TestBed.inject(GoalPrefsService);
    const goal = await store.createGoal({ area_id: null, title: 'Ship v3', description: '', due_date: null, status: 'active' });
    goalPrefs.setPriority(goal.id, 'high');
    expect(goalPrefs.getPriority(goal.id)).toBe('high');

    const gFix = TestBed.createComponent(GoalsComponent);
    gFix.detectChanges();
    const ringCaption = gFix.nativeElement.querySelector('.sb-ring-caption') as HTMLElement | null;
    expect(ringCaption?.textContent?.trim()).toBe('On track');
    expect(gFix.nativeElement.textContent).toContain('high priority');
    expect(gFix.nativeElement.querySelector('.sb-badge--danger')).toBeNull();

    // 2. HabitPrefsService persists goalId
    const habitPrefs = TestBed.inject(HabitPrefsService);
    habitPrefs.set('hab-link', { icon: 'flame', color: '#c9a86a', frequency: 'daily', days: [0, 1, 2, 3, 4, 5, 6], goalId: goal.id });
    expect(habitPrefs.get('hab-link').goalId).toBe(goal.id);

    // 3. Home "In View" tab + "+1 more open" when task is outside next week + "On track" caption
    const farFuture = addDays(getNextWeekRange().end, 14);
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Far task', description: '', status: 'planned', priority: 'high', due_date: farFuture, due_time: null });
    await store.createTask({ sub_goal_id: null, project_id: null, area_id: null, title: 'Today hi', description: '', status: 'planned', priority: 'high', due_date: toIsoDate(), due_time: '23:59' });

    const dashFix = TestBed.createComponent(DashboardComponent);
    dashFix.detectChanges();
    expect(dashFix.nativeElement.textContent).toContain('In View');
    expect(dashFix.nativeElement.textContent).toContain('+1 more open (2 total)');
    expect(dashFix.nativeElement.querySelector('.sb-ring-caption')?.textContent?.trim()).toBe('On track');
    expect(dashFix.nativeElement.querySelector('.dot--muted')).toBeTruthy();

    // 4. Tasks Board mode search no-match shows empty state (not "Drop tasks here") + high priority not danger-red
    const tFix = TestBed.createComponent(TasksComponent);
    tFix.componentInstance.displayMode.set('board');
    tFix.detectChanges();
    expect(tFix.nativeElement.querySelector('.sb-badge--high')).toBeTruthy();
    expect(tFix.nativeElement.querySelector('.sb-badge--danger')).toBeNull();

    tFix.componentInstance.searchQuery.set('zzzz-no-match');
    tFix.detectChanges();
    expect(tFix.nativeElement.textContent).toContain('No matching tasks');
    expect(tFix.nativeElement.textContent).not.toContain('Drop tasks here');

    // 5. Reminder Done list preserves snoozed_until time
    const rem = await store.createReminder({
      title: 'Snoozed alert',
      note: '',
      remind_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      repeat_rule: 'none',
      status: 'pending',
      entity_type: 'standalone',
      entity_id: null
    });
    await store.snoozeReminder(rem.id, '2h');
    const snoozedIso = store.reminders().find((r) => r.id === rem.id)!.snoozed_until!;
    await store.completeReminder(rem.id);
    const doneRem = store.reminders().find((r) => r.id === rem.id)!;
    expect(doneRem.status).toBe('done');
    expect(doneRem.snoozed_until).toBe(snoozedIso);

    const rFix = TestBed.createComponent(RemindersComponent);
    rFix.componentInstance.activeTab.set('completed');
    rFix.detectChanges();
    expect(rFix.componentInstance.targetIso(doneRem)).toBe(snoozedIso);
    expect(rFix.nativeElement.textContent).toContain('Snoozed');

    // 6. Creating a new note clears active search filter and archive toggle
    const nFix = TestBed.createComponent(NotesComponent);
    nFix.componentInstance.search.set('nonexistentxyz');
    nFix.componentInstance.showArchived.set(true);
    nFix.componentInstance.openCreate('text');
    nFix.componentInstance.form.patchValue({ title: 'Brand new note', content: 'Visible immediately' });
    await nFix.componentInstance.save();
    nFix.detectChanges();
    expect(nFix.componentInstance.search()).toBe('');
    expect(nFix.componentInstance.showArchived()).toBeFalse();
    expect(nFix.nativeElement.textContent).toContain('Brand new note');

    // 7. Sidebar remaps red space dots and labels count tooltip
    const sFix = TestBed.createComponent(SidebarComponent);
    expect(sFix.componentInstance.safeSpaceColor('#e11d2e')).toBe('#8fa89b');
    expect(sFix.componentInstance.safeSpaceColor('#e5484d')).toBe('#8fa89b');
    expect(sFix.componentInstance.badgeTitle('tasks', 3)).toBe('3 open tasks');
  });
});
