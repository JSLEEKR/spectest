/**
 * OpenAPI/Swagger spec parser
 * Supports OpenAPI 3.0/3.1 (YAML/JSON) and Swagger 2.0
 */

import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parse as parseYAML } from 'yaml';
import type {
  OpenAPISpec,
  Endpoint,
  HttpMethod,
  ParameterObject,
  SchemaObject,
  PathItem,
  OperationObject,
} from './types.js';

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'];

/**
 * Load and parse an OpenAPI/Swagger spec file
 */
export async function loadSpec(filePath: string): Promise<OpenAPISpec> {
  const content = await readFile(filePath, 'utf-8');
  return parseSpecContent(content, filePath);
}

/**
 * Parse spec content from string (for testing)
 */
export function parseSpecContent(content: string, filePath: string): OpenAPISpec {
  const ext = extname(filePath).toLowerCase();
  let parsed: unknown;

  if (ext === '.yaml' || ext === '.yml') {
    parsed = parseYAML(content);
  } else if (ext === '.json') {
    parsed = JSON.parse(content);
  } else {
    // Try JSON first, then YAML
    try {
      parsed = JSON.parse(content);
    } catch {
      parsed = parseYAML(content);
    }
  }

  if (!isObject(parsed)) {
    throw new Error('Spec file must contain a valid object');
  }

  const spec = parsed as unknown as OpenAPISpec;

  if (!spec.openapi && !spec.swagger) {
    throw new Error('Not a valid OpenAPI/Swagger spec: missing "openapi" or "swagger" field');
  }

  if (!spec.paths || typeof spec.paths !== 'object') {
    throw new Error('Spec must contain a "paths" object');
  }

  if (!spec.info || typeof spec.info !== 'object') {
    throw new Error('Spec must contain an "info" object');
  }

  return spec;
}

/**
 * Detect spec version
 */
export function getSpecVersion(spec: OpenAPISpec): string {
  if (spec.openapi) {
    return `OpenAPI ${spec.openapi}`;
  }
  if (spec.swagger) {
    return `Swagger ${spec.swagger}`;
  }
  return 'Unknown';
}

/**
 * Check if spec is Swagger 2.0
 */
export function isSwagger2(spec: OpenAPISpec): boolean {
  return spec.swagger !== undefined && spec.swagger.startsWith('2');
}

/**
 * Extract all endpoints from spec
 */
export function extractEndpoints(spec: OpenAPISpec): Endpoint[] {
  const endpoints: Endpoint[] = [];

  for (const [path, pathItem] of Object.entries(spec.paths)) {
    if (!isObject(pathItem)) continue;

    const pathParams = (pathItem as PathItem).parameters ?? [];

    for (const method of HTTP_METHODS) {
      const key = method.toLowerCase() as keyof PathItem;
      const operation = (pathItem as PathItem)[key] as OperationObject | undefined;

      if (!operation || typeof operation !== 'object') continue;

      // Merge path-level parameters with operation-level parameters
      const mergedParams = mergeParameters(pathParams, operation.parameters ?? []);

      endpoints.push({
        method,
        path,
        operationId: operation.operationId,
        summary: operation.summary,
        tags: operation.tags ?? [],
        deprecated: operation.deprecated ?? false,
        parameters: mergedParams,
        requestBody: operation.requestBody,
        responses: operation.responses ?? {},
        security: operation.security,
        produces: operation.produces,
        consumes: operation.consumes,
      });
    }
  }

  return endpoints;
}

/**
 * Resolve $ref references within a spec
 */
export function resolveRef(spec: OpenAPISpec, ref: string): SchemaObject | undefined {
  if (!ref.startsWith('#/')) return undefined;

  const parts = ref.slice(2).split('/');
  let current: unknown = spec;

  for (const part of parts) {
    if (!isObject(current)) return undefined;
    const decoded = part.replace(/~1/g, '/').replace(/~0/g, '~');
    current = (current as Record<string, unknown>)[decoded];
  }

  return current as SchemaObject | undefined;
}

/**
 * Deep-resolve all $ref in a schema object
 */
export function resolveSchema(spec: OpenAPISpec, schema: SchemaObject | undefined): SchemaObject | undefined {
  if (!schema) return undefined;

  if (schema.$ref) {
    const resolved = resolveRef(spec, schema.$ref);
    if (!resolved) return schema;
    return resolveSchema(spec, resolved);
  }

  const result: SchemaObject = { ...schema };

  if (result.properties) {
    const resolvedProps: Record<string, SchemaObject> = {};
    for (const [key, value] of Object.entries(result.properties)) {
      const resolved = resolveSchema(spec, value);
      if (resolved) {
        resolvedProps[key] = resolved;
      }
    }
    result.properties = resolvedProps;
  }

  if (result.items) {
    result.items = resolveSchema(spec, result.items);
  }

  if (result.allOf) {
    result.allOf = result.allOf
      .map((s) => resolveSchema(spec, s))
      .filter((s): s is SchemaObject => s !== undefined);
  }

  if (result.oneOf) {
    result.oneOf = result.oneOf
      .map((s) => resolveSchema(spec, s))
      .filter((s): s is SchemaObject => s !== undefined);
  }

  if (result.anyOf) {
    result.anyOf = result.anyOf
      .map((s) => resolveSchema(spec, s))
      .filter((s): s is SchemaObject => s !== undefined);
  }

  if (result.additionalProperties && typeof result.additionalProperties === 'object') {
    result.additionalProperties = resolveSchema(spec, result.additionalProperties) ?? result.additionalProperties;
  }

  return result;
}

/**
 * Merge path-level and operation-level parameters.
 * Operation-level overrides path-level by (name, in) combo.
 */
function mergeParameters(pathParams: ParameterObject[], opParams: ParameterObject[]): ParameterObject[] {
  const map = new Map<string, ParameterObject>();

  for (const param of pathParams) {
    map.set(`${param.in}:${param.name}`, param);
  }
  for (const param of opParams) {
    map.set(`${param.in}:${param.name}`, param);
  }

  return Array.from(map.values());
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
