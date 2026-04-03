import { describe, it, expect } from 'vitest';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  loadSpec,
  parseSpecContent,
  getSpecVersion,
  extractEndpoints,
  resolveRef,
  resolveSchema,
  isSwagger2,
} from './parser.js';
import {
  MINIMAL_OPENAPI3,
  OPENAPI3_WITH_REFS,
  SWAGGER2_SPEC,
  COMPLEX_SPEC,
  ALLOF_SPEC,
} from './fixtures.js';
import type { OpenAPISpec } from './types.js';

// ─── parseSpecContent ───

describe('parseSpecContent', () => {
  it('parses JSON content', () => {
    const json = JSON.stringify(MINIMAL_OPENAPI3);
    const spec = parseSpecContent(json, 'spec.json');
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.title).toBe('Test API');
  });

  it('parses YAML content', () => {
    const yaml = `
openapi: "3.0.3"
info:
  title: YAML API
  version: "1.0.0"
paths:
  /test:
    get:
      responses:
        "200":
          description: OK
`;
    const spec = parseSpecContent(yaml, 'spec.yaml');
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.title).toBe('YAML API');
  });

  it('parses .yml extension', () => {
    const yaml = `
openapi: "3.0.3"
info:
  title: YML API
  version: "1.0.0"
paths:
  /test:
    get:
      responses:
        "200":
          description: OK
`;
    const spec = parseSpecContent(yaml, 'spec.yml');
    expect(spec.info.title).toBe('YML API');
  });

  it('auto-detects JSON for unknown extension', () => {
    const json = JSON.stringify(MINIMAL_OPENAPI3);
    const spec = parseSpecContent(json, 'spec.txt');
    expect(spec.info.title).toBe('Test API');
  });

  it('auto-detects YAML for unknown extension when JSON fails', () => {
    const yaml = `
openapi: "3.0.3"
info:
  title: Auto YAML
  version: "1.0.0"
paths:
  /x:
    get:
      responses:
        "200":
          description: OK
`;
    const spec = parseSpecContent(yaml, 'spec.txt');
    expect(spec.info.title).toBe('Auto YAML');
  });

  it('throws if content is not an object', () => {
    expect(() => parseSpecContent('"hello"', 'spec.json')).toThrow('valid object');
  });

  it('throws if missing openapi/swagger field', () => {
    expect(() => parseSpecContent('{"info":{}, "paths":{}}', 'spec.json')).toThrow(
      'missing "openapi" or "swagger"',
    );
  });

  it('throws if missing paths', () => {
    expect(() =>
      parseSpecContent('{"openapi":"3.0.3","info":{"title":"X","version":"1"}}', 'spec.json'),
    ).toThrow('paths');
  });

  it('throws if missing info', () => {
    expect(() =>
      parseSpecContent('{"openapi":"3.0.3","paths":{}}', 'spec.json'),
    ).toThrow('info');
  });

  it('parses Swagger 2.0 spec', () => {
    const json = JSON.stringify(SWAGGER2_SPEC);
    const spec = parseSpecContent(json, 'spec.json');
    expect(spec.swagger).toBe('2.0');
    expect(spec.info.title).toBe('Swagger API');
  });
});

// ─── loadSpec ───

describe('loadSpec', () => {
  const tmpDir = join(tmpdir(), 'spectest-parser-test-' + Date.now());

  it('loads a JSON spec file from disk', async () => {
    await mkdir(tmpDir, { recursive: true });
    const filePath = join(tmpDir, 'api.json');
    await writeFile(filePath, JSON.stringify(MINIMAL_OPENAPI3));

    const spec = await loadSpec(filePath);
    expect(spec.info.title).toBe('Test API');

    await rm(tmpDir, { recursive: true, force: true });
  });

  it('loads a YAML spec file from disk', async () => {
    await mkdir(tmpDir, { recursive: true });
    const filePath = join(tmpDir, 'api.yaml');
    await writeFile(
      filePath,
      `openapi: "3.0.3"\ninfo:\n  title: Disk YAML\n  version: "1.0.0"\npaths:\n  /x:\n    get:\n      responses:\n        "200":\n          description: OK\n`,
    );

    const spec = await loadSpec(filePath);
    expect(spec.info.title).toBe('Disk YAML');

    await rm(tmpDir, { recursive: true, force: true });
  });

  it('throws for non-existent file', async () => {
    await expect(loadSpec('/nonexistent/path.json')).rejects.toThrow();
  });
});

// ─── getSpecVersion ───

