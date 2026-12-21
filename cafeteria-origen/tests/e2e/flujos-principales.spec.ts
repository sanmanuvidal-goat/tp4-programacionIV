import { test, expect, type APIRequestContext, type Request } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const RUTAS_REST_LEGADAS = [
  '/api/productos',
  '/api/pedidos',
  '/api/login',
  '/api/logout',
  '/api/usuarios',
  '/api/reportes',
];

async function resetearYSembrar(request: APIRequestContext): Promise<void> {
  const res = await request.post('/graphql', {
    data: {
      query: 'mutation PrepararE2E { resetear sembrar }',
    },
  });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { errors?: unknown[] };
  expect(body.errors).toBeUndefined();
}

test.describe('Pruebas E2E y Verificación de Red (CA-E2E-1 a CA-E2E-5)', () => {
  test.beforeAll(async ({ request }) => {
    await expect
      .poll(
        async () => {
          try {
            const res = await request.get('/api/salud');
            return res.status();
          } catch {
            return 0;
          }
        },
        { timeout: 30_000, intervals: [500, 1000] },
      )
      .toBe(200);
  });

  test.beforeEach(async ({ request }) => {
    await resetearYSembrar(request);
  });

  test('CA-E2E-1: Catálogo público, creación de pedido vía GraphQL y seguimiento', async ({ page, request }) => {
    const peticionesGraphql: string[] = [];
    page.on('request', (req: Request) => {
      if (req.url().includes('/graphql') && req.method() === 'POST') {
        peticionesGraphql.push(req.postData() ?? '');
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const botonAgregar = page.locator('#productos-grid .btn-agregar').first();
    await expect(botonAgregar).toBeVisible();
    await botonAgregar.click();

    await page.locator('#pedido-mesa').fill('4');
    await page.locator('#pedido-cliente').fill('Thiago');
    await page.locator('#form-pedido button[type="submit"]').click();

    const feedback = page.locator('#pedido-feedback');
    await expect(feedback).toContainText('¡Pedido #');
    await expect(feedback).toContainText('mesa 4');
    expect(peticionesGraphql.some((body) => body.includes('crearPedido'))).toBe(true);

    const textoFeedback = (await feedback.textContent()) ?? '';
    const matchId = textoFeedback.match(/#([a-zA-Z0-9-]+)/);
    expect(matchId).not.toBeNull();
    const pedidoId = matchId?.[1] ?? '';

    const resSeguimiento = await request.post('/graphql', {
      headers: {
        'content-type': 'application/json',
        'apollo-require-preflight': 'true',
      },
      data: {
        query: 'query SeguimientoPedido($id: ID!) { pedido(id: $id) { id estado mesa { numero } } }',
        variables: { id: pedidoId },
      },
    });
    expect(resSeguimiento.ok()).toBe(true);
    const bodySeguimiento = (await resSeguimiento.json()) as {
      data?: { pedido?: { id: string; estado: string; mesa?: { numero: number } | null } };
      errors?: unknown[];
    };
    expect(bodySeguimiento.errors).toBeUndefined();
    expect(bodySeguimiento.data?.pedido?.estado).toBe('PENDIENTE');
    expect(bodySeguimiento.data?.pedido?.mesa?.numero).toBe(4);
  });

  test('CA-E2E-2: Cola de barra en tiempo real (barra.html) y cambio de estado', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('#productos-grid .btn-agregar').first().click();
    await page.locator('#pedido-mesa').fill('5');
    await page.locator('#pedido-cliente').fill('Sofía');
    await page.locator('#form-pedido button[type="submit"]').click();
    await expect(page.locator('#pedido-feedback')).toContainText('¡Pedido #');

    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#login-usuario').fill('barista');
    await page.locator('#login-password').fill('cafe123');
    await page.locator('#form-login button[type="submit"]').click();
    await expect(page.locator('#vista-panel')).toBeVisible();

    await page.goto('/barra.html', { waitUntil: 'domcontentloaded' });
    const pendientes = page.locator('#pedidos-pendientes');
    await expect(pendientes).toContainText('Mesa 5');

    await pendientes.locator('button:has-text("Comenzar preparación")').first().click();
    const enPreparacion = page.locator('#pedidos-preparacion');
    await expect(enPreparacion).toContainText('Mesa 5');

    await enPreparacion.locator('button:has-text("Marcar como listo")').first().click();
    await expect(enPreparacion).toContainText('No hay pedidos en preparación.');
  });

  test('CA-E2E-3: Seguridad y control de acceso en Panel de Administración (admin.html)', async ({ page }) => {
    // 1. Visitante sin sesión: el panel permanece oculto y se exige login
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#form-login')).toBeVisible();
    await expect(page.locator('#vista-panel')).toBeHidden();

    // 2. Usuario con rol CLIENTE: el backend GraphQL bloquea el acceso a gestión de usuarios
    await page.locator('#login-usuario').fill('cliente');
    await page.locator('#login-password').fill('cliente');
    await page.locator('#form-login button[type="submit"]').click();

    await expect(page.locator('#vista-panel')).toBeVisible();
    await page.locator('.tab[data-vista="usuarios"]').click();
    await expect(page.locator('#tabla-usuarios')).not.toContainText('valentina');

    // 3. Cierre de sesión e inicio como ADMIN: habilita gestión completa de usuarios
    await page.locator('#btn-logout').click();
    await expect(page.locator('#form-login')).toBeVisible();

    await page.locator('#login-usuario').fill('admin');
    await page.locator('#login-password').fill('admin');
    await page.locator('#form-login button[type="submit"]').click();

    await expect(page.locator('#vista-panel')).toBeVisible();
    await page.locator('.tab[data-vista="usuarios"]').click();
    await expect(page.locator('#tabla-usuarios')).toContainText('valentina');
    await expect(page.locator('#tabla-usuarios')).toContainText('barista');
  });

  test('CA-E2E-4: Auditoría de tráfico de red (Cero endpoints REST legados)', async ({ page }) => {
    const peticionesApiObservadas: string[] = [];

    page.on('request', (req: Request) => {
      const tipo = req.resourceType();
      if (tipo === 'xhr' || tipo === 'fetch') {
        const pathname = new URL(req.url()).pathname;
        peticionesApiObservadas.push(`${req.method()} ${pathname}`);
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#login-usuario').fill('admin');
    await page.locator('#login-password').fill('admin');
    await page.locator('#form-login button[type="submit"]').click();
    await expect(page.locator('#vista-panel')).toBeVisible();

    await page.goto('/barra.html', { waitUntil: 'networkidle' });

    expect(peticionesApiObservadas.length).toBeGreaterThan(0);

    for (const peticion of peticionesApiObservadas) {
      const ruta = peticion.split(' ')[1] ?? '';
      for (const rutaLegada of RUTAS_REST_LEGADAS) {
        expect(ruta.startsWith(rutaLegada)).toBe(false);
      }
      const esEndpointPermitido =
        peticion === 'POST /graphql' || peticion === 'POST /api/admin/imagenes';
      expect(esEndpointPermitido).toBe(true);
    }
  });

  test('CA-E2E-5: Regla de módulo único HTTP en el frontend (public/js/)', () => {
    const dirJs = path.resolve(process.cwd(), 'src/public/js');
    const archivos = fs.readdirSync(dirJs).filter((archivo) => archivo.endsWith('.js'));

    expect(archivos).toContain('graphql.js');

    const archivosConFetch = archivos.filter((archivo) => {
      const contenido = fs.readFileSync(path.join(dirJs, archivo), 'utf8');
      return /\bfetch\s*\(/.test(contenido);
    });

    expect(archivosConFetch).toEqual(['graphql.js']);
  });
});