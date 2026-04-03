import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  loadSpec,
  extractEndpoints,
  getSpecVersion,
} from './parser.js';
import { testAllEndpoints } from './executor.js';
import { filterEndpoints } from './filter.js';
import { validateSpec } from './spec-validator.js';
import { buildReport, calculateSummary, serializeReport } from './reporter.js';
import { makeRunConfig } from './fixtures.js';
import type { OpenAPISpec } from './types.js';

// ─── Full integration mock server ───

let server: Server;
let baseUrl: string;
const tmpDir = join(tmpdir(), 'spectest-integration-' + Date.now());

function createIntegrationServer(): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
      const rawUrl = req.url ?? '/';
      const url = rawUrl.split('?')[0] ?? '/';
      const method = req.method ?? 'GET';
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        // /api/v1/products
        if (url === '/api/v1/products' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'X-Total-Count': '2' });
          res.end(JSON.stringify({
            data: [
              { id: 'abc-123', name: 'Widget', price: 29.99, category: 'electronics' },
              { id: 'def-456', name: 'Gadget', price: 59.99, category: 'electronics' },
            ],
            total: 2,
            page: 1,
          }));
        } else if (url === '/api/v1/products' && method === 'POST') {
          const parsed = body ? JSON.parse(body) : {};
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            id: 'new-789',
            name: parsed.name ?? 'Unknown',
            price: parsed.price ?? 0,
            category: parsed.category ?? 'misc',
            createdAt: '2026-01-15T10:30:00Z',
          }));
        } else if (url?.match(/^\/api\/v1\/products\/[\w-]+$/) && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            id: 'abc-123',
            name: 'Widget',
            price: 29.99,
            category: 'electronics',
            createdAt: '2026-01-15T10:30:00Z',
          }));
        } else if (url?.match(/^\/api\/v1\/products\/[\w-]+$/) && method === 'PATCH') {
          const parsed = body ? JSON.parse(body) : {};
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            id: 'abc-123',
            name: parsed.name ?? 'Widget',
            price: parsed.price ?? 29.99,
            category: 'electronics',
          }));
        } else if (url?.match(/^\/api\/v1\/products\/[\w-]+$/) && method === 'DELETE') {
          res.writeHead(204);
          res.end();
        } else if (url === '/api/v1/categories' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify([
            { id: 1, name: 'Electronics', slug: 'electronics' },
            { id: 2, name: 'Clothing', slug: 'clothing' },
          ]));
        } else if (url === '/api/v1/health' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'healthy', version: '1.0.0' }));
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not found' }));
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