describe('getSpecVersion', () => {
  it('returns OpenAPI version', () => {
    expect(getSpecVersion(MINIMAL_OPENAPI3)).toBe('OpenAPI 3.0.3');
  });

  it('returns Swagger version', () => {
    expect(getSpecVersion(SWAGGER2_SPEC)).toBe('Swagger 2.0');
  });

  it('returns Unknown for missing version', () => {
    const spec = { info: { title: 'X', version: '1' }, paths: {} } as OpenAPISpec;
    expect(getSpecVersion(spec)).toBe('Unknown');
  });

  it('returns OpenAPI 3.1.0 for complex spec', () => {
    expect(getSpecVersion(COMPLEX_SPEC)).toBe('OpenAPI 3.1.0');
  });
});

// ─── isSwagger2 ───

describe('isSwagger2', () => {
  it('returns true for Swagger 2.0', () => {
    expect(isSwagger2(SWAGGER2_SPEC)).toBe(true);
  });

  it('returns false for OpenAPI 3.x', () => {
    expect(isSwagger2(MINIMAL_OPENAPI3)).toBe(false);
  });
});

// ─── extractEndpoints ───

describe('extractEndpoints', () => {
  it('extracts all endpoints from OpenAPI 3 spec', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    expect(endpoints.length).toBe(6); // GET /users, POST /users, GET /users/{id}, PUT /users/{id}, DELETE /users/{id}, GET /health
  });

  it('extracts correct methods', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const methods = endpoints.map((e) => `${e.method} ${e.path}`);
    expect(methods).toContain('GET /users');
    expect(methods).toContain('POST /users');
    expect(methods).toContain('GET /users/{id}');
    expect(methods).toContain('PUT /users/{id}');
    expect(methods).toContain('DELETE /users/{id}');
    expect(methods).toContain('GET /health');
  });

  it('preserves operationId', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getUsers = endpoints.find((e) => e.operationId === 'getUsers');
    expect(getUsers).toBeDefined();
    expect(getUsers?.method).toBe('GET');
    expect(getUsers?.path).toBe('/users');
  });

  it('preserves tags', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const getHealth = endpoints.find((e) => e.operationId === 'healthCheck');
    expect(getHealth?.tags).toEqual(['system']);
  });

  it('extracts Swagger 2.0 endpoints', () => {
    const endpoints = extractEndpoints(SWAGGER2_SPEC);
    expect(endpoints.length).toBe(3);
    expect(endpoints.map((e) => e.operationId)).toContain('listPets');
    expect(endpoints.map((e) => e.operationId)).toContain('createPet');
    expect(endpoints.map((e) => e.operationId)).toContain('getPet');
  });

  it('extracts endpoints with $ref schemas', () => {
    const endpoints = extractEndpoints(OPENAPI3_WITH_REFS);
    expect(endpoints.length).toBe(2);
  });

  it('merges path-level parameters with operation parameters', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const getProduct = endpoints.find((e) => e.operationId === 'getProduct');
    expect(getProduct?.parameters).toHaveLength(1);
    expect(getProduct?.parameters[0]?.name).toBe('id');
  });

  it('identifies deprecated endpoints', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const createOrder = endpoints.find((e) => e.operationId === 'createOrder');
    expect(createOrder?.deprecated).toBe(true);
  });

  it('handles endpoints with no operationId', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {
        '/noId': {
          get: {
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };
    const endpoints = extractEndpoints(spec);
    expect(endpoints.length).toBe(1);
    expect(endpoints[0]?.operationId).toBeUndefined();
  });

  it('handles empty paths object', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
    };
    expect(extractEndpoints(spec)).toEqual([]);
  });

  it('extracts complex spec endpoints', () => {
    const endpoints = extractEndpoints(COMPLEX_SPEC);
    const methods = endpoints.map((e) => `${e.method} ${e.path}`);
    expect(methods).toContain('GET /products');
    expect(methods).toContain('POST /products');
    expect(methods).toContain('GET /products/{id}');
    expect(methods).toContain('PATCH /products/{id}');
    expect(methods).toContain('DELETE /products/{id}');
    expect(methods).toContain('POST /orders');
    expect(methods).toContain('GET /analytics');
  });

  it('preserves request body', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser');
    expect(createUser?.requestBody).toBeDefined();
    expect(createUser?.requestBody?.required).toBe(true);
  });

  it('preserves response definitions', () => {
    const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
    const createUser = endpoints.find((e) => e.operationId === 'createUser');
    expect(createUser?.responses['201']).toBeDefined();
    expect(createUser?.responses['400']).toBeDefined();
  });
});

