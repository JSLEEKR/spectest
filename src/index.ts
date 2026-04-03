/**
 * spectest — API Spec Compliance Testing
 *
 * Public API for programmatic usage
 */

export { loadSpec, parseSpecContent, getSpecVersion, extractEndpoints, resolveRef, resolveSchema } from './parser.js';
export { generateRequest, generateParameterValue, generateValueFromSchema } from './generator.js';
export { validateResponse, isSuccessStatus, getExpectedSuccessStatuses } from './validator.js';
export { executeRequest, testEndpoint, testAllEndpoints } from './executor.js';
export { filterEndpoints, describeFilters } from './filter.js';
export { validateSpec } from './spec-validator.js';
export {
  formatResult,
  formatSummary,
  formatHeader,
  formatValidationResult,
  buildReport,
  calculateSummary,
  serializeReport,
} from './reporter.js';

export type {
  OpenAPISpec,
  Endpoint,
  GeneratedRequest,
  TestResult,
  TestReport,
  TestSummary,
  ValidationError,
  RunConfig,
  ReportConfig,
  AuthConfig,
  HttpMethod,
  SpecValidationResult,
  SpecValidationError,
  SpecValidationWarning,
  SchemaObject,
  ParameterObject,
  OperationObject,
  ResponseObject,
  RequestBodyObject,
} from './types.js';
