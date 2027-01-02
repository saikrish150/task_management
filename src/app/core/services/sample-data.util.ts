import { Reminder, SecondBrainSnapshot } from '../models/domain.model';
import { addDays, getLastNDates, makeId, toIsoDate } from '../utils/date.util';

export const STARTER_AREAS = [
  { name: 'Business', description: 'Freelance, product ideas, and side ventures.', color: '#c9a86a', icon: 'briefcase' },
  { name: 'Health & Fitness', description: 'Workouts, sleep, nutrition, and energy.', color: '#d4af37', icon: 'flame' },
  { name: 'Investing', description: 'Long-term portfolio, SIPs, and financial planning.', color: '#b8860b', icon: 'layers' },
  { name: 'Learning', description: 'Angular, Java, Spring Boot, DSA, and system design.', color: '#f5d67b', icon: 'sparkles' },
  { name: 'Personal', description: 'Life admin, errands, relationships, and routines.', color: '#a8a29e', icon: 'home' },
  { name: 'Trading', description: 'Market review, risk rules, and journal.', color: '#8fa89b', icon: 'target' },
  { name: 'Travel', description: 'Trip planning, packing lists, and bucket list.', color: '#6b6660', icon: 'calendar' }
] as const;

export function buildSampleSnapshot(userId: string): SecondBrainSnapshot {
  const now = new Date().toISOString();
  const today = toIsoDate();
  const base = { user_id: userId, is_sample: true, created_at: now, updated_at: now };

  const areas = STARTER_AREAS.map((a) => ({
    id: makeId(),
    name: a.name,
    description: a.description,
    color: a.color,
    icon: a.icon,
    ...base
  }));

  const learningArea = areas[3];
  const businessArea = areas[0];
  const healthArea = areas[1];

  const goalId = makeId();
  const goal = {
    id: goalId,
    area_id: learningArea.id,
    title: 'Get a Java Full Stack job',
    description: 'Land a strong Angular + Java / Spring Boot engineering role with structured daily prep and outreach.',
    due_date: addDays(today, 45),
    status: 'active' as const,
    ...base
  };

  const sgAngular = {
    id: makeId(),
    goal_id: goalId,
    title: 'Angular preparation',
    description: 'Signals, RxJS, routing guards, change detection, and component architecture.',
    due_date: addDays(today, 14),
    status: 'active' as const,
    sort_order: 0,
    ...base
  };

  const sgJava = {
    id: makeId(),
    goal_id: goalId,
    title: 'Java/Spring preparation',
    description: 'Spring Boot REST APIs, Spring Security JWT, JPA/Hibernate, and SQL tuning.',
    due_date: addDays(today, 21),
    status: 'active' as const,
    sort_order: 1,
    ...base
  };

  const sgApply = {
    id: makeId(),
    goal_id: goalId,
    title: 'Apply to companies',
    description: 'Tailor resume, apply daily, track follow-ups, and practice mock interviews.',
    due_date: addDays(today, 40),
    status: 'active' as const,
    sort_order: 2,
    ...base
  };

  const projPortfolio = {
    id: makeId(),
    area_id: businessArea.id,
    title: 'Second Brain Portfolio App',
    description: 'Ship this Angular + Supabase + Capacitor app as a flagship full-stack project.',
    status: 'in_progress' as const,
    start_date: addDays(today, -7),
    end_date: addDays(today, 14),
    is_archived: false,
    ...base
  };

  const projSpring = {
    id: makeId(),
    area_id: learningArea.id,
    title: 'Spring Boot Microservice Demo',
    description: 'Build a clean JWT-secured REST API with Postgres and Docker for interviews.',
    status: 'planned' as const,
    start_date: today,
    end_date: addDays(today, 21),
    is_archived: false,
    ...base
  };

  const tasks = [
    {
      id: makeId(),
      sub_goal_id: sgAngular.id,
      project_id: projPortfolio.id,
      area_id: learningArea.id,
      title: 'Review Angular signals vs BehaviorSubject patterns',
      description: 'Write concise comparison notes and examples for interviews.',
      status: 'done' as const,
      priority: 'high' as const,
      due_date: today,
      due_time: '10:00',
      completed_at: now,
      sort_order: 0,
      ...base
    },
    {
      id: makeId(),
      sub_goal_id: sgAngular.id,
      project_id: null,
      area_id: learningArea.id,
      title: 'Practice lazy-loaded route guards and interceptors',
      description: 'Walk through CanActivateFn, HTTP interceptors, and error handling.',
      status: 'in_progress' as const,
      priority: 'high' as const,
      due_date: today,
      due_time: '16:00',
      completed_at: null,
      sort_order: 1,
      ...base
    },
    {
      id: makeId(),
      sub_goal_id: sgJava.id,
      project_id: projSpring.id,
      area_id: learningArea.id,
      title: 'Revise Spring Security JWT filter chain',
      description: 'Trace request authentication, refresh tokens, and role authorization.',
      status: 'planned' as const,
      priority: 'high' as const,
      due_date: today,
      due_time: '19:00',
      completed_at: null,
      sort_order: 0,
      ...base
    },
    {
      id: makeId(),
      sub_goal_id: sgJava.id,
      project_id: null,
      area_id: learningArea.id,
      title: 'Solve 3 SQL indexing & JOIN practice problems',
      description: 'Focus on EXPLAIN plans, composite indexes, and N+1 queries.',
      status: 'planned' as const,
      priority: 'medium' as const,
      due_date: addDays(today, 2),
      due_time: null,
      completed_at: null,
      sort_order: 1,
      ...base
    },
    {
      id: makeId(),
      sub_goal_id: sgApply.id,
      project_id: null,
      area_id: businessArea.id,
      title: 'Apply to 3 Java + Angular full-stack openings',
      description: 'Tailor summary bullet points to each job description.',
      status: 'planned' as const,
      priority: 'high' as const,
      due_date: today,
      due_time: '14:00',
      completed_at: null,
      sort_order: 0,
      ...base
    },
    {
      id: makeId(),
      sub_goal_id: null,
      project_id: projPortfolio.id,
      area_id: areas[4].id,
      title: 'Organize resume PDF and GitHub README pins',
      description: 'Standalone quick task sitting in Inbox.',
      status: 'inbox' as const,
      priority: 'medium' as const,
      due_date: null,
      due_time: null,
      completed_at: null,
      sort_order: 0,
      ...base
    }
  ];

  const checklistItems = [
    { id: makeId(), task_id: tasks[2].id, title: 'Draw SecurityFilterChain diagram', is_completed: true, sort_order: 0, ...base },
    { id: makeId(), task_id: tasks[2].id, title: 'Implement OncePerRequestFilter example', is_completed: false, sort_order: 1, ...base },
    { id: makeId(), task_id: tasks[4].id, title: 'Check LinkedIn + Naukri + Wellfound', is_completed: false, sort_order: 0, ...base }
  ];

  const habits = [
    { id: makeId(), area_id: learningArea.id, title: '90m Deep Coding & DSA', description: 'Uninterrupted morning coding block.', reminder_time: '08:00', is_archived: false, ...base },
    { id: makeId(), area_id: businessArea.id, title: 'Apply to 2 Job Roles', description: 'Consistent daily pipeline outreach.', reminder_time: '11:30', is_archived: false, ...base },
    { id: makeId(), area_id: healthArea.id, title: '45m Workout / Walk', description: 'Keep energy high while job hunting.', reminder_time: '18:00', is_archived: false, ...base }
  ];

  const last7 = getLastNDates(7);
  const habitLogs = [
    ...last7.slice(0, 6).map((log_date) => ({ id: makeId(), habit_id: habits[0].id, log_date, completed: true, ...base })),
    ...last7.slice(2, 6).map((log_date) => ({ id: makeId(), habit_id: habits[1].id, log_date, completed: true, ...base })),
    ...last7.slice(1, 5).map((log_date) => ({ id: makeId(), habit_id: habits[2].id, log_date, completed: true, ...base }))
  ];

  const sampleDrawing = {
    version: 1,
    width: 800,
    height: 450,
    strokes: [
      { id: makeId(), tool: 'rect' as const, color: '#d4af37', size: 3, points: [{ x: 80, y: 150 }, { x: 240, y: 260 }] },
      { id: makeId(), tool: 'arrow' as const, color: '#a8a29e', size: 2, points: [{ x: 245, y: 205 }, { x: 345, y: 205 }] },
      { id: makeId(), tool: 'rect' as const, color: '#c9a86a', size: 3, points: [{ x: 350, y: 150 }, { x: 520, y: 260 }] },
      { id: makeId(), tool: 'arrow' as const, color: '#a8a29e', size: 2, points: [{ x: 525, y: 205 }, { x: 615, y: 205 }] },
      { id: makeId(), tool: 'circle' as const, color: '#f5d67b', size: 3, points: [{ x: 620, y: 155 }, { x: 730, y: 255 }] }
    ],
    texts: [
      { id: makeId(), x: 108, y: 210, text: 'Angular App', color: '#f5f0e1', fontSize: 18 },
      { id: makeId(), x: 376, y: 210, text: 'Spring / API', color: '#f5f0e1', fontSize: 18 },
      { id: makeId(), x: 642, y: 210, text: 'Postgres', color: '#f5f0e1', fontSize: 18 }
    ]
  };

  const sampleThumbSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" style="background:#0b0b0b">` +
      `<rect x="80" y="150" width="160" height="110" rx="10" fill="none" stroke="#d4af37" stroke-width="5"/>` +
      `<text x="160" y="212" fill="#f5f0e1" font-family="sans-serif" font-size="22" text-anchor="middle">Angular</text>` +
      `<line x1="245" y1="205" x2="345" y2="205" stroke="#a8a29e" stroke-width="4"/>` +
      `<rect x="350" y="150" width="170" height="110" rx="10" fill="none" stroke="#c9a86a" stroke-width="5"/>` +
      `<text x="435" y="212" fill="#f5f0e1" font-family="sans-serif" font-size="22" text-anchor="middle">Spring API</text>` +
      `<line x1="525" y1="205" x2="615" y2="205" stroke="#a8a29e" stroke-width="4"/>` +
      `<ellipse cx="675" cy="205" rx="58" ry="52" fill="none" stroke="#f5d67b" stroke-width="5"/>` +
      `<text x="675" y="212" fill="#f5f0e1" font-family="sans-serif" font-size="22" text-anchor="middle">Postgres</text>` +
      `</svg>`
  );

  const notes = [
    {
      id: makeId(),
      area_id: learningArea.id,
      goal_id: goalId,
      sub_goal_id: sgAngular.id,
      task_id: tasks[0].id,
      project_id: projPortfolio.id,
      title: 'Angular Signals Cheat Sheet',
      content: `# Angular Signals Quick Notes\n\n- **signal()** — writable reactive state\n- **computed()** — memoized derived values (progress %!)\n- **effect()** — side effects like localStorage sync\n- **OnPush** — pairs naturally with signals for fast UI updates`,
      drawing_data: null,
      drawing_thumbnail: null,
      note_type: 'text' as const,
      tags: ['angular', 'interview'],
      is_favorite: true,
      is_archived: false,
      ...base
    },
    {
      id: makeId(),
      area_id: learningArea.id,
      goal_id: goalId,
      sub_goal_id: sgJava.id,
      task_id: null,
      project_id: projSpring.id,
      title: 'Full-Stack Architecture Sketch',
      content: 'High-level request flow from Angular frontend through Spring Security / REST API into PostgreSQL.',
      drawing_data: sampleDrawing,
      drawing_thumbnail: `data:image/svg+xml;utf8,${sampleThumbSvg}`,
      note_type: 'mixed' as const,
      tags: ['architecture', 'diagram'],
      is_favorite: false,
      is_archived: false,
      ...base
    }
  ];

  const jobApplications = [
    {
      id: makeId(),
      company: 'Acme Cloud Systems',
      role: 'Java Full Stack Developer',
      location: 'Bengaluru / Hybrid',
      applied_date: addDays(today, -3),
      status: 'interview' as const,
      job_url: 'https://example.com/jobs/java-fullstack',
      notes: 'Technical round covering Angular signals and Spring Boot REST APIs.',
      follow_up_date: addDays(today, 1),
      ...base
    },
    {
      id: makeId(),
      company: 'Nova FinTech',
      role: 'Angular + Spring Engineer',
      location: 'Remote',
      applied_date: addDays(today, -1),
      status: 'applied' as const,
      job_url: 'https://example.com/jobs/angular-spring',
      notes: 'Submitted tailored resume with Second Brain portfolio link.',
      follow_up_date: addDays(today, 5),
      ...base
    }
  ];

  const nextHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const tomorrowMorning = new Date(`${addDays(today, 1)}T09:30:00`).toISOString();

  const reminders: Reminder[] = [
    {
      id: makeId(),
      title: 'Review JWT filter chain notes',
      note: 'Quick 15-minute refresher before evening mock session.',
      remind_at: nextHour,
      repeat_rule: 'none',
      status: 'pending',
      snoozed_until: null,
      entity_type: 'task',
      entity_id: tasks[2].id,
      ...base
    },
    {
      id: makeId(),
      title: 'Follow up with Acme Cloud recruiter',
      note: 'Send thank-you note and confirm interview slot.',
      remind_at: tomorrowMorning,
      repeat_rule: 'none',
      status: 'pending',
      snoozed_until: null,
      entity_type: 'job_application',
      entity_id: jobApplications[0].id,
      ...base
    }
  ];

  return {
    areas,
    projects: [projPortfolio, projSpring],
    goals: [goal],
    subGoals: [sgAngular, sgJava, sgApply],
    tasks,
    checklistItems,
    habits,
    habitLogs,
    notes,
    jobApplications,
    reminders,
    reviews: []
  };
}
