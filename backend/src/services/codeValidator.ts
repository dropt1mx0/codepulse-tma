import { config } from '../config.js';
import type {
  CodeConstraints,
  CodeTestCase,
  ExecutionResult,
} from '../types/lesson.js';

const SLOT_PATTERN = /\{\{(slot_[a-zA-Z0-9_]+)\}\}/g;

export function assembleTemplate(
  template: string,
  slotValues: Record<string, string>,
): { ok: true; code: string } | { ok: false; message: string } {
  const missing: string[] = [];
  const code = template.replace(SLOT_PATTERN, (_full, slotId: string) => {
    const val = slotValues[slotId] ?? '';
    if (!val.trim() || val.length > 600) {
      missing.push(slotId);
    }
    return val;
  });

  if (missing.length > 0) {
    return {
      ok: false,
      message: 'Заполните все выделенные слоты перед проверкой.',
    };
  }
  return { ok: true, code };
}

/**
 * Server-side anti-hardcode check for required_tokens, forbidden_patterns, and AST structures.
 */
export function validateCodeConstraintsServer(
  code: string,
  languageId: string,
  constraints?: CodeConstraints,
  slotValues?: Record<string, string>,
): { ok: true } | { ok: false; result: ExecutionResult } {
  if (!constraints) return { ok: true };
  const msg =
    constraints.message ??
    'Решение даёт верный ответ, но нарушает условие задачи (используйте требуемую конструкцию).';
  const slotText = slotValues ? Object.values(slotValues).join(' ') : code;

  for (const token of constraints.required_tokens ?? []) {
    if (!slotText.includes(token)) {
      return {
        ok: false,
        result: { status: 'CONSTRAINT_VIOLATION', message: msg, durationMs: 0 },
      };
    }
  }

  for (const pat of constraints.forbidden_patterns ?? []) {
    if (code.includes(pat) || slotText.includes(pat)) {
      return {
        ok: false,
        result: { status: 'CONSTRAINT_VIOLATION', message: msg, durationMs: 0 },
      };
    }
  }

  for (const req of constraints.required_ast ?? []) {
    let matched = true;
    if (req === 'for_loop') {
      matched =
        languageId === 'python'
          ? /\bfor\s+.+\s+in\s+/m.test(code)
          : /\bfor\b/.test(code);
    } else if (req === 'while_loop') {
      matched = /\bwhile\b/.test(code);
    } else if (req === 'if_statement') {
      matched =
        languageId === 'python'
          ? /\bif\s+.+:/m.test(code)
          : languageId === 'rust'
            ? /\bif\s+.+\{/m.test(code)
            : /\bif\s*\(/.test(code);
    } else if (req === 'return_statement') {
      matched = /\breturn\b/.test(code);
    }
    if (!matched) {
      return {
        ok: false,
        result: { status: 'CONSTRAINT_VIOLATION', message: msg, durationMs: 0 },
      };
    }
  }

  return { ok: true };
}

interface PistonResponse {
  compile?: {
    code?: number;
    stderr?: string;
    stdout?: string;
    signal?: string | null;
  };
  run?: {
    code?: number;
    stdout?: string;
    stderr?: string;
    signal?: string | null;
  };
}

const PISTON_LANGUAGE_MAP: Record<
  string,
  { language: string; version: string; file: string }
> = {
  cpp: { language: 'c++', version: '10.2.0', file: 'main.cpp' },
  rust: { language: 'rust', version: '1.68.2', file: 'main.rs' },
};

function translateCompiledSyntaxError(languageId: string, rawErr: string): string {
  const firstLine = rawErr.split('\n').find((l) => l.includes('error')) || rawErr.split('\n')[0] || '';
  if (/expected `;`|expected ';'/i.test(rawErr)) {
    return 'Пропущена точка с запятой `;` в конце инструкции.';
  }
  if (/expected.*\)/i.test(rawErr)) {
    return 'Незакрытая круглая скобка `)` в выражении.';
  }
  if (/cannot assign twice to immutable/i.test(rawErr)) {
    return 'Нельзя изменять переменную без `mut`. Добавь `let mut`.';
  }
  if (/format argument must be a string literal/i.test(rawErr)) {
    return 'В `println!` первым аргументом должна быть форматная строка (например `"{}"`).';
  }
  if (languageId === 'rust' && /not a function|println\(/i.test(rawErr)) {
    return 'В Rust `println!` — это макрос, не забудь восклицательный знак `!`.';
  }
  return `Ошибка компиляции: ${firstLine || 'проверь синтаксис.'}`;
}

/**
 * Executes C++20 and Rust 1.75+ in external Piston sandbox (never uses local exec/child_process).
 */
export async function executeViaPiston(
  languageId: string,
  assembledCode: string,
  tests: CodeTestCase[],
  pistonUrl: string = config.pistonApiUrl,
): Promise<ExecutionResult> {
  const started = Date.now();
  const runtime = PISTON_LANGUAGE_MAP[languageId];
  if (!runtime) {
    return {
      status: 'SANDBOX_ERROR',
      message: 'Сервер проверки временно недоступен для выбранного языка.',
      durationMs: 0,
    };
  }

  for (const test of tests) {
    const source = test.harnessCode.trim()
      ? `${assembledCode}\n\n${test.harnessCode}`
      : assembledCode;

    try {
      const res = await fetch(pistonUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          language: runtime.language,
          version: runtime.version,
          files: [{ name: runtime.file, content: source }],
          compile_timeout: 5000,
          run_timeout: 3000,
          compile_memory_limit: 256 * 1024 * 1024,
          run_memory_limit: 128 * 1024 * 1024,
        }),
      });

      if (!res.ok) {
        return {
          status: 'SANDBOX_ERROR',
          message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
          durationMs: Date.now() - started,
        };
      }

      const data = (await res.json()) as PistonResponse;
      if (data.compile && data.compile.code !== 0) {
        const errText = (data.compile.stderr || data.compile.stdout || '').trim();
        const lineMatch = errText.match(/:(\d+):/);
        return {
          status: 'SYNTAX_ERROR',
          exceptionType: 'CompileError',
          lineNumber: lineMatch ? Number(lineMatch[1]) : null,
          message: translateCompiledSyntaxError(languageId, errText),
          durationMs: Date.now() - started,
        };
      }

      const run = data.run;
      if (!run) {
        return {
          status: 'SANDBOX_ERROR',
          message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
          durationMs: Date.now() - started,
        };
      }

      if (run.signal === 'SIGKILL' || run.signal === 'SIGTERM') {
        return {
          status: 'TIME_LIMIT_EXCEEDED',
          message:
            'Программа зависла или выполнялась дольше 3 секунд. Проверьте условие выхода из цикла.',
          durationMs: Date.now() - started,
        };
      }

      if (run.signal === 'SIGSEGV') {
        return {
          status: 'RUNTIME_ERROR',
          exceptionType: 'Segfault',
          message: 'Аварийное завершение программы (обращение к недопустимой памяти).',
          durationMs: Date.now() - started,
        };
      }

      if (run.code !== 0) {
        const stderr = (run.stderr || '').trim();
        if (/memory|oom|bad_alloc/i.test(stderr)) {
          return {
            status: 'MEMORY_LIMIT_EXCEEDED',
            message: 'Превышен лимит оперативной памяти (128 МБ).',
            durationMs: Date.now() - started,
          };
        }
        return {
          status: 'RUNTIME_ERROR',
          exceptionType: languageId === 'rust' ? 'panic!' : 'RuntimeError',
          message: stderr || 'Падение программы во время выполнения.',
          durationMs: Date.now() - started,
        };
      }

      const actual = (run.stdout ?? '').trim();
      const expected = test.expectedDisplay.trim();
      if (actual !== expected) {
        return {
          status: 'WRONG_ANSWER',
          message: 'Код отработал без ошибок, но вывод не совпал с эталоном.',
          stdout: actual,
          failedTest: {
            input: test.inputDisplay,
            expected,
            actual,
          },
          durationMs: Date.now() - started,
        };
      }
    } catch {
      return {
        status: 'SANDBOX_ERROR',
        message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
        durationMs: Date.now() - started,
      };
    }
  }

  return {
    status: 'ACCEPTED',
    message: 'Отлично! Код скомпилирован и прошёл все тесты.',
    durationMs: Date.now() - started,
  };
}
