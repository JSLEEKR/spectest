import { describe, it, expect } from 'vitest';
import {
  formatResult,
  formatSummary,
  formatHeader,
  formatValidationResult,
  buildReport,
  calculateSummary,
  serializeReport,
} from './reporter.js';
import type { TestResult, SpecValidationResult, TestSummary } from './types.js';

// ─── Helper to make test results ───

function makePassResult(method = 'GET', path = '/test'): TestResult {
  return {
    endpoint: { method: method as TestResult['endpoint']['method'], path },
    request: { method, url: `http://localhost${path}`, headers: {} },
    response: { status: 200, statusText: 'OK', headers: {}, body: {} },
    passed: true,
    errors: [],
    duration: 42,
  };
}

function makeFailResult(method = 'POST', path = '/test'): TestResult {
  return {
    endpoint: { method: method as TestResult['endpoint']['method'], path },
    request: { method, url: `http://localhost${path}`, headers: {}, body: { key: 'value' } },
    response: { status: 200, statusText: 'OK', headers: {}, body: { wrong: true } },
    passed: false,
    errors: [
      { type: 'schema', message: 'Missing required field: name', path: '/name' },
    ],
    duration: 123,
  };
}

function makeErrorResult(): TestResult {
  return {
    endpoint: { method: 'GET', path: '/broken' },
    request: { method: 'GET', url: 'http://localhost/broken', headers: {} },
    passed: false,
    errors: [
      { type: 'network', message: 'Connection refused' },
    ],
    duration: 5,
  };
}

function makeTimeoutResult(): TestResult {
  return {
    endpoint: { method: 'GET', path: '/slow' },
    request: { method: 'GET', url: 'http://localhost/slow', headers: {} },
    passed: false,
    errors: [
      { type: 'timeout', message: 'Request timed out after 5000ms' },
    ],
    duration: 5000,
  };
}

// ─── formatResult ───

describe('formatResult', () => {
  it('formats a passing result', () => {
    const output = formatResult(makePassResult(), false);
    expect(output).toContain('PASS');
    expect(output).toContain('/test');
    expect(output).toContain('42ms');
  });

  it('formats a failing result with errors', () => {
    const output = formatResult(makeFailResult(), false);
    expect(output).toContain('FAIL');
    expect(output).toContain('[SCHEMA]');
    expect(output).toContain('Missing required field');
    expect(output).toContain('/name');
  });

  it('shows operationId when present', () => {
    const result = makePassResult();
    result.endpoint.operationId = 'getTest';
    const output = formatResult(result, false);
    expect(output).toContain('getTest');
  });

  it('shows verbose request details', () => {
    const output = formatResult(makePassResult(), true);
    expect(output).toContain('Request:');
    expect(output).toContain('Response:');
  });

  it('shows verbose body details', () => {
    const result = makeFailResult();
    const output = formatResult(result, true);
    expect(output).toContain('Body:');
    expect(output).toContain('Response Body:');
  });

  it('formats different HTTP methods', () => {
    for (const method of ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD']) {
      const result = makePassResult(method);
      const output = formatResult(result, false);
      expect(output).toContain(method);
    }
  });

  it('formats network error result', () => {
    const output = formatResult(makeErrorResult(), false);
    expect(output).toContain('[NETWORK]');
    expect(output).toContain('Connection refused');
  });

  it('formats timeout result', () => {
    const output = formatResult(makeTimeoutResult(), false);
    expect(output).toContain('[TIMEOUT]');
  });
});

// ─── formatSummary ───

describe('formatSummary', () => {
  it('formats all-pass summary', () => {
    const summary: TestSummary = { total: 5, passed: 5, failed: 0, errors: 0 };
    const output = formatSummary(summary, 500);
    expect(output).toContain('5');
    expect(output).toContain('passed');
    expect(output).toContain('All endpoints passed');
  });

  it('formats summary with failures', () => {
    const summary: TestSummary = { total: 5, passed: 3, failed: 2, errors: 0 };
    const output = formatSummary(summary, 1000);
    expect(output).toContain('3 passed');
    expect(output).toContain('2 failed');
    expect(output).toContain('Some endpoints failed');
  });

  it('formats summary with errors', () => {
    const summary: TestSummary = { total: 5, passed: 3, failed: 1, errors: 1 };
    const output = formatSummary(summary, 2000);
    expect(output).toContain('1 errors');
  });

  it('formats duration in milliseconds', () => {
    const summary: TestSummary = { total: 1, passed: 1, failed: 0, errors: 0 };
    const output = formatSummary(summary, 500);
    expect(output).toContain('500ms');
  });

  it('formats duration in seconds', () => {
    const summary: TestSummary = { total: 1, passed: 1, failed: 0, errors: 0 };
    const output = formatSummary(summary, 2500);
    expect(output).toContain('2.5s');
  });

  it('formats duration in minutes', () => {
    const summary: TestSummary = { total: 1, passed: 1, failed: 0, errors: 0 };
    const output = formatSummary(summary, 90000);
    expect(output).toContain('1m');
  });
});

// ─── formatHeader ───

