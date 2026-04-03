import { describe, it, expect } from 'vitest';
import {
  validateResponse,
  isSuccessStatus,
  getExpectedSuccessStatuses,
} from './validator.js';
import { extractEndpoints } from './parser.js';
import {
  MINIMAL_OPENAPI3,
  OPENAPI3_WITH_REFS,
  SWAGGER2_SPEC,
  COMPLEX_SPEC,
} from './fixtures.js';
import type { ResponseSummary, Endpoint, OpenAPISpec } from './types.js';

// ─── isSuccessStatus ───

describe('isSuccessStatus', () => {
  it('returns true for 200', () => expect(isSuccessStatus(200)).toBe(true));
  it('returns true for 201', () => expect(isSuccessStatus(201)).toBe(true));
  it('returns true for 204', () => expect(isSuccessStatus(204)).toBe(true));
  it('returns true for 299', () => expect(isSuccessStatus(299)).toBe(true));
  it('returns false for 300', () => expect(isSuccessStatus(300)).toBe(false));
  it('returns false for 400', () => expect(isSuccessStatus(400)).toBe(false));
  it('returns false for 404', () => expect(isSuccessStatus(404)).toBe(false));
  it('returns false for 500', () => expect(isSuccessStatus(500)).toBe(false));
  it('returns false for 100', () => expect(isSuccessStatus(100)).toBe(false));
});

// ─── getExpectedSuccessStatuses ───

describe('getExpectedSuccessStatuses', () => {
  it('returns 200 for GET /users', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    expect(getExpectedSuccessStatuses(getUsers)).toContain(200);
  });

  it('returns 201 for POST /users', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser')!;
    expect(getExpectedSuccessStatuses(createUser)).toContain(201);
  });

  it('returns 204 for DELETE /users/{id}', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const deleteUser = endpoints.find((e) => e.operationId === 'deleteUser')!;
    expect(getExpectedSuccessStatuses(deleteUser)).toContain(204);
  });

  it('defaults to 200 when no success status defined', () => {
    const endpoint: Endpoint = {
      method: 'GET',
      path: '/test',
      tags: [],
      deprecated: false,
      parameters: [],
      responses: { '400': { description: 'Error' } },
    };
    expect(getExpectedSuccessStatuses(endpoint)).toEqual([200]);
  });
});

// ─── validateResponse — schema validation ───

describe('validateResponse — schema', () => {
  const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
  const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;

  it('passes for valid response', () => {
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ id: 1, name: 'Alice', email: 'alice@example.com' }],
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors).toEqual([]);
  });

  it('fails for invalid schema — missing required field', () => {
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ name: 'Alice' }], // missing id
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.type === 'schema')).toBe(true);
  });

  it('fails for wrong type', () => {
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ id: 'not-a-number', name: 'Alice' }],
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors.some((e) => e.type === 'schema')).toBe(true);
  });

  it('passes for valid object response', () => {
    const getUser = endpoints.find((e) => e.operationId === 'getUser')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { id: 1, name: 'Bob' },
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUser, response);
    expect(errors).toEqual([]);
  });

  it('validates email format', () => {
    const getUser = endpoints.find((e) => e.operationId === 'getUser')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { id: 1, name: 'Bob', email: 'not-an-email' },
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUser, response);
    expect(errors.some((e) => e.type === 'schema')).toBe(true);
  });

  it('passes with extra fields (additionalProperties not restricted)', () => {
    const getUser = endpoints.find((e) => e.operationId === 'getUser')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { id: 1, name: 'Bob', extraField: 'value' },
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUser, response);
    expect(errors).toEqual([]);
  });
});

// ─── validateResponse — status code ───

describe('validateResponse — status code', () => {
  it('reports unexpected success status not in spec', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const response: ResponseSummary = {
      status: 202,
      statusText: 'Accepted',
      headers: {},
      body: [],
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors.some((e) => e.type === 'status')).toBe(true);
  });

  it('does not report error status not in spec', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const response: ResponseSummary = {
      status: 500,
      statusText: 'Internal Server Error',
      headers: {},
      body: null,
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    // 500 is not in spec but it's an error code, so no status validation error
    expect(errors.filter((e) => e.type === 'status')).toEqual([]);
  });

  it('validates against default response', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            responses: {
              default: {
                description: 'Default response',
                content: {
                  'application/json': {
                    schema: { type: 'object', properties: { message: { type: 'string' } } },
                  },
                },
              },
            },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { message: 'hello' },
      contentType: 'application/json',
    };
    const errors = validateResponse(spec, endpoints[0]!, response);
    expect(errors).toEqual([]);
  });
});

// ─── validateResponse — content type ───

