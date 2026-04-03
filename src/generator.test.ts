import { describe, it, expect } from 'vitest';
import {
  generateRequest,
  generateParameterValue,
  generateValueFromSchema,
} from './generator.js';
import { extractEndpoints } from './parser.js';
import {
  MINIMAL_OPENAPI3,
  OPENAPI3_WITH_REFS,
  SWAGGER2_SPEC,
  COMPLEX_SPEC,
  ALLOF_SPEC,
  makeRunConfig,
} from './fixtures.js';
import type { OpenAPISpec, ParameterObject, SchemaObject } from './types.js';

// ─── generateParameterValue ───

describe('generateParameterValue', () => {
  const spec = MINIMAL_OPENAPI3;

  it('uses example value when available', () => {
    const param: ParameterObject = { name: 'id', in: 'path', example: 42 };
    expect(generateParameterValue(spec, param)).toBe(42);
  });

  it('uses default value when no example', () => {
    const param: ParameterObject = { name: 'limit', in: 'query', default: 10 };
    expect(generateParameterValue(spec, param)).toBe(10);
  });

  it('uses enum first value', () => {
    const param: ParameterObject = { name: 'status', in: 'query', enum: ['active', 'inactive'] };
    expect(generateParameterValue(spec, param)).toBe('active');
  });

  it('generates from schema type string', () => {
    const param: ParameterObject = { name: 'name', in: 'query', schema: { type: 'string' } };
    expect(typeof generateParameterValue(spec, param)).toBe('string');
  });

  it('generates from schema type integer', () => {
    const param: ParameterObject = { name: 'count', in: 'query', schema: { type: 'integer' } };
    expect(typeof generateParameterValue(spec, param)).toBe('number');
  });

  it('generates from schema type boolean', () => {
    const param: ParameterObject = { name: 'active', in: 'query', schema: { type: 'boolean' } };
    expect(generateParameterValue(spec, param)).toBe(true);
  });

  it('generates from Swagger 2.0 type field', () => {
    const param: ParameterObject = { name: 'limit', in: 'query', type: 'integer' };
    expect(generateParameterValue(spec, param)).toBe(1);
  });

  it('generates from Swagger 2.0 string type', () => {
    const param: ParameterObject = { name: 'name', in: 'query', type: 'string' };
    expect(typeof generateParameterValue(spec, param)).toBe('string');
  });

  it('generates from Swagger 2.0 boolean type', () => {
    const param: ParameterObject = { name: 'flag', in: 'query', type: 'boolean' };
    expect(generateParameterValue(spec, param)).toBe(true);
  });

  it('returns test-id for path params with no info', () => {
    const param: ParameterObject = { name: 'id', in: 'path' };
    expect(generateParameterValue(spec, param)).toBe('test-id');
  });

  it('returns test-value for other params with no info', () => {
    const param: ParameterObject = { name: 'x', in: 'query' };
    expect(generateParameterValue(spec, param)).toBe('test-value');
  });
});

// ─── generateValueFromSchema ───

