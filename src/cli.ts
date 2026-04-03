#!/usr/bin/env node

/**
 * spectest CLI — validate running APIs against OpenAPI/Swagger specs
 */

import { Command } from 'commander';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadSpec, getSpecVersion, extractEndpoints } from './parser.js';
import { testAllEndpoints } from './executor.js';
import { filterEndpoints, describeFilters } from './filter.js';
import { validateSpec } from './spec-validator.js';
import {
  formatResult,
  formatSummary,
  formatHeader,
  formatValidationResult,
  buildReport,
  calculateSummary,
  serializeReport,
} from './reporter.js';
import type { AuthConfig, RunConfig } from './types.js';

const program = new Command();

program
  .name('spectest')
  .description('Validate running APIs against OpenAPI/Swagger specs')
  .version('1.0.0');

// ─── run command ───

program
  .command('run')
  .description('Test API endpoints against an OpenAPI/Swagger spec')
  .argument('<spec>', 'Path to OpenAPI/Swagger spec file (YAML or JSON)')
  .requiredOption('--base-url <url>', 'Base URL of the running API server')
  .option('--filter <pattern>', 'Filter endpoints (e.g., "GET /users", "/pets*")')
  .option('--tag <tags...>', 'Filter by tags')
  .option('--timeout <ms>', 'Request timeout in milliseconds', '10000')
  .option('--verbose', 'Show request/response details', false)
  .option('--dry-run', 'Generate requests but don\'t send them', false)
  .option('--exclude-deprecated', 'Skip deprecated endpoints', false)
  .option('--bearer <token>', 'Bearer token for authentication')
  .option('--api-key <key>', 'API key value (use with --api-key-name)')
  .option('--api-key-name <name>', 'API key header/param name', 'X-API-Key')
  .option('--api-key-in <location>', 'API key location: header or query', 'header')
  .option('--basic-user <user>', 'Basic auth username')
  .option('--basic-pass <pass>', 'Basic auth password')
  .option('-H, --header <headers...>', 'Additional headers (format: "Name: Value")')
  .option('-o, --output <path>', 'Write JSON report to file')
  .action(async (specPath: string, opts: Record<string, unknown>) => {
    try {
      const resolvedPath = resolve(specPath);
      const spec = await loadSpec(resolvedPath);
      const specVersion = getSpecVersion(spec);

      // Build auth config
      const auth = buildAuthConfig(opts);

      // Parse headers
      const headers = parseHeaders(opts['header'] as string[] | undefined);

      // Parse timeout
      const timeout = parseTimeout(opts['timeout'] as string);

      const config: RunConfig = {
        specPath: resolvedPath,
        baseUrl: opts['baseUrl'] as string,
        auth,
        filter: opts['filter'] as string | undefined,
        timeout,
        verbose: opts['verbose'] as boolean,
        dryRun: opts['dryRun'] as boolean,
        headers,
        tags: opts['tag'] as string[] | undefined,
        excludeDeprecated: opts['excludeDeprecated'] as boolean,
      };

      // Extract and filter endpoints
      const allEndpoints = extractEndpoints(spec);
      const endpoints = filterEndpoints(allEndpoints, {
        filter: config.filter,
        tags: config.tags,
        excludeDeprecated: config.excludeDeprecated,
      });

      if (endpoints.length === 0) {
        const filterDesc = describeFilters({
          filter: config.filter,
          tags: config.tags,
          excludeDeprecated: config.excludeDeprecated,
        });
        process.stderr.write(`No endpoints match the filter (${filterDesc})\n`);
        process.exit(2);
      }

      // Print header
      process.stdout.write(
        formatHeader(spec.info.title, spec.info.version, config.baseUrl, endpoints.length),
      );

      if (config.dryRun) {
        process.stdout.write(`  [DRY RUN] Generating requests without sending\n\n`);
      }

      // Execute tests
      const startTime = Date.now();
      const results = await testAllEndpoints(spec, endpoints, config, (result) => {
        process.stdout.write(formatResult(result, config.verbose) + '\n');
      });
      const totalDuration = Date.now() - startTime;

      // Print summary
      const summary = calculateSummary(results);
      process.stdout.write(formatSummary(summary, totalDuration));

      // Write JSON report if requested
      if (opts['output']) {
        const report = buildReport(spec.info.title, spec.info.version, config.baseUrl, results, totalDuration);
        const outputPath = resolve(opts['output'] as string);
        await writeFile(outputPath, serializeReport(report), 'utf-8');
        process.stdout.write(`  Report written to: ${outputPath}\n\n`);
      }

      // Exit code
      if (summary.errors > 0) {
        process.exit(2);
      } else if (summary.failed > 0) {
        process.exit(1);
      }
      process.exit(0);
    } catch (err) {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(2);
    }
  });

// ─── validate command ───

