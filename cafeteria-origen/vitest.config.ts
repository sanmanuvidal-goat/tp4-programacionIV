
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/graphql.test.ts',
      'tests/seguridad-graphql.test.ts',
      'tests/frontend.test.ts',
    ],
  },
});
