/**
 * Request executor — sends HTTP requests and captures responses
 */

import type {
  GeneratedRequest,
  ResponseSummary,
  TestResult,
  ValidationError,
  Endpoint,
  OpenAPISpec,
  RunConfig,
} from './types.js';
import { generateRequest } from './generator.js';
import { validateResponse, isSuccessStatus } from './validator.js';

/**
 * Execute a request and return the response
 */
export async function executeRequest(
  request: GeneratedRequest,
  timeout: number,
): Promise<ResponseSummary> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const fetchOptions: RequestInit = {
      method: request.method,
      headers: request.headers,
      signal: controller.signal,
    };

    // Add body for methods that support it
    if (request.body !== undefined && !['GET', 'HEAD', 'DELETE'].includes(request.method)) {
      if (typeof request.body === 'string') {
        fetchOptions.body = request.body;
      } else {
        fetchOptions.body = JSON.stringify(request.body);
      }
    }

    const response = await fetch(request.url, fetchOptions);
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    const contentType = response.headers.get('content-type') ?? undefined;
    let body: unknown = undefined;

    // Always read as text first to avoid body-already-consumed errors
    const text = await response.text();

    if (contentType?.includes('json') || !contentType) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    } else {
      // Try JSON parse even for non-json content types
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    return {
      status: response.status,
      statusText: response.statusText,
      headers,
      body,
      contentType,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Test a single endpoint: generate request, execute, validate
 */
export async function testEndpoint(
  spec: OpenAPISpec,
  endpoint: Endpoint,
  config: RunConfig,
): Promise<TestResult> {
  const startTime = Date.now();
  const errors: ValidationError[] = [];

  const request = generateRequest(spec, endpoint, config);

  const requestSummary = {
    method: request.method,
    url: request.url,
    headers: request.headers,
    body: request.body,
  };

  if (config.dryRun) {
    return {
      endpoint: {
        method: endpoint.method,
        path: endpoint.path,
        operationId: endpoint.operationId,
      },
      request: requestSummary,
      passed: true,
      errors: [],
      duration: Date.now() - startTime,
    };
  }

  try {
    const response = await executeRequest(request, config.timeout);
    const duration = Date.now() - startTime;

    // Validate status code — if server returns error, check if it's expected
    if (!isSuccessStatus(response.status)) {
      const statusStr = String(response.status);
      const hasExpectedError =
        endpoint.responses[statusStr] !== undefined ||
        endpoint.responses[`${statusStr[0]}XX`] !== undefined ||
        endpoint.responses[`${statusStr[0]}xx`] !== undefined;

      if (!hasExpectedError) {
        errors.push({
          type: 'status',
          message: `Unexpected error status ${response.status} ${response.statusText}`,
          expected: 'Success (2XX)',
          actual: response.status,
        });
      }
    }

    // Validate response against spec
    const validationErrors = validateResponse(spec, endpoint, response);
    errors.push(...validationErrors);

    return {
      endpoint: {
        method: endpoint.method,
        path: endpoint.path,
        operationId: endpoint.operationId,
      },
      request: requestSummary,
      response,
      passed: errors.length === 0,
      errors,
      duration,
    };
  } catch (err) {
    const duration = Date.now() - startTime;

    if (err instanceof DOMException && err.name === 'AbortError') {
      errors.push({
        type: 'timeout',
        message: `Request timed out after ${config.timeout}ms`,
      });
    } else if (err instanceof TypeError && (err.message.includes('fetch') || err.message.includes('ECONNREFUSED'))) {
      errors.push({
        type: 'network',
        message: `Network error: ${err.message}`,
      });
    } else {
      errors.push({
        type: 'network',
        message: `Request failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    return {
      endpoint: {
        method: endpoint.method,
        path: endpoint.path,
        operationId: endpoint.operationId,
      },
      request: requestSummary,
      passed: false,
      errors,
      duration,
    };
  }
}

/**
 * Test all endpoints sequentially
 */
export async function testAllEndpoints(
  spec: OpenAPISpec,
  endpoints: Endpoint[],
  config: RunConfig,
  onProgress?: (result: TestResult, index: number, total: number) => void,
): Promise<TestResult[]> {
  const results: TestResult[] = [];

  for (let i = 0; i < endpoints.length; i++) {
    const endpoint = endpoints[i];
    if (!endpoint) continue;

    const result = await testEndpoint(spec, endpoint, config);
    results.push(result);

    if (onProgress) {
      onProgress(result, i, endpoints.length);
    }
  }

  return results;
}
