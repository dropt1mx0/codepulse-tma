import * as acorn from 'acorn';
import type { CodeConstraints, CodeTestCase, ExecutionResult } from '../types/lesson';

const MAX_MEMORY_BYTES = 128 * 1024 * 1024;
const FORBIDDEN_IDENTIFIERS = new Set([
  'postMessage',
  'importScripts',
  'self',
  'globalThis',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'Worker',
  'eval',
  'Function',
]);

type AstNode = {
  type: string;
  name?: string;
  [key: string]: unknown;
};

function walkAst(node: unknown, visit: (n: AstNode) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, visit);
    return;
  }
  const astNode = node as AstNode;
  if (typeof astNode.type === 'string') {
    visit(astNode);
  }
  for (const key of Object.keys(astNode)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    walkAst(astNode[key], visit);
  }
}

function humanizeJsSyntaxError(raw: string): string {
  if (/Unexpected token/i.test(raw)) {
    return `Синтаксическая ошибка: неожиданный символ (${raw}). Проверь скобки, кавычки и точки с запятой.`;
  }
  if (/Unterminated/i.test(raw)) {
    return 'Незакрытая строка или комментарий. Проверь кавычки.';
  }
  return `Ошибка синтаксиса: ${raw}`;
}

function humanizeJsRuntimeError(err: Error): { type: string; message: string } {
  const name = err.name || 'Error';
  if (name === 'ReferenceError') {
    return {
      type: 'ReferenceError',
      message: `Обращение к необъявленной переменной или функции: ${err.message}`,
    };
  }
  if (name === 'TypeError') {
    return {
      type: 'TypeError',
      message: `Ошибка типа: ${err.message}`,
    };
  }
  if (name === 'RangeError') {
    return {
      type: 'RangeError',
      message: `Выход за допустимый диапазон или бесконечная рекурсия: ${err.message}`,
    };
  }
  return {
    type: name,
    message: `Ошибка выполнения: ${err.message}`,
  };
}

const FUNCTION_HEADER_LINES = (() => {
  try {
    new Function('throw new Error("__line_probe__")')();
  } catch (err) {
    const match = (err as Error).stack?.match(/<anonymous>:(\d+)/);
    if (match) {
      return Number(match[1]) - 1;
    }
  }
  return 2;
})();

function extractLineFromStack(stack: string | undefined, totalUserLines: number): number | null {
  if (!stack) return null;
  const matches = [...stack.matchAll(/<anonymous>:(\d+):(\d+)/g)];
  for (const m of matches) {
    const rawLine = Number(m[1]) - (FUNCTION_HEADER_LINES + 1);
    if (rawLine >= 1 && rawLine <= totalUserLines) {
      return rawLine;
    }
  }
  return null;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.hasOwn(objB, k) && deepEqual(objA[k], objB[k]));
}

function formatValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function checkJsConstraints(
  userCode: string,
  constraints?: CodeConstraints,
  slotValues?: Record<string, string>,
): { ok: true } | { ok: false; result: ExecutionResult } {
  const start = performance.now();
  let ast: acorn.Program;
  try {
    ast = acorn.parse(userCode, { ecmaVersion: 2022, locations: true });
  } catch (err) {
    const syntaxErr = err as Error & { loc?: { line: number } };
    return {
      ok: false,
      result: {
        status: 'SYNTAX_ERROR',
        exceptionType: 'SyntaxError',
        lineNumber: syntaxErr.loc?.line ?? null,
        message: humanizeJsSyntaxError(syntaxErr.message),
        durationMs: Math.round(performance.now() - start),
      },
    };
  }

  const foundAst = new Set<string>();
  let forbiddenGlobal: string | null = null;

  walkAst(ast, (node) => {
    if (
      node.type === 'ForStatement' ||
      node.type === 'ForOfStatement' ||
      node.type === 'ForInStatement'
    ) {
      foundAst.add('for_loop');
    } else if (node.type === 'WhileStatement' || node.type === 'DoWhileStatement') {
      foundAst.add('while_loop');
    } else if (node.type === 'IfStatement') {
      foundAst.add('if_statement');
    } else if (node.type === 'ReturnStatement') {
      foundAst.add('return_statement');
    } else if (
      node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression'
    ) {
      foundAst.add('function_def');
    }

    if (node.type === 'Identifier' && node.name && FORBIDDEN_IDENTIFIERS.has(node.name)) {
      forbiddenGlobal = node.name;
    }
  });

  if (forbiddenGlobal) {
    return {
      ok: false,
      result: {
        status: 'CONSTRAINT_VIOLATION',
        message: `Использование системного идентификатора «${forbiddenGlobal}» запрещено в песочнице.`,
        durationMs: Math.round(performance.now() - start),
      },
    };
  }

  if (constraints) {
    const slotText = slotValues ? Object.values(slotValues).join(' ') : userCode;
    for (const token of constraints.required_tokens ?? []) {
      if (!slotText.includes(token)) {
        return {
          ok: false,
          result: {
            status: 'CONSTRAINT_VIOLATION',
            message:
              constraints.message ??
              `Решение даёт верный ответ, но нарушает условие задачи (используй «${token}»).`,
            durationMs: Math.round(performance.now() - start),
          },
        };
      }
    }

    for (const req of constraints.required_ast ?? []) {
      if (!foundAst.has(req)) {
        return {
          ok: false,
          result: {
            status: 'CONSTRAINT_VIOLATION',
            message:
              constraints.message ??
              'Решение даёт верный ответ, но нарушает условие задачи (используйте требуемую конструкцию).',
            durationMs: Math.round(performance.now() - start),
          },
        };
      }
    }

    for (const pat of constraints.forbidden_patterns ?? []) {
      if (userCode.includes(pat) || slotText.includes(pat)) {
        return {
          ok: false,
          result: {
            status: 'CONSTRAINT_VIOLATION',
            message:
              constraints.message ?? `Использование «${pat}» запрещено условием задачи.`,
            durationMs: Math.round(performance.now() - start),
          },
        };
      }
    }
  }

  return { ok: true };
}

