import { describe, it, expect } from 'vitest';
import { validateSpec } from './spec-validator.js';
import {
  MINIMAL_OPENAPI3,
  OPENAPI3_WITH_REFS,
  SWAGGER2_SPEC,
  COMPLEX_SPEC,
  ALLOF_SPEC,
} from './fixtures.js';
import type { OpenAPISpec } from './types.js';

// ─── Valid specs ───

describe('validateSpec — valid specs', () => {
  it('validates minimal OpenAPI 3.0 spec', () => {
    const result = validateSpec(MINIMAL_OPENAPI3);
    expect(result.valid).toBe(true);
    expect(result.specVersion).toBe('OpenAPI 3.0.3');
    expect(result.title).toBe('Test API');
    expect(result.version).toBe('1.0.0');
    expect(result.endpointCount).toBe(6);
    expect(result.errors).toEqual([]);
  });

  it('validates spec with $refs', () => {
    const result = validateSpec(OPENAPI3_WITH_REFS);
    expect(result.valid).toBe(true);
    expect(result.endpointCount).toBe(2);
  });

  it('validates Swagger 2.0 spec', () => {
    const result = validateSpec(SWAGGER2_SPEC);
    expect(result.valid).toBe(true);
    expect(result.specVersion).toBe('Swagger 2.0');
    expect(result.endpointCount).toBe(3);
  });

  it('validates complex spec', () => {
    const result = validateSpec(COMPLEX_SPEC);
    expect(result.valid).toBe(true);
  });

  it('validates allOf spec', () => {
    const result = validateSpec(ALLOF_SPEC);
    expect(result.valid).toBe(true);
  });
});

// ─── Warnings ───

describe('validateSpec — warnings', () => {
  it('warns about missing servers in OpenAPI 3', () => {
    const result = validateSpec(MINIMAL_OPENAPI3);
    expect(result.warnings.some((w) => w.path === 'servers')).toBe(true);
  });

  it('warns about missing host in Swagger 2.0', () => {
    const spec: OpenAPISpec = {
      swagger: '2.0',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.path === 'host')).toBe(true);
  });

  it('warns about missing operationId', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.message.includes('operationId'))).toBe(true);
  });

  it('warns about missing response description', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            operationId: 'test',
            responses: {
              '200': { description: '' },
            },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.message.includes('description'))).toBe(true);
  });

  it('warns about empty paths', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.path === 'paths')).toBe(true);
  });

  it('warns about array schema without items', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            operationId: 'test',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { type: 'array' },
                  },
                },
              },
            },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.message.includes('items'))).toBe(true);
  });

  it('warns about undefined path parameters', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/users/{id}': {
          get: {
            operationId: 'getUser',
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.message.includes('{id}'))).toBe(true);
  });

  it('warns about path parameter not marked required', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/users/{id}': {
          get: {
            operationId: 'getUser',
            parameters: [{ name: 'id', in: 'path', schema: { type: 'integer' } }],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.warnings.some((w) => w.message.includes('required'))).toBe(true);
  });
});

// ─── Errors ───

describe('validateSpec — errors', () => {
  it('errors on invalid OpenAPI version format', () => {
    const spec: OpenAPISpec = {
      openapi: '3',
      info: { title: 'X', version: '1' },
      paths: {},
    };
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('version format'))).toBe(true);
  });

  it('errors on invalid Swagger version', () => {
    const spec: OpenAPISpec = {
      swagger: '1.0',
      info: { title: 'X', version: '1' },
      paths: {},
    };
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('Swagger version'))).toBe(true);
  });

  it('errors on missing info.title', () => {
    const spec = {
      openapi: '3.0.3',
      info: { version: '1' },
      paths: {},
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path === 'info.title')).toBe(true);
  });

  it('errors on missing info.version', () => {
    const spec = {
      openapi: '3.0.3',
      info: { title: 'X' },
      paths: {},
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
  });

  it('errors on path not starting with /', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        'test': {
          get: { responses: { '200': { description: 'OK' } } },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('start with "/"'))).toBe(true);
  });

  it('errors on operation without responses', () => {
    const spec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: { operationId: 'test' },
        },
      },
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('response'))).toBe(true);
  });

  it('errors on broken $ref', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          Test: { $ref: '#/components/schemas/NonExistent' },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('Broken $ref'))).toBe(true);
  });

  it('errors on invalid schema type', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          Bad: { type: 'invalidtype' },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes('Invalid schema type'))).toBe(true);
  });

  it('errors on parameter without name', () => {
    const spec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            operationId: 'test',
            parameters: [{ in: 'query' }],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.errors.some((e) => e.message.includes('name'))).toBe(true);
  });

  it('errors on parameter without in', () => {
    const spec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          get: {
            operationId: 'test',
            parameters: [{ name: 'x' }],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.errors.some((e) => e.message.includes('"in"'))).toBe(true);
  });

  it('errors on requestBody without content', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/test': {
          post: {
            operationId: 'test',
            requestBody: { content: {} },
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const result = validateSpec(spec);
    expect(result.errors.some((e) => e.message.includes('content type'))).toBe(true);
  });
});

// ─── Edge cases ───

describe('validateSpec — edge cases', () => {
  it('handles external $ref gracefully', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          Ext: { $ref: 'external.yaml#/Schema' },
        },
      },
    };
    const result = validateSpec(spec);
    // External refs are not validated, so no error
    expect(result.errors.filter((e) => e.message.includes('Broken'))).toEqual([]);
  });

  it('returns correct endpoint count', () => {
    const result = validateSpec(COMPLEX_SPEC);
    expect(result.endpointCount).toBe(7);
  });

  it('validates missing info gracefully', () => {
    const spec = {
      openapi: '3.0.3',
      info: {},
      paths: {},
    } as unknown as OpenAPISpec;
    const result = validateSpec(spec);
    expect(result.valid).toBe(false);
  });
});
