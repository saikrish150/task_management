import { ThemeMode } from '../services/theme.service';

export interface DailyFocusData {
  topTask?: string;
  topTaskDone?: boolean;
  jobAction?: string;
  jobActionDone?: boolean;
  deepWork?: string;
  deepWorkDone?: boolean;
  habitNote?: string;
  habitNoteDone?: boolean;
}

export interface UserProfile {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  theme_preference: ThemeMode;
  daily_focus: DailyFocusData;
  is_sample_seeded: boolean;
  created_at: string;
  updated_at: string;
}