// ─── resolveRef ───

describe('resolveRef', () => {
  it('resolves component schema ref', () => {
    const result = resolveRef(OPENAPI3_WITH_REFS, '#/components/schemas/Item');
    expect(result).toBeDefined();
    expect(result?.type).toBe('object');
    expect(result?.properties?.name?.type).toBe('string');
  });

  it('resolves nested ref', () => {
    const result = resolveRef(OPENAPI3_WITH_REFS, '#/components/schemas/Category');
    expect(result?.properties?.label?.type).toBe('string');
  });

  it('resolves Swagger 2.0 definition ref', () => {
    const result = resolveRef(SWAGGER2_SPEC, '#/definitions/Pet');
    expect(result?.type).toBe('object');
    expect(result?.properties?.name?.type).toBe('string');
  });

  it('returns undefined for invalid ref path', () => {
    const result = resolveRef(OPENAPI3_WITH_REFS, '#/nonexistent/path');
    expect(result).toBeUndefined();
  });

  it('returns undefined for non-hash ref', () => {
    const result = resolveRef(OPENAPI3_WITH_REFS, 'external.yaml#/Schema');
    expect(result).toBeUndefined();
  });

  it('handles ref with encoded characters', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          'My/Schema': { type: 'string' },
        },
      },
    };
    const result = resolveRef(spec, '#/components/schemas/My~1Schema');
    expect(result?.type).toBe('string');
  });
});

// ─── resolveSchema ───

describe('resolveSchema', () => {
  it('resolves a simple schema without refs', () => {
    const schema = { type: 'string', format: 'email' };
    const result = resolveSchema(MINIMAL_OPENAPI3, schema);
    expect(result).toEqual(schema);
  });

  it('resolves a $ref schema', () => {
    const schema = { $ref: '#/components/schemas/Item' };
    const result = resolveSchema(OPENAPI3_WITH_REFS, schema);
    expect(result?.type).toBe('object');
    expect(result?.properties?.name?.type).toBe('string');
  });

  it('resolves nested $refs in properties', () => {
    const schema = { $ref: '#/components/schemas/Item' };
    const result = resolveSchema(OPENAPI3_WITH_REFS, schema);
    // Item has category which is $ref to Category — should be resolved
    expect(result?.properties?.category?.properties?.label?.type).toBe('string');
  });

  it('resolves items in arrays', () => {
    const schema = {
      type: 'array',
      items: { $ref: '#/components/schemas/Item' },
    };
    const result = resolveSchema(OPENAPI3_WITH_REFS, schema);
    expect(result?.items?.type).toBe('object');
  });

  it('returns undefined for undefined input', () => {
    expect(resolveSchema(MINIMAL_OPENAPI3, undefined)).toBeUndefined();
  });

  it('handles allOf resolution', () => {
    const schema = {
      allOf: [
        { $ref: '#/components/schemas/Base' },
        { $ref: '#/components/schemas/Extra' },
      ],
    };
    const result = resolveSchema(ALLOF_SPEC, schema);
    expect(result?.allOf).toHaveLength(2);
    expect(result?.allOf?.[0]?.properties?.id?.type).toBe('integer');
    expect(result?.allOf?.[1]?.properties?.score?.type).toBe('number');
  });

  it('handles oneOf resolution', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          A: { type: 'string' },
          B: { type: 'integer' },
        },
      },
    };
    const schema = {
      oneOf: [
        { $ref: '#/components/schemas/A' },
        { $ref: '#/components/schemas/B' },
      ],
    };
    const result = resolveSchema(spec, schema);
    expect(result?.oneOf?.[0]?.type).toBe('string');
    expect(result?.oneOf?.[1]?.type).toBe('integer');
  });

  it('handles anyOf resolution', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          A: { type: 'string' },
        },
      },
    };
    const schema = {
      anyOf: [{ $ref: '#/components/schemas/A' }],
    };
    const result = resolveSchema(spec, schema);
    expect(result?.anyOf?.[0]?.type).toBe('string');
  });

  it('resolves additionalProperties schema', () => {
    const spec: OpenAPISpec = {
      openapi: '3.0.3',
      info: { title: 'X', version: '1' },
      paths: {},
      components: {
        schemas: {
          Val: { type: 'string' },
        },
      },
    };
    const schema = {
      type: 'object',
      additionalProperties: { $ref: '#/components/schemas/Val' },
    };
    const result = resolveSchema(spec, schema);
    expect(typeof result?.additionalProperties).toBe('object');
    expect((result?.additionalProperties as { type: string }).type).toBe('string');
  });
});
