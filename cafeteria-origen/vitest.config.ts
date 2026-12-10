import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'tests/auth.test.ts',
      'tests/pedidos.test.ts',
      'tests/productos.test.ts',
      'tests/reportes.test.ts',
      'tests/seguridad*.test.ts',
    ],
  },
});