export function evaluateJavaScriptTests(
  userCode: string,
  tests: CodeTestCase[],
  constraints?: CodeConstraints,
  slotValues?: Record<string, string>,
): ExecutionResult {
  const startedAt = performance.now();
  const constraintCheck = checkJsConstraints(userCode, constraints, slotValues);
  if (!constraintCheck.ok) {
    return constraintCheck.result;
  }

  const totalUserLines = userCode.split('\n').length;
  const logs: string[] = [];
  const fakeConsole = {
    log: (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'string' ? a : formatValue(a))).join(' '));
    },
    warn: (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'string' ? a : formatValue(a))).join(' '));
    },
    error: (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'string' ? a : formatValue(a))).join(' '));
    },
  };

  for (const test of tests) {
    logs.length = 0;
    const wrappedBody = `'use strict';\n${userCode}\n;return (() => {\nconst __stdout__ = __stdoutRef.join('\\n');\n${test.harnessCode}\nreturn { actual: typeof __actual__ !== 'undefined' ? __actual__ : undefined, expected: typeof __expected__ !== 'undefined' ? __expected__ : undefined };\n})();`;

    try {
      const runnerFn = new Function(
        'console',
        '__stdoutRef',
        'postMessage',
        'importScripts',
        'fetch',
        'XMLHttpRequest',
        'WebSocket',
        'self',
        'globalThis',
        wrappedBody,
      );

      const outcome = runnerFn(
        fakeConsole,
        logs,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ) as { actual: unknown; expected: unknown };

      const perfMemory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (perfMemory && perfMemory.usedJSHeapSize > MAX_MEMORY_BYTES) {
        return {
          status: 'MEMORY_LIMIT_EXCEEDED',
          message: 'Превышен лимит оперативной памяти (128 МБ).',
          durationMs: Math.round(performance.now() - startedAt),
        };
      }

      if (!deepEqual(outcome.actual, outcome.expected)) {
        return {
          status: 'WRONG_ANSWER',
          message: 'Код отработал без ошибок, но результат не совпал с эталоном.',
          stdout: logs.join('\n'),
          failedTest: {
            input: test.inputDisplay,
            expected: test.expectedDisplay || formatValue(outcome.expected),
            actual: formatValue(outcome.actual),
          },
          durationMs: Math.round(performance.now() - startedAt),
        };
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      const { type, message } = humanizeJsRuntimeError(errorObj);
      return {
        status: 'RUNTIME_ERROR',
        exceptionType: type,
        lineNumber: extractLineFromStack(errorObj.stack, totalUserLines),
        message,
        stdout: logs.join('\n'),
        durationMs: Math.round(performance.now() - startedAt),
      };
    }
  }

  return {
    status: 'ACCEPTED',
    message: 'Отлично! Все открытые и скрытые тесты пройдены.',
    stdout: logs.join('\n'),
    durationMs: Math.round(performance.now() - startedAt),
  };
}
