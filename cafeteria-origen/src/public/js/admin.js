
/* =============================================================================
   Cafetería Origen — panel de administración con GraphQL
   ============================================================================= */
(function () {
  'use strict';

  var usuario = null;
  var productosCache = {};

  function $(sel) {
    return document.querySelector(sel);
  }

  function $$(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function money(valor) {
    return Number(valor || 0).toLocaleString('es-AR', {
      style: 'currency',
      currency: 'ARS',
    });
  }

  function feedback(el, mensaje, ok) {
    if (!el) return;
    el.className = 'form-feedback ' + (ok ? 'is-ok' : 'is-error');
    el.textContent = mensaje;
  }

  function mostrarError(mensaje) {
    alert(mensaje || 'Ocurrió un error inesperado.');
  }

  /* ---------------------------------------------------------------- GraphQL */

  function consultar(operacion, variables) {
    return window.consultar(operacion, variables || {});
  }

  /* ------------------------------------------------------------------ login */

  function iniciarSesion(evento) {
    evento.preventDefault();

    var caja = $('#login-feedback');
    caja.className = 'form-feedback';

    var operacion = `
      mutation IniciarSesion($usuario: String!, $contrasena: String!) {
        login(usuario: $usuario, contrasena: $contrasena) {
          id
          usuario
          rol
        }
      }
    `;

    consultar(operacion, {
      usuario: $('#login-usuario').value,
      contrasena: $('#login-password').value,
    })
      .then(function (data) {
        usuario = data.login;
        mostrarPanel();
      })
      .catch(function (error) {
        feedback(
          caja,
          'No pudimos iniciar sesión: ' + error.message,
          false
        );
      });
  }

  function cerrarSesion() {
    var operacion = `
      mutation CerrarSesion {
        logout
      }
    `;

    consultar(operacion)
      .then(function () {
        usuario = null;
        $('#vista-login').hidden = false;
        $('#vista-panel').hidden = true;
        $('#admin-user').replaceChildren();
      })
      .catch(function (error) {
        mostrarError('No se pudo cerrar la sesión: ' + error.message);
      });
  }

  function mostrarPanel() {
    $('#vista-login').hidden = true;
    $('#vista-panel').hidden = false;

    var adminUser = $('#admin-user');
    adminUser.replaceChildren();
    adminUser.appendChild(
      document.createTextNode('Sesión de ')
    );

    var strongNombre = document.createElement('strong');
    strongNombre.textContent = usuario.usuario;
    adminUser.appendChild(strongNombre);

    adminUser.appendChild(
      document.createTextNode(' · rol: ')
    );

    var strongRol = document.createElement('strong');
    strongRol.textContent = usuario.rol;
    adminUser.appendChild(strongRol);

    $('#panel-bienvenida').textContent =
      'Hola, ' + usuario.usuario;

    cargarTodo();
  }

  function cargarTodo() {
    cargarResumen();
    cargarPedidos();
    cargarProductos();
    cargarReportes();
    cargarUsuarios();
  }

  /* ---------------------------------------------------------------- resumen */

  function cargarResumen() {
    var operacion = `
      query ObtenerResumen {
        reportePorOrigen {
          origen
          unidades
          facturado
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var reportes = data.reportePorOrigen || [];
        var facturado = reportes.reduce(function (total, item) {
          return total + item.facturado;
        }, 0);

        var unidades = reportes.reduce(function (total, item) {
          return total + item.unidades;
        }, 0);

        var kpis = [
          { label: 'Facturación total', value: money(facturado) },
          { label: 'Orígenes registrados', value: reportes.length },
          { label: 'Unidades vendidas', value: unidades },
          {
            label: 'Origen principal',
            value: reportes.length
              ? reportes.reduce(function (mayor, item) {
                  return item.unidades > mayor.unidades ? item : mayor;
                }).origen
              : '—',
          },
        ];

        var contenedor = $('#kpis');
        contenedor.replaceChildren();

        kpis.forEach(function (k) {
          var card = document.createElement('div');
          card.className = 'kpi';

          var label = document.createElement('div');
          label.className = 'kpi-label';
          label.textContent = k.label;

          var valor = document.createElement('div');
          valor.className = 'kpi-value';
          valor.textContent = String(k.value);

          card.appendChild(label);
          card.appendChild(valor);
          contenedor.appendChild(card);
        });
      })
      .catch(function (error) {
        console.error('Error al cargar resumen:', error);
      });
  }

  /* --------------------------------------------------------------- pedidos */

  function cargarPedidos() {
    var operacion = `
      query ObtenerPedidos {
        pedidos {
          id
          estado
          total
          creadoEn
          mesa {
            numero
          }
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var pedidos = data.pedidos || [];
        renderTablaPedidos($('#tabla-pedidos'), pedidos, true);
        renderTablaPedidos(
          $('#tabla-ultimos'),
          pedidos.slice(0, 5),
          false
        );
      })
      .catch(function (error) {
        console.error('Error al cargar pedidos:', error);
      });
  }

  function cambiarEstado(evento) {
    var select = evento.target.closest('.sel-estado');
    if (!select) return;

    var operacion = `
      mutation CambiarEstadoPedido($id: ID!, $estado: EstadoPedido!) {
        cambiarEstadoPedido(id: $id, estado: $estado) {
          id
          estado
        }
      }
    `;

    consultar(operacion, {
      id: select.getAttribute('data-pedido'),
      estado: select.value,
    })
      .then(function () {
        cargarPedidos();
      })
      .catch(function (error) {
        mostrarError('No se pudo cambiar el estado: ' + error.message);
        cargarPedidos();
      });
  }

  /* ------------------------------------------------------------- productos */

  function cargarProductos() {
    var operacion = `
      query ObtenerProductos {
        productos {
          id
          nombre
          tipo
          tamanio
          variedad {
            nombre
            descripcion
          }
          precio
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var productos = data.productos || [];
        productosCache = {};

        var cont = $('#tabla-productos');
        cont.replaceChildren();

        var table = document.createElement('table');
        var thead = document.createElement('thead');
        var trHead = document.createElement('tr');

        ['#', 'Nombre', 'Tipo', 'Origen', 'Precio'].forEach(function (h) {
          var th = document.createElement('th');
          if (h === 'Precio') th.className = 'num';
          th.textContent = h;
          trHead.appendChild(th);
        });

        thead.appendChild(trHead);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');

        productos.forEach(function (p) {
          productosCache[p.id] = p;

          var tr = document.createElement('tr');

          var tdId = document.createElement('td');
          tdId.textContent = String(p.id);

          var tdNombre = document.createElement('td');
          tdNombre.textContent = p.nombre;

          var tdTipo = document.createElement('td');
          tdTipo.textContent = p.tipo;

          var tdVariedad = document.createElement('td');
          tdVariedad.textContent = p.variedad
            ? p.variedad.nombre
            : '—';

          var tdPrecio = document.createElement('td');
          tdPrecio.className = 'num';
          tdPrecio.textContent = money(p.precio);

          tr.appendChild(tdId);
          tr.appendChild(tdNombre);
          tr.appendChild(tdTipo);
          tr.appendChild(tdVariedad);
          tr.appendChild(tdPrecio);

          tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        cont.appendChild(table);
      })
      .catch(function (error) {
        console.error('Error al cargar productos:', error);
      });
  }

  /* ------------------------------------------------------ tabla de pedidos */

  function renderTablaPedidos(contenedor, filas, conAcciones) {
    contenedor.replaceChildren();

    if (!filas || filas.length === 0) {
      var mensaje = document.createElement('p');
      mensaje.className = 'empty';
      mensaje.textContent = 'No hay pedidos.';
      contenedor.appendChild(mensaje);
      return;
    }

    var table = document.createElement('table');
    var thead = document.createElement('thead');
    var trHead = document.createElement('tr');

    var headers = ['#', 'Mesa', 'Estado', 'Total', 'Fecha'];

    headers.forEach(function (h) {
      var th = document.createElement('th');
      if (h === 'Total') th.className = 'num';
      th.textContent = h;
      trHead.appendChild(th);
    });

    if (conAcciones) {
      var thAcciones = document.createElement('th');
      thAcciones.textContent = 'Acciones';
      trHead.appendChild(thAcciones);
    }

    thead.appendChild(trHead);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');

    var estados = [
      'PENDIENTE',
      'EN_PREPARACION',
      'LISTO',
      'ENTREGADO',
      'CANCELADO',
    ];

    filas.forEach(function (item) {
      var tr = document.createElement('tr');

      var tdId = document.createElement('td');
      tdId.textContent = String(item.id);

      var tdMesa = document.createElement('td');
      tdMesa.textContent = item.mesa
        ? String(item.mesa.numero)
        : 'Sin mesa';

      var tdEstado = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'badge badge-' + item.estado;
      badge.textContent = item.estado;
      tdEstado.appendChild(badge);

      var tdTotal = document.createElement('td');
      tdTotal.className = 'num';
      tdTotal.textContent = money(item.total);

      var tdFecha = document.createElement('td');
      tdFecha.textContent = new Date(item.creadoEn).toLocaleString('es-AR');

      tr.appendChild(tdId);
      tr.appendChild(tdMesa);
      tr.appendChild(tdEstado);
      tr.appendChild(tdTotal);
      tr.appendChild(tdFecha);

      if (conAcciones) {
        var tdAcciones = document.createElement('td');
        var select = document.createElement('select');

        select.setAttribute('data-pedido', String(item.id));
        select.className = 'sel-estado';

        estados.forEach(function (estado) {
          var option = document.createElement('option');
          option.value = estado;
          option.textContent = estado;
          if (item.estado === estado) option.selected = true;
          select.appendChild(option);
        });

        tdAcciones.appendChild(select);
        tr.appendChild(tdAcciones);
      }

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    contenedor.appendChild(table);
  }

  /* -------------------------------------------------------------- reportes */

  function renderKpisEn(contenedor, kpis) {
    if (!contenedor) return;

    contenedor.replaceChildren();

    kpis.forEach(function (k) {
      var card = document.createElement('div');
      card.className = 'kpi';

      var label = document.createElement('div');
      label.className = 'kpi-label';
      label.textContent = k.label;

      var valor = document.createElement('div');
      valor.className = 'kpi-value';
      valor.textContent = String(k.value);

      card.appendChild(label);
      card.appendChild(valor);
      contenedor.appendChild(card);
    });
  }

  function cargarReportes() {
    var operacion = `
      query ObtenerReportes {
        reportePorOrigen {
          origen
          unidades
          facturado
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var reportes = data.reportePorOrigen || [];

        var kpis = reportes.map(function (item) {
          return {
            label: item.origen,
            value: item.unidades + ' unidades · ' + money(item.facturado),
          };
        });

        renderKpisEn($('#kpis-reportes'), kpis);
      })
      .catch(function (error) {
        console.error('Error al cargar reportes:', error);
      });
  }

  function consultarVentas() {
    var caja = $('#reporte-feedback');

    var operacion = `
      query ConsultarVentas {
        reportePorOrigen {
          origen
          unidades
          facturado
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var ventas = data.reportePorOrigen || [];
        var contenedor = $('#tabla-ventas');

        contenedor.replaceChildren();

        var table = document.createElement('table');
        var thead = document.createElement('thead');
        var trHead = document.createElement('tr');

        ['Origen', 'Unidades', 'Facturación'].forEach(function (h) {
          var th = document.createElement('th');
          th.textContent = h;
          trHead.appendChild(th);
        });

        thead.appendChild(trHead);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');

        ventas.forEach(function (v) {
          var tr = document.createElement('tr');

          var tdOrigen = document.createElement('td');
          tdOrigen.textContent = v.origen;

          var tdUnidades = document.createElement('td');
          tdUnidades.textContent = String(v.unidades);

          var tdFacturado = document.createElement('td');
          tdFacturado.textContent = money(v.facturado);

          tr.appendChild(tdOrigen);
          tr.appendChild(tdUnidades);
          tr.appendChild(tdFacturado);

          tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        contenedor.appendChild(table);

        feedback(caja, 'Consulta realizada.', true);
      })
      .catch(function (error) {
        feedback(caja, 'Error: ' + error.message, false);
      });
  }

  /* -------------------------------------------------------------- usuarios */

  function cargarUsuarios() {
    var operacion = `
      query ObtenerUsuarios {
        usuarios {
          id
          usuario
          rol
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        var usuarios = data.usuarios || [];
        var contenedor = $('#tabla-usuarios');

        contenedor.replaceChildren();

        var table = document.createElement('table');
        var thead = document.createElement('thead');
        var trHead = document.createElement('tr');

        ['#', 'Usuario', 'Rol', 'Acciones'].forEach(function (h) {
          var th = document.createElement('th');
          th.textContent = h;
          trHead.appendChild(th);
        });

        thead.appendChild(trHead);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');
        var roles = ['CLIENTE', 'MOZO', 'BARISTA', 'ADMIN'];

        usuarios.forEach(function (u) {
          var tr = document.createElement('tr');

          var tdId = document.createElement('td');
          tdId.textContent = String(u.id);

          var tdUsuario = document.createElement('td');
          tdUsuario.textContent = u.usuario;

          var tdRol = document.createElement('td');
          var spanRol = document.createElement('span');
          spanRol.className = 'badge';
          spanRol.textContent = u.rol;
          tdRol.appendChild(spanRol);

          var tdAcciones = document.createElement('td');
          var select = document.createElement('select');

          select.setAttribute('data-usuario', String(u.id));
          select.className = 'sel-rol';

          roles.forEach(function (rol) {
            var option = document.createElement('option');
            option.value = rol;
            option.textContent = rol;
            if (rol === u.rol) option.selected = true;
            select.appendChild(option);
          });

          tdAcciones.appendChild(select);

          tr.appendChild(tdId);
          tr.appendChild(tdUsuario);
          tr.appendChild(tdRol);
          tr.appendChild(tdAcciones);

          tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        contenedor.appendChild(table);
      })
      .catch(function (error) {
        console.error('Error al cargar usuarios:', error);
      });
  }

  function cambiarRol(evento) {
    var select = evento.target.closest('.sel-rol');
    if (!select) return;

    var operacion = `
      mutation CambiarRol($usuarioId: ID!, $rol: Rol!) {
        cambiarRol(usuarioId: $usuarioId, rol: $rol) {
          id
          usuario
          rol
        }
      }
    `;

    consultar(operacion, {
      usuarioId: select.getAttribute('data-usuario'),
      rol: select.value,
    })
      .then(function () {
        cargarUsuarios();
      })
      .catch(function (error) {
        mostrarError('No se pudo actualizar el rol: ' + error.message);
        cargarUsuarios();
      });
  }

  /* ----------------------------------------------------------- herramientas */

  function probarConexion(evento) {
    evento.preventDefault();

    var salida = $('#salida-conexion');
    salida.textContent = 'Probando…';

    var operacion = `
      mutation ProbarConexion($host: String!) {
        probarConexion(host: $host)
      }
    `;

    consultar(operacion, {
      host: $('#conexion-host').value,
    })
      .then(function (data) {
        salida.textContent = data.probarConexion
          ? 'Conexión exitosa.'
          : 'No se pudo establecer la conexión.';
      })
      .catch(function (error) {
        salida.textContent = 'Error: ' + error.message;
      });
  }

  /* --------------------------------------------------------------- funciones
     No disponibles en el esquema GraphQL actual.
  */

  function guardarProducto(evento) {
    evento.preventDefault();
    feedback(
      $('#producto-feedback'),
      'Esta operación no está disponible en la API GraphQL actual.',
      false
    );
  }

  function borrarProducto() {
    mostrarError(
      'La API GraphQL actual no permite eliminar productos.'
    );
  }

  function cambiarPassword(evento) {
    evento.preventDefault();
    feedback(
      $('#password-feedback'),
      'El cambio de contraseña no está disponible en la API actual.',
      false
    );
  }

  function subirArchivo(evento) {
    evento.preventDefault();
    feedback(
      $('#upload-feedback'),
      'La carga de archivos requiere adaptar el endpoint autorizado de imágenes.',
      false
    );
  }

  function verDiagnostico() {
    $('#salida-diagnostico').textContent =
      'El diagnóstico no está disponible mediante el esquema GraphQL actual.';
  }

  function limpiarFormularioProducto() {
    $('#form-producto').reset();
    $('#producto-id').value = '';
  }

  /* ------------------------------------------------------------------ tabs */

  function activarTab(evento) {
    var tab = evento.target.closest('.tab');
    if (!tab) return;

    var vista = tab.getAttribute('data-vista');

    $$('.tab').forEach(function (item) {
      item.classList.remove('is-active');
    });

    tab.classList.add('is-active');

    $$('.tab-panel').forEach(function (panel) {
      panel.classList.toggle(
        'is-active',
        panel.getAttribute('data-panel') === vista
      );
    });
  }

  /* ------------------------------------------------------------------ init */

  function init() {
    var params = new URLSearchParams(window.location.search);
    var objetivo = params.get('vista');

    if (objetivo) {
      $('#panel-bienvenida').textContent = 'Panel ' + objetivo;
    }

    $('#form-login').addEventListener('submit', iniciarSesion);
    $('#btn-logout').addEventListener('click', cerrarSesion);
    $('#btn-refrescar').addEventListener('click', cargarTodo);
    $('#tabs').addEventListener('click', activarTab);
    $('#tabla-pedidos').addEventListener('change', cambiarEstado);
    $('#tabla-productos').addEventListener('click', borrarProducto);
    $('#form-producto').addEventListener('submit', guardarProducto);
    $('#btn-limpiar-producto').addEventListener('click', limpiarFormularioProducto);
    $('#form-upload').addEventListener('submit', subirArchivo);
    $('#form-password').addEventListener('submit', cambiarPassword);
    $('#btn-reporte-variedad').addEventListener('click', consultarVentas);
    $('#tabla-usuarios').addEventListener('change', cambiarRol);
    $('#form-conexion').addEventListener('submit', probarConexion);
    $('#btn-diagnostico').addEventListener('click', verDiagnostico);

    var operacion = `
      query ObtenerSesion {
        yo {
          id
          usuario
          rol
        }
      }
    `;

    consultar(operacion)
      .then(function (data) {
        if (data.yo) {
          usuario = data.yo;
          mostrarPanel();
        }
      })
      .catch(function () {
        // Si no hay sesión activa, se mantiene visible el formulario de login.
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
