import { Injectable, signal } from '@angular/core';
import { TaskPriority } from '../models/domain.model';

const STORAGE_KEY = 'sb_goal_prefs_v1';

/**
 * Persists optional client-side Goal metadata (priority) in localStorage
 * so no database schema migration is required.
 */
@Injectable({ providedIn: 'root' })
export class GoalPrefsService {
  private readonly priorities = signal<Record<string, TaskPriority>>(this.readAll());

  getPriority(goalId: string): TaskPriority {
    return this.priorities()[goalId] ?? 'medium';
  }

  setPriority(goalId: string, priority: TaskPriority): void {
    const next = { ...this.priorities(), [goalId]: priority };
    this.priorities.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  remove(goalId: string): void {
    const curr = { ...this.priorities() };
    if (!(goalId in curr)) return;
    delete curr[goalId];
    this.priorities.set(curr);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(curr));
    } catch {
      // Ignore
    }
  }

  private readAll(): Record<string, TaskPriority> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, TaskPriority>) : {};
    } catch {
      return {};
    }
  }
}
