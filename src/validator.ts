/**
 * Response validator — verifies API responses against OpenAPI schemas
 */

import AjvModule from 'ajv';
import addFormatsModule from 'ajv-formats';
import type {
  OpenAPISpec,
  Endpoint,
  ResponseSummary,
  ValidationError,
  SchemaObject,
  ResponseObject,
} from './types.js';
import { resolveSchema, isSwagger2 } from './parser.js';

interface AjvInstance {
  compile(schema: Record<string, unknown>): AjvValidateFunction;
  addKeyword(definition: Record<string, unknown>): void;
}

interface AjvValidateFunction {
  (data: unknown): boolean;
  errors?: Array<{ message?: string; instancePath?: string; params?: unknown }> | null;
}

/**
 * Resolve CJS/ESM default export
 */
function resolveDefault<T>(mod: unknown): T {
  const m = mod as Record<string, unknown>;
  if (typeof m === 'function') return m as T;
  if (m && typeof m === 'object' && 'default' in m) return m['default'] as T;
  return m as T;
}

/**
 * Create a configured AJV instance for schema validation
 */
function createAjv(): AjvInstance {
  const AjvClass = resolveDefault<new (opts: Record<string, unknown>) => AjvInstance>(AjvModule);
  const addFormats = resolveDefault<(ajv: AjvInstance) => void>(addFormatsModule);

  const ajv = new AjvClass({
    allErrors: true,
    strict: false,
    validateFormats: true,
    coerceTypes: false,
  });
  addFormats(ajv);

  // Add nullable keyword support (OpenAPI 3.0 uses nullable instead of null type)
  try {
    ajv.addKeyword({
      keyword: 'nullable',
      modifying: false,
      valid: true,
    });
  } catch {
    // Already registered — safe to ignore
  }

  return ajv;
}

/**
 * Validate a response against an endpoint's spec
 */
export function validateResponse(
  spec: OpenAPISpec,
  endpoint: Endpoint,
  response: ResponseSummary,
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Find the matching response spec
  const statusStr = String(response.status);
  const responseSpec =
    endpoint.responses[statusStr] ??
    endpoint.responses[`${statusStr[0]}XX`] ??
    endpoint.responses[`${statusStr[0]}xx`] ??
    endpoint.responses['default'];

  if (!responseSpec) {
    // Check if status is a success code but not in spec
    if (response.status >= 200 && response.status < 300) {
      errors.push({
        type: 'status',
        message: `Status ${response.status} not defined in spec`,
        expected: Object.keys(endpoint.responses).join(', '),
        actual: response.status,
      });
    }
    // For error status codes not in spec, it's acceptable
    return errors;
  }

  // Validate content type
  const contentTypeErrors = validateContentType(spec, endpoint, responseSpec, response);
  errors.push(...contentTypeErrors);

  // Validate response body schema
  const schemaErrors = validateResponseSchema(spec, responseSpec, response);
  errors.push(...schemaErrors);

  // Validate headers
  const headerErrors = validateHeaders(responseSpec, response);
  errors.push(...headerErrors);

  return errors;
}

/**
 * Validate response content type
 */
function validateContentType(
  spec: OpenAPISpec,
  endpoint: Endpoint,
  responseSpec: ResponseObject,
  response: ResponseSummary,
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!response.contentType) return errors;

  // Extract base content type (ignore charset etc.)
  const actualType = response.contentType.split(';')[0]?.trim().toLowerCase();
  if (!actualType) return errors;

  if (isSwagger2(spec)) {
    // Swagger 2.0: check produces
    const produces = endpoint.produces ?? spec.produces ?? ['application/json'];
    const normalized = produces.map((p) => p.toLowerCase());
    if (normalized.length > 0 && !normalized.some((p) => actualType.includes(p.split(';')[0]?.trim() ?? ''))) {
      errors.push({
        type: 'content-type',
        message: `Content-Type "${actualType}" not in produces: [${produces.join(', ')}]`,
        expected: produces,
        actual: actualType,
      });
    }
  } else {
    // OpenAPI 3.x: check content map
    if (responseSpec.content) {
      const specTypes = Object.keys(responseSpec.content).map((ct) => ct.toLowerCase());
      if (specTypes.length > 0 && !specTypes.some((st) => actualType.includes(st) || st.includes(actualType))) {
        // Check for wildcard content types
        const hasWildcard = specTypes.some((st) => st.includes('*'));
        if (!hasWildcard) {
          errors.push({
            type: 'content-type',
            message: `Content-Type "${actualType}" not in spec content types: [${specTypes.join(', ')}]`,
            expected: specTypes,
            actual: actualType,
          });
        }
      }
    }
  }

  return errors;
}

/**
 * Validate response body against schema
 */
