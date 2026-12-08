export type LanguageId = 'python' | 'javascript' | 'cpp' | 'rust';
export type ExecutionMode = 'client_wasm' | 'server_sandbox';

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
  correctOptionId: string;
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
  solution: Record<string, string>;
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
  summary: string;
  steps: LessonStep[];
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

export interface ExecutionResult {
  status: ExecutionStatus;
  message: string;
  lineNumber?: number | null;
  exceptionType?: string;
  stdout?: string;
  failedTest?: {
    input: string;
    expected: string;
    actual: string;
  } | null;
  durationMs: number;
}
