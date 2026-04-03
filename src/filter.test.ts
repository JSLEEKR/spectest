import { describe, it, expect } from 'vitest';
import { filterEndpoints, describeFilters } from './filter.js';
import { extractEndpoints } from './parser.js';
import { MINIMAL_OPENAPI3, COMPLEX_SPEC } from './fixtures.js';
import type { Endpoint } from './types.js';

const endpoints = extractEndpoints(MINIMAL_OPENAPI3);
const complexEndpoints = extractEndpoints(COMPLEX_SPEC);

// ─── filterEndpoints — method + path ───

describe('filterEndpoints — method + path filter', () => {
  it('filters by method only', () => {
    const result = filterEndpoints(endpoints, { filter: 'GET', excludeDeprecated: false });
    expect(result.length).toBe(3); // GET /users, GET /users/{id}, GET /health
    expect(result.every((e) => e.method === 'GET')).toBe(true);
  });

  it('filters by POST method', () => {
    const result = filterEndpoints(endpoints, { filter: 'POST', excludeDeprecated: false });
    expect(result.length).toBe(1);
    expect(result[0]?.method).toBe('POST');
  });

  it('filters by method + path', () => {
    const result = filterEndpoints(endpoints, { filter: 'GET /users', excludeDeprecated: false });
    expect(result.length).toBe(2); // GET /users and GET /users/{id}
  });

  it('filters by exact method + path', () => {
    const result = filterEndpoints(endpoints, { filter: 'DELETE /users/{id}', excludeDeprecated: false });
    expect(result.length).toBe(1);
    expect(result[0]?.operationId).toBe('deleteUser');
  });

  it('is case-insensitive for method', () => {
    const result = filterEndpoints(endpoints, { filter: 'get /users', excludeDeprecated: false });
    expect(result.length).toBe(2);
  });

  it('filters by path only', () => {
    const result = filterEndpoints(endpoints, { filter: '/health', excludeDeprecated: false });
    expect(result.length).toBe(1);
    expect(result[0]?.operationId).toBe('healthCheck');
  });

  it('matches path prefix', () => {
    const result = filterEndpoints(endpoints, { filter: '/users', excludeDeprecated: false });
    // /users matches /users and /users/{id}: GET, POST, GET, PUT, DELETE = 5
    expect(result.length).toBe(5);
  });

  it('uses wildcard matching', () => {
    const result = filterEndpoints(endpoints, { filter: 'GET /users*', excludeDeprecated: false });
    expect(result.length).toBe(2); // GET /users and GET /users/{id}
  });
});

// ─── filterEndpoints — tags ───

describe('filterEndpoints — tag filter', () => {
  it('filters by single tag', () => {
    const result = filterEndpoints(endpoints, { tags: ['users'], excludeDeprecated: false });
    expect(result.length).toBe(5);
    expect(result.every((e) => e.tags.includes('users'))).toBe(true);
  });

  it('filters by system tag', () => {
    const result = filterEndpoints(endpoints, { tags: ['system'], excludeDeprecated: false });
    expect(result.length).toBe(1);
    expect(result[0]?.operationId).toBe('healthCheck');
  });

  it('filters by multiple tags (OR logic)', () => {
    const result = filterEndpoints(endpoints, { tags: ['users', 'system'], excludeDeprecated: false });
    expect(result.length).toBe(6);
  });

  it('is case-insensitive for tags', () => {
    const result = filterEndpoints(endpoints, { tags: ['USERS'], excludeDeprecated: false });
    expect(result.length).toBe(5);
  });

  it('returns empty for non-matching tag', () => {
    const result = filterEndpoints(endpoints, { tags: ['nonexistent'], excludeDeprecated: false });
    expect(result.length).toBe(0);
  });
});

// ─── filterEndpoints — deprecated ───

describe('filterEndpoints — deprecated', () => {
  it('excludes deprecated endpoints', () => {
    const result = filterEndpoints(complexEndpoints, { excludeDeprecated: true });
    const createOrder = result.find((e) => e.operationId === 'createOrder');
    expect(createOrder).toBeUndefined();
  });

  it('includes deprecated endpoints when not excluded', () => {
    const result = filterEndpoints(complexEndpoints, { excludeDeprecated: false });
    const createOrder = result.find((e) => e.operationId === 'createOrder');
    expect(createOrder).toBeDefined();
  });
});

// ─── filterEndpoints — general search ───

describe('filterEndpoints — general search', () => {
  it('matches operationId', () => {
    const result = filterEndpoints(endpoints, { filter: 'healthCheck', excludeDeprecated: false });
    expect(result.length).toBe(1);
    expect(result[0]?.operationId).toBe('healthCheck');
  });

  it('matches tag text', () => {
    const result = filterEndpoints(complexEndpoints, { filter: 'admin', excludeDeprecated: false });
    expect(result.some((e) => e.tags.includes('admin'))).toBe(true);
  });

  it('matches partial path', () => {
    const result = filterEndpoints(endpoints, { filter: 'health', excludeDeprecated: false });
    expect(result.length).toBe(1);
  });
});

// ─── filterEndpoints — combined filters ───

describe('filterEndpoints — combined', () => {
  it('applies both tag filter and method filter', () => {
    const result = filterEndpoints(complexEndpoints, {
      filter: 'GET',
      tags: ['products'],
      excludeDeprecated: false,
    });
    expect(result.every((e) => e.method === 'GET')).toBe(true);
    expect(result.every((e) => e.tags.includes('products'))).toBe(true);
  });

  it('applies deprecated exclusion with tag filter', () => {
    const result = filterEndpoints(complexEndpoints, {
      tags: ['orders'],
      excludeDeprecated: true,
    });
    expect(result.length).toBe(0); // only endpoint is deprecated
  });

  it('returns all when no filters', () => {
    const result = filterEndpoints(endpoints, { excludeDeprecated: false });
    expect(result.length).toBe(endpoints.length);
  });
});

// ─── describeFilters ───

describe('describeFilters', () => {
  it('describes no filters', () => {
    expect(describeFilters({ excludeDeprecated: false })).toBe('no filters');
  });

  it('describes filter string', () => {
    const desc = describeFilters({ filter: 'GET /users', excludeDeprecated: false });
    expect(desc).toContain('GET /users');
  });

  it('describes tags', () => {
    const desc = describeFilters({ tags: ['users', 'pets'], excludeDeprecated: false });
    expect(desc).toContain('users');
    expect(desc).toContain('pets');
  });

  it('describes deprecated exclusion', () => {
    const desc = describeFilters({ excludeDeprecated: true });
    expect(desc).toContain('deprecated');
  });

  it('describes combined filters', () => {
    const desc = describeFilters({
      filter: 'GET',
      tags: ['api'],
      excludeDeprecated: true,
    });
    expect(desc).toContain('GET');
    expect(desc).toContain('api');
    expect(desc).toContain('deprecated');
  });
});
