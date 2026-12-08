import type { CodeConstraints, CodeTestCase, ExecutionResult } from '../types/lesson';

interface PyWorkerRequest {
  requestId: string;
  userCode: string;
  tests: CodeTestCase[];
  constraints?: CodeConstraints;
  slotValues?: Record<string, string>;
}

type PyodideInterface = {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, value: unknown) => void;
    get: (key: string) => unknown;
  };
};

let pyodidePromise: Promise<PyodideInterface> | null = null;

async function ensurePyodide(): Promise<PyodideInterface> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const localUrl = `${self.location.origin}/pyodide/pyodide.mjs`;
      const mod = (await import(/* @vite-ignore */ localUrl)) as {
        loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInterface>;
      };
      return mod.loadPyodide({
        indexURL: `${self.location.origin}/pyodide/`,
      });
    })();
  }
  return pyodidePromise;
}

const PYTHON_HARNESS_SCRIPT = `
import ast
import io
import json
import sys
import time
import traceback
import tracemalloc

def __humanize_py_error__(exc_type, msg):
    if exc_type == 'ZeroDivisionError':
        return 'Деление на ноль запрещено.'
    if exc_type == 'IndexError':
        return 'Выход за границы списка (IndexError). Проверь индексы.'
    if exc_type == 'KeyError':
        return f'Ключ не найден в словаре: {msg}'
    if exc_type == 'NameError':
        return f'Неизвестное имя переменной или функции: {msg}'
    if exc_type == 'TypeError':
        return f'Ошибка типов данных: {msg}'
    if exc_type == 'ValueError':
        return f'Некорректное значение: {msg}'
    if exc_type == 'IndentationError':
        return 'Неверный отступ (проверь 4 пробела внутри блока).'
    if exc_type == 'SyntaxError':
        if 'expected' in msg and ':' in msg:
            return 'Пропущено двоеточие : или неверный синтаксис заголовка.'
        return f'Ошибка синтаксиса: {msg}'
    if exc_type == 'RecursionError':
        return 'Слишком глубокая рекурсия. Проверь условие выхода.'
    if exc_type == 'MemoryError':
        return 'Превышен лимит оперативной памяти (128 МБ).'
    return f'{exc_type}: {msg}'

def __run_submission__(user_code, tests_json, constraints_json, slot_text):
    started = time.perf_counter()
    tests = json.loads(tests_json)
    constraints = json.loads(constraints_json) if constraints_json else {}
    target_text = slot_text if slot_text else user_code

    try:
        tree = ast.parse(user_code, filename='<user_code>', mode='exec')
    except SyntaxError as err:
        exc_name = type(err).__name__
        return json.dumps({
            'status': 'SYNTAX_ERROR',
            'exceptionType': exc_name,
            'lineNumber': err.lineno,
            'message': __humanize_py_error__(exc_name, str(err.msg)),
            'durationMs': int((time.perf_counter() - started) * 1000)
        })

    found_ast = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.For):
            found_ast.add('for_loop')
        elif isinstance(node, ast.While):
            found_ast.add('while_loop')
        elif isinstance(node, ast.If):
            found_ast.add('if_statement')
        elif isinstance(node, ast.Return):
            found_ast.add('return_statement')
        elif isinstance(node, ast.FunctionDef):
            found_ast.add('function_def')

    custom_msg = constraints.get('message')
    for kw in constraints.get('required_tokens', []) or []:
        if kw not in target_text:
            return json.dumps({
                'status': 'CONSTRAINT_VIOLATION',
                'message': custom_msg or f'Решение даёт верный ответ, но нарушает условие задачи (используй «{kw}»).',
                'durationMs': int((time.perf_counter() - started) * 1000)
            })

    for req in constraints.get('required_ast', []) or []:
        if req not in found_ast:
            return json.dumps({
                'status': 'CONSTRAINT_VIOLATION',
                'message': custom_msg or 'Решение даёт верный ответ, но нарушает условие задачи (используйте требуемую конструкцию).',
                'durationMs': int((time.perf_counter() - started) * 1000)
            })

    for pat in constraints.get('forbidden_patterns', []) or []:
        if pat in user_code or pat in target_text:
            return json.dumps({
                'status': 'CONSTRAINT_VIOLATION',
                'message': custom_msg or f'Использование «{pat}» запрещено условием задачи.',
                'durationMs': int((time.perf_counter() - started) * 1000)
            })

    tracemalloc.start()
    last_stdout = ''
    try:
        compiled_user = compile(tree, '<user_code>', 'exec')
        for test in tests:
            buf = io.StringIO()
            old_stdout = sys.stdout
            sys.stdout = buf
            ns = {}
            try:
                exec(compiled_user, ns)
                ns['__stdout__'] = buf.getvalue()
                ns['__actual__'] = None
                ns['__expected__'] = None
                exec(compile(test['harnessCode'], '<test_harness>', 'exec'), ns)
            finally:
                sys.stdout = old_stdout
                last_stdout = buf.getvalue()

            _, peak = tracemalloc.get_traced_memory()
            if peak > 128 * 1024 * 1024:
                return json.dumps({
                    'status': 'MEMORY_LIMIT_EXCEEDED',
                    'message': 'Превышен лимит оперативной памяти (128 МБ).',
                    'durationMs': int((time.perf_counter() - started) * 1000)
                })

            actual = ns.get('__actual__')
            expected = ns.get('__expected__')
            if actual != expected or type(actual) is not type(expected) and not (isinstance(actual, (int, float)) and isinstance(expected, (int, float)) and not isinstance(actual, bool) and not isinstance(expected, bool) and actual == expected):
                return json.dumps({
                    'status': 'WRONG_ANSWER',
                    'message': 'Код отработал без ошибок, но результат не совпал с эталоном.',
                    'stdout': last_stdout,
                    'failedTest': {
                        'input': test.get('inputDisplay', ''),
                        'expected': test.get('expectedDisplay') or repr(expected),
                        'actual': repr(actual)
                    },
                    'durationMs': int((time.perf_counter() - started) * 1000)
                })

        return json.dumps({
            'status': 'ACCEPTED',
            'message': 'Отлично! Все открытые и скрытые тесты пройдены.',
            'stdout': last_stdout,
            'durationMs': int((time.perf_counter() - started) * 1000)
        })
    except MemoryError:
        return json.dumps({
            'status': 'MEMORY_LIMIT_EXCEEDED',
            'message': 'Превышен лимит оперативной памяти (128 МБ).',
            'durationMs': int((time.perf_counter() - started) * 1000)
        })
    except Exception as exc:
        exc_type = type(exc).__name__
        tb = traceback.extract_tb(exc.__traceback__)
        user_line = None
        for frame in tb:
            if frame.filename == '<user_code>':
                user_line = frame.lineno
        return json.dumps({
            'status': 'RUNTIME_ERROR',
            'exceptionType': exc_type,
            'lineNumber': user_line,
            'message': __humanize_py_error__(exc_type, str(exc)),
            'stdout': last_stdout,
            'durationMs': int((time.perf_counter() - started) * 1000)
        })
    finally:
        tracemalloc.stop()
`;