describe('generateValueFromSchema', () => {
  const spec = MINIMAL_OPENAPI3;

  it('returns undefined for undefined schema', () => {
    expect(generateValueFromSchema(spec, undefined)).toBeUndefined();
  });

  it('uses example from schema', () => {
    const schema: SchemaObject = { type: 'string', example: 'hello' };
    expect(generateValueFromSchema(spec, schema)).toBe('hello');
  });

  it('uses default from schema', () => {
    const schema: SchemaObject = { type: 'integer', default: 42 };
    expect(generateValueFromSchema(spec, schema)).toBe(42);
  });

  it('uses enum first value', () => {
    const schema: SchemaObject = { type: 'string', enum: ['a', 'b', 'c'] };
    expect(generateValueFromSchema(spec, schema)).toBe('a');
  });

  it('generates string value', () => {
    const result = generateValueFromSchema(spec, { type: 'string' });
    expect(typeof result).toBe('string');
  });

  it('generates date format', () => {
    const result = generateValueFromSchema(spec, { type: 'string', format: 'date' });
    expect(result).toBe('2026-01-15');
  });

  it('generates date-time format', () => {
    const result = generateValueFromSchema(spec, { type: 'string', format: 'date-time' });
    expect(result).toContain('T');
  });

  it('generates email format', () => {
    const result = generateValueFromSchema(spec, { type: 'string', format: 'email' });
    expect(result).toContain('@');
  });

  it('generates URI format', () => {
    const result = generateValueFromSchema(spec, { type: 'string', format: 'uri' });
    expect(result).toContain('https://');
  });

  it('generates UUID format', () => {
    const result = generateValueFromSchema(spec, { type: 'string', format: 'uuid' });
    expect(result).toMatch(/^[0-9a-f-]+$/);
  });

  it('generates hostname format', () => {
    expect(generateValueFromSchema(spec, { type: 'string', format: 'hostname' })).toBe('example.com');
  });

  it('generates ipv4 format', () => {
    expect(generateValueFromSchema(spec, { type: 'string', format: 'ipv4' })).toBe('127.0.0.1');
  });

  it('generates ipv6 format', () => {
    expect(generateValueFromSchema(spec, { type: 'string', format: 'ipv6' })).toBe('::1');
  });

  it('generates byte format', () => {
    expect(generateValueFromSchema(spec, { type: 'string', format: 'byte' })).toBe('dGVzdA==');
  });

  it('generates password format', () => {
    expect(typeof generateValueFromSchema(spec, { type: 'string', format: 'password' })).toBe('string');
  });

  it('respects minLength', () => {
    const result = generateValueFromSchema(spec, { type: 'string', minLength: 20 }) as string;
    expect(result.length).toBeGreaterThanOrEqual(20);
  });

  it('generates integer value', () => {
    expect(generateValueFromSchema(spec, { type: 'integer' })).toBe(1);
  });

  it('generates integer with min/max', () => {
    const result = generateValueFromSchema(spec, { type: 'integer', minimum: 10, maximum: 20 });
    expect(result).toBe(15);
  });

  it('generates integer with minimum only', () => {
    const result = generateValueFromSchema(spec, { type: 'integer', minimum: 5 });
    expect(result).toBe(6);
  });

  it('generates integer with maximum only', () => {
    const result = generateValueFromSchema(spec, { type: 'integer', maximum: 100 });
    expect(result).toBe(99);
  });

  it('generates number value', () => {
    expect(generateValueFromSchema(spec, { type: 'number' })).toBe(1.0);
  });

  it('generates number with min/max', () => {
    const result = generateValueFromSchema(spec, { type: 'number', minimum: 0, maximum: 10 });
    expect(result).toBe(5);
  });

  it('generates boolean value', () => {
    expect(generateValueFromSchema(spec, { type: 'boolean' })).toBe(true);
  });

  it('generates null value', () => {
    expect(generateValueFromSchema(spec, { type: 'null' })).toBeNull();
  });

  it('generates object value', () => {
    const schema: SchemaObject = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'integer' },
      },
    };
    const result = generateValueFromSchema(spec, schema) as Record<string, unknown>;
    expect(typeof result.name).toBe('string');
    expect(typeof result.age).toBe('number');
  });

  it('skips readOnly properties in objects', () => {
    const schema: SchemaObject = {
      type: 'object',
      properties: {
        id: { type: 'integer', readOnly: true },
        name: { type: 'string' },
      },
    };
    const result = generateValueFromSchema(spec, schema) as Record<string, unknown>;
    expect(result.id).toBeUndefined();
    expect(result.name).toBeDefined();
  });

  it('generates array value', () => {
    const schema: SchemaObject = {
      type: 'array',
      items: { type: 'string' },
    };
    const result = generateValueFromSchema(spec, schema) as unknown[];
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(1);
    expect(typeof result[0]).toBe('string');
  });

  it('generates empty array when no items', () => {
    const result = generateValueFromSchema(spec, { type: 'array' });
    expect(result).toEqual([]);
  });

  it('resolves $ref in schema', () => {
    const result = generateValueFromSchema(OPENAPI3_WITH_REFS, {
      $ref: '#/components/schemas/CreateItem',
    });
    expect(result).toEqual({ name: 'Widget', categoryId: 1 });
  });

  it('handles allOf by merging', () => {
    const schema: SchemaObject = {
      allOf: [
        { type: 'object', properties: { a: { type: 'string' } } },
        { type: 'object', properties: { b: { type: 'integer' } } },
      ],
    };
    const result = generateValueFromSchema(spec, schema) as Record<string, unknown>;
    expect(result.a).toBeDefined();
    expect(result.b).toBeDefined();
  });

  it('handles oneOf by using first', () => {
    const schema: SchemaObject = {
      oneOf: [{ type: 'string' }, { type: 'integer' }],
    };
    const result = generateValueFromSchema(spec, schema);
    expect(typeof result).toBe('string');
  });

  it('handles anyOf by using first', () => {
    const schema: SchemaObject = {
      anyOf: [{ type: 'integer' }, { type: 'string' }],
    };
    const result = generateValueFromSchema(spec, schema);
    expect(typeof result).toBe('number');
  });

  it('infers object when properties exist but no type', () => {
    const schema: SchemaObject = {
      properties: {
        x: { type: 'string' },
      },
    };
    const result = generateValueFromSchema(spec, schema) as Record<string, unknown>;
    expect(typeof result.x).toBe('string');
  });

  it('returns test-value for unknown type', () => {
    const schema: SchemaObject = {};
    expect(generateValueFromSchema(spec, schema)).toBe('test-value');
  });
});

// ─── generateRequest ───