program
  .command('validate')
  .description('Validate an OpenAPI/Swagger spec without running tests')
  .argument('<spec>', 'Path to OpenAPI/Swagger spec file')
  .action(async (specPath: string) => {
    try {
      const resolvedPath = resolve(specPath);
      const spec = await loadSpec(resolvedPath);
      const result = validateSpec(spec);

      process.stdout.write(formatValidationResult(result));

      process.exit(result.valid ? 0 : 1);
    } catch (err) {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(2);
    }
  });

// ─── report command ───

program
  .command('report')
  .description('Run tests and generate a JSON report')
  .argument('<spec>', 'Path to OpenAPI/Swagger spec file')
  .requiredOption('--base-url <url>', 'Base URL of the running API server')
  .option('--filter <pattern>', 'Filter endpoints')
  .option('--tag <tags...>', 'Filter by tags')
  .option('--timeout <ms>', 'Request timeout in milliseconds', '10000')
  .option('--exclude-deprecated', 'Skip deprecated endpoints', false)
  .option('--bearer <token>', 'Bearer token')
  .option('--api-key <key>', 'API key value')
  .option('--api-key-name <name>', 'API key header/param name', 'X-API-Key')
  .option('--api-key-in <location>', 'API key location', 'header')
  .option('--basic-user <user>', 'Basic auth username')
  .option('--basic-pass <pass>', 'Basic auth password')
  .option('-H, --header <headers...>', 'Additional headers')
  .requiredOption('-o, --output <path>', 'Output path for JSON report')
  .action(async (specPath: string, opts: Record<string, unknown>) => {
    try {
      const resolvedPath = resolve(specPath);
      const spec = await loadSpec(resolvedPath);
      const auth = buildAuthConfig(opts);
      const headers = parseHeaders(opts['header'] as string[] | undefined);
      const timeout = parseTimeout(opts['timeout'] as string);

      const config: RunConfig = {
        specPath: resolvedPath,
        baseUrl: opts['baseUrl'] as string,
        auth,
        filter: opts['filter'] as string | undefined,
        timeout,
        verbose: false,
        dryRun: false,
        headers,
        tags: opts['tag'] as string[] | undefined,
        excludeDeprecated: opts['excludeDeprecated'] as boolean,
      };

      const allEndpoints = extractEndpoints(spec);
      const endpoints = filterEndpoints(allEndpoints, {
        filter: config.filter,
        tags: config.tags,
        excludeDeprecated: config.excludeDeprecated,
      });

      if (endpoints.length === 0) {
        process.stderr.write('No endpoints match the filter\n');
        process.exit(2);
      }

      const startTime = Date.now();
      const results = await testAllEndpoints(spec, endpoints, config);
      const totalDuration = Date.now() - startTime;

      const report = buildReport(spec.info.title, spec.info.version, config.baseUrl, results, totalDuration);
      const outputPath = resolve(opts['output'] as string);
      await writeFile(outputPath, serializeReport(report), 'utf-8');

      const summary = calculateSummary(results);
      process.stdout.write(`Report generated: ${outputPath}\n`);
      process.stdout.write(`  ${summary.total} endpoints: ${summary.passed} passed, ${summary.failed} failed, ${summary.errors} errors\n`);

      if (summary.errors > 0) {
        process.exit(2);
      } else if (summary.failed > 0) {
        process.exit(1);
      }
      process.exit(0);
    } catch (err) {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(2);
    }
  });

// ─── Helpers ───

function buildAuthConfig(opts: Record<string, unknown>): AuthConfig {
  if (opts['bearer']) {
    return { type: 'bearer', token: opts['bearer'] as string };
  }
  if (opts['apiKey']) {
    return {
      type: 'apikey',
      apiKeyValue: opts['apiKey'] as string,
      apiKeyName: (opts['apiKeyName'] as string) ?? 'X-API-Key',
      apiKeyIn: (opts['apiKeyIn'] as 'header' | 'query') ?? 'header',
    };
  }
  if (opts['basicUser'] && opts['basicPass']) {
    return {
      type: 'basic',
      username: opts['basicUser'] as string,
      password: opts['basicPass'] as string,
    };
  }
  return { type: 'none' };
}

function parseHeaders(headerArgs: string[] | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!headerArgs) return headers;

  for (const h of headerArgs) {
    const colonIdx = h.indexOf(':');
    if (colonIdx === -1) continue;
    const name = h.slice(0, colonIdx).trim();
    const value = h.slice(colonIdx + 1).trim();
    if (name) {
      headers[name] = value;
    }
  }

  return headers;
}

function parseTimeout(value: string): number {
  const parsed = parseInt(value, 10);
  if (isNaN(parsed) || parsed <= 0) {
    throw new Error(`Invalid timeout value: "${value}". Must be a positive integer.`);
  }
  return parsed;
}

program.parse();
