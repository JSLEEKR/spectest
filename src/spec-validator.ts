/**
 * Spec syntax validator — validates OpenAPI/Swagger spec structure without running tests
 */

import type {
  OpenAPISpec,
  SpecValidationResult,
  SpecValidationError,
  SpecValidationWarning,
  PathItem,
  OperationObject,
  SchemaObject,
} from './types.js';
import { getSpecVersion, extractEndpoints, isSwagger2 } from './parser.js';

const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options'];

/**
 * Validate spec structure and completeness
 */
export function validateSpec(spec: OpenAPISpec): SpecValidationResult {
  const errors: SpecValidationError[] = [];
  const warnings: SpecValidationWarning[] = [];

  // Check version
  const specVersion = getSpecVersion(spec);

  if (spec.openapi) {
    validateOpenAPI3(spec, errors, warnings);
  } else if (spec.swagger) {
    validateSwagger2(spec, errors, warnings);
  }

  // Validate paths
  validatePaths(spec, errors, warnings);

  // Count endpoints
  const endpoints = extractEndpoints(spec);

  return {
    valid: errors.length === 0,
    specVersion,
    title: spec.info?.title ?? 'Unknown',
    version: spec.info?.version ?? '0.0.0',
    endpointCount: endpoints.length,
    errors,
    warnings,
  };
}

function validateOpenAPI3(
  spec: OpenAPISpec,
  errors: SpecValidationError[],
  warnings: SpecValidationWarning[],
): void {
  // Validate openapi version format
  if (spec.openapi && !/^3\.\d+\.\d+$/.test(spec.openapi)) {
    errors.push({
      path: 'openapi',
      message: `Invalid OpenAPI version format: "${spec.openapi}". Expected "3.x.x"`,
    });
  }

  // Validate info
  if (!spec.info?.title) {
    errors.push({ path: 'info.title', message: 'Missing required field: info.title' });
  }
  if (!spec.info?.version) {
    errors.push({ path: 'info.version', message: 'Missing required field: info.version' });
  }

  // Validate servers (optional but recommended)
  if (!spec.servers || spec.servers.length === 0) {
    warnings.push({ path: 'servers', message: 'No servers defined. Base URL must be provided via --base-url' });
  }

  // Validate components references
  if (spec.components?.schemas) {
    for (const [name, schema] of Object.entries(spec.components.schemas)) {
      validateSchemaObject(schema, `components.schemas.${name}`, spec, errors, warnings);
    }
  }
}

function validateSwagger2(
  spec: OpenAPISpec,
  errors: SpecValidationError[],
  warnings: SpecValidationWarning[],
): void {
  if (spec.swagger !== '2.0') {
    errors.push({
      path: 'swagger',
      message: `Invalid Swagger version: "${spec.swagger}". Only "2.0" is supported`,
    });
  }

  if (!spec.info?.title) {
    errors.push({ path: 'info.title', message: 'Missing required field: info.title' });
  }
  if (!spec.info?.version) {
    errors.push({ path: 'info.version', message: 'Missing required field: info.version' });
  }

  if (!spec.host) {
    warnings.push({ path: 'host', message: 'No host defined. Base URL must be provided via --base-url' });
  }
}

function validatePaths(
  spec: OpenAPISpec,
  errors: SpecValidationError[],
  warnings: SpecValidationWarning[],
): void {
  if (!spec.paths || Object.keys(spec.paths).length === 0) {
    warnings.push({ path: 'paths', message: 'No paths defined in spec' });
    return;
  }

  for (const [path, pathItem] of Object.entries(spec.paths)) {
    if (!path.startsWith('/')) {
      errors.push({
        path: `paths.${path}`,
        message: `Path must start with "/": "${path}"`,
      });
    }

    if (!pathItem || typeof pathItem !== 'object') {
      errors.push({
        path: `paths.${path}`,
        message: 'Path item must be an object',
      });
      continue;
    }

    const typed = pathItem as PathItem;

    // Validate each operation
    for (const method of HTTP_METHODS) {
      const operation = typed[method as keyof PathItem] as OperationObject | undefined;
      if (operation && typeof operation === 'object' && !Array.isArray(operation)) {
        validateOperation(spec, path, method, operation, errors, warnings);
      }
    }

    // Check for path parameters
    const pathParams = path.match(/\{([^}]+)\}/g) ?? [];
    for (const param of pathParams) {
      const paramName = param.slice(1, -1);
      const hasParam = findPathParam(typed, paramName);
      if (!hasParam) {
        warnings.push({
          path: `paths.${path}`,
          message: `Path parameter "{${paramName}}" not defined in parameters`,
        });
      }
    }
  }
}

