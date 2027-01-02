import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  Area,
  Goal,
  GoalProgressStats,
  Habit,
  HabitLog,
  JobApplication,
  Note,
  ProgressStats,
  Project,
  Reminder,
  RepeatRule,
  SecondBrainSnapshot,
  SubGoal,
  Task,
  TaskChecklistItem,
  WeeklyReview
} from '../models/domain.model';
import { AuthService } from './auth.service';
import { GoalPrefsService } from './goal-prefs.service';
import { HabitPrefsService } from './habit-prefs.service';
import { NoteAttachmentsService } from './note-attachments.service';
import { SupabaseService } from './supabase.service';
import { NotificationService } from './notification.service';
import { ToastService } from './toast.service';
import { buildSampleSnapshot } from './sample-data.util';
import {
  addDays,
  downloadTextFile,
  getLastNDates,
  isOverdueDate,
  makeId,
  toIsoDate
} from '../utils/date.util';

const LOCAL_DB_KEY = 'sb_local_data_v1';
const REM_PREFS_KEY = 'sb_rem_prefs_v1';

const EMPTY_SNAPSHOT: SecondBrainSnapshot = {
  areas: [],
  projects: [],
  goals: [],
  subGoals: [],
  tasks: [],
  checklistItems: [],
  habits: [],
  habitLogs: [],
  notes: [],
  jobApplications: [],
  reminders: [],
  reviews: []
};

export interface RollupResult {
  subGoalCompleted?: boolean;
  goalCompleted?: boolean;
  goalTitle?: string;
}

/**
 * Unified reactive signal store for all Second Brain domain entities.
 * Automatically persists to Supabase PostgreSQL when authenticated with Supabase,
 * or strictly to localStorage when running in offline local device mode.
 */
@Injectable({ providedIn: 'root' })
export class SecondBrainStore {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly goalPrefs = inject(GoalPrefsService);
  private readonly habitPrefs = inject(HabitPrefsService);
  private readonly noteAttachments = inject(NoteAttachmentsService);
  private readonly notifications = inject(NotificationService);
  private readonly toast = inject(ToastService);

  private loadedUserId: string | null = null;
  private drainingNativeActions = false;
  private readonly overdueSyncSkipIds = new Set<string>();
  private readonly overdueSyncSkipTimers = new Map<string, ReturnType<typeof setTimeout>>();

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly loaded = signal(false);

  readonly areas = signal<Area[]>([]);
  readonly projects = signal<Project[]>([]);
  readonly goals = signal<Goal[]>([]);
  readonly subGoals = signal<SubGoal[]>([]);
  readonly tasks = signal<Task[]>([]);
  readonly checklistItems = signal<TaskChecklistItem[]>([]);
  readonly habits = signal<Habit[]>([]);
  readonly habitLogs = signal<HabitLog[]>([]);
  readonly notes = signal<Note[]>([]);
  readonly jobApplications = signal<JobApplication[]>([]);
  readonly reminders = signal<Reminder[]>([]);
  readonly reviews = signal<WeeklyReview[]>([]);

  readonly hasAnyData = computed(
    () =>
      this.areas().length > 0 ||
      this.goals().length > 0 ||
      this.tasks().length > 0 ||
      this.projects().length > 0 ||
      this.habits().length > 0 ||
      this.notes().length > 0 ||
      this.jobApplications().length > 0 ||
      this.reminders().length > 0
  );

  readonly hasSampleData = computed(
    () =>
      this.areas().some((i) => i.is_sample) ||
      this.goals().some((i) => i.is_sample) ||
      this.tasks().some((i) => i.is_sample) ||
      this.projects().some((i) => i.is_sample) ||
      this.habits().some((i) => i.is_sample) ||
      this.notes().some((i) => i.is_sample) ||
      this.jobApplications().some((i) => i.is_sample) ||
      this.reminders().some((i) => i.is_sample)
  );

  readonly activeRemindersCount = computed(() => {
    const now = Date.now();
    return this.reminders().filter((r) => {
      if (r.status === 'done') {
        return false;
      }
      const target = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
      const ms = new Date(target).getTime();
      return !Number.isNaN(ms) && ms <= now + 24 * 60 * 60 * 1000;
    }).length;
  });

  readonly overdueTasksList = computed(() =>
    this.tasks().filter((t) => isOverdueDate(t.due_date, t.status, t.due_time))
  );

  readonly overdueTasksCount = computed(() => this.overdueTasksList().length);

  readonly alertBadgeCount = computed(() => this.activeRemindersCount() + this.overdueTasksCount());

  readonly todayTasks = computed(() => {
    const today = toIsoDate();
    return this.tasks().filter((t) => t.due_date === today && t.status !== 'done');
  });

  readonly tasksDoneTodayCount = computed(() => {
    const today = toIsoDate();
    return this.tasks().filter(
      (t) =>
        t.status === 'done' &&
        (t.due_date === today || (t.completed_at && t.completed_at.slice(0, 10) === today))
    ).length;
  });

  readonly todayHabitCompletionPct = computed(() => {
    const activeHabits = this.habits().filter((h) => !h.is_archived);
    if (activeHabits.length === 0) {
      return 0;
    }
    const today = toIsoDate();
    const doneSet = new Set(
      this.habitLogs()
        .filter((l) => l.log_date === today && l.completed)
        .map((l) => l.habit_id)
    );
    const done = activeHabits.filter((h) => doneSet.has(h.id)).length;
    return Math.round((done / activeHabits.length) * 100);
  });

  readonly activeProjectsCount = computed(
    () => this.projects().filter((p) => !p.is_archived && p.status !== 'done').length
  );

  readonly applicationsThisWeekCount = computed(() => {
    const weekAgo = addDays(toIsoDate(), -6);
    return this.jobApplications().filter((a) => a.applied_date >= weekAgo).length;
  });

  private readonly useRemote = computed(
    () => Boolean(this.supabase.client && this.auth.session()?.user && !this.auth.localMode())
  );

  constructor() {
    this.notifications.setActionHandler((event) => this.handleNativeReminderAction(event));
    effect(() => {
      const uid = this.auth.currentUserId();
      if (!uid) {
        this.loadedUserId = null;
        this.applySnapshot(EMPTY_SNAPSHOT);
        this.loaded.set(false);
        this.notifications.stopPolling();
        return;
      }

      if (uid !== this.loadedUserId) {
        this.loadedUserId = uid;
        void this.loadAll();
      }
    });
    effect(() => {
      if (!this.loaded()) {
        return;
      }
      const currentTasks = this.tasks().filter((t) => !this.overdueSyncSkipIds.has(t.id));
      const currentReminders = this.reminders();
      void this.notifications.syncAllNativeOverdueTasks(currentTasks, currentReminders);
    });
  }

