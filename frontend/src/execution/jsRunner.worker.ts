import { evaluateJavaScriptTests } from './jsEvaluator';
import type { CodeConstraints, CodeTestCase, ExecutionResult } from '../types/lesson';

interface JsWorkerRequest {
  requestId: string;
  userCode: string;
  tests: CodeTestCase[];
  constraints?: CodeConstraints;
  slotValues?: Record<string, string>;
}

self.onmessage = (event: MessageEvent<JsWorkerRequest>) => {
  const { requestId, userCode, tests, constraints, slotValues } = event.data;
  const result: ExecutionResult = evaluateJavaScriptTests(
    userCode,
    tests,
    constraints,
    slotValues,
  );
  self.postMessage({ requestId, result });
};