let harnessInstalled = false;

self.onmessage = async (event: MessageEvent<PyWorkerRequest>) => {
  const { requestId, userCode, tests, constraints, slotValues } = event.data;
  try {
    const pyodide = await ensurePyodide();
    if (!harnessInstalled) {
      await pyodide.runPythonAsync(PYTHON_HARNESS_SCRIPT);
      harnessInstalled = true;
    }

    self.postMessage({ type: 'EXEC_STARTED', requestId });

    pyodide.globals.set('__cp_user_code__', userCode);
    pyodide.globals.set('__cp_tests_json__', JSON.stringify(tests));
    pyodide.globals.set('__cp_constraints_json__', JSON.stringify(constraints ?? {}));
    pyodide.globals.set(
      '__cp_slot_text__',
      slotValues ? Object.values(slotValues).join(' ') : '',
    );

    const jsonStr = (await pyodide.runPythonAsync(
      '__run_submission__(__cp_user_code__, __cp_tests_json__, __cp_constraints_json__, __cp_slot_text__)',
    )) as string;
    const result = JSON.parse(jsonStr) as ExecutionResult;
    self.postMessage({ type: 'RESULT', requestId, result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const result: ExecutionResult = {
      status: 'SANDBOX_ERROR',
      message: `Не удалось инициализировать Python WASM песочницу: ${msg}`,
      durationMs: 0,
    };
    self.postMessage({ type: 'RESULT', requestId, result });
  }
};