  async loadAll(): Promise<void> {
    const uid = this.auth.currentUserId();
    if (!uid) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);

    try {
      if (this.useRemote() && this.supabase.client) {
        const client = this.supabase.client;
        const [
          areas,
          projects,
          goals,
          subGoals,
          tasks,
          checklistItems,
          habits,
          habitLogs,
          notes,
          jobApplications,
          reminders,
          reviews
        ] = await Promise.all([
          client.from('areas').select('*').order('name'),
          client.from('projects').select('*').order('created_at', { ascending: false }),
          client.from('goals').select('*').order('created_at', { ascending: false }),
          client.from('sub_goals').select('*').order('sort_order'),
          client.from('tasks').select('*').order('sort_order'),
          client.from('task_checklist_items').select('*').order('sort_order'),
          client.from('habits').select('*').order('created_at'),
          client.from('habit_logs').select('*').order('log_date', { ascending: false }),
          client.from('notes').select('*').order('updated_at', { ascending: false }),
          client.from('job_applications').select('*').order('applied_date', { ascending: false }),
          client.from('reminders').select('*').order('remind_at'),
          client.from('reviews').select('*').order('week_start', { ascending: false })
        ]);

        const firstErr =
          areas.error || projects.error || goals.error || subGoals.error || tasks.error ||
          checklistItems.error || habits.error || habitLogs.error || notes.error ||
          jobApplications.error || reminders.error || reviews.error;

        if (firstErr) {
          throw new Error(firstErr.message);
        }

        this.applySnapshot({
          areas: (areas.data ?? []) as Area[],
          projects: (projects.data ?? []) as Project[],
          goals: (goals.data ?? []) as Goal[],
          subGoals: (subGoals.data ?? []) as SubGoal[],
          tasks: (tasks.data ?? []) as Task[],
          checklistItems: (checklistItems.data ?? []) as TaskChecklistItem[],
          habits: (habits.data ?? []) as Habit[],
          habitLogs: (habitLogs.data ?? []) as HabitLog[],
          notes: (notes.data ?? []) as Note[],
          jobApplications: (jobApplications.data ?? []) as JobApplication[],
          reminders: (reminders.data ?? []) as Reminder[],
          reviews: (reviews.data ?? []) as WeeklyReview[]
        });
      } else {
        this.applySnapshot(this.readLocalSnapshot());
      }

      this.loaded.set(true);
      await this.drainPendingNativeActions();
      this.notifications.startPolling(
        () => this.reminders(),
        () => this.tasks(),
        () => this.habits(),
        (habitId) => this.doneHabitIdsToday().has(habitId)
      );
      void this.notifications.syncAllNativeReminders(this.reminders());
      void this.notifications.syncAllNativeOverdueTasks(this.tasks(), this.reminders());
      void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      this.loading.set(false);
    }
  }

  // =========================================================================
  // PROGRESS & HIERARCHY HELPERS
  // =========================================================================

  getSubGoalProgress(subGoalId: string): ProgressStats {
    const items = this.tasks().filter((t) => t.sub_goal_id === subGoalId);
    const total = items.length;
    const completed = items.filter((t) => t.status === 'done').length;
    const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, completed, pct };
  }

  getGoalProgress(goalId: string): GoalProgressStats {
    const subs = this.subGoals().filter((sg) => sg.goal_id === goalId);
    const subIds = new Set(subs.map((sg) => sg.id));
    const goalTasks = this.tasks().filter((t) => t.sub_goal_id && subIds.has(t.sub_goal_id));
    const total = goalTasks.length;
    const completed = goalTasks.filter((t) => t.status === 'done').length;
    const completedSubGoals = subs.filter((sg) => sg.status === 'completed').length;
    const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { subGoalCount: subs.length, completedSubGoals, total, completed, pct };
  }

  getProjectProgress(projectId: string): ProgressStats {
    const items = this.tasks().filter((t) => t.project_id === projectId);
    const total = items.length;
    const completed = items.filter((t) => t.status === 'done').length;
    return { total, completed, pct: total === 0 ? 0 : Math.round((completed / total) * 100) };
  }

  getTaskBreadcrumb(task: Task): { goalTitle?: string; goalId?: string; subGoalTitle?: string } {
    if (!task.sub_goal_id) {
      return {};
    }
    const sub = this.subGoals().find((sg) => sg.id === task.sub_goal_id);
    if (!sub) {
      return {};
    }
    const goal = this.goals().find((g) => g.id === sub.goal_id);
    return {
      goalTitle: goal?.title,
      goalId: goal?.id,
      subGoalTitle: sub.title
    };
  }

  getHabitStreak(habitId: string): number {
    const doneDates = new Set(
      this.habitLogs()
        .filter((l) => l.habit_id === habitId && l.completed)
        .map((l) => l.log_date)
    );
    let streak = 0;
    let cursor = toIsoDate();
    if (!doneDates.has(cursor)) {
      cursor = addDays(cursor, -1);
    }
    while (doneDates.has(cursor)) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  getHabitCompletionRate(habitId: string, days = 7): number {
    const windowDates = getLastNDates(days);
    const doneSet = new Set(
      this.habitLogs()
        .filter((l) => l.habit_id === habitId && l.completed)
        .map((l) => l.log_date)
    );
    const count = windowDates.filter((d) => doneSet.has(d)).length;
    return Math.round((count / days) * 100);
  }

  // =========================================================================
  // AREAS CRUD
  // =========================================================================

  async createArea(payload: Pick<Area, 'name' | 'description' | 'color' | 'icon'>): Promise<Area> {
    const row: Area = { ...this.baseMeta(), ...payload };
    await this.insertRow('areas', row);
    this.areas.update((list) => [...list, row].sort((a, b) => a.name.localeCompare(b.name)));
    this.persistLocalIfNeeded();
    return row;
  }

  async updateArea(id: string, updates: Partial<Pick<Area, 'name' | 'description' | 'color' | 'icon'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('areas', id, stamped);
    this.areas.update((list) => list.map((item) => (item.id === id ? { ...item, ...stamped } : item)));
    this.persistLocalIfNeeded();
  }

  async deleteArea(id: string): Promise<void> {
    await this.deleteRow('areas', id);
    this.areas.update((list) => list.filter((item) => item.id !== id));
    this.goals.update((list) => list.map((g) => (g.area_id === id ? { ...g, area_id: null } : g)));
    this.projects.update((list) => list.map((p) => (p.area_id === id ? { ...p, area_id: null } : p)));
    this.tasks.update((list) => list.map((t) => (t.area_id === id ? { ...t, area_id: null } : t)));
    this.notes.update((list) => list.map((n) => (n.area_id === id ? { ...n, area_id: null } : n)));
    this.habits.update((list) => list.map((h) => (h.area_id === id ? { ...h, area_id: null } : h)));
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // PROJECTS CRUD
  // =========================================================================

  async createProject(
    payload: Omit<Project, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<Project> {
    const row: Project = { ...this.baseMeta(), ...payload };
    await this.insertRow('projects', row);
    this.projects.update((list) => [row, ...list]);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateProject(id: string, updates: Partial<Omit<Project, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('projects', id, stamped);
    this.projects.update((list) => list.map((p) => (p.id === id ? { ...p, ...stamped } : p)));
    this.persistLocalIfNeeded();
  }

  async deleteProject(id: string): Promise<void> {
    await this.deleteRow('projects', id);
    this.projects.update((list) => list.filter((p) => p.id !== id));
    this.tasks.update((list) => list.map((t) => (t.project_id === id ? { ...t, project_id: null } : t)));
    this.notes.update((list) => list.map((n) => (n.project_id === id ? { ...n, project_id: null } : n)));
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // GOALS -> SUB-GOALS -> TASKS CRUD + AUTO ROLLUP
  // =========================================================================

  async createGoal(
    payload: Omit<Goal, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<Goal> {
    const row: Goal = { ...this.baseMeta(), ...payload };
    await this.insertRow('goals', row);
    this.goals.update((list) => [row, ...list]);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateGoal(id: string, updates: Partial<Omit<Goal, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('goals', id, stamped);
    this.goals.update((list) => list.map((g) => (g.id === id ? { ...g, ...stamped } : g)));
    this.persistLocalIfNeeded();
  }

  async deleteGoal(id: string): Promise<void> {
    const removedSubIds = new Set(this.subGoals().filter((sg) => sg.goal_id === id).map((sg) => sg.id));
    const removedTaskIds = new Set(
      this.tasks()
        .filter((t) => t.sub_goal_id && removedSubIds.has(t.sub_goal_id))
        .map((t) => t.id)
    );
    await this.deleteRow('goals', id);
    this.goals.update((list) => list.filter((g) => g.id !== id));
    this.subGoals.update((list) => list.filter((sg) => sg.goal_id !== id));
    this.tasks.update((list) => list.filter((t) => !removedTaskIds.has(t.id)));
    this.checklistItems.update((list) => list.filter((c) => !removedTaskIds.has(c.task_id)));
    this.notes.update((list) =>
      list.map((n) => ({
        ...n,
        goal_id: n.goal_id === id ? null : n.goal_id,
        sub_goal_id: n.sub_goal_id && removedSubIds.has(n.sub_goal_id) ? null : n.sub_goal_id,
        task_id: n.task_id && removedTaskIds.has(n.task_id) ? null : n.task_id
      }))
    );
    for (const tid of removedTaskIds) {
      this.releaseOverdueSyncSkip(tid);
      void this.notifications.clearNativeOverdueTask(tid);
    }
    await this.deleteLinkedReminders(
      (r) =>
        (r.entity_type === 'goal' && r.entity_id === id) ||
        (r.entity_type === 'sub_goal' && Boolean(r.entity_id && removedSubIds.has(r.entity_id))) ||
        (r.entity_type === 'task' && Boolean(r.entity_id && removedTaskIds.has(r.entity_id)))
    );
    this.goalPrefs.remove(id);
    this.persistLocalIfNeeded();
  }

  async createSubGoal(
    payload: Omit<SubGoal, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at' | 'sort_order'>
  ): Promise<SubGoal> {
    const existingCount = this.subGoals().filter((sg) => sg.goal_id === payload.goal_id).length;
    const row: SubGoal = { ...this.baseMeta(), ...payload, sort_order: existingCount };
    await this.insertRow('sub_goals', row);
    this.subGoals.update((list) => [...list, row]);
    await this.syncGoalRollup(payload.goal_id);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateSubGoal(id: string, updates: Partial<Omit<SubGoal, 'id' | 'user_id' | 'created_at'>>): Promise<RollupResult> {
    const existing = this.subGoals().find((sg) => sg.id === id);
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('sub_goals', id, stamped);
    this.subGoals.update((list) => list.map((sg) => (sg.id === id ? { ...sg, ...stamped } : sg)));
    let rollup: RollupResult = {};
    if (existing) {
      rollup = await this.syncGoalRollup(existing.goal_id);
    }
    this.persistLocalIfNeeded();
    return rollup;
  }

  async deleteSubGoal(id: string): Promise<void> {
    const existing = this.subGoals().find((sg) => sg.id === id);
    const removedTaskIds = new Set(this.tasks().filter((t) => t.sub_goal_id === id).map((t) => t.id));
    await this.deleteRow('sub_goals', id);
    this.subGoals.update((list) => list.filter((sg) => sg.id !== id));
    this.tasks.update((list) => list.filter((t) => t.sub_goal_id !== id));
    this.checklistItems.update((list) => list.filter((c) => !removedTaskIds.has(c.task_id)));
    this.notes.update((list) =>
      list.map((n) => ({
        ...n,
        sub_goal_id: n.sub_goal_id === id ? null : n.sub_goal_id,
        task_id: n.task_id && removedTaskIds.has(n.task_id) ? null : n.task_id
      }))
    );
    for (const tid of removedTaskIds) {
      this.releaseOverdueSyncSkip(tid);
      void this.notifications.clearNativeOverdueTask(tid);
    }
    await this.deleteLinkedReminders(
      (r) =>
        (r.entity_type === 'sub_goal' && r.entity_id === id) ||
        (r.entity_type === 'task' && Boolean(r.entity_id && removedTaskIds.has(r.entity_id)))
    );
    if (existing) {
      await this.syncGoalRollup(existing.goal_id);
    }
    this.persistLocalIfNeeded();
  }

  async createTask(
    payload: Omit<Task, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at' | 'completed_at' | 'sort_order'>,
    options?: { skipOverdueSync?: boolean }
  ): Promise<{ task: Task; rollup: RollupResult }> {
    const siblings = this.tasks().filter((t) => t.sub_goal_id === payload.sub_goal_id);
    const completed_at = payload.status === 'done' ? new Date().toISOString() : null;
    const task: Task = { ...this.baseMeta(), ...payload, completed_at, sort_order: siblings.length };
    await this.insertRow('tasks', task);
    if (options?.skipOverdueSync) {
      this.overdueSyncSkipIds.add(task.id);
      const timer = setTimeout(() => this.releaseOverdueSyncSkip(task.id), 10_000);
      this.overdueSyncSkipTimers.set(task.id, timer);
    }
    this.tasks.update((list) => [...list, task]);
    const rollup = task.sub_goal_id ? await this.syncSubGoalRollup(task.sub_goal_id) : {};
    this.persistLocalIfNeeded();
    return { task, rollup };
  }

  async updateTask(id: string, updates: Partial<Omit<Task, 'id' | 'user_id' | 'created_at'>>): Promise<RollupResult> {
    const prev = this.tasks().find((t) => t.id === id);
    if (!prev) {
      return {};
    }
    const nextStatus = updates.status ?? prev.status;
    const completed_at =
      updates.completed_at !== undefined
        ? updates.completed_at
        : nextStatus === 'done'
          ? prev.completed_at ?? new Date().toISOString()
          : null;

    const stamped = { ...updates, completed_at, updated_at: new Date().toISOString() };
    await this.updateRow('tasks', id, stamped);
    this.tasks.update((list) => list.map((t) => (t.id === id ? { ...t, ...stamped } : t)));

    let rollup: RollupResult = {};
    const affectedSubs = new Set<string>();
    if (prev.sub_goal_id) {
      affectedSubs.add(prev.sub_goal_id);
    }
    const nextSubId = updates.sub_goal_id !== undefined ? updates.sub_goal_id : prev.sub_goal_id;
    if (nextSubId) {
      affectedSubs.add(nextSubId);
    }
    for (const subId of affectedSubs) {
      const res = await this.syncSubGoalRollup(subId);
      if (res.goalCompleted || res.subGoalCompleted) {
        rollup = res;
      }
    }
    this.persistLocalIfNeeded();
    return rollup;
  }

  getTaskRepeat(taskId: string): RepeatRule {
    try {
      const raw = localStorage.getItem('sb_task_repeat_v1');
      if (!raw) return 'none';
      const map = JSON.parse(raw) as Record<string, RepeatRule>;
      return map[taskId] ?? 'none';
    } catch {
      return 'none';
    }
  }

  setTaskRepeat(taskId: string, rule: RepeatRule): void {
    try {
      const raw = localStorage.getItem('sb_task_repeat_v1');
      const map = raw ? (JSON.parse(raw) as Record<string, RepeatRule>) : {};
      if (rule === 'none') {
        delete map[taskId];
      } else {
        map[taskId] = rule;
      }
      localStorage.setItem('sb_task_repeat_v1', JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  }

  async toggleTaskDone(id: string): Promise<RollupResult> {
    const task = this.tasks().find((t) => t.id === id);
    if (!task) {
      return {};
    }
    const nextStatus = task.status === 'done' ? 'planned' : 'done';
    const rollup = await this.updateTask(id, { status: nextStatus });
    if (nextStatus === 'done') {
      const rep = this.getTaskRepeat(id);
      if (rep !== 'none') {
        const baseIso = task.due_date || toIsoDate();
        const nextDate = new Date(`${baseIso}T00:00:00`);
        if (rep === 'daily') nextDate.setDate(nextDate.getDate() + 1);
        else if (rep === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
        else if (rep === 'monthly') {
          const day = nextDate.getDate();
          nextDate.setDate(1);
          nextDate.setMonth(nextDate.getMonth() + 1);
          const lastDay = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 0).getDate();
          nextDate.setDate(Math.min(day, lastDay));
        } else if (rep === 'yearly') {
          const month = nextDate.getMonth();
          const day = nextDate.getDate();
          nextDate.setDate(1);
          nextDate.setFullYear(nextDate.getFullYear() + 1);
          nextDate.setMonth(month);
          const lastDay = new Date(nextDate.getFullYear(), month + 1, 0).getDate();
          nextDate.setDate(Math.min(day, lastDay));
        }
        const { task: nextTask } = await this.createTask({
          sub_goal_id: task.sub_goal_id,
          project_id: task.project_id,
          area_id: task.area_id,
          title: task.title,
          description: task.description,
          status: 'planned',
          priority: task.priority,
          due_date: toIsoDate(nextDate),
          due_time: task.due_time
        });
        this.setTaskRepeat(nextTask.id, rep);
        this.setTaskRepeat(id, 'none');
        this.toast.info(`Next ${rep} task added`, `${task.title} · ${toIsoDate(nextDate)}`);
      }
    }
    if (rollup.goalCompleted && rollup.goalTitle) {
      this.toast.success('Goal Completed!', `All sub-goals under "${rollup.goalTitle}" are complete.`);
    } else if (rollup.subGoalCompleted) {
      this.toast.success('Sub-goal completed', 'Every task inside this sub-goal is done.');
    }
    return rollup;
  }

  async deleteTask(id: string): Promise<void> {
    const prev = this.tasks().find((t) => t.id === id);
    await this.deleteRow('tasks', id);
    this.tasks.update((list) => list.filter((t) => t.id !== id));
    this.checklistItems.update((list) => list.filter((c) => c.task_id !== id));
    this.notes.update((list) => list.map((n) => (n.task_id === id ? { ...n, task_id: null } : n)));
    this.setTaskRepeat(id, 'none');
    this.releaseOverdueSyncSkip(id);
    void this.notifications.clearNativeOverdueTask(id);
    await this.deleteLinkedReminders((r) => r.entity_type === 'task' && r.entity_id === id);
    if (prev?.sub_goal_id) {
      await this.syncSubGoalRollup(prev.sub_goal_id);
    }
    this.persistLocalIfNeeded();
  }

  async reorderTasksInSubGoal(subGoalId: string, orderedTaskIds: string[]): Promise<void> {
    const updates = orderedTaskIds.map((id, sort_order) => ({ id, sort_order }));
    this.tasks.update((list) =>
      list.map((task) => {
        const hit = updates.find((u) => u.id === task.id);
        return hit ? { ...task, sort_order: hit.sort_order } : task;
      })
    );
    if (this.useRemote() && this.supabase.client) {
      await Promise.all(
        updates.map((u) =>
          this.supabase.client!.from('tasks').update({ sort_order: u.sort_order }).eq('id', u.id)
        )
      );
    }
    this.persistLocalIfNeeded();
  }

  async addChecklistItem(taskId: string, title: string): Promise<TaskChecklistItem> {
    const count = this.checklistItems().filter((c) => c.task_id === taskId).length;
    const item: TaskChecklistItem = {
      ...this.baseMeta(),
      task_id: taskId,
      title,
      is_completed: false,
      sort_order: count
    };
    await this.insertRow('task_checklist_items', item);
    this.checklistItems.update((list) => [...list, item]);
    this.persistLocalIfNeeded();
    return item;
  }

  async toggleChecklistItem(id: string): Promise<void> {
    const existing = this.checklistItems().find((c) => c.id === id);
    if (!existing) {
      return;
    }
    const stamped = { is_completed: !existing.is_completed, updated_at: new Date().toISOString() };
    await this.updateRow('task_checklist_items', id, stamped);
    this.checklistItems.update((list) => list.map((c) => (c.id === id ? { ...c, ...stamped } : c)));
    this.persistLocalIfNeeded();
  }

  async deleteChecklistItem(id: string): Promise<void> {
    await this.deleteRow('task_checklist_items', id);
    this.checklistItems.update((list) => list.filter((c) => c.id !== id));
    this.persistLocalIfNeeded();
  }

  private async syncSubGoalRollup(subGoalId: string): Promise<RollupResult> {
    const sub = this.subGoals().find((sg) => sg.id === subGoalId);
    if (!sub) {
      return {};
    }
    const subTasks = this.tasks().filter((t) => t.sub_goal_id === subGoalId);
    const shouldComplete = subTasks.length > 0 && subTasks.every((t) => t.status === 'done');
    const targetStatus = shouldComplete ? 'completed' : 'active';
    let subGoalCompleted = false;

    if (sub.status !== targetStatus) {
      const stamped = { status: targetStatus as 'active' | 'completed', updated_at: new Date().toISOString() };
      await this.updateRow('sub_goals', sub.id, stamped);
      this.subGoals.update((list) => list.map((sg) => (sg.id === sub.id ? { ...sg, ...stamped } : sg)));
      subGoalCompleted = targetStatus === 'completed';
    }

    const goalRollup = await this.syncGoalRollup(sub.goal_id);
    return { subGoalCompleted, ...goalRollup };
  }

  private async syncGoalRollup(goalId: string): Promise<RollupResult> {
    const goal = this.goals().find((g) => g.id === goalId);
    if (!goal || goal.status === 'archived') {
      return {};
    }
    const subs = this.subGoals().filter((sg) => sg.goal_id === goalId);
    const shouldComplete = subs.length > 0 && subs.every((sg) => sg.status === 'completed');
    const targetStatus = shouldComplete ? 'completed' : 'active';

    if (goal.status !== targetStatus) {
      const stamped = { status: targetStatus as 'active' | 'completed', updated_at: new Date().toISOString() };
      await this.updateRow('goals', goal.id, stamped);
      this.goals.update((list) => list.map((g) => (g.id === goal.id ? { ...g, ...stamped } : g)));
      if (targetStatus === 'completed') {
        return { goalCompleted: true, goalTitle: goal.title };
      }
    }
    return {};
  }

  // =========================================================================
  // HABITS & LOGS CRUD
  // =========================================================================

  async createHabit(
    payload: Omit<Habit, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<Habit> {
    const row: Habit = { ...this.baseMeta(), ...payload };
    await this.insertRow('habits', row);
    this.habits.update((list) => [...list, row]);
    void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
    this.persistLocalIfNeeded();
    return row;
  }

  async updateHabit(id: string, updates: Partial<Omit<Habit, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('habits', id, stamped);
    this.habits.update((list) => list.map((h) => (h.id === id ? { ...h, ...stamped } : h)));
    void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
    this.persistLocalIfNeeded();
  }

  async deleteHabit(id: string): Promise<void> {
    await this.deleteRow('habits', id);
    this.habits.update((list) => list.filter((h) => h.id !== id));
    this.habitLogs.update((list) => list.filter((l) => l.habit_id !== id));
    void this.notifications.clearNativeHabitReminder(id);
    await this.deleteLinkedReminders((r) => r.entity_type === 'habit' && r.entity_id === id);
    this.habitPrefs.remove(id);
    void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
    this.persistLocalIfNeeded();
  }

  async toggleHabitLog(habitId: string, logDate: string): Promise<void> {
    const existing = this.habitLogs().find((l) => l.habit_id === habitId && l.log_date === logDate);
    if (existing) {
      const next = !existing.completed;
      const stamped = { completed: next, updated_at: new Date().toISOString() };
      await this.updateRow('habit_logs', existing.id, stamped);
      this.habitLogs.update((list) => list.map((l) => (l.id === existing.id ? { ...l, ...stamped } : l)));
    } else {
      const row: HabitLog = {
        ...this.baseMeta(),
        habit_id: habitId,
        log_date: logDate,
        completed: true
      };
      await this.insertRow('habit_logs', row);
      this.habitLogs.update((list) => [...list, row]);
    }
    void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // NOTES (TEXT + DRAWING) CRUD
  // =========================================================================

  async createNote(
    payload: Omit<Note, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<Note> {
    const row: Note = { ...this.baseMeta(), ...payload };
    await this.insertRow('notes', row);
    this.notes.update((list) => [row, ...list]);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateNote(id: string, updates: Partial<Omit<Note, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('notes', id, stamped);
    this.notes.update((list) =>
      list
        .map((n) => (n.id === id ? { ...n, ...stamped } : n))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    );
    this.persistLocalIfNeeded();
  }

  async deleteNote(id: string): Promise<void> {
    await this.noteAttachments.removeAllForNote(id);
    await this.deleteRow('notes', id);
    this.notes.update((list) => list.filter((n) => n.id !== id));
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // JOB APPLICATIONS CRUD
  // =========================================================================

  async createJobApplication(
    payload: Omit<JobApplication, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<JobApplication> {
    const row: JobApplication = { ...this.baseMeta(), ...payload };
    await this.insertRow('job_applications', row);
    this.jobApplications.update((list) => [row, ...list]);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateJobApplication(
    id: string,
    updates: Partial<Omit<JobApplication, 'id' | 'user_id' | 'created_at'>>
  ): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('job_applications', id, stamped);
    this.jobApplications.update((list) => list.map((j) => (j.id === id ? { ...j, ...stamped } : j)));
    this.persistLocalIfNeeded();
  }

  async deleteJobApplication(id: string): Promise<void> {
    await this.deleteRow('job_applications', id);
    this.jobApplications.update((list) => list.filter((j) => j.id !== id));
    await this.deleteLinkedReminders((r) => r.entity_type === 'job_application' && r.entity_id === id);
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // REMINDERS CRUD + SNOOZE / COMPLETE / REPEAT
  // =========================================================================

  async createReminder(
    payload: Omit<Reminder, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at' | 'snoozed_until'>
  ): Promise<Reminder> {
    const row: Reminder = { ...this.baseMeta(), ...payload, snoozed_until: null };
    await this.insertRow('reminders', row);
    if (row.entity_type === 'task' && row.entity_id) {
      this.releaseOverdueSyncSkip(row.entity_id);
    }
    this.reminders.update((list) => [...list, row].sort((a, b) => a.remind_at.localeCompare(b.remind_at)));
    void this.notifications.scheduleNativeReminder(row);
    this.persistLocalIfNeeded();
    return row;
  }

  async updateReminder(id: string, updates: Partial<Omit<Reminder, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
    const stamped = { ...updates, updated_at: new Date().toISOString() };
    await this.updateRow('reminders', id, stamped);
    let updated: Reminder | undefined;
    this.reminders.update((list) =>
      list
        .map((r) => {
          if (r.id === id) {
            updated = { ...r, ...stamped };
            return updated;
          }
          return r;
        })
        .sort((a, b) => a.remind_at.localeCompare(b.remind_at))
    );
    if (updated) {
      if (updated.status === 'done') {
        void this.notifications.cancelNativeReminder(id);
      } else {
        void this.notifications.scheduleNativeReminder(updated);
      }
    }
    this.persistLocalIfNeeded();
  }

  async snoozeReminder(id: string, mode: '1h' | '2h' | '1d' | 'tomorrow', explicitTargetMs?: number): Promise<void> {
    const existing = this.reminders().find((r) => r.id === id);
    let nextDate: Date;
    if (explicitTargetMs && explicitTargetMs > 0) {
      nextDate = new Date(explicitTargetMs);
    } else if (mode === 'tomorrow') {
      nextDate = new Date();
      nextDate.setDate(nextDate.getDate() + 1);
      nextDate.setHours(9, 0, 0, 0);
    } else {
      const currentIso =
        existing?.status === 'snoozed' && existing.snoozed_until
          ? existing.snoozed_until
          : existing?.remind_at;
      const baseMs = Math.max(Date.now(), currentIso ? new Date(currentIso).getTime() || 0 : 0);
      const addMs =
        mode === '2h' ? 2 * 60 * 60 * 1000 : mode === '1d' ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
      nextDate = new Date(baseMs + addMs);
    }
    await this.updateReminder(id, {
      status: 'snoozed',
      snoozed_until: nextDate.toISOString()
    });
  }

  private async drainPendingNativeActions(): Promise<void> {
    if (!this.loaded() || this.drainingNativeActions || !this.notifications.isNative) {
      return;
    }
    this.drainingNativeActions = true;
    try {
      const actions = await this.notifications.peekPendingActions();
      if (actions.length === 0) {
        return;
      }
      const processedIds: string[] = [];
      for (const act of actions) {
        try {
          await this.handleNativeReminderAction(act);
          if (act.actionId) {
            processedIds.push(act.actionId);
          }
        } catch {
          // Leave failed action queued so it retries once connectivity/state recovers.
        }
      }
      await this.notifications.clearPendingActions(processedIds);
    } finally {
      this.drainingNativeActions = false;
    }
  }

  private async handleNativeReminderAction(event: {
    actionId?: string;
    reminderId: string;
    action: 'snooze_1h' | 'snooze_2h' | 'snooze_1d' | 'complete';
    nextTriggerMs: number;
  }): Promise<void> {
    if (!this.loaded()) {
      throw new Error('Store not loaded yet');
    }
    if (event.reminderId.startsWith('overdue:')) {
      const taskId = event.reminderId.slice('overdue:'.length);
      const task = this.tasks().find((t) => t.id === taskId);
      if (!task) {
        return;
      }
      if (event.action === 'complete') {
        if (task.status !== 'done') {
          await this.toggleTaskDone(taskId);
        }
        void this.notifications.clearNativeOverdueTask(taskId);
        this.toast.success('Overdue task completed', task.title);
      } else {
        const label = event.action === 'snooze_2h' ? '+2 hours' : event.action === 'snooze_1d' ? '+1 day' : '+1 hour';
        this.toast.info(`Overdue alert snoozed ${label}`, task.title);
      }
      return;
    }

    const exists = this.reminders().some((r) => r.id === event.reminderId);
    if (!exists) {
      return;
    }
    if (event.action === 'complete') {
      await this.completeReminder(event.reminderId);
      this.toast.success('Reminder completed', 'Updated from notification.');
      return;
    }
    const mode =
      event.action === 'snooze_2h' ? '2h' : event.action === 'snooze_1d' ? '1d' : '1h';
    await this.snoozeReminder(event.reminderId, mode, event.nextTriggerMs);
    const label = mode === '2h' ? '+2 hours' : mode === '1d' ? '+1 day' : '+1 hour';
    this.toast.info(`Reminder snoozed ${label}`, 'Synced from notification.');
  }

  async completeReminder(id: string): Promise<void> {
    const existing = this.reminders().find((r) => r.id === id);
    if (!existing) {
      return;
    }
    // Record cooldown before updating reminder status so reactive overdue sync sees it immediately.
    if (existing.entity_type === 'task' && existing.entity_id) {
      this.notifications.recordTaskReminderCompleted(existing.entity_id);
    }
    // Preserve snoozed_until so Done reminders display the snoozed time they were completed at.
    await this.updateReminder(id, { status: 'done' });

    if (existing.repeat_rule !== 'none') {
      const next = new Date(existing.remind_at);
      if (existing.repeat_rule === 'daily') {
        next.setDate(next.getDate() + 1);
      } else if (existing.repeat_rule === 'weekly') {
        next.setDate(next.getDate() + 7);
      } else if (existing.repeat_rule === 'monthly') {
        next.setMonth(next.getMonth() + 1);
      } else if (existing.repeat_rule === 'yearly') {
        next.setFullYear(next.getFullYear() + 1);
      }
      await this.createReminder({
        title: existing.title,
        note: existing.note,
        remind_at: next.toISOString(),
        repeat_rule: existing.repeat_rule,
        status: 'pending',
        entity_type: existing.entity_type,
        entity_id: existing.entity_id
      });
    }
  }

  async deleteReminder(id: string): Promise<void> {
    await this.deleteRow('reminders', id);
    this.reminders.update((list) => list.filter((r) => r.id !== id));
    this.removeReminderPrefs([id]);
    void this.notifications.cancelNativeReminder(id);
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // WEEKLY REVIEWS CRUD
  // =========================================================================

  async saveReview(
    payload: Omit<WeeklyReview, 'id' | 'user_id' | 'is_sample' | 'created_at' | 'updated_at'>
  ): Promise<WeeklyReview> {
    const existing = this.reviews().find((r) => r.week_start === payload.week_start);
    if (existing) {
      const stamped = { ...payload, updated_at: new Date().toISOString() };
      await this.updateRow('reviews', existing.id, stamped);
      const updated = { ...existing, ...stamped };
      this.reviews.update((list) => list.map((r) => (r.id === existing.id ? updated : r)));
      this.persistLocalIfNeeded();
      return updated;
    }
    const row: WeeklyReview = { ...this.baseMeta(), ...payload };
    await this.insertRow('reviews', row);
    this.reviews.update((list) => [row, ...list].sort((a, b) => b.week_start.localeCompare(a.week_start)));
    this.persistLocalIfNeeded();
    return row;
  }

  async deleteReview(id: string): Promise<void> {
    await this.deleteRow('reviews', id);
    this.reviews.update((list) => list.filter((r) => r.id !== id));
    this.persistLocalIfNeeded();
  }

  // =========================================================================
  // SAMPLE SEED DATA & EXPORT
  // =========================================================================

  async loadSampleData(): Promise<void> {
    const uid = this.auth.currentUserId();
    if (!uid) {
      return;
    }
    const sample = buildSampleSnapshot(uid);

    if (this.useRemote() && this.supabase.client) {
      const c = this.supabase.client;
      const steps: [string, object[]][] = [
        ['areas', sample.areas],
        ['projects', sample.projects],
        ['goals', sample.goals],
        ['sub_goals', sample.subGoals],
        ['tasks', sample.tasks],
        ['task_checklist_items', sample.checklistItems],
        ['habits', sample.habits],
        ['habit_logs', sample.habitLogs],
        ['notes', sample.notes],
        ['job_applications', sample.jobApplications],
        ['reminders', sample.reminders]
      ];
      for (const [table, rows] of steps) {
        if (rows.length === 0) continue;
        const { error } = await c.from(table).insert(rows);
        if (error) {
          this.toast.error(`Sample load failed (${table})`, error.message);
          return;
        }
      }
      await this.loadAll();
    } else {
      this.areas.update((l) => [...l, ...sample.areas]);
      this.projects.update((l) => [...sample.projects, ...l]);
      this.goals.update((l) => [...sample.goals, ...l]);
      this.subGoals.update((l) => [...l, ...sample.subGoals]);
      this.tasks.update((l) => [...l, ...sample.tasks]);
      this.checklistItems.update((l) => [...l, ...sample.checklistItems]);
      this.habits.update((l) => [...l, ...sample.habits]);
      this.habitLogs.update((l) => [...l, ...sample.habitLogs]);
      this.notes.update((l) => [...sample.notes, ...l]);
      this.jobApplications.update((l) => [...sample.jobApplications, ...l]);
      this.reminders.update((l) => [...l, ...sample.reminders]);
      this.persistLocalIfNeeded();
    }
    this.toast.success('Sample data loaded', 'Explore all modules — remove anytime in Settings.');
  }

  async clearSampleData(): Promise<void> {
    const sampleGoalIds = new Set(this.goals().filter((x) => x.is_sample).map((x) => x.id));
    const sampleSubGoalIds = new Set(
      this.subGoals()
        .filter((x) => x.is_sample || sampleGoalIds.has(x.goal_id))
        .map((x) => x.id)
    );
    const sampleTaskIds = new Set(
      this.tasks()
        .filter((x) => x.is_sample || (x.sub_goal_id && sampleSubGoalIds.has(x.sub_goal_id)))
        .map((x) => x.id)
    );
    const sampleHabitIds = new Set(this.habits().filter((x) => x.is_sample).map((x) => x.id));
    const sampleJobIds = new Set(this.jobApplications().filter((x) => x.is_sample).map((x) => x.id));
    const isLinkedToSample = (r: Reminder) =>
      Boolean(
        r.entity_id &&
          ((r.entity_type === 'goal' && sampleGoalIds.has(r.entity_id)) ||
            (r.entity_type === 'sub_goal' && sampleSubGoalIds.has(r.entity_id)) ||
            (r.entity_type === 'task' && sampleTaskIds.has(r.entity_id)) ||
            (r.entity_type === 'habit' && sampleHabitIds.has(r.entity_id)) ||
            (r.entity_type === 'job_application' && sampleJobIds.has(r.entity_id)))
      );
    const removedReminderIds = this.reminders()
      .filter((r) => r.is_sample || isLinkedToSample(r))
      .map((r) => r.id);
    const extraLinkedReminderIds = this.reminders()
      .filter((r) => !r.is_sample && isLinkedToSample(r))
      .map((r) => r.id);

    if (this.useRemote() && this.supabase.client) {
      const c = this.supabase.client;
      if (extraLinkedReminderIds.length > 0) {
        const { error } = await c.from('reminders').delete().in('id', extraLinkedReminderIds);
        if (error) {
          this.toast.error('Cleanup failed (linked reminders)', error.message);
          return;
        }
      }
      const tables = [
        'task_checklist_items',
        'habit_logs',
        'reminders',
        'notes',
        'tasks',
        'sub_goals',
        'goals',
        'projects',
        'habits',
        'job_applications',
        'reviews',
        'areas'
      ];
      for (const table of tables) {
        const { error } = await c.from(table).delete().eq('is_sample', true);
        if (error) {
          this.toast.error(`Cleanup failed (${table})`, error.message);
          return;
        }
      }
      this.cleanupSampleClientState(sampleGoalIds, sampleHabitIds, sampleTaskIds, removedReminderIds);
      await this.loadAll();
    } else {
      const removedRemSet = new Set(removedReminderIds);
      this.areas.update((l) => l.filter((x) => !x.is_sample));
      this.projects.update((l) => l.filter((x) => !x.is_sample));
      this.goals.update((l) => l.filter((x) => !x.is_sample));
      this.subGoals.update((l) => l.filter((x) => !x.is_sample && !sampleGoalIds.has(x.goal_id)));
      this.tasks.update((l) => l.filter((x) => !x.is_sample && !sampleTaskIds.has(x.id)));
      this.checklistItems.update((l) => l.filter((x) => !x.is_sample && !sampleTaskIds.has(x.task_id)));
      this.habits.update((l) => l.filter((x) => !x.is_sample));
      this.habitLogs.update((l) => l.filter((x) => !x.is_sample && !sampleHabitIds.has(x.habit_id)));
      this.notes.update((l) => l.filter((x) => !x.is_sample));
      this.jobApplications.update((l) => l.filter((x) => !x.is_sample));
      this.reminders.update((l) => l.filter((x) => !removedRemSet.has(x.id)));
      this.reviews.update((l) => l.filter((x) => !x.is_sample));
      this.cleanupSampleClientState(sampleGoalIds, sampleHabitIds, sampleTaskIds, removedReminderIds);
      void this.notifications.syncAllNativeHabitReminders(this.habits(), this.doneHabitIdsToday());
      this.persistLocalIfNeeded();
    }
    this.toast.success('Sample data deleted', 'All starter sample items have been removed.');
  }

  exportSnapshotJson(): void {
    const payload = {
      exportedAt: new Date().toISOString(),
      ...this.currentSnapshot()
    };
    downloadTextFile(
      `second-brain-backup-${toIsoDate()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    this.toast.success('Export complete', 'Downloaded JSON backup.');
  }

  exportTasksCsv(): void {
    const headers = ['Title', 'Status', 'Priority', 'Due Date', 'Due Time', 'Goal', 'Sub-goal', 'Created'];
    const escape = (val: string) => {
      const safe = /^[=+\-@\t\r]/.test(val) || /^[=+\-@\t\r]/.test(val.trimStart()) ? `'${val}` : val;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = this.tasks().map((t) => {
      const bc = this.getTaskBreadcrumb(t);
      return [
        t.title,
        t.status,
        t.priority,
        t.due_date ?? '',
        t.due_time ?? '',
        bc.goalTitle ?? '',
        bc.subGoalTitle ?? '',
        t.created_at
      ]
        .map(escape)
        .join(',');
    });
    downloadTextFile(
      `second-brain-tasks-${toIsoDate()}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
    this.toast.success('Export complete', 'Downloaded tasks CSV.');
  }

  // =========================================================================
  // INTERNAL PERSISTENCE HELPERS
  // =========================================================================

  private baseMeta() {
    const now = new Date().toISOString();
    return {
      id: makeId(),
      user_id: this.auth.currentUserId() ?? 'local-user',
      is_sample: false,
      created_at: now,
      updated_at: now
    };
  }

  private async insertRow(table: string, row: object): Promise<void> {
    if (!this.useRemote() || !this.supabase.client) {
      return;
    }
    const { error } = await this.supabase.client.from(table).insert(row);
    if (error) {
      this.toast.error('Sync error', error.message);
      throw new Error(error.message);
    }
  }

  private async updateRow(table: string, id: string, updates: object): Promise<void> {
    if (!this.useRemote() || !this.supabase.client) {
      return;
    }
    const { error } = await this.supabase.client.from(table).update(updates).eq('id', id);
    if (error) {
      this.toast.error('Sync error', error.message);
      throw new Error(error.message);
    }
  }

  private async deleteRow(table: string, id: string): Promise<void> {
    if (!this.useRemote() || !this.supabase.client) {
      return;
    }
    const { error } = await this.supabase.client.from(table).delete().eq('id', id);
    if (error) {
      this.toast.error('Sync error', error.message);
      throw new Error(error.message);
    }
  }

  private doneHabitIdsToday(): Set<string> {
    const today = toIsoDate();
    return new Set(
      this.habitLogs()
        .filter((l) => l.log_date === today && l.completed)
        .map((l) => l.habit_id)
    );
  }

  private cleanupSampleClientState(
    sampleGoalIds: Set<string>,
    sampleHabitIds: Set<string>,
    sampleTaskIds: Set<string>,
    removedReminderIds: string[]
  ): void {
    for (const gid of sampleGoalIds) {
      this.goalPrefs.remove(gid);
    }
    for (const hid of sampleHabitIds) {
      this.habitPrefs.remove(hid);
      void this.notifications.clearNativeHabitReminder(hid);
    }
    for (const tid of sampleTaskIds) {
      this.releaseOverdueSyncSkip(tid);
      void this.notifications.clearNativeOverdueTask(tid);
    }
    for (const rid of removedReminderIds) {
      void this.notifications.cancelNativeReminder(rid);
    }
    this.removeReminderPrefs(removedReminderIds);
  }

  private releaseOverdueSyncSkip(taskId: string): void {
    this.overdueSyncSkipIds.delete(taskId);
    const timer = this.overdueSyncSkipTimers.get(taskId);
    if (timer) {
      clearTimeout(timer);
      this.overdueSyncSkipTimers.delete(taskId);
    }
  }

  private async deleteLinkedReminders(matches: (r: Reminder) => boolean): Promise<void> {
    const matched = this.reminders().filter(matches);
    if (matched.length === 0) {
      return;
    }
    const ids = matched.map((r) => r.id);
    if (this.useRemote() && this.supabase.client) {
      const { error } = await this.supabase.client.from('reminders').delete().in('id', ids);
      if (error) {
        this.toast.error('Reminder cleanup failed', error.message);
        return;
      }
    }
    const idSet = new Set(ids);
    this.reminders.update((list) => list.filter((r) => !idSet.has(r.id)));
    this.removeReminderPrefs(ids);
    for (const id of ids) {
      void this.notifications.cancelNativeReminder(id);
    }
  }

  private removeReminderPrefs(ids: Iterable<string>): void {
    const idList = Array.from(ids);
    if (idList.length === 0) {
      return;
    }
    try {
      const raw = localStorage.getItem(REM_PREFS_KEY);
      if (!raw) {
        return;
      }
      const map = JSON.parse(raw) as Record<string, string>;
      let changed = false;
      for (const id of idList) {
        if (id in map) {
          delete map[id];
          changed = true;
        }
      }
      if (changed) {
        localStorage.setItem(REM_PREFS_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore storage errors
    }
  }

  private applySnapshot(s: SecondBrainSnapshot): void {
    this.areas.set(s.areas);
    this.projects.set(s.projects);
    this.goals.set(s.goals);
    this.subGoals.set(s.subGoals);
    this.tasks.set(s.tasks);
    this.checklistItems.set(s.checklistItems);
    this.habits.set(s.habits);
    this.habitLogs.set(s.habitLogs);
    this.notes.set(s.notes);
    this.jobApplications.set(s.jobApplications);
    this.reminders.set(s.reminders);
    this.reviews.set(s.reviews);
  }

  private currentSnapshot(): SecondBrainSnapshot {
    return {
      areas: this.areas(),
      projects: this.projects(),
      goals: this.goals(),
      subGoals: this.subGoals(),
      tasks: this.tasks(),
      checklistItems: this.checklistItems(),
      habits: this.habits(),
      habitLogs: this.habitLogs(),
      notes: this.notes(),
      jobApplications: this.jobApplications(),
      reminders: this.reminders(),
      reviews: this.reviews()
    };
  }

  private readLocalSnapshot(): SecondBrainSnapshot {
    try {
      const raw = localStorage.getItem(LOCAL_DB_KEY);
      if (raw) {
        return { ...EMPTY_SNAPSHOT, ...(JSON.parse(raw) as Partial<SecondBrainSnapshot>) };
      }
    } catch {
      // Ignore corrupt cache
    }
    return { ...EMPTY_SNAPSHOT };
  }

  private persistLocalIfNeeded(): void {
    if (this.useRemote()) {
      return;
    }
    try {
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(this.currentSnapshot()));
    } catch {
      this.toast.warning('Storage limit reached', 'Browser storage is full — consider exporting a backup.');
    }
  }
}
