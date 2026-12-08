import type {
  CodeConstraints,
  CodeTestCase,
  ExecutionResult,
  LanguageId,
  UserProfile,
} from '../types/lesson';

export const EXECUTION_TIMEOUT_MS = 3000;

let activePyWorker: Worker | null = null;
let activeJsWorker: Worker | null = null;

function runInJsWorker(
  userCode: string,
  tests: CodeTestCase[],
  constraints?: CodeConstraints,
  slotValues?: Record<string, string>,
): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    if (!activeJsWorker) {
      activeJsWorker = new Worker(
        new URL('./jsRunner.worker.ts', import.meta.url),
        { type: 'module' },
      );
    }
    const worker = activeJsWorker;

    const timer = window.setTimeout(() => {
      worker.terminate();
      activeJsWorker = null;
      resolve({
        status: 'TIME_LIMIT_EXCEEDED',
        message:
          'Программа зависла или выполнялась дольше 3 секунд. Проверьте условие выхода из цикла.',
        durationMs: EXECUTION_TIMEOUT_MS,
      });
    }, EXECUTION_TIMEOUT_MS);

    const onMessage = (ev: MessageEvent<{ requestId: string; result: ExecutionResult }>) => {
      if (ev.data.requestId !== requestId) return;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(ev.data.result);
    };

    const onError = (err: ErrorEvent) => {
      window.clearTimeout(timer);
      worker.terminate();
      activeJsWorker = null;
      resolve({
        status: 'RUNTIME_ERROR',
        message: `Ошибка выполнения в изолированном Worker: ${err.message}`,
        durationMs: 0,
      });
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ requestId, userCode, tests, constraints, slotValues });
  });
}

function runInPyodideWorker(
  userCode: string,
  tests: CodeTestCase[],
  constraints?: CodeConstraints,
  slotValues?: Record<string, string>,
): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    if (!activePyWorker) {
      activePyWorker = new Worker(
        new URL('./pyRunner.worker.ts', import.meta.url),
        { type: 'module' },
      );
    }
    const worker = activePyWorker;

    let execTimer: number | null = null;
    const bootTimer = window.setTimeout(() => {
      if (execTimer === null) {
        worker.terminate();
        activePyWorker = null;
        resolve({
          status: 'SANDBOX_ERROR',
          message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
          durationMs: 0,
        });
      }
    }, 20000);

    const startStrictExecutionTimer = () => {
      window.clearTimeout(bootTimer);
      execTimer = window.setTimeout(() => {
        worker.terminate();
        activePyWorker = null;
        resolve({
          status: 'TIME_LIMIT_EXCEEDED',
          message:
            'Программа зависла или выполнялась дольше 3 секунд. Проверьте условие выхода из цикла.',
          durationMs: EXECUTION_TIMEOUT_MS,
        });
      }, EXECUTION_TIMEOUT_MS);
    };

    const cleanup = () => {
      window.clearTimeout(bootTimer);
      if (execTimer !== null) window.clearTimeout(execTimer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const onMessage = (
      ev: MessageEvent<{
        type: 'EXEC_STARTED' | 'RESULT';
        requestId: string;
        result?: ExecutionResult;
      }>,
    ) => {
      if (ev.data.requestId !== requestId) return;
      if (ev.data.type === 'EXEC_STARTED') {
        startStrictExecutionTimer();
        return;
      }
      if (ev.data.type === 'RESULT' && ev.data.result) {
        cleanup();
        resolve(ev.data.result);
      }
    };

    const onError = (err: ErrorEvent) => {
      cleanup();
      worker.terminate();
      activePyWorker = null;
      resolve({
        status: 'SANDBOX_ERROR',
        message: `Сбой Python WASM песочницы: ${err.message}`,
        durationMs: 0,
      });
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ requestId, userCode, tests, constraints, slotValues });
  });
}

export interface ServerExecuteResponse extends ExecutionResult {
  passed?: boolean;
  heartsLost?: number;
  executionResult?: ExecutionResult;
  profile?: UserProfile;
}

export async function runInServerSandbox(params: {
  languageId: LanguageId;
  lessonId: string;
  stepIndex: number;
  sessionId?: string;
  slotValues: Record<string, string>;
  authToken: string | null;
}): Promise<ServerExecuteResponse> {
  try {
    const res = await fetch('/api/v1/code/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(params.authToken ? { Authorization: `Bearer ${params.authToken}` } : {}),
      },
      body: JSON.stringify({
        languageId: params.languageId,
        lessonId: params.lessonId,
        stepIndex: params.stepIndex,
        sessionId: params.sessionId,
        slots: params.slotValues,
      }),
    });
    if (!res.ok) {
      return {
        status: 'SANDBOX_ERROR',
        message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
        durationMs: 0,
      };
    }
    return (await res.json()) as ServerExecuteResponse;
  } catch {
    return {
      status: 'SANDBOX_ERROR',
      message: 'Сервер проверки временно недоступен. Попробуйте нажать кнопку ещё раз.',
      durationMs: 0,
    };
  }
}

export async function executeCodeStep(params: {
  languageId: LanguageId;
  lessonId: string;
  stepIndex: number;
  stepId: string;
  sessionId?: string;
  userCode: string;
  slotValues: Record<string, string>;
  tests: CodeTestCase[];
  constraints?: CodeConstraints;
  authToken: string | null;
}): Promise<ServerExecuteResponse> {
  const {
    languageId,
    lessonId,
    stepIndex,
    sessionId,
    userCode,
    slotValues,
    tests,
    constraints,
    authToken,
  } = params;

  if (languageId === 'javascript') {
    return runInJsWorker(userCode, tests, constraints, slotValues);
  }
  if (languageId === 'python') {
    return runInPyodideWorker(userCode, tests, constraints, slotValues);
  }
  return runInServerSandbox({
    languageId,
    lessonId,
    stepIndex,
    sessionId,
    slotValues,
    authToken,
  });
}
