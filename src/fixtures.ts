/**
 * Test fixtures — reusable OpenAPI/Swagger spec fixtures for tests
 */

import type { OpenAPISpec, RunConfig, AuthConfig } from './types.js';

export const MINIMAL_OPENAPI3: OpenAPISpec = {
  openapi: '3.0.3',
  info: { title: 'Test API', version: '1.0.0' },
  paths: {
    '/users': {
      get: {
        operationId: 'getUsers',
        summary: 'List users',
        tags: ['users'],
        responses: {
          '200': {
            description: 'Success',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['id', 'name'],
                    properties: {
                      id: { type: 'integer' },
                      name: { type: 'string' },
                      email: { type: 'string', format: 'email' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        operationId: 'createUser',
        summary: 'Create a user',
        tags: ['users'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email'],
                properties: {
                  name: { type: 'string', example: 'John Doe' },
                  email: { type: 'string', format: 'email', example: 'john@example.com' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'name', 'email'],
                  properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Bad request',
          },
        },
      },
    },
    '/users/{id}': {
      get: {
        operationId: 'getUser',
        summary: 'Get a user by ID',
        tags: ['users'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer' },
            example: 42,
          },
        ],
        responses: {
          '200': {
            description: 'Success',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'name'],
                  properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          },
          '404': {
            description: 'Not found',
          },
        },
      },
      put: {
        operationId: 'updateUser',
        summary: 'Update a user',
        tags: ['users'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Updated',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'name'],
                  properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          },
        },
      },
      delete: {
        operationId: 'deleteUser',
        summary: 'Delete a user',
        tags: ['users'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer' },
          },
        ],
        responses: {
          '204': {
            description: 'Deleted',
          },
        },
      },
    },
    '/health': {
      get: {
        operationId: 'healthCheck',
        tags: ['system'],
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', enum: ['ok', 'error'] },
                    uptime: { type: 'number' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

export const OPENAPI3_WITH_REFS: OpenAPISpec = {
  openapi: '3.0.3',
  info: { title: 'Ref API', version: '2.0.0' },
  paths: {
    '/items': {
      get: {
        operationId: 'listItems',
        responses: {
          '200': {
            description: 'Success',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Item' },
                },
              },
            },
          },
        },
      },
      post: {
        operationId: 'createItem',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateItem' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Item' },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Item: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          category: { $ref: '#/components/schemas/Category' },
        },
      },
      CreateItem: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', example: 'Widget' },
          categoryId: { type: 'integer', example: 1 },
        },
      },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          label: { type: 'string' },
        },
      },
    },
  },
};

export const SWAGGER2_SPEC: OpenAPISpec = {
  swagger: '2.0',
  info: { title: 'Swagger API', version: '1.0.0' },
  host: 'localhost:3000',
  basePath: '/api',
  schemes: ['http'],
  consumes: ['application/json'],
  produces: ['application/json'],
  paths: {
    '/pets': {
      get: {
        operationId: 'listPets',
        tags: ['pets'],
        parameters: [
          {
            name: 'limit',
            in: 'query',
            type: 'integer',
            default: 10,
          },
          {
            name: 'offset',
            in: 'query',
            type: 'integer',
            default: 0,
          },
        ],
        responses: {
          '200': {
            description: 'A list of pets',
            schema: {
              type: 'array',
              items: { $ref: '#/definitions/Pet' },
            },
          },
        },
      },
      post: {
        operationId: 'createPet',
        tags: ['pets'],
        parameters: [
          {
            name: 'body',
            in: 'body',
            required: true,
            schema: {
              type: 'object',
              required: ['name'],
              properties: {
                name: { type: 'string', example: 'Buddy' },
                species: { type: 'string', enum: ['dog', 'cat', 'bird'] },
              },
            },
          },
        ],
        responses: {
          '201': {
            description: 'Created',
            schema: { $ref: '#/definitions/Pet' },
          },
        },
      },
    },
    '/pets/{petId}': {
      get: {
        operationId: 'getPet',
        tags: ['pets'],
        parameters: [
          {
            name: 'petId',
            in: 'path',
            required: true,
            type: 'integer',
          },
        ],
        responses: {
          '200': {
            description: 'A pet',
            schema: { $ref: '#/definitions/Pet' },
          },
          '404': {
            description: 'Not found',
          },
        },
      },
    },
  },
  definitions: {
    Pet: {
      type: 'object',
      required: ['id', 'name'],
      properties: {
        id: { type: 'integer' },
        name: { type: 'string' },
        species: { type: 'string' },
      },
    },
  },
};