describe('formatHeader', () => {
  it('formats header with title and version', () => {
    const output = formatHeader('My API', '2.0.0', 'http://localhost:3000', 10);
    expect(output).toContain('My API');
    expect(output).toContain('2.0.0');
    expect(output).toContain('http://localhost:3000');
    expect(output).toContain('10');
  });

  it('includes spectest branding', () => {
    const output = formatHeader('X', '1', 'http://x', 0);
    expect(output).toContain('spectest');
  });
});

// ─── formatValidationResult ───

describe('formatValidationResult', () => {
  it('formats valid spec result', () => {
    const result: SpecValidationResult = {
      valid: true,
      specVersion: 'OpenAPI 3.0.3',
      title: 'Test API',
      version: '1.0.0',
      endpointCount: 5,
      errors: [],
      warnings: [],
    };
    const output = formatValidationResult(result);
    expect(output).toContain('Test API');
    expect(output).toContain('valid');
    expect(output).toContain('OpenAPI 3.0.3');
  });

  it('formats spec with errors', () => {
    const result: SpecValidationResult = {
      valid: false,
      specVersion: 'OpenAPI 3.0.3',
      title: 'Bad API',
      version: '1.0.0',
      endpointCount: 0,
      errors: [{ path: 'paths./test', message: 'Path issue' }],
      warnings: [],
    };
    const output = formatValidationResult(result);
    expect(output).toContain('Errors');
    expect(output).toContain('Path issue');
    expect(output).toContain('has errors');
  });

  it('formats spec with warnings', () => {
    const result: SpecValidationResult = {
      valid: true,
      specVersion: 'Swagger 2.0',
      title: 'Warn API',
      version: '1.0.0',
      endpointCount: 3,
      errors: [],
      warnings: [{ path: 'host', message: 'No host defined' }],
    };
    const output = formatValidationResult(result);
    expect(output).toContain('Warnings');
    expect(output).toContain('No host defined');
  });

  it('formats spec with both errors and warnings', () => {
    const result: SpecValidationResult = {
      valid: false,
      specVersion: 'OpenAPI 3.0.3',
      title: 'Mixed',
      version: '1.0.0',
      endpointCount: 1,
      errors: [{ path: 'x', message: 'error' }],
      warnings: [{ path: 'y', message: 'warning' }],
    };
    const output = formatValidationResult(result);
    expect(output).toContain('Errors');
    expect(output).toContain('Warnings');
  });
});

// ─── calculateSummary ───

describe('calculateSummary', () => {
  it('calculates all passes', () => {
    const results = [makePassResult(), makePassResult(), makePassResult()];
    const summary = calculateSummary(results);
    expect(summary.total).toBe(3);
    expect(summary.passed).toBe(3);
    expect(summary.failed).toBe(0);
    expect(summary.errors).toBe(0);
  });

  it('separates failures from errors', () => {
    const results = [makePassResult(), makeFailResult(), makeErrorResult()];
    const summary = calculateSummary(results);
    expect(summary.total).toBe(3);
    expect(summary.passed).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.errors).toBe(1);
  });

  it('counts timeout as error', () => {
    const results = [makeTimeoutResult()];
    const summary = calculateSummary(results);
    expect(summary.errors).toBe(1);
    expect(summary.failed).toBe(0);
  });

  it('handles empty results', () => {
    const summary = calculateSummary([]);
    expect(summary.total).toBe(0);
    expect(summary.passed).toBe(0);
    expect(summary.failed).toBe(0);
    expect(summary.errors).toBe(0);
  });

  it('counts mixed network + validation errors as failure', () => {
    const result: TestResult = {
      endpoint: { method: 'GET', path: '/mix' },
      request: { method: 'GET', url: 'http://x/mix', headers: {} },
      passed: false,
      errors: [
        { type: 'network', message: 'timeout' },
        { type: 'schema', message: 'bad schema' },
      ],
      duration: 100,
    };
    const summary = calculateSummary([result]);
    expect(summary.failed).toBe(1);
    expect(summary.errors).toBe(0);
  });
});

// ─── buildReport ───

describe('buildReport', () => {
  it('builds a complete report', () => {
    const results = [makePassResult(), makeFailResult()];
    const report = buildReport('Test API', '1.0.0', 'http://localhost', results, 500);

    expect(report.specTitle).toBe('Test API');
    expect(report.specVersion).toBe('1.0.0');
    expect(report.baseUrl).toBe('http://localhost');
    expect(report.timestamp).toBeDefined();
    expect(report.duration).toBe(500);
    expect(report.summary.total).toBe(2);
    expect(report.summary.passed).toBe(1);
    expect(report.summary.failed).toBe(1);
    expect(report.results).toHaveLength(2);
  });

  it('includes ISO timestamp', () => {
    const report = buildReport('X', '1', 'http://x', [], 0);
    expect(report.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

// ─── serializeReport ───

describe('serializeReport', () => {
  it('serializes report to valid JSON', () => {
    const report = buildReport('X', '1', 'http://x', [makePassResult()], 100);
    const json = serializeReport(report);
    const parsed = JSON.parse(json);
    expect(parsed.specTitle).toBe('X');
    expect(parsed.results).toHaveLength(1);
  });

  it('pretty-prints with indentation', () => {
    const report = buildReport('X', '1', 'http://x', [], 0);
    const json = serializeReport(report);
    expect(json).toContain('\n');
    expect(json).toContain('  ');
  });
});
