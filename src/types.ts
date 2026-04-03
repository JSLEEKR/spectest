/**
 * Core types for spectest
 */

// ─── OpenAPI Spec Types ───

export interface OpenAPISpec {
  openapi?: string;
  swagger?: string;
  info: SpecInfo;
  servers?: ServerObject[];
  host?: string;
  basePath?: string;
  schemes?: string[];
  paths: Record<string, PathItem>;
  components?: Components;
  definitions?: Record<string, SchemaObject>;
  securityDefinitions?: Record<string, SecurityScheme>;
  security?: SecurityRequirement[];
  consumes?: string[];
  produces?: string[];
}

export interface SpecInfo {
  title: string;
  version: string;
  description?: string;
}

export interface ServerObject {
  url: string;
  description?: string;
  variables?: Record<string, ServerVariable>;
}

export interface ServerVariable {
  default: string;
  enum?: string[];
  description?: string;
}

export interface PathItem {
  get?: OperationObject;
  post?: OperationObject;
  put?: OperationObject;
  delete?: OperationObject;
  patch?: OperationObject;
  head?: OperationObject;
  options?: OperationObject;
  parameters?: ParameterObject[];
}

export interface OperationObject {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: ParameterObject[];
  requestBody?: RequestBodyObject;
  responses: Record<string, ResponseObject>;
  security?: SecurityRequirement[];
  deprecated?: boolean;
  consumes?: string[];
  produces?: string[];
}

export interface ParameterObject {
  name: string;
  in: 'query' | 'header' | 'path' | 'cookie' | 'body' | 'formData';
  description?: string;
  required?: boolean;
  schema?: SchemaObject;
  type?: string;
  format?: string;
  enum?: unknown[];
  default?: unknown;
  example?: unknown;
  items?: SchemaObject;
  minimum?: number;
  maximum?: number;
  pattern?: string;
}

export interface RequestBodyObject {
  description?: string;
  required?: boolean;
  content: Record<string, MediaTypeObject>;
}

export interface MediaTypeObject {
  schema?: SchemaObject;
  example?: unknown;
  examples?: Record<string, ExampleObject>;
}

export interface ExampleObject {
  value?: unknown;
  summary?: string;
  description?: string;
}

export interface ResponseObject {
  description: string;
  content?: Record<string, MediaTypeObject>;
  headers?: Record<string, HeaderObject>;
  schema?: SchemaObject;
}

export interface HeaderObject {
  description?: string;
  schema?: SchemaObject;
  type?: string;
  format?: string;
}

export interface SchemaObject {
  type?: string;
  format?: string;
  properties?: Record<string, SchemaObject>;
  required?: string[];
  items?: SchemaObject;
  enum?: unknown[];
  default?: unknown;
  example?: unknown;
  description?: string;
  $ref?: string;
  allOf?: SchemaObject[];
  oneOf?: SchemaObject[];
  anyOf?: SchemaObject[];
  not?: SchemaObject;
  additionalProperties?: boolean | SchemaObject;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  nullable?: boolean;
  readOnly?: boolean;
  writeOnly?: boolean;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
}

export interface Components {
  schemas?: Record<string, SchemaObject>;
  securitySchemes?: Record<string, SecurityScheme>;
  parameters?: Record<string, ParameterObject>;
  requestBodies?: Record<string, RequestBodyObject>;
  responses?: Record<string, ResponseObject>;
  headers?: Record<string, HeaderObject>;
}

export interface SecurityScheme {
  type: string;
  scheme?: string;
  bearerFormat?: string;
  name?: string;
  in?: string;
  description?: string;
  flows?: Record<string, unknown>;
  openIdConnectUrl?: string;
}

export type SecurityRequirement = Record<string, string[]>;

// ─── Config / CLI Types ───

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';

export interface AuthConfig {
  type: 'bearer' | 'apikey' | 'basic' | 'none';
  token?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyIn?: 'header' | 'query';
  username?: string;
  password?: string;
}

export interface RunConfig {
  specPath: string;
  baseUrl: string;
  auth: AuthConfig;
  filter?: string;
  timeout: number;
  verbose: boolean;
  dryRun: boolean;
  headers: Record<string, string>;
  tags?: string[];
  excludeDeprecated: boolean;
}

export interface ReportConfig {
  specPath: string;
  baseUrl: string;
  auth: AuthConfig;
  filter?: string;
  timeout: number;
  outputPath?: string;
  verbose: boolean;
  headers: Record<string, string>;
  tags?: string[];
  excludeDeprecated: boolean;
}

// ─── Endpoint / Request Types ───

export interface Endpoint {
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary?: string;
  tags: string[];
  deprecated: boolean;
  parameters: ParameterObject[];
  requestBody?: RequestBodyObject;
  responses: Record<string, ResponseObject>;
  security?: SecurityRequirement[];
  produces?: string[];
  consumes?: string[];
}

export interface GeneratedRequest {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
  queryParams: Record<string, string>;
}

// ─── Result Types ───

export interface TestResult {
  endpoint: EndpointSummary;
  request: RequestSummary;
  response?: ResponseSummary;
  passed: boolean;
  errors: ValidationError[];
  duration: number;
}

export interface EndpointSummary {
  method: HttpMethod;
  path: string;
  operationId?: string;
}

export interface RequestSummary {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

export interface ResponseSummary {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body?: unknown;
  contentType?: string;
}

export interface ValidationError {
  type: 'status' | 'schema' | 'content-type' | 'header' | 'network' | 'timeout' | 'parse';
  message: string;
  path?: string;
  expected?: unknown;
  actual?: unknown;
}

export interface TestReport {
  specTitle: string;
  specVersion: string;
  baseUrl: string;
  timestamp: string;
  duration: number;
  summary: TestSummary;
  results: TestResult[];
}

export interface TestSummary {
  total: number;
  passed: number;
  failed: number;
  errors: number;
}

// ─── Spec Validation Types ───

export interface SpecValidationResult {
  valid: boolean;
  specVersion: string;
  title: string;
  version: string;
  endpointCount: number;
  errors: SpecValidationError[];
  warnings: SpecValidationWarning[];
}

export interface SpecValidationError {
  path: string;
  message: string;
}

export interface SpecValidationWarning {
  path: string;
  message: string;
}
