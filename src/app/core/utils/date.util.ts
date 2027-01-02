export function toIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr: string | Date, days: number): string {
  const d = typeof dateStr === 'string' ? new Date(`${dateStr}T00:00:00`) : new Date(dateStr);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

export function getStartOfWeek(date: Date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return toIsoDate(d);
}

export function getEndOfWeek(date: Date = new Date()): string {
  return addDays(getStartOfWeek(date), 6);
}

export function isInCurrentWeek(dateStr: string | null, status?: string): boolean {
  if (!dateStr || status === 'done' || status === 'completed') {
    return false;
  }
  const start = getStartOfWeek();
  const end = addDays(start, 6);
  const iso = dateStr.slice(0, 10);
  return iso >= start && iso <= end;
}

export function isInCurrentMonth(dateStr: string | null, status?: string): boolean {
  if (!dateStr || status === 'done' || status === 'completed') {
    return false;
  }
  return dateStr.slice(0, 7) === toIsoDate().slice(0, 7);
}

export function getNextWeekRange(date: Date = new Date()): { start: string; end: string; label: string } {
  const start = addDays(getStartOfWeek(date), 7);
  const end = addDays(start, 6);
  const fmt = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d);
  };
  return { start, end, label: `${fmt(start)} – ${fmt(end)}` };
}

export function isInNextWeek(dateStr: string | null, status?: string): boolean {
  if (!dateStr || status === 'done' || status === 'completed') {
    return false;
  }
  const { start, end } = getNextWeekRange();
  const iso = dateStr.slice(0, 10);
  return iso >= start && iso <= end;
}

export function getLastNDates(count: number, end: Date = new Date()): string[] {
  const dates: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    dates.push(toIsoDate(d));
  }
  return dates;
}

export function isOverdueDate(dateStr: string | null, status?: string, dueTime?: string | null): boolean {
  if (!dateStr || status === 'done' || status === 'completed') {
    return false;
  }
  const iso = dateStr.slice(0, 10);
  const today = toIsoDate();
  if (iso < today) {
    return true;
  }
  if (iso === today && dueTime) {
    const match = /^(\d{1,2}):(\d{2})/.exec(dueTime.trim());
    if (match) {
      const now = new Date();
      const dueMinutes = Number(match[1]) * 60 + Number(match[2]);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      return nowMinutes > dueMinutes;
    }
  }
  return false;
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) {
    return '';
  }
  const today = toIsoDate();
  if (dateStr === today) {
    return 'Today';
  }
  if (dateStr === addDays(today, 1)) {
    return 'Tomorrow';
  }
  if (dateStr === addDays(today, -1)) {
    return 'Yesterday';
  }
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return dateStr;
  }
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(parsed);
}

export function formatDateTime(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(d);
}

export function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function hashToNotificationId(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) {
    hash = (hash * 31 + uuid.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2147483000;
}
