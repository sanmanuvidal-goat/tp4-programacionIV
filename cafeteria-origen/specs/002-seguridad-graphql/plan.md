# Plan Técnico — Blindaje de Seguridad GraphQL (Fallas 25 a 32)
1. Configurar Apollo Server 4 en `src/app.ts` con `introspection: !esProduccion`, `csrfPrevention: true`, `allowBatchedHttpRequests: false` y `ApolloServerPluginLandingPageDisabled()` en producción.
2. Aislar `express.json({ limit: '100kb' })` exclusivamente para `/graphql` antes del parser global de `/api`.
3. En `src/graphql/seguridad.ts`, mantener la regla AST `reglaLimitesConsulta` (profundidad <= 6, alias <= 15, complejidad <= 300) y limpiar sugerencias `Did you mean ...` en `formatearErrorGraphQL` cuando `NODE_ENV === 'production'`.
4. Verificar que el rate limiter de `login` actúe dentro del resolver de `Mutation.login` (y no solo a nivel HTTP) para frenar ataques por alias (Falla 26).