function validateOperation(
  spec: OpenAPISpec,
  path: string,
  method: string,
  operation: OperationObject,
  errors: SpecValidationError[],
  warnings: SpecValidationWarning[],
): void {
  const opPath = `paths.${path}.${method}`;

  // Must have responses
  if (!operation.responses || Object.keys(operation.responses).length === 0) {
    errors.push({
      path: opPath,
      message: 'Operation must define at least one response',
    });
  }

  // Validate response objects
  if (operation.responses) {
    for (const [status, response] of Object.entries(operation.responses)) {
      if (!response || typeof response !== 'object') {
        errors.push({
          path: `${opPath}.responses.${status}`,
          message: 'Response must be an object',
        });
        continue;
      }

      if (!response.description) {
        warnings.push({
          path: `${opPath}.responses.${status}`,
          message: 'Response should have a description',
        });
      }

      // Validate response schema
      if (!isSwagger2(spec) && response.content) {
        for (const [contentType, mediaType] of Object.entries(response.content)) {
          if (mediaType.schema) {
            validateSchemaObject(
              mediaType.schema,
              `${opPath}.responses.${status}.content.${contentType}.schema`,
              spec,
              errors,
              warnings,
            );
          }
        }
      }
    }
  }

  // Validate parameters
  if (operation.parameters) {
    for (let i = 0; i < operation.parameters.length; i++) {
      const param = operation.parameters[i];
      if (!param) continue;

      if (!param.name) {
        errors.push({
          path: `${opPath}.parameters[${i}]`,
          message: 'Parameter must have a name',
        });
      }
      if (!param.in) {
        errors.push({
          path: `${opPath}.parameters[${i}]`,
          message: 'Parameter must have an "in" field',
        });
      }

      // Path parameters must be required
      if (param.in === 'path' && param.required !== true) {
        warnings.push({
          path: `${opPath}.parameters[${i}]`,
          message: `Path parameter "${param.name}" should be required`,
        });
      }
    }
  }

  // Validate request body (OpenAPI 3.x)
  if (operation.requestBody && !isSwagger2(spec)) {
    if (!operation.requestBody.content || Object.keys(operation.requestBody.content).length === 0) {
      errors.push({
        path: `${opPath}.requestBody`,
        message: 'Request body must define at least one content type',
      });
    }
  }

  // Warn about missing operationId
  if (!operation.operationId) {
    warnings.push({
      path: opPath,
      message: 'Missing operationId (recommended for code generation)',
    });
  }
}

function validateSchemaObject(
  schema: SchemaObject,
  path: string,
  spec: OpenAPISpec,
  errors: SpecValidationError[],
  warnings: SpecValidationWarning[],
): void {
  if (schema.$ref) {
    // Validate ref target exists
    validateRef(schema.$ref, path, spec, errors);
    return;
  }

  // Check for valid type
  if (schema.type) {
    const validTypes = ['string', 'number', 'integer', 'boolean', 'array', 'object', 'null'];
    if (!validTypes.includes(schema.type)) {
      errors.push({
        path,
        message: `Invalid schema type: "${schema.type}"`,
      });
    }
  }

  // Array items
  if (schema.type === 'array' && !schema.items) {
    warnings.push({
      path,
      message: 'Array schema should define "items"',
    });
  }
}

function validateRef(
  ref: string,
  path: string,
  spec: OpenAPISpec,
  errors: SpecValidationError[],
): void {
  if (!ref.startsWith('#/')) {
    // External ref — we don't validate these
    return;
  }

  const parts = ref.slice(2).split('/');
  let current: unknown = spec;

  for (const part of parts) {
    if (typeof current !== 'object' || current === null) {
      errors.push({
        path,
        message: `Broken $ref: "${ref}" — segment "${part}" not found`,
      });
      return;
    }
    current = (current as Record<string, unknown>)[part];
  }

  if (current === undefined) {
    errors.push({
      path,
      message: `Broken $ref: "${ref}" — target not found`,
    });
  }
}

function findPathParam(pathItem: PathItem, paramName: string): boolean {
  // Check path-level parameters
  if (pathItem.parameters) {
    if (pathItem.parameters.some((p) => p.name === paramName && p.in === 'path')) {
      return true;
    }
  }

  // Check operation-level parameters
  for (const method of HTTP_METHODS) {
    const op = pathItem[method as keyof PathItem] as OperationObject | undefined;
    if (op?.parameters?.some((p) => p.name === paramName && p.in === 'path')) {
      return true;
    }
  }

  return false;
}
