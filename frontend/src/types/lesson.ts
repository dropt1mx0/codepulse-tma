export type LanguageId = 'python' | 'javascript' | 'cpp' | 'rust';
export type ExecutionMode = 'client_wasm' | 'server_sandbox';

export interface LanguageInfo {
  id: LanguageId;
  title: string;
  description: string;
  accentColor: string;
  executionMode: ExecutionMode;
  sortOrder: number;
}

export interface CodeBreakdownItem {
  token: string;
  role: string;
  explanation: string;
}

export interface TheoryStep {
  id: string;
  type: 'theory';
  title: string;
  body: string;
  codeExample: string;
  boilerplateLines?: number[];
  codeBreakdown: CodeBreakdownItem[];
  tip?: string;
}

export interface QuizOption {
  id: string;
  label: string;
  isCode?: boolean;
}

export interface QuizStep {
  id: string;
  type: 'quiz';
  prompt: string;
  codeSnippet?: string;
  options: QuizOption[];
  correctOptionId?: string;
  explanation: string;
}

export interface SlotDefinition {
  id: string;
  placeholder: string;
  initialValue?: string;
  multiline?: boolean;
}

export interface TapToFillToken {
  id: string;
  value: string;
  isTrap?: boolean;
}

export interface TapToFillStep {
  id: string;
  type: 'tap_to_fill';
  prompt: string;
  template: string;
  slots: SlotDefinition[];
  tokenBank: TapToFillToken[];
  solution?: Record<string, string>;
  explanation: string;
}

export interface CodeConstraints {
  required_tokens?: string[];
  required_ast?: Array<
    'for_loop' | 'while_loop' | 'if_statement' | 'return_statement' | 'function_def'
  >;
  forbidden_patterns?: string[];
  message?: string;
}

export interface CodeTestCase {
  id: string;
  isHidden?: boolean;
  inputDisplay: string;
  expectedDisplay: string;
  harnessCode: string;
}

export interface BugFixStep {
  id: string;
  type: 'bug_fix';
  prompt: string;
  bugDescription: string;
  hint?: string;
  template: string;
  slots: SlotDefinition[];
  constraints?: CodeConstraints;
  tests: CodeTestCase[];
}

export interface CodeSlotStep {
  id: string;
  type: 'code_slot';
  prompt: string;
  hint?: string;
  template: string;
  slots: SlotDefinition[];
  constraints?: CodeConstraints;
  tests: CodeTestCase[];
}

export type LessonStep =
  | TheoryStep
  | QuizStep
  | TapToFillStep
  | BugFixStep
  | CodeSlotStep;

export interface LessonContent {
  version: 2;
  summary?: string;
  steps: LessonStep[];
}

export type LessonStatus = 'locked' | 'unlocked' | 'completed';

export interface LessonSummary {
  id: string;
  languageId: LanguageId;
  moduleIndex: number;
  moduleTitle: string;
  lessonIndex: number;
  title: string;
  xpReward: number;
  gemsReward: number;
  estimatedMinutes: number;
  status: LessonStatus;
  attempts: number;
  bestTimeMs: number | null;
  completedAt: string | null;
  summary?: string;
  stepsCount: number;
}

export interface LessonDetail extends LessonSummary {
  content: LessonContent;
}

export type ExecutionStatus =
  | 'ACCEPTED'
  | 'SYNTAX_ERROR'
  | 'RUNTIME_ERROR'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'CONSTRAINT_VIOLATION'
  | 'SANDBOX_ERROR';

export interface FailedTestInfo {
  input: string;
  expected: string;
  actual: string;
}

export interface ExecutionResult {
  status: ExecutionStatus;
  message: string;
  lineNumber?: number | null;
  exceptionType?: string;
  stdout?: string;
  failedTest?: FailedTestInfo | null;
  durationMs: number;
}

export interface UserProfile {
  id: string;
  telegramId: number | null;
  email: string | null;
  username: string | null;
  firstName: string | null;
  displayName: string;
  xp: number;
  gems: number;
  hearts: number;
  maxHearts: number;
  nextHeartInSeconds: number | null;
  currentStreak: number;
  maxStreak: number;
  streakFreezes: number;
  maxStreakFreezes: number;
  lastStreakDate: string | null;
  timezone: string;
  timezoneCanChange: boolean;
  nextTimezoneChangeAt: string | null;
  activeLanguageId: LanguageId;
  unresolvedMistakesCount: number;
}

export interface LanguageProgressStats {
  languageId: LanguageId;
  title: string;
  executionMode: ExecutionMode;
  accentColor: string;
  completedLessons: number;
  totalLessons: number;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  username: string | null;
  xp: number;
  currentStreak: number;
  rank: number;
}
