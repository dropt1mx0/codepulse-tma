import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXECUTION_TIMEOUT_MS, executeCodeStep } from './executionEngine';

describe('executionEngine TIME_LIMIT_EXCEEDED & sandbox resilience', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('terminates JS Web Worker on 3000ms timeout and returns TIME_LIMIT_EXCEEDED', async () => {
    vi.useFakeTimers();
    const terminateMock = vi.fn();

    class HangingWorker {
      addEventListener() {}
      removeEventListener() {}
      postMessage() {}
      terminate = terminateMock;
    }

    vi.stubGlobal('Worker', HangingWorker);

    const promise = executeCodeStep({
      languageId: 'javascript',
      lessonId: 'l1',
      stepIndex: 4,
      stepId: 's1',
      userCode: 'while (true) {}',
      slotValues: { slot_1: 'true' },
      tests: [],
      authToken: null,
    });

    await vi.advanceTimersByTimeAsync(EXECUTION_TIMEOUT_MS + 10);
    const result = await promise;

    expect(terminateMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('TIME_LIMIT_EXCEEDED');
    expect(result.message).toContain('3 секунд');
  });

  it('returns SANDBOX_ERROR for Rust/C++ when server sandbox responds 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      }),
    );

    const result = await executeCodeStep({
      languageId: 'rust',
      lessonId: 'r1',
      stepIndex: 4,
      stepId: 's1',
      userCode: 'fn main() {}',
      slotValues: { slot_1: 'println!("Ferris")' },
      tests: [],
      authToken: 'token',
    });

    expect(result.status).toBe('SANDBOX_ERROR');
  });
});