function validateResponseSchema(
  spec: OpenAPISpec,
  responseSpec: ResponseObject,
  response: ResponseSummary,
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Get the schema to validate against
  let schema: SchemaObject | undefined;

  if (isSwagger2(spec)) {
    // Swagger 2.0: schema directly on response
    schema = responseSpec.schema;
  } else {
    // OpenAPI 3.x: schema inside content type
    if (responseSpec.content) {
      const contentType = response.contentType?.split(';')[0]?.trim().toLowerCase();
      // Try exact match first, then any JSON-like type
      const matchedType = contentType
        ? Object.keys(responseSpec.content).find((ct) => ct.toLowerCase() === contentType)
        : undefined;
      const jsonType = Object.keys(responseSpec.content).find((ct) => ct.includes('json'));
      const selectedType = matchedType ?? jsonType ?? Object.keys(responseSpec.content)[0];

      if (selectedType) {
        schema = responseSpec.content[selectedType]?.schema;
      }
    }
  }

  if (!schema) return errors;

  // Resolve schema refs
  const resolvedSchema = resolveSchema(spec, schema);
  if (!resolvedSchema) return errors;

  // No body to validate
  if (response.body === undefined || response.body === null) {
    // If schema defines a type, body should exist
    if (resolvedSchema.type && resolvedSchema.type !== 'null') {
      // Some APIs return empty body for 204 etc. — don't flag
      return errors;
    }
    return errors;
  }

  // Validate using AJV
  try {
    const ajv = createAjv();
    // Convert OpenAPI schema to JSON Schema compatible format
    const jsonSchema = toJsonSchema(resolvedSchema);
    const validate = ajv.compile(jsonSchema);
    const valid = validate(response.body);

    if (!valid && validate.errors) {
      for (const error of validate.errors) {
        errors.push({
          type: 'schema',
          message: `Schema validation: ${error.message ?? 'unknown error'}`,
          path: error.instancePath || '/',
          expected: error.params ? JSON.stringify(error.params) : undefined,
          actual: undefined,
        });
      }
    }
  } catch (err) {
    errors.push({
      type: 'schema',
      message: `Schema compilation error: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  return errors;
}

/**
 * Convert OpenAPI schema to JSON Schema compatible format
 */
function toJsonSchema(schema: SchemaObject): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  // Copy basic fields
  if (schema.type) result['type'] = schema.type;
  if (schema.format) result['format'] = schema.format;
  if (schema.enum) result['enum'] = schema.enum;
  if (schema.minimum !== undefined) result['minimum'] = schema.minimum;
  if (schema.maximum !== undefined) result['maximum'] = schema.maximum;
  if (schema.minLength !== undefined) result['minLength'] = schema.minLength;
  if (schema.maxLength !== undefined) result['maxLength'] = schema.maxLength;
  if (schema.pattern) result['pattern'] = schema.pattern;
  if (schema.minItems !== undefined) result['minItems'] = schema.minItems;
  if (schema.maxItems !== undefined) result['maxItems'] = schema.maxItems;
  if (schema.uniqueItems !== undefined) result['uniqueItems'] = schema.uniqueItems;
  if (schema.required) result['required'] = schema.required;

  // Handle nullable (OpenAPI 3.0)
  if (schema.nullable) {
    if (schema.type) {
      result['type'] = [schema.type, 'null'];
    }
  }

  // Properties
  if (schema.properties) {
    const props: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema.properties)) {
      props[key] = toJsonSchema(value);
    }
    result['properties'] = props;
  }

  // Items
  if (schema.items) {
    result['items'] = toJsonSchema(schema.items);
  }

  // Additional properties
  if (schema.additionalProperties !== undefined) {
    if (typeof schema.additionalProperties === 'boolean') {
      result['additionalProperties'] = schema.additionalProperties;
    } else {
      result['additionalProperties'] = toJsonSchema(schema.additionalProperties);
    }
  }

  // Composition
  if (schema.allOf) {
    result['allOf'] = schema.allOf.map(toJsonSchema);
  }
  if (schema.oneOf) {
    result['oneOf'] = schema.oneOf.map(toJsonSchema);
  }
  if (schema.anyOf) {
    result['anyOf'] = schema.anyOf.map(toJsonSchema);
  }
  if (schema.not) {
    result['not'] = toJsonSchema(schema.not);
  }

  return result;
}

/**
 * Validate response headers against spec
 */
function validateHeaders(
  responseSpec: ResponseObject,
  response: ResponseSummary,
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!responseSpec.headers) return errors;

  for (const [headerName, headerSpec] of Object.entries(responseSpec.headers)) {
    const lowerName = headerName.toLowerCase();
    const actualValue = Object.entries(response.headers).find(
      ([k]) => k.toLowerCase() === lowerName,
    )?.[1];

    if (actualValue === undefined) {
      // Header not present — this is a warning level issue
      errors.push({
        type: 'header',
        message: `Expected header "${headerName}" not found in response`,
        expected: headerName,
      });
    }
  }

  return errors;
}

/**
 * Check if a status code indicates success
 */
export function isSuccessStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

/**
 * Find the expected success status codes from an endpoint spec
 */
export function getExpectedSuccessStatuses(endpoint: Endpoint): number[] {
  const statuses: number[] = [];

  for (const statusStr of Object.keys(endpoint.responses)) {
    const status = parseInt(statusStr, 10);
    if (!isNaN(status) && status >= 200 && status < 300) {
      statuses.push(status);
    }
  }

  // Default to 200 if none specified
  if (statuses.length === 0) {
    statuses.push(200);
  }

  return statuses;
}
