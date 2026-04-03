import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { executeRequest, testEndpoint, testAllEndpoints } from './executor.js';
import { extractEndpoints } from './parser.js';
import { MINIMAL_OPENAPI3, makeRunConfig } from './fixtures.js';
import type { GeneratedRequest, Endpoint, OpenAPISpec, RunConfig } from './types.js';

// ─── Mock HTTP Server ───

let server: Server;
let baseUrl: string;

function createMockServer(): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = req.url ?? '/';
      const method = req.method ?? 'GET';

      // Collect body
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        // Route handling
        if (url === '/users' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify([
            { id: 1, name: 'Alice', email: 'alice@example.com' },
            { id: 2, name: 'Bob', email: 'bob@example.com' },
          ]));
        } else if (url === '/users' && method === 'POST') {
          const parsed = body ? JSON.parse(body) : {};
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 3, name: parsed.name, email: parsed.email }));
        } else if (url?.match(/^\/users\/\d+$/) && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 1, name: 'Alice', email: 'alice@example.com' }));
        } else if (url?.match(/^\/users\/\d+$/) && method === 'PUT') {
          const parsed = body ? JSON.parse(body) : {};
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 1, ...parsed }));
        } else if (url?.match(/^\/users\/\d+$/) && method === 'DELETE') {
          res.writeHead(204);
          res.end();
        } else if (url === '/health' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok', uptime: 12345.6 }));
        } else if (url === '/bad-schema' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ wrong: 'data' }));
        } else if (url === '/slow' && method === 'GET') {
          // Don't respond for timeout testing
          setTimeout(() => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          }, 10000);
        } else if (url === '/text-response' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('Hello world');
        } else if (url === '/json-no-content-type' && method === 'GET') {
          res.writeHead(200);
          res.end(JSON.stringify({ data: 'value' }));
        } else if (url === '/malformed-json' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('not json{{{');
        } else if (url === '/echo-headers' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(req.headers));
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'not found' }));
        }
      });
    });

    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (typeof addr === 'object' && addr !== null) {
        resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
      }
    });
  });
}

beforeAll(async () => {
  const result = await createMockServer();
  server = result.server;
  baseUrl = result.baseUrl;
});

afterAll(() => {
  return new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

// ─── executeRequest ───

describe('executeRequest', () => {
  it('executes a GET request', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/users`,
      headers: { 'Accept': 'application/json' },
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.contentType).toContain('json');
  });

  it('executes a POST request with body', async () => {
    const request: GeneratedRequest = {
      method: 'POST',
      url: `${baseUrl}/users`,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: { name: 'Charlie', email: 'charlie@example.com' },
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(201);
    expect((response.body as Record<string, unknown>).name).toBe('Charlie');
  });

  it('handles 404 response', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/nonexistent`,
      headers: {},
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(404);
  });

  it('handles text response', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/text-response`,
      headers: {},
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(200);
    expect(response.body).toBe('Hello world');
  });

  it('parses JSON even without content-type', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/json-no-content-type`,
      headers: {},
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect((response.body as Record<string, unknown>).data).toBe('value');
  });

  it('handles malformed JSON gracefully', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/malformed-json`,
      headers: {},
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(200);
    // Should fallback to text
    expect(typeof response.body).toBe('string');
  });

  it('sends custom headers', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/echo-headers`,
      headers: { 'X-Custom': 'test-value' },
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    const headers = response.body as Record<string, string>;
    expect(headers['x-custom']).toBe('test-value');
  });

  it('times out for slow requests', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/slow`,
      headers: {},
      queryParams: {},
    };
    await expect(
      executeRequest(request, 100), // 100ms timeout
    ).rejects.toThrow();
  });

  it('does not send body for GET requests', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/users`,
      headers: {},
      body: { should: 'not be sent' },
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.status).toBe(200);
  });

  it('captures response headers', async () => {
    const request: GeneratedRequest = {
      method: 'GET',
      url: `${baseUrl}/users`,
      headers: {},
      queryParams: {},
    };
    const response = await executeRequest(request, 5000);
    expect(response.headers['content-type']).toContain('json');
  });
});

