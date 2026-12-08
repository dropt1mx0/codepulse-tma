import { describe, expect, it } from 'vitest';
import { evaluateJavaScriptTests } from './jsEvaluator';
import type { CodeTestCase } from '../types/lesson';

describe('jsEvaluator execution & AST constraints', () => {
  const sumTests: CodeTestCase[] = [
    {
      id: 't1',
      inputDisplay: 'sumArray([5, 10, 3])',
      expectedDisplay: '18',
      harnessCode: 'const __actual__ = sumArray([5, 10, 3]); const __expected__ = 18;',
    },
    {
      id: 't2',
      isHidden: true,
      inputDisplay: 'sumArray([])',
      expectedDisplay: '0',
      harnessCode: 'const __actual__ = sumArray([]); const __expected__ = 0;',
    },
  ];

  it('returns ACCEPTED when all open and hidden tests pass with required AST', () => {
    const code = `function sumArray(nums) {
  let total = 0;
  for (const n of nums) {
    total += n;
  }
  return total;
}`;
    const res = evaluateJavaScriptTests(code, sumTests, {
      required_ast: ['for_loop', 'return_statement'],
    });
    expect(res.status).toBe('ACCEPTED');
  });

  it('returns CONSTRAINT_VIOLATION on hardcoded answer violating required_ast', () => {
    const code = `function sumArray(nums) {
  return 18;
}`;
    const res = evaluateJavaScriptTests(code, sumTests, {
      required_ast: ['for_loop'],
      message: 'Используйте цикл for вместо готового ответа.',
    });
    expect(res.status).toBe('CONSTRAINT_VIOLATION');
    expect(res.message).toContain('цикл for');
  });

  it('returns SYNTAX_ERROR with accurate line number', () => {
    const code = `function sumArray(nums) {
  const x = (1 + 2;
  return x;
}`;
    const res = evaluateJavaScriptTests(code, sumTests);
    expect(res.status).toBe('SYNTAX_ERROR');
    expect(res.lineNumber).toBe(2);
  });

  it('returns RUNTIME_ERROR with remapped line number on ReferenceError', () => {
    const code = `function sumArray(nums) {
  let total = 0;
  return missingVar;
}`;
    const res = evaluateJavaScriptTests(code, sumTests);
    expect(res.status).toBe('RUNTIME_ERROR');
    expect(res.exceptionType).toBe('ReferenceError');
    expect(res.lineNumber).toBe(3);
  });

  it('returns WRONG_ANSWER with expected and actual test values', () => {
    const code = `function sumArray(nums) {
  let total = 1;
  for (const n of nums) {
    total += n;
  }
  return total;
}`;
    const res = evaluateJavaScriptTests(code, sumTests, { required_ast: ['for_loop'] });
    expect(res.status).toBe('WRONG_ANSWER');
    expect(res.failedTest).toEqual({
      input: 'sumArray([5, 10, 3])',
      expected: '18',
      actual: '19',
    });
  });

  it('blocks worker escape globals via AST check', () => {
    const code = `function sumArray(nums) {
  fetch("https://evil.test");
  return 0;
}`;
    const res = evaluateJavaScriptTests(code, sumTests);
    expect(res.status).toBe('CONSTRAINT_VIOLATION');
  });
});
