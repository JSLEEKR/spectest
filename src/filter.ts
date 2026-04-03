/**
 * Endpoint filtering — filter endpoints by method, path, tags, deprecated status
 */

import type { Endpoint, HttpMethod } from './types.js';

export interface FilterOptions {
  filter?: string;
  tags?: string[];
  excludeDeprecated: boolean;
}

/**
 * Filter endpoints based on user criteria
 *
 * Filter syntax:
 *   "GET /users"       — exact method + path prefix
 *   "/users"           — any method, path prefix
 *   "GET"              — all GET endpoints
 *   "GET /users/{id}"  — specific endpoint
 *   "POST /users*"     — wildcard matching
 */
export function filterEndpoints(endpoints: Endpoint[], options: FilterOptions): Endpoint[] {
  let filtered = endpoints;

  // Exclude deprecated
  if (options.excludeDeprecated) {
    filtered = filtered.filter((e) => !e.deprecated);
  }

  // Filter by tags
  if (options.tags && options.tags.length > 0) {
    const tagSet = new Set(options.tags.map((t) => t.toLowerCase()));
    filtered = filtered.filter((e) =>
      e.tags.some((t) => tagSet.has(t.toLowerCase())),
    );
  }

  // Filter by method/path string
  if (options.filter) {
    filtered = applyFilterString(filtered, options.filter);
  }

  return filtered;
}

/**
 * Parse and apply a filter string
 */
function applyFilterString(endpoints: Endpoint[], filter: string): Endpoint[] {
  const trimmed = filter.trim();

  // Check if it starts with an HTTP method
  const methodMatch = trimmed.match(/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s*(.*)/i);

  if (methodMatch) {
    const method = (methodMatch[1] ?? '').toUpperCase() as HttpMethod;
    const pathPattern = (methodMatch[2] ?? '').trim();

    return endpoints.filter((e) => {
      if (e.method !== method) return false;
      if (!pathPattern) return true;
      return matchPath(e.path, pathPattern);
    });
  }

  // Path-only filter
  if (trimmed.startsWith('/')) {
    return endpoints.filter((e) => matchPath(e.path, trimmed));
  }

  // Treat as general search (match operationId, path, or tags)
  const lowerFilter = trimmed.toLowerCase();
  return endpoints.filter((e) => {
    if (e.path.toLowerCase().includes(lowerFilter)) return true;
    if (e.operationId?.toLowerCase().includes(lowerFilter)) return true;
    if (e.tags.some((t) => t.toLowerCase().includes(lowerFilter))) return true;
    return false;
  });
}

/**
 * Match a path against a pattern
 * Supports:
 *   /users       — matches /users and /users/{id}
 *   /users/{id}  — exact match
 *   /users*      — wildcard
 */
function matchPath(endpointPath: string, pattern: string): boolean {
  // Wildcard matching
  if (pattern.endsWith('*')) {
    const prefix = pattern.slice(0, -1);
    return endpointPath.startsWith(prefix);
  }

  // Exact match
  if (endpointPath === pattern) return true;

  // Prefix match (e.g., /users matches /users/{id})
  if (endpointPath.startsWith(pattern)) {
    const remainder = endpointPath.slice(pattern.length);
    return remainder === '' || remainder.startsWith('/');
  }

  return false;
}

/**
 * Get a human-readable description of applied filters
 */
export function describeFilters(options: FilterOptions): string {
  const parts: string[] = [];

  if (options.filter) {
    parts.push(`filter: "${options.filter}"`);
  }
  if (options.tags && options.tags.length > 0) {
    parts.push(`tags: [${options.tags.join(', ')}]`);
  }
  if (options.excludeDeprecated) {
    parts.push('excluding deprecated');
  }

  return parts.length > 0 ? parts.join(', ') : 'no filters';
}
