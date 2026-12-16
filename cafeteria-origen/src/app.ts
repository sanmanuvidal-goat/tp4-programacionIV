import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import express from 'express';
import helmet from 'helmet';
import config from './config';
import { crearContexto, type ContextoGraphQL } from './graphql/contexto';
import { resolvers } from './graphql/resolvers';
import {
  reglaLimitesConsulta,
  formatearErrorGraphQL,
} from './graphql/seguridad';
import { rutaNoEncontrada, manejadorErrores } from './middleware/errores';
import { obtenerSesion, obtenerOCrearTokenCsrf } from './middleware/sesion';
import adminRoutes from './routes/admin.routes';

const METODOS_MUTANTES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const app = express();

function origenPermitido(req: express.Request): boolean {
  const host = req.get('host');
  const candidato = req.get('origin') || req.get('referer');

  if (!candidato) {
    return true;
  }

  try {
    const parsed = new URL(candidato);
    return Boolean(host && parsed.host === host);
  } catch {
    return false;
  }
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        objectSrc: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'self'"],
      },
    },
    frameguard: { action: 'sameorigin' },
    referrerPolicy: { policy: 'no-referrer' },
  }),
);

app.use('/api', express.json({ limit: '1mb' }));
app.use('/api', express.urlencoded({ extended: true }));

app.get('/api/csrf-token', (req, res) => {
  const csrfToken = obtenerOCrearTokenCsrf(req, res);
  res.json({ csrfToken });
});

app.use('/api', (req, res, next) => {
  if (!METODOS_MUTANTES.has(req.method.toUpperCase())) {
    return next();
  }

  if (!origenPermitido(req)) {
    res.status(403).json({ error: 'Origen no permitido (CSRF)' });
    return;
  }

  const sesion = obtenerSesion(req);
  const tokenEsperado = sesion?.csrfToken;
  const headerToken = req.get('x-csrf-token');
  const bodyToken =
    typeof req.body?._csrf === 'string' ? req.body._csrf : undefined;
  const queryToken =
    typeof req.query?._csrf === 'string' ? req.query._csrf : undefined;
  const tokenRecibido = headerToken || bodyToken || queryToken;

  if (!tokenEsperado || !tokenRecibido) {
    res.status(403).json({ error: 'Token CSRF faltante o inválido' });
    return;
  }

  const bufEsperado = Buffer.from(tokenEsperado, 'utf8');
  const bufRecibido = Buffer.from(tokenRecibido, 'utf8');

  if (
    bufEsperado.length !== bufRecibido.length ||
    !crypto.timingSafeEqual(bufEsperado, bufRecibido)
  ) {
    res.status(403).json({ error: 'Token CSRF inválido' });
    return;
  }

  next();
});

app.use('/uploads', express.static(config.uploadsDir));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/salud', (_req, res) => {
  res.json({
    ok: true,
    servicio: 'cafeteria-origen',
    hora: new Date().toISOString(),
  });
});

// Única ruta REST funcional conservada (subida multipart de imágenes)
app.use('/api/admin', adminRoutes);

function cargarTypeDefsGraphQL(): string {
  const candidatos = [
    path.join(__dirname, 'graphql', 'schema.graphql'),
    path.join(process.cwd(), 'src', 'graphql', 'schema.graphql'),
  ];
  const rutaEncontrada = candidatos.find((p) => fs.existsSync(p));
  if (!rutaEncontrada) {
    throw new Error('No se encontró src/graphql/schema.graphql');
  }
  const base = fs.readFileSync(rutaEncontrada, 'utf8');
  if (process.env.NODE_ENV === 'test') {
    return `${base}\n\nextend type Mutation {\n  resetear: Boolean!\n  sembrar: Boolean!\n}\n`;
  }
  return base;
}

export async function configurarGraphQL(
  targetApp: express.Express = app,
): Promise<ApolloServer<ContextoGraphQL>> {
  const esProduccion = process.env.NODE_ENV === 'production';
  const typeDefs = cargarTypeDefsGraphQL();
  const mutationResolversActivos = { ...resolvers.Mutation };
  if (process.env.NODE_ENV !== 'test') {
    delete mutationResolversActivos.resetear;
    delete mutationResolversActivos.sembrar;
  }

  const server = new ApolloServer<ContextoGraphQL>({
    typeDefs,
    resolvers: {
      ...resolvers,
      Mutation: mutationResolversActivos,
    },
    introspection: !esProduccion,
    csrfPrevention: true,
    allowBatchedHttpRequests: false,
    validationRules: [reglaLimitesConsulta],
    formatError: formatearErrorGraphQL,
    plugins: esProduccion ? [ApolloServerPluginLandingPageDisabled()] : [],
  });

  await server.start();

  targetApp.use(
    '/graphql',
    express.json({ limit: '100kb' }),
    (req, res, next) => {
      if (
        req.method === 'GET' &&
        typeof req.query.query === 'string' &&
        /^\s*mutation\b/i.test(req.query.query)
      ) {
        res.status(405).json({
          errors: [
            {
              message: 'Las mutaciones GraphQL solo se aceptan mediante POST.',
              extensions: { code: 'BAD_USER_INPUT' },
            },
          ],
        });
        return;
      }
      next();
    },
    expressMiddleware<ContextoGraphQL>(server, {
      context: async ({ req, res }) => crearContexto(req, res),
    }),
  );

  return server;
}

app.use('/api', rutaNoEncontrada);
app.use(manejadorErrores);

export default app;