// ─── testEndpoint ───

describe('testEndpoint', () => {
  it('tests a valid endpoint and passes', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, getUsers, config);

    expect(result.passed).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.response?.status).toBe(200);
    expect(result.duration).toBeGreaterThan(0);
  });

  it('tests POST endpoint', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, createUser, config);

    expect(result.passed).toBe(true);
    expect(result.response?.status).toBe(201);
  });

  it('tests GET with path param', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUser = endpoints.find((e) => e.operationId === 'getUser')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, getUser, config);

    expect(result.passed).toBe(true);
    expect(result.request.url).toContain('/users/42');
  });

  it('tests PUT endpoint', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const updateUser = endpoints.find((e) => e.operationId === 'updateUser')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, updateUser, config);

    expect(result.passed).toBe(true);
  });

  it('tests DELETE endpoint', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const deleteUser = endpoints.find((e) => e.operationId === 'deleteUser')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, deleteUser, config);

    expect(result.passed).toBe(true);
  });

  it('tests health check endpoint', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const health = endpoints.find((e) => e.operationId === 'healthCheck')!;
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(MINIMAL_OPENAPI3, health, config);

    expect(result.passed).toBe(true);
  });

  it('detects schema mismatch', async () => {
    // Create a spec that expects a different schema
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/users': {
          get: {
            operationId: 'getUsers',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['totalCount', 'items'],
                      properties: {
                        totalCount: { type: 'integer' },
                        items: { type: 'array' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    const config = makeRunConfig({ baseUrl });

    const result = await testEndpoint(spec, endpoints[0]!, config);

    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.type === 'schema')).toBe(true);
  });

  it('returns dry-run result without sending request', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({ baseUrl, dryRun: true });

    const result = await testEndpoint(MINIMAL_OPENAPI3, getUsers, config);

    expect(result.passed).toBe(true);
    expect(result.response).toBeUndefined();
  });

  it('handles connection error gracefully', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({ baseUrl: 'http://127.0.0.1:1' }); // Unlikely to have server

    const result = await testEndpoint(MINIMAL_OPENAPI3, getUsers, config);

    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.type === 'network')).toBe(true);
  });

  it('handles timeout gracefully', async () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/slow': {
          get: {
            operationId: 'slow',
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    const config = makeRunConfig({ baseUrl, timeout: 100 }); // 100ms timeout

    const result = await testEndpoint(spec, endpoints[0]!, config);

    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.type === 'timeout')).toBe(true);
  });
});

// ─── testAllEndpoints ───

describe('testAllEndpoints', () => {
  it('tests all endpoints', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const config = makeRunConfig({ baseUrl });

    const results = await testAllEndpoints(MINIMAL_OPENAPI3, endpoints, config);

    expect(results.length).toBe(endpoints.length);
  });

  it('calls progress callback', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const config = makeRunConfig({ baseUrl });
    const progress: number[] = [];

    await testAllEndpoints(MINIMAL_OPENAPI3, endpoints, config, (_result, index) => {
      progress.push(index);
    });

    expect(progress.length).toBe(endpoints.length);
    expect(progress[0]).toBe(0);
  });

  it('handles empty endpoint list', async () => {
    const config = makeRunConfig({ baseUrl });

    const results = await testAllEndpoints(MINIMAL_OPENAPI3, [], config);

    expect(results).toEqual([]);
  });

  it('all mock endpoints pass with correct spec', async () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const config = makeRunConfig({ baseUrl });

    const results = await testAllEndpoints(MINIMAL_OPENAPI3, endpoints, config);

    const allPassed = results.every((r) => r.passed);
    expect(allPassed).toBe(true);
  });
});
