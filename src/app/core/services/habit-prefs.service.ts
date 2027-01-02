import { Injectable, signal } from '@angular/core';
import { IconName } from '../models/navigation.model';

export type HabitFrequency = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export interface HabitVisualPref {
  icon: IconName;
  color: string;
  frequency: HabitFrequency;
  days: number[]; // 0=Mon .. 6=Sun
  goalId?: string | null;
  startDate?: string | null; // YYYY-MM-DD
}

const STORAGE_KEY = 'sb_habit_prefs_v1';

export const DEFAULT_HABIT_PREF: HabitVisualPref = {
  icon: 'flame',
  color: '#c9a86a',
  frequency: 'daily',
  days: [0, 1, 2, 3, 4, 5, 6],
  goalId: null,
  startDate: null
};

/**
 * Persists optional client-side visual metadata for habits (icon, color, schedule frequency & days)
 * in localStorage so no database schema migration is required.
 */
@Injectable({ providedIn: 'root' })
export class HabitPrefsService {
  private readonly prefs = signal<Record<string, HabitVisualPref>>(this.readAll());

  get(habitId: string): HabitVisualPref {
    return this.prefs()[habitId] ?? DEFAULT_HABIT_PREF;
  }

  set(habitId: string, pref: HabitVisualPref): void {
    const next = { ...this.prefs(), [habitId]: { ...pref, days: [...pref.days] } };
    this.prefs.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy errors
    }
  }

  remove(habitId: string): void {
    const curr = { ...this.prefs() };
    if (!(habitId in curr)) return;
    delete curr[habitId];
    this.prefs.set(curr);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(curr));
    } catch {
      // Ignore
    }
  }

  private readAll(): Record<string, HabitVisualPref> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, HabitVisualPref>) : {};
    } catch {
      return {};
    }
  }
}