const integrationSpec: OpenAPISpec = {
  openapi: '3.0.3',
  info: { title: 'Integration API', version: '2.0.0', description: 'Full integration test' },
  paths: {
    '/api/v1/products': {
      get: {
        operationId: 'listProducts',
        tags: ['products'],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'per_page', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          '200': {
            description: 'Product list',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['data', 'total'],
                  properties: {
                    data: { type: 'array', items: { $ref: '#/components/schemas/Product' } },
                    total: { type: 'integer' },
                    page: { type: 'integer' },
                  },
                },
              },
            },
            headers: {
              'X-Total-Count': { description: 'Total items', schema: { type: 'string' } },
            },
          },
        },
      },
      post: {
        operationId: 'createProduct',
        tags: ['products'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'price'],
                properties: {
                  name: { type: 'string', example: 'New Product' },
                  price: { type: 'number', minimum: 0, example: 49.99 },
                  category: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
        },
      },
    },
    '/api/v1/products/{id}': {
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string' }, example: 'abc-123' },
      ],
      get: {
        operationId: 'getProduct',
        tags: ['products'],
        responses: {
          '200': {
            description: 'Product detail',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          '404': { description: 'Not found' },
        },
      },
      patch: {
        operationId: 'updateProduct',
        tags: ['products'],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  price: { type: 'number' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Updated',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Product' } } },
          },
        },
      },
      delete: {
        operationId: 'deleteProduct',
        tags: ['products'],
        responses: {
          '204': { description: 'Deleted' },
        },
      },
    },
    '/api/v1/categories': {
      get: {
        operationId: 'listCategories',
        tags: ['categories'],
        responses: {
          '200': {
            description: 'Category list',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['id', 'name'],
                    properties: {
                      id: { type: 'integer' },
                      name: { type: 'string' },
                      slug: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/health': {
      get: {
        operationId: 'healthCheck',
        tags: ['system'],
        responses: {
          '200': {
            description: 'Health status',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string' },
                    version: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Product: {
        type: 'object',
        required: ['id', 'name', 'price'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          price: { type: 'number' },
          category: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
};

beforeAll(async () => {
  const result = await createIntegrationServer();
  server = result.server;
  baseUrl = result.baseUrl;
  await mkdir(tmpDir, { recursive: true });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(tmpDir, { recursive: true, force: true });
});

// ─── Full pipeline integration ───

describe('Integration — full pipeline', () => {
  it('loads spec, extracts endpoints, tests all, validates all pass', async () => {
    const specPath = join(tmpDir, 'api.json');
    await writeFile(specPath, JSON.stringify(integrationSpec));

    const spec = await loadSpec(specPath);
    expect(getSpecVersion(spec)).toBe('OpenAPI 3.0.3');

    const endpoints = extractEndpoints(spec);
    expect(endpoints.length).toBe(7);

    const config = makeRunConfig({ baseUrl, specPath });
    const results = await testAllEndpoints(spec, endpoints, config);

    expect(results.length).toBe(endpoints.length);

    // Verify each endpoint individually for better error messages
    for (const result of results) {
      if (!result.passed) {
        const errMsg = result.errors.map((e) => `${e.type}: ${e.message}`).join('; ');
        expect.soft(result.passed, `${result.endpoint.method} ${result.endpoint.path}: ${errMsg}`).toBe(true);
      }
    }

    expect(results.every((r) => r.passed)).toBe(true);
  });

  it('filters endpoints and tests subset', async () => {
    const endpoints = extractEndpoints(integrationSpec);
    const filtered = filterEndpoints(endpoints, { filter: 'GET', excludeDeprecated: false });

    expect(filtered.length).toBe(4); // GET /products, GET /products/{id}, GET /categories, GET /health

    const config = makeRunConfig({ baseUrl });
    const results = await testAllEndpoints(integrationSpec, filtered, config);

    expect(results.every((r) => r.passed)).toBe(true);
  });

  it('filters by tag and tests', async () => {
    const endpoints = extractEndpoints(integrationSpec);
    const filtered = filterEndpoints(endpoints, { tags: ['system'], excludeDeprecated: false });

    expect(filtered.length).toBe(1);
    expect(filtered[0]?.operationId).toBe('healthCheck');

    const config = makeRunConfig({ baseUrl });
    const results = await testAllEndpoints(integrationSpec, filtered, config);

    expect(results[0]?.passed).toBe(true);
  });

  it('generates a valid JSON report', async () => {
    const endpoints = extractEndpoints(integrationSpec);
    const config = makeRunConfig({ baseUrl });
    const startTime = Date.now();
    const results = await testAllEndpoints(integrationSpec, endpoints, config);
    const duration = Date.now() - startTime;

    const report = buildReport(
      integrationSpec.info.title,
      integrationSpec.info.version,
      baseUrl,
      results,
      duration,
    );

    expect(report.specTitle).toBe('Integration API');
    expect(report.summary.total).toBe(7);
    expect(report.summary.passed).toBe(7);

    const json = serializeReport(report);
    const parsed = JSON.parse(json);
    expect(parsed.results).toHaveLength(7);
  });

  it('writes report to file', async () => {
    const endpoints = extractEndpoints(integrationSpec);
    const config = makeRunConfig({ baseUrl });
    const results = await testAllEndpoints(integrationSpec, endpoints, config);
    const report = buildReport('Integration API', '2.0.0', baseUrl, results, 100);

    const reportPath = join(tmpDir, 'report.json');
    await writeFile(reportPath, serializeReport(report));

    const loaded = await loadSpec(reportPath).catch(() => null);
    // Report is not a spec, but the file should exist and be valid JSON
    const { readFile } = await import('node:fs/promises');
    const content = await readFile(reportPath, 'utf-8');
    const parsed = JSON.parse(content);
    expect(parsed.specTitle).toBe('Integration API');
  });

  it('validates the integration spec structure', () => {
    const result = validateSpec(integrationSpec);
    expect(result.valid).toBe(true);
    expect(result.endpointCount).toBe(7);
  });
});

// ─── Swagger 2.0 integration ───

describe('Integration — Swagger 2.0', () => {
  it('loads and validates a Swagger 2.0 spec from file', async () => {
    const swagger2: OpenAPISpec = {
      swagger: '2.0',
      info: { title: 'Swagger Test', version: '1.0.0' },
      host: 'localhost',
      basePath: '/api/v1',
      produces: ['application/json'],
      paths: {
        '/health': {
          get: {
            operationId: 'health',
            responses: {
              '200': {
                description: 'OK',
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    };

    const specPath = join(tmpDir, 'swagger.json');
    await writeFile(specPath, JSON.stringify(swagger2));

    const spec = await loadSpec(specPath);
    expect(getSpecVersion(spec)).toBe('Swagger 2.0');

    const result = validateSpec(spec);
    expect(result.valid).toBe(true);
  });
});

// ─── YAML spec integration ───

describe('Integration — YAML spec', () => {
  it('loads and processes a YAML spec', async () => {
    const yamlContent = `
openapi: "3.0.3"
info:
  title: YAML Integration
  version: "1.0.0"
paths:
  /api/v1/health:
    get:
      operationId: healthCheck
      responses:
        "200":
          description: OK
          content:
            application/json:
              schema:
                type: object
                properties:
                  status:
                    type: string
`;

    const specPath = join(tmpDir, 'api.yaml');
    await writeFile(specPath, yamlContent);

    const spec = await loadSpec(specPath);
    expect(spec.info.title).toBe('YAML Integration');

    const endpoints = extractEndpoints(spec);
    expect(endpoints.length).toBe(1);

    const config = makeRunConfig({ baseUrl });
    const results = await testAllEndpoints(spec, endpoints, config);
    expect(results[0]?.passed).toBe(true);
  });
});

// ─── Dry-run integration ───

describe('Integration — dry run', () => {
  it('generates requests without executing', async () => {
    const endpoints = extractEndpoints(integrationSpec);
    const config = makeRunConfig({ baseUrl, dryRun: true });

    const results = await testAllEndpoints(integrationSpec, endpoints, config);

    expect(results.every((r) => r.passed)).toBe(true);
    expect(results.every((r) => r.response === undefined)).toBe(true);
  });
});

// ─── Auth integration ───

describe('Integration — authentication', () => {
  it('sends bearer token in requests', async () => {
    // Use echo-headers-like endpoint; we'll just verify request construction
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'Auth Test', version: '1' },
      paths: {
        '/api/v1/health': {
          get: {
            operationId: 'auth',
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    const config = makeRunConfig({
      baseUrl,
      auth: { type: 'bearer', token: 'test-token-xyz' },
    });

    const results = await testAllEndpoints(spec, endpoints, config);
    expect(results[0]?.request.headers['Authorization']).toBe('Bearer test-token-xyz');
  });
});

// ─── Schema mismatch detection ───

describe('Integration — schema mismatch', () => {
  it('detects when API returns wrong schema', async () => {
    // Spec expects different schema than what server returns
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'Mismatch', version: '1' },
      paths: {
        '/api/v1/health': {
          get: {
            operationId: 'health',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['uptime', 'memory'],
                      properties: {
                        uptime: { type: 'integer' },
                        memory: { type: 'integer' },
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
    const results = await testAllEndpoints(spec, endpoints, config);

    expect(results[0]?.passed).toBe(false);
    expect(results[0]?.errors.some((e) => e.type === 'schema')).toBe(true);
  });
});
