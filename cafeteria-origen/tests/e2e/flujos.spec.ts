import { test, expect, type APIRequestContext } from '@playwright/test';

async function resetearYSembrar(request: APIRequestContext): Promise<void> {
  const res = await request.post('/graphql', {
    data: {
      query: 'mutation PrepararE2E { resetear sembrar }',
    },
  });
  if (!res.ok()) {
    throw new Error(`Fallo resetear/sembrar (${res.status()}): ${await res.text()}`);
  }
  const body = await res.json();
  expect(body.errors).toBeUndefined();
}

test.describe('Flujos E2E Cafetería Origen (GraphQL + UI)', () => {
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

  test('1. Catálogo y filtros: filtra por tipo EXPRESO y origen Colombia', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('#productos-grid .product-card').first()).toBeVisible();

    const respuestaTipo = page.waitForResponse(
      (res) => res.url().includes('/graphql') && res.request().method() === 'POST' && res.status() === 200,
    );
    await page.locator('.chip[data-tipo="EXPRESO"]').click();
    await respuestaTipo;

    const selectVariedad = page.locator('#filtro-variedad');
    await expect(selectVariedad).toBeVisible();

    const respuestaVariedad = page.waitForResponse(
      (res) => res.url().includes('/graphql') && res.request().method() === 'POST' && res.status() === 200,
    );
    await selectVariedad.selectOption('Colombia');
    await respuestaVariedad;

    await expect(page.locator('#resultado-busqueda')).toContainText('producto(s) en el menú');
    const tarjetas = page.locator('#productos-grid .product-card');
    const cantidad = await tarjetas.count();
    expect(cantidad).toBeGreaterThan(0);

    for (let i = 0; i < cantidad; i++) {
      await expect(tarjetas.nth(i)).toContainText('EXPRESO');
      await expect(tarjetas.nth(i)).toContainText('Colombia');
    }
  });

  test('2. Carrito y creación de pedido: crea pedido en mesa 3 y muestra confirmación', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const primerBotonAgregar = page.locator('#productos-grid .btn-agregar').first();
    await expect(primerBotonAgregar).toBeVisible();
    await primerBotonAgregar.click();
    await primerBotonAgregar.click();

    await expect(page.locator('#carrito .cart-item')).toHaveCount(1);

    await page.locator('#pedido-mesa').fill('3');
    await page.locator('#pedido-cliente').fill('Ana');
    await page.locator('#form-pedido button[type="submit"]').click();

    const feedback = page.locator('#pedido-feedback');
    await expect(feedback).toContainText('¡Pedido #');
    await expect(feedback).toContainText('mesa 3');
    await expect(page.locator('#carrito')).toContainText('El carrito está vacío.');
  });

  test('3. Cola de barra: barista inicia sesión, avanza pedido a EN_PREPARACION y LISTO', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.locator('#productos-grid .btn-agregar').first().click();
    await page.locator('#pedido-mesa').fill('2');
    await page.locator('#pedido-cliente').fill('Lucas');
    await page.locator('#form-pedido button[type="submit"]').click();
    await expect(page.locator('#pedido-feedback')).toContainText('¡Pedido #');

    await page.goto('/admin.html');
    await page.locator('#login-usuario').fill('barista');
    await page.locator('#login-password').fill('cafe123');
    await page.locator('#form-login button[type="submit"]').click();
    await expect(page.locator('#vista-panel')).toBeVisible();

    await page.goto('/barra.html');
    const pendientes = page.locator('#pedidos-pendientes');
    await expect(pendientes).toContainText('Mesa 2');

    await pendientes.locator('button:has-text("Comenzar preparación")').first().click();
    const enPreparacion = page.locator('#pedidos-preparacion');
    await expect(enPreparacion).toContainText('Mesa 2');

    await enPreparacion.locator('button:has-text("Marcar como listo")').first().click();
    await expect(enPreparacion).toContainText('No hay pedidos en preparación.');
  });

  test('4. Reseñas: publica comentario y escapa HTML malicioso como texto plano', async ({ page }) => {
    await page.goto('/admin.html');
    await page.locator('#login-usuario').fill('cliente');
    await page.locator('#login-password').fill('cliente');
    await page.locator('#form-login button[type="submit"]').click();
    await expect(page.locator('#vista-panel')).toBeVisible();

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const textoConScript = 'Gran café <script>window.__xss=true</script> recomendable';
    await page.locator('#resena-autor').fill('Cliente Test');
    await page.locator('#resena-texto').fill(textoConScript);
    await page.locator('#resena-calificacion').selectOption('5');
    await page.locator('#form-resena button[type="submit"]').click();

    await expect(page.locator('#resena-feedback')).toContainText('¡Gracias por tu reseña!');
    await expect(page.locator('#lista-resenas')).toContainText(textoConScript);
    const xssEjecutado = await page.evaluate(() =>
      Boolean((globalThis as unknown as { __xss?: boolean }).__xss),
    );
    expect(xssEjecutado).toBe(false);
  });

  test('5. Panel administrativo: admin visualiza reportes por origen y tabla de usuarios', async ({ page }) => {
    await page.goto('/admin.html');
    await page.locator('#login-usuario').fill('admin');
    await page.locator('#login-password').fill('admin');
    await page.locator('#form-login button[type="submit"]').click();

    await expect(page.locator('#vista-panel')).toBeVisible();
    await expect(page.locator('#kpis .kpi')).toHaveCount(4);

    await page.locator('.tab[data-vista="usuarios"]').click();
    await expect(page.locator('#tabla-usuarios')).toContainText('barista');
    await expect(page.locator('#tabla-usuarios')).toContainText('mozo');
  });
});