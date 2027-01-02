export type TaskStatus = 'inbox' | 'planned' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type GoalStatus = 'active' | 'completed' | 'archived';
export type SubGoalStatus = 'active' | 'completed';
export type RepeatRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type ReminderStatus = 'pending' | 'done' | 'snoozed';
export type ReminderEntityType =
  | 'task'
  | 'sub_goal'
  | 'goal'
  | 'habit'
  | 'job_application'
  | 'standalone';
export type NoteType = 'text' | 'drawing' | 'mixed';
export type JobStatus = 'applied' | 'interview' | 'offer' | 'rejected';

export interface BaseEntity {
  id: string;
  user_id: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface Area extends BaseEntity {
  name: string;
  description: string;
  color: string;
  icon: string;
}

export interface Project extends BaseEntity {
  area_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  start_date: string | null;
  end_date: string | null;
  is_archived: boolean;
}

export interface Goal extends BaseEntity {
  area_id: string | null;
  title: string;
  description: string;
  due_date: string | null;
  status: GoalStatus;
}

export interface SubGoal extends BaseEntity {
  goal_id: string;
  title: string;
  description: string;
  due_date: string | null;
  status: SubGoalStatus;
  sort_order: number;
}

export interface Task extends BaseEntity {
  sub_goal_id: string | null;
  project_id: string | null;
  area_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  due_time: string | null;
  completed_at: string | null;
  sort_order: number;
}

export interface TaskChecklistItem extends BaseEntity {
  task_id: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
}

export interface Habit extends BaseEntity {
  area_id: string | null;
  title: string;
  description: string;
  reminder_time: string | null;
  is_archived: boolean;
}

export interface HabitLog extends BaseEntity {
  habit_id: string;
  log_date: string;
  completed: boolean;
}

export type DrawingTool =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'circle'
  | 'arrow'
  | 'text'
  | 'pan';

export interface DrawingPoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface DrawingStroke {
  id: string;
  tool: Exclude<DrawingTool, 'pan' | 'text'>;
  color: string;
  size: number;
  points: DrawingPoint[];
  opacity?: number;
}

export interface DrawingTextBox {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface DrawingDocument {
  version: number;
  width: number;
  height: number;
  strokes: DrawingStroke[];
  texts: DrawingTextBox[];
}

export interface Note extends BaseEntity {
  area_id: string | null;
  goal_id: string | null;
  sub_goal_id: string | null;
  task_id: string | null;
  project_id: string | null;
  title: string;
  content: string;
  drawing_data: DrawingDocument | null;
  drawing_thumbnail: string | null;
  note_type: NoteType;
  tags: string[];
  is_favorite: boolean;
  is_archived: boolean;
}

export interface JobApplication extends BaseEntity {
  company: string;
  role: string;
  location: string;
  applied_date: string;
  status: JobStatus;
  job_url: string;
  notes: string;
  follow_up_date: string | null;
}

export interface Reminder extends BaseEntity {
  title: string;
  note: string;
  remind_at: string;
  repeat_rule: RepeatRule;
  status: ReminderStatus;
  snoozed_until: string | null;
  entity_type: ReminderEntityType;
  entity_id: string | null;
}

export interface WeeklyReview extends BaseEntity {
  week_start: string;
  checklist: Record<string, boolean>;
  top_outcomes: string[];
  notes: string;
  applications_count: number;
  replies_count: number;
  interviews_count: number;
}

export interface ProgressStats {
  total: number;
  completed: number;
  pct: number;
}

export interface GoalProgressStats extends ProgressStats {
  subGoalCount: number;
  completedSubGoals: number;
}

export interface SecondBrainSnapshot {
  areas: Area[];
  projects: Project[];
  goals: Goal[];
  subGoals: SubGoal[];
  tasks: Task[];
  checklistItems: TaskChecklistItem[];
  habits: Habit[];
  habitLogs: HabitLog[];
  notes: Note[];
  jobApplications: JobApplication[];
  reminders: Reminder[];
  reviews: WeeklyReview[];
}
