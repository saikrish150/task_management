import { ThemeMode } from '../services/theme.service';

export interface DailyFocusData {
  topTask?: string;
  jobAction?: string;
  deepWork?: string;
  habitNote?: string;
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
