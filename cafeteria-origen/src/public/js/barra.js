
(function () {
  var CONSULTA_COLA = `
    query ObtenerColaBarra {
      pendientes: pedidos(estado: PENDIENTE) {
        id
        estado
        creadoEn
        mesa {
          numero
        }
        items {
          cantidad
          producto {
            nombre
          }
        }
      }
      enPreparacion: pedidos(estado: EN_PREPARACION) {
        id
        estado
        creadoEn
        mesa {
          numero
        }
        items {
          cantidad
          producto {
            nombre
          }
        }
      }
    }
  `;

  var CAMBIAR_ESTADO = `
    mutation AvanzarPedido($id: ID!, $estado: EstadoPedido!) {
      cambiarEstadoPedido(id: $id, estado: $estado) {
        id
        estado
      }
    }
  `;

  var contenedorPendientes = document.getElementById('pedidos-pendientes');
  var contenedorPreparacion = document.getElementById('pedidos-preparacion');
  var mensajeError = document.getElementById('mensaje-error');
  var ultimaActualizacion = document.getElementById('ultima-actualizacion');
  var btnActualizar = document.getElementById('btn-actualizar');

  function crearTexto(tag, contenido) {
    var elemento = document.createElement(tag);
    elemento.textContent = contenido;
    return elemento;
  }

  function mostrarError(mensaje) {
    mensajeError.textContent = mensaje;
    mensajeError.hidden = false;
  }

  function crearTarjeta(pedido, estadoSiguiente, textoBoton) {
    var tarjeta = document.createElement('article');
    tarjeta.className = 'card';
    tarjeta.style.padding = '1rem';
    tarjeta.style.marginBottom = '1rem';

    var titulo = crearTexto(
      'h3',
      'Pedido #' + pedido.id + ' · Mesa ' +
        (pedido.mesa ? pedido.mesa.numero : 'Sin asignar')
    );
    tarjeta.appendChild(titulo);

    var lista = document.createElement('ul');

    pedido.items.forEach(function (item) {
      var nombre = item.producto ? item.producto.nombre : 'Producto';
      lista.appendChild(
        crearTexto('li', item.cantidad + ' × ' + nombre)
      );
    });

    tarjeta.appendChild(lista);

    var boton = crearTexto('button', textoBoton);
    boton.type = 'button';
    boton.className = 'btn btn-primary';
    boton.addEventListener('click', function () {
      avanzarPedido(pedido.id, estadoSiguiente, boton);
    });

    tarjeta.appendChild(boton);
    return tarjeta;
  }

  function renderPedidos(pendientes, enPreparacion) {
    contenedorPendientes.replaceChildren();
    contenedorPreparacion.replaceChildren();

    if (pendientes.length === 0) {
      contenedorPendientes.appendChild(
        crearTexto('p', 'No hay pedidos pendientes.')
      );
    }

    if (enPreparacion.length === 0) {
      contenedorPreparacion.appendChild(
        crearTexto('p', 'No hay pedidos en preparación.')
      );
    }

    pendientes.forEach(function (pedido) {
      contenedorPendientes.appendChild(
        crearTarjeta(pedido, 'EN_PREPARACION', 'Comenzar preparación')
      );
    });

    enPreparacion.forEach(function (pedido) {
      contenedorPreparacion.appendChild(
        crearTarjeta(pedido, 'LISTO', 'Marcar como listo')
      );
    });
  }

  async function cargarPedidos() {
    mensajeError.hidden = true;
    btnActualizar.disabled = true;

    try {
      var data = await window.consultar(CONSULTA_COLA);
      renderPedidos(data.pendientes || [], data.enPreparacion || []);
      ultimaActualizacion.textContent =
        'Actualizado: ' + new Date().toLocaleTimeString('es-AR');
    } catch (error) {
      mostrarError(error.message);
    } finally {
      btnActualizar.disabled = false;
    }
  }

  async function avanzarPedido(id, estado, boton) {
    boton.disabled = true;
    mensajeError.hidden = true;

    try {
      await window.consultar(CAMBIAR_ESTADO, {
        id: String(id),
        estado: estado
      });

      await cargarPedidos();
    } catch (error) {
      mostrarError(error.message);
      boton.disabled = false;
    }
  }

  btnActualizar.addEventListener('click', cargarPedidos);

  cargarPedidos();
  window.setInterval(cargarPedidos, 10000);
})();
