/**
 * Request generator — auto-generates HTTP requests from OpenAPI endpoints
 */

import type {
  OpenAPISpec,
  Endpoint,
  GeneratedRequest,
  SchemaObject,
  ParameterObject,
  AuthConfig,
  RunConfig,
} from './types.js';
import { resolveSchema, isSwagger2 } from './parser.js';

/**
 * Generate a request for an endpoint
 */
export function generateRequest(
  spec: OpenAPISpec,
  endpoint: Endpoint,
  config: RunConfig,
): GeneratedRequest {
  const headers: Record<string, string> = { ...config.headers };
  const queryParams: Record<string, string> = {};
  let body: unknown = undefined;
  let path = endpoint.path;

  // Process parameters
  for (const param of endpoint.parameters) {
    const value = generateParameterValue(spec, param);

    switch (param.in) {
      case 'path':
        path = path.replace(`{${param.name}}`, encodeURIComponent(String(value)));
        break;
      case 'query':
        queryParams[param.name] = String(value);
        break;
      case 'header':
        headers[param.name] = String(value);
        break;
      case 'cookie':
        // Add to Cookie header
        headers['Cookie'] = headers['Cookie']
          ? `${headers['Cookie']}; ${param.name}=${String(value)}`
          : `${param.name}=${String(value)}`;
        break;
      case 'body':
        // Swagger 2.0 body parameter
        body = generateValueFromSchema(spec, param.schema);
        break;
      case 'formData':
        // Swagger 2.0 form data
        if (!body || typeof body !== 'object') {
          body = {};
        }
        (body as Record<string, unknown>)[param.name] = value;
        break;
    }
  }

  // Process request body (OpenAPI 3.x)
  if (endpoint.requestBody) {
    const contentTypes = Object.keys(endpoint.requestBody.content);
    const jsonType = contentTypes.find((ct) => ct.includes('json'));
    const selectedType = jsonType ?? contentTypes[0];

    if (selectedType) {
      const mediaType = endpoint.requestBody.content[selectedType];
      if (mediaType) {
        if (mediaType.example !== undefined) {
          body = mediaType.example;
        } else if (mediaType.examples) {
          const firstExample = Object.values(mediaType.examples)[0];
          if (firstExample?.value !== undefined) {
            body = firstExample.value;
          }
        } else if (mediaType.schema) {
          body = generateValueFromSchema(spec, mediaType.schema);
        }

        if (!headers['Content-Type']) {
          headers['Content-Type'] = selectedType;
        }
      }
    }
  }

  // For Swagger 2.0, set Content-Type from consumes if body exists
  if (isSwagger2(spec) && body !== undefined && !headers['Content-Type']) {
    const consumes = spec.consumes ?? ['application/json'];
    headers['Content-Type'] = consumes[0] ?? 'application/json';
  }

  // Apply auth
  applyAuth(headers, queryParams, config.auth);

  // Build URL
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  let url = `${baseUrl}${path}`;
  const queryString = Object.entries(queryParams)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  if (queryString) {
    url += `?${queryString}`;
  }

  // Accept header
  if (!headers['Accept']) {
    headers['Accept'] = 'application/json';
  }

  return {
    method: endpoint.method,
    url,
    headers,
    body,
    queryParams,
  };
}

/**
 * Generate a value for a parameter
 */
export function generateParameterValue(spec: OpenAPISpec, param: ParameterObject): unknown {
  // Use example if available
  if (param.example !== undefined) return param.example;

  // Use default if available
  if (param.default !== undefined) return param.default;

  // Use enum first value
  if (param.enum && param.enum.length > 0) return param.enum[0];

  // Use schema
  if (param.schema) {
    return generateValueFromSchema(spec, param.schema);
  }

  // Swagger 2.0 type-based generation
  if (param.type) {
    return generateValueFromType(param.type, param.format, param.name);
  }

  // Fallback based on location
  if (param.in === 'path') return 'test-id';
  return 'test-value';
}

/**
 * Generate a value from a JSON Schema object
 */