describe('generateRequest', () => {
  it('generates a GET request for simple endpoint', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig();

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.method).toBe('GET');
    expect(request.url).toBe('http://localhost:3000/users');
    expect(request.headers['Accept']).toBe('application/json');
  });

  it('generates a POST request with body', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser')!;
    const config = makeRunConfig();

    const request = generateRequest(MINIMAL_OPENAPI3, createUser, config);

    expect(request.method).toBe('POST');
    expect(request.body).toBeDefined();
    expect((request.body as Record<string, unknown>).name).toBe('John Doe');
    expect(request.headers['Content-Type']).toBe('application/json');
  });

  it('replaces path parameters', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUser = endpoints.find((e) => e.operationId === 'getUser')!;
    const config = makeRunConfig();

    const request = generateRequest(MINIMAL_OPENAPI3, getUser, config);

    expect(request.url).toBe('http://localhost:3000/users/42');
  });

  it('adds query parameters', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const listPets = endpoints.find((e) => e.operationId === 'listPets')!;
    const config = makeRunConfig();

    const request = generateRequest(SWAGGER2_SPEC, listPets, config);

    expect(request.url).toContain('limit=10');
    expect(request.url).toContain('offset=0');
  });

  it('adds header parameters', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const search = endpoints.find((e) => e.operationId === 'searchProducts')!;
    const config = makeRunConfig();

    const request = generateRequest(COMPLEX_SPEC, search, config);

    expect(request.headers['X-Request-ID']).toBeDefined();
  });

  it('adds cookie parameters', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const analytics = endpoints.find((e) => e.operationId === 'getAnalytics')!;
    const config = makeRunConfig();

    const request = generateRequest(COMPLEX_SPEC, analytics, config);

    expect(request.headers['Cookie']).toContain('session_id=');
  });

  it('handles Swagger 2.0 body parameter', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const createPet = endpoints.find((e) => e.operationId === 'createPet')!;
    const config = makeRunConfig();

    const request = generateRequest(SWAGGER2_SPEC, createPet, config);

    expect(request.body).toBeDefined();
    expect((request.body as Record<string, unknown>).name).toBe('Buddy');
  });

  it('applies bearer auth', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({
      auth: { type: 'bearer', token: 'my-token-123' },
    });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.headers['Authorization']).toBe('Bearer my-token-123');
  });

  it('applies basic auth', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({
      auth: { type: 'basic', username: 'user', password: 'pass' },
    });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    const expected = Buffer.from('user:pass').toString('base64');
    expect(request.headers['Authorization']).toBe(`Basic ${expected}`);
  });

  it('applies API key auth in header', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({
      auth: { type: 'apikey', apiKeyName: 'X-API-Key', apiKeyValue: 'key123', apiKeyIn: 'header' },
    });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.headers['X-API-Key']).toBe('key123');
  });

  it('applies API key auth in query', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({
      auth: { type: 'apikey', apiKeyName: 'api_key', apiKeyValue: 'key456', apiKeyIn: 'query' },
    });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.url).toContain('api_key=key456');
  });

  it('preserves custom headers from config', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({
      headers: { 'X-Custom': 'my-value' },
    });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.headers['X-Custom']).toBe('my-value');
  });

  it('strips trailing slash from base URL', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({ baseUrl: 'http://localhost:3000/' });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.url).toBe('http://localhost:3000/users');
  });

  it('generates request body from example in media type', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  example: { key: 'value' },
                  schema: { type: 'object' },
                },
              },
            },
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };

    const endpoints = extractEndpoints(spec);
    const request = generateRequest(spec, endpoints[0]!, makeRunConfig());

    expect(request.body).toEqual({ key: 'value' });
  });

  it('generates request body from examples (plural) in media type', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  examples: {
                    first: { value: { hello: 'world' } },
                  },
                  schema: { type: 'object' },
                },
              },
            },
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };

    const endpoints = extractEndpoints(spec);
    const request = generateRequest(spec, endpoints[0]!, makeRunConfig());

    expect(request.body).toEqual({ hello: 'world' });
  });

  it('uses $ref schema for request body', () => {
    const endpoints = extractEndpoints(OPENAPI3_WITH_REFS);
    const createItem = endpoints.find((e) => e.operationId === 'createItem')!;
    const config = makeRunConfig();

    const request = generateRequest(OPENAPI3_WITH_REFS, createItem, config);

    expect((request.body as Record<string, unknown>).name).toBe('Widget');
  });

  it('sets Content-Type for Swagger 2.0 from consumes', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const createPet = endpoints.find((e) => e.operationId === 'createPet')!;
    const config = makeRunConfig();

    const request = generateRequest(SWAGGER2_SPEC, createPet, config);

    expect(request.headers['Content-Type']).toBe('application/json');
  });

  it('does not apply auth when type is none', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const config = makeRunConfig({ auth: { type: 'none' } });

    const request = generateRequest(MINIMAL_OPENAPI3, getUsers, config);

    expect(request.headers['Authorization']).toBeUndefined();
  });

  it('encodes path parameters', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/items/{name}': {
          get: {
            parameters: [
              { name: 'name', in: 'path', required: true, schema: { type: 'string' }, example: 'hello world' },
            ],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    const request = generateRequest(spec, endpoints[0]!, makeRunConfig());
    expect(request.url).toContain('hello%20world');
  });
});