describe('validateResponse — content type', () => {
  it('passes matching content type', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [],
      contentType: 'application/json; charset=utf-8',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors.filter((e) => e.type === 'content-type')).toEqual([]);
  });

  it('no error when no content type in response', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [],
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    expect(errors.filter((e) => e.type === 'content-type')).toEqual([]);
  });
});

// ─── validateResponse — Swagger 2.0 ───

describe('validateResponse — Swagger 2.0', () => {
  it('validates Swagger 2.0 response schema', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const listPets = endpoints.find((e) => e.operationId === 'listPets')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ id: 1, name: 'Buddy', species: 'dog' }],
      contentType: 'application/json',
    };
    const errors = validateResponse(SWAGGER2_SPEC, listPets, response);
    expect(errors).toEqual([]);
  });

  it('fails for invalid Swagger 2.0 response', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const listPets = endpoints.find((e) => e.operationId === 'listPets')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ species: 'cat' }], // missing required id and name
      contentType: 'application/json',
    };
    const errors = validateResponse(SWAGGER2_SPEC, listPets, response);
    expect(errors.some((e) => e.type === 'schema')).toBe(true);
  });

  it('validates Swagger 2.0 content type against produces', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    const listPets = endpoints.find((e) => e.operationId === 'listPets')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [],
      contentType: 'text/xml',
    };
    const errors = validateResponse(SWAGGER2_SPEC, listPets, response);
    expect(errors.some((e) => e.type === 'content-type')).toBe(true);
  });
});

// ─── validateResponse — $ref schemas ───

describe('validateResponse — $ref schemas', () => {
  it('validates response with $ref schema', () => {
    const endpoints = extractEndpoints(OPENAPI3_WITH_REFS);
    const listItems = endpoints.find((e) => e.operationId === 'listItems')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ id: 1, name: 'Widget' }],
      contentType: 'application/json',
    };
    const errors = validateResponse(OPENAPI3_WITH_REFS, listItems, response);
    expect(errors).toEqual([]);
  });

  it('fails validation with $ref schema for missing required', () => {
    const endpoints = extractEndpoints(OPENAPI3_WITH_REFS);
    const listItems = endpoints.find((e) => e.operationId === 'listItems')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: [{ name: 'Widget' }], // missing id
      contentType: 'application/json',
    };
    const errors = validateResponse(OPENAPI3_WITH_REFS, listItems, response);
    expect(errors.some((e) => e.type === 'schema')).toBe(true);
  });
});

// ─── validateResponse — headers ───

describe('validateResponse — headers', () => {
  it('warns about missing expected headers', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const search = endpoints.find((e) => e.operationId === 'searchProducts')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { data: [], total: 0, page: 1 },
      contentType: 'application/json',
    };
    const errors = validateResponse(COMPLEX_SPEC, search, response);
    expect(errors.some((e) => e.type === 'header')).toBe(true);
  });

  it('passes when expected headers are present', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const search = endpoints.find((e) => e.operationId === 'searchProducts')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: { 'x-total-count': '42' },
      body: { data: [], total: 0, page: 1 },
      contentType: 'application/json',
    };
    const errors = validateResponse(COMPLEX_SPEC, search, response);
    expect(errors.filter((e) => e.type === 'header')).toEqual([]);
  });
});

// ─── validateResponse — edge cases ───

describe('validateResponse — edge cases', () => {
  it('handles null body gracefully', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers')!;
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: null,
      contentType: 'application/json',
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, getUsers, response);
    // Should not throw, may or may not have errors
    expect(Array.isArray(errors)).toBe(true);
  });

  it('handles undefined body', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const deleteUser = endpoints.find((e) => e.operationId === 'deleteUser')!;
    const response: ResponseSummary = {
      status: 204,
      statusText: 'No Content',
      headers: {},
      body: undefined,
    };
    const errors = validateResponse(MINIMAL_OPENAPI3, deleteUser, response);
    expect(errors).toEqual([]);
  });

  it('handles response with no content spec', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser')!;
    const response: ResponseSummary = {
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      body: { error: 'invalid' },
      contentType: 'application/json',
    };
    // 400 is defined but has no content/schema
    const errors = validateResponse(MINIMAL_OPENAPI3, createUser, response);
    expect(errors.filter((e) => e.type === 'schema')).toEqual([]);
  });

  it('handles nullable fields', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        name: { type: 'string', nullable: true },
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
    const response: ResponseSummary = {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: { name: null },
      contentType: 'application/json',
    };
    const errors = validateResponse(spec, endpoints[0]!, response);
    expect(errors.filter((e) => e.type === 'schema')).toEqual([]);
  });
});
