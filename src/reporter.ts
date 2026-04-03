/**
 * Report generation — pretty CLI output and JSON reports
 */

import type {
  TestResult,
  TestReport,
  TestSummary,
  SpecValidationResult,
  ValidationError,
} from './types.js';

// ─── Colors (simple ANSI escape codes) ───

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const WHITE = '\x1b[37m';

/**
 * Format a test result as colored CLI output
 */
export function formatResult(result: TestResult, verbose: boolean): string {
  const lines: string[] = [];
  const icon = result.passed ? `${GREEN}PASS${RESET}` : `${RED}FAIL${RESET}`;
  const method = formatMethod(result.endpoint.method);
  const duration = `${DIM}${result.duration}ms${RESET}`;
  const opId = result.endpoint.operationId ? ` ${DIM}(${result.endpoint.operationId})${RESET}` : '';

  lines.push(`  ${icon}  ${method} ${result.endpoint.path}${opId}  ${duration}`);

  if (!result.passed) {
    for (const error of result.errors) {
      lines.push(`        ${RED}${formatErrorIcon(error.type)} ${error.message}${RESET}`);
      if (error.path) {
        lines.push(`          ${DIM}at ${error.path}${RESET}`);
      }
    }
  }

  if (verbose) {
    lines.push(`        ${DIM}Request: ${result.request.method} ${result.request.url}${RESET}`);
    if (result.request.body) {
      lines.push(`        ${DIM}Body: ${truncate(JSON.stringify(result.request.body), 120)}${RESET}`);
    }
    if (result.response) {
      lines.push(`        ${DIM}Response: ${result.response.status} ${result.response.statusText}${RESET}`);
      if (result.response.body) {
        lines.push(`        ${DIM}Response Body: ${truncate(JSON.stringify(result.response.body), 120)}${RESET}`);
      }
    }
  }

  return lines.join('\n');
}

/**
 * Format the test summary banner
 */
export function formatSummary(summary: TestSummary, duration: number): string {
  const lines: string[] = [];

  lines.push('');
  lines.push(`${BOLD}${WHITE}─── Results ───${RESET}`);
  lines.push('');

  const total = `${BOLD}${summary.total}${RESET} endpoints tested`;
  const passed = summary.passed > 0 ? `${GREEN}${summary.passed} passed${RESET}` : `${DIM}0 passed${RESET}`;
  const failed = summary.failed > 0 ? `${RED}${summary.failed} failed${RESET}` : `${DIM}0 failed${RESET}`;
  const errors = summary.errors > 0 ? `${YELLOW}${summary.errors} errors${RESET}` : `${DIM}0 errors${RESET}`;

  lines.push(`  ${total}: ${passed}, ${failed}, ${errors}`);
  lines.push(`  ${DIM}Duration: ${formatDuration(duration)}${RESET}`);
  lines.push('');

  if (summary.failed === 0 && summary.errors === 0) {
    lines.push(`  ${GREEN}${BOLD}All endpoints passed!${RESET}`);
  } else {
    lines.push(`  ${RED}${BOLD}Some endpoints failed.${RESET}`);
  }

  lines.push('');

  return lines.join('\n');
}

/**
 * Format the test header
 */
export function formatHeader(title: string, version: string, baseUrl: string, endpointCount: number): string {
  const lines: string[] = [];

  lines.push('');
  lines.push(`${BOLD}${CYAN}spectest${RESET} — API Spec Compliance Testing`);
  lines.push(`${DIM}─────────────────────────────────────────${RESET}`);
  lines.push(`  Spec:      ${BOLD}${title}${RESET} v${version}`);
  lines.push(`  Base URL:  ${baseUrl}`);
  lines.push(`  Endpoints: ${endpointCount}`);
  lines.push(`${DIM}─────────────────────────────────────────${RESET}`);
  lines.push('');

  return lines.join('\n');
}

/**
 * Format spec validation result
 */
export function formatValidationResult(result: SpecValidationResult): string {
  const lines: string[] = [];

  lines.push('');
  lines.push(`${BOLD}${CYAN}spectest validate${RESET}`);
  lines.push(`${DIM}─────────────────────────────────────────${RESET}`);
  lines.push(`  Spec:      ${BOLD}${result.title}${RESET} v${result.version}`);
  lines.push(`  Format:    ${result.specVersion}`);
  lines.push(`  Endpoints: ${result.endpointCount}`);
  lines.push(`${DIM}─────────────────────────────────────────${RESET}`);
  lines.push('');

  if (result.errors.length > 0) {
    lines.push(`${RED}${BOLD}Errors (${result.errors.length}):${RESET}`);
    for (const error of result.errors) {
      lines.push(`  ${RED}x${RESET} ${error.path}: ${error.message}`);
    }
    lines.push('');
  }

  if (result.warnings.length > 0) {
    lines.push(`${YELLOW}${BOLD}Warnings (${result.warnings.length}):${RESET}`);
    for (const warning of result.warnings) {
      lines.push(`  ${YELLOW}!${RESET} ${warning.path}: ${warning.message}`);
    }
    lines.push('');
  }

  if (result.valid) {
    lines.push(`${GREEN}${BOLD}Spec is valid.${RESET}`);
  } else {
    lines.push(`${RED}${BOLD}Spec has errors.${RESET}`);
  }

  lines.push('');

  return lines.join('\n');
}

/**
 * Build a TestReport from results
 */
export function buildReport(
  specTitle: string,
  specVersion: string,
  baseUrl: string,
  results: TestResult[],
  totalDuration: number,
): TestReport {
  const summary = calculateSummary(results);

  return {
    specTitle,
    specVersion,
    baseUrl,
    timestamp: new Date().toISOString(),
    duration: totalDuration,
    summary,
    results,
  };
}

/**
 * Calculate test summary from results
 */
export function calculateSummary(results: TestResult[]): TestSummary {
  let passed = 0;
  let failed = 0;
  let errors = 0;

  for (const result of results) {
    if (result.passed) {
      passed++;
    } else {
      // Separate network/timeout errors from validation failures
      const hasNetworkError = result.errors.some(
        (e) => e.type === 'network' || e.type === 'timeout',
      );
      if (hasNetworkError && result.errors.every((e) => e.type === 'network' || e.type === 'timeout')) {
        errors++;
      } else {
        failed++;
      }
    }
  }

  return {
    total: results.length,
    passed,
    failed,
    errors,
  };
}

/**
 * Serialize report to JSON string
 */
export function serializeReport(report: TestReport): string {
  return JSON.stringify(report, null, 2);
}

// ─── Helpers ───

function formatMethod(method: string): string {
  const padded = method.padEnd(7);
  switch (method) {
    case 'GET':
      return `${GREEN}${padded}${RESET}`;
    case 'POST':
      return `${YELLOW}${padded}${RESET}`;
    case 'PUT':
      return `${CYAN}${padded}${RESET}`;
    case 'DELETE':
      return `${RED}${padded}${RESET}`;
    case 'PATCH':
      return `${YELLOW}${padded}${RESET}`;
    default:
      return `${DIM}${padded}${RESET}`;
  }
}

function formatErrorIcon(type: ValidationError['type']): string {
  switch (type) {
    case 'status':
      return '[STATUS]';
    case 'schema':
      return '[SCHEMA]';
    case 'content-type':
      return '[CONTENT-TYPE]';
    case 'header':
      return '[HEADER]';
    case 'network':
      return '[NETWORK]';
    case 'timeout':
      return '[TIMEOUT]';
    case 'parse':
      return '[PARSE]';
    default:
      return '[ERROR]';
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}
