
(function () {
  async function consultar(operacion, variables = {}) {
    const respuesta = await fetch('/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: operacion,
        variables: variables,
      }),
    });

    let resultado;

    try {
      resultado = await respuesta.json();
    } catch {
      throw new Error('No se pudo procesar la respuesta del servidor');
    }

    if (!respuesta.ok) {
      const mensaje = resultado.errors?.[0]?.message;
      throw new Error(mensaje || `Error HTTP ${respuesta.status}`);
    }

    if (resultado.errors && resultado.errors.length > 0) {
      throw new Error(resultado.errors[0].message);
    }

    return resultado.data;
  }

  window.consultar = consultar;
})();
