import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 15000,
    fileParallelism: false,
    include: [
      'tests/dominio-y-validacion.test.ts',
      'tests/graphql.test.ts',
      'tests/seguridad-graphql.test.ts',
      'tests/frontend.test.ts',
    ],
  },
});