export function generateValueFromSchema(spec: OpenAPISpec, schema: SchemaObject | undefined): unknown {
  if (!schema) return undefined;

  // Resolve $ref
  const resolved = resolveSchema(spec, schema);
  if (!resolved) return undefined;

  // Use example
  if (resolved.example !== undefined) return resolved.example;

  // Use default
  if (resolved.default !== undefined) return resolved.default;

  // Use enum
  if (resolved.enum && resolved.enum.length > 0) return resolved.enum[0];

  // Handle allOf by merging
  if (resolved.allOf && resolved.allOf.length > 0) {
    const merged: Record<string, unknown> = {};
    for (const sub of resolved.allOf) {
      const value = generateValueFromSchema(spec, sub);
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        Object.assign(merged, value);
      }
    }
    return merged;
  }

  // Handle oneOf/anyOf — use first
  if (resolved.oneOf && resolved.oneOf.length > 0) {
    return generateValueFromSchema(spec, resolved.oneOf[0]);
  }
  if (resolved.anyOf && resolved.anyOf.length > 0) {
    return generateValueFromSchema(spec, resolved.anyOf[0]);
  }

  // Type-based generation
  switch (resolved.type) {
    case 'object':
      return generateObjectValue(spec, resolved);
    case 'array':
      return generateArrayValue(spec, resolved);
    case 'string':
      return generateStringValue(resolved);
    case 'integer':
      return generateIntegerValue(resolved);
    case 'number':
      return generateNumberValue(resolved);
    case 'boolean':
      return true;
    case 'null':
      return null;
    default:
      // If properties exist, assume object
      if (resolved.properties) return generateObjectValue(spec, resolved);
      return 'test-value';
  }
}

function generateObjectValue(spec: OpenAPISpec, schema: SchemaObject): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  if (schema.properties) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (propSchema.readOnly) continue;
      result[key] = generateValueFromSchema(spec, propSchema);
    }
  }

  return result;
}

function generateArrayValue(spec: OpenAPISpec, schema: SchemaObject): unknown[] {
  if (schema.items) {
    const item = generateValueFromSchema(spec, schema.items);
    return [item];
  }
  return [];
}

function generateStringValue(schema: SchemaObject): string {
  if (schema.enum && schema.enum.length > 0) {
    return String(schema.enum[0]);
  }

  switch (schema.format) {
    case 'date':
      return '2026-01-15';
    case 'date-time':
      return '2026-01-15T10:30:00Z';
    case 'email':
      return 'test@example.com';
    case 'uri':
    case 'url':
      return 'https://example.com';
    case 'uuid':
      return '550e8400-e29b-41d4-a716-446655440000';
    case 'hostname':
      return 'example.com';
    case 'ipv4':
      return '127.0.0.1';
    case 'ipv6':
      return '::1';
    case 'byte':
      return 'dGVzdA==';
    case 'binary':
      return 'binary-data';
    case 'password':
      return 'P@ssw0rd123';
    default: {
      const minLen = schema.minLength ?? 1;
      return 'test-string'.padEnd(minLen, 'x');
    }
  }
}

function generateIntegerValue(schema: SchemaObject): number {
  if (schema.minimum !== undefined && schema.maximum !== undefined) {
    return Math.floor((schema.minimum + schema.maximum) / 2);
  }
  if (schema.minimum !== undefined) return schema.minimum + 1;
  if (schema.maximum !== undefined) return schema.maximum - 1;
  return 1;
}

function generateNumberValue(schema: SchemaObject): number {
  if (schema.minimum !== undefined && schema.maximum !== undefined) {
    return (schema.minimum + schema.maximum) / 2;
  }
  if (schema.minimum !== undefined) return schema.minimum + 0.5;
  if (schema.maximum !== undefined) return schema.maximum - 0.5;
  return 1.0;
}

function generateValueFromType(type: string, format?: string, name?: string): unknown {
  switch (type) {
    case 'string':
      return generateStringValue({ type: 'string', format });
    case 'integer':
      return 1;
    case 'number':
      return 1.0;
    case 'boolean':
      return true;
    case 'array':
      return [];
    case 'file':
      return 'file-placeholder';
    default:
      return name ?? 'test-value';
  }
}

/**
 * Apply authentication to headers/query params
 */
function applyAuth(
  headers: Record<string, string>,
  queryParams: Record<string, string>,
  auth: AuthConfig,
): void {
  switch (auth.type) {
    case 'bearer':
      if (auth.token) {
        headers['Authorization'] = `Bearer ${auth.token}`;
      }
      break;
    case 'basic':
      if (auth.username && auth.password) {
        const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
        headers['Authorization'] = `Basic ${encoded}`;
      }
      break;
    case 'apikey':
      if (auth.apiKeyName && auth.apiKeyValue) {
        if (auth.apiKeyIn === 'query') {
          queryParams[auth.apiKeyName] = auth.apiKeyValue;
        } else {
          headers[auth.apiKeyName] = auth.apiKeyValue;
        }
      }
      break;
    case 'none':
      break;
  }
}
