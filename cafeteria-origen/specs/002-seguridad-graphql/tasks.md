# Tareas — Etapa 4
- [ ] T1: Escribir suite `tests/seguridad-graphql.test.ts` cubriendo CA-25 a CA-32 (rojo).
- [ ] T2: Verificar y ajustar `src/app.ts` (`introspection`, `allowBatchedHttpRequests: false`, `100kb` en `/graphql`).
- [ ] T3: Verificar limpieza de sugerencias `Did you mean` en `src/graphql/seguridad.ts` (CA-31) y conteo por resolver en `login` (CA-26).
- [ ] T4: Ejecutar `npm test`, `npm run test:seguridad`, `npm run check:security`, `npm run typecheck` y `npm run check:no-any` en verde.