export const COMPLEX_SPEC: OpenAPISpec = {
  openapi: '3.1.0',
  info: { title: 'Complex API', version: '3.0.0' },
  servers: [{ url: 'https://api.example.com/v3' }],
  paths: {
    '/products': {
      get: {
        operationId: 'searchProducts',
        tags: ['products'],
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['electronics', 'clothing', 'food'] } },
          { name: 'min_price', in: 'query', schema: { type: 'number', minimum: 0 } },
          { name: 'max_price', in: 'query', schema: { type: 'number', maximum: 10000 } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'per_page', in: 'query', schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 } },
          { name: 'X-Request-ID', in: 'header', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Product list',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/Product' },
                    },
                    total: { type: 'integer' },
                    page: { type: 'integer' },
                  },
                },
              },
            },
            headers: {
              'X-Total-Count': {
                description: 'Total number of items',
                schema: { type: 'integer' },
              },
            },
          },
        },
      },
      post: {
        operationId: 'createProduct',
        tags: ['products'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateProduct' },
              example: {
                name: 'Gadget Pro',
                price: 99.99,
                category: 'electronics',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Created product',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          '422': {
            description: 'Validation error',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationError' },
              },
            },
          },
        },
      },
    },
    '/products/{id}': {
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      get: {
        operationId: 'getProduct',
        tags: ['products'],
        responses: {
          '200': {
            description: 'Product detail',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          '404': { description: 'Not found' },
        },
      },
      patch: {
        operationId: 'updateProduct',
        tags: ['products'],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  price: { type: 'number', minimum: 0 },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Updated',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
        },
      },
      delete: {
        operationId: 'deleteProduct',
        tags: ['products'],
        responses: {
          '204': { description: 'Deleted' },
        },
      },
    },
    '/orders': {
      post: {
        operationId: 'createOrder',
        tags: ['orders'],
        deprecated: true,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['items'],
                properties: {
                  items: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['productId', 'quantity'],
                      properties: {
                        productId: { type: 'string', format: 'uuid' },
                        quantity: { type: 'integer', minimum: 1 },
                      },
                    },
                    minItems: 1,
                  },
                  note: { type: 'string', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Order placed',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    orderId: { type: 'string' },
                    status: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/analytics': {
      get: {
        operationId: 'getAnalytics',
        tags: ['admin'],
        parameters: [
          {
            name: 'session_id',
            in: 'cookie',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Analytics data',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    visits: { type: 'integer' },
                    revenue: { type: 'number' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Product: {
        type: 'object',
        required: ['id', 'name', 'price'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          price: { type: 'number', minimum: 0 },
          category: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateProduct: {
        type: 'object',
        required: ['name', 'price'],
        properties: {
          name: { type: 'string', example: 'Widget' },
          price: { type: 'number', minimum: 0, example: 29.99 },
          category: { type: 'string', enum: ['electronics', 'clothing', 'food'] },
        },
      },
      ValidationError: {
        type: 'object',
        properties: {
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
      },
    },
  },
  security: [{ BearerAuth: [] }],
};

export const ALLOF_SPEC: OpenAPISpec = {
  openapi: '3.0.3',
  info: { title: 'AllOf API', version: '1.0.0' },
  paths: {
    '/entities': {
      get: {
        operationId: 'listEntities',
        responses: {
          '200': {
            description: 'List',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    allOf: [
                      { $ref: '#/components/schemas/Base' },
                      { $ref: '#/components/schemas/Extra' },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Base: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
        },
      },
      Extra: {
        type: 'object',
        properties: {
          score: { type: 'number' },
          active: { type: 'boolean' },
        },
      },
    },
  },
};

export function makeRunConfig(overrides?: Partial<RunConfig>): RunConfig {
  return {
    specPath: '/tmp/spec.yaml',
    baseUrl: 'http://localhost:3000',
    auth: { type: 'none' },
    timeout: 5000,
    verbose: false,
    dryRun: false,
    headers: {},
    excludeDeprecated: false,
    ...overrides,
  };
}

export function makeAuth(overrides?: Partial<AuthConfig>): AuthConfig {
  return {
    type: 'none',
    ...overrides,
  };
}
