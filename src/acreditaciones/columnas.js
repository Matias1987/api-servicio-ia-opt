// Los importes ya pasaron por el esquema decimal. Operar en centavos exactos.
const centavos = valor => BigInt(valor.replace(".", ""));

function advertir(m, mensaje) {
  m.advertencias.push(mensaje);
  m.confianza = "baja";
}

export function clasificar(m) {
  if (m.debito === null && m.credito === null && m.monto !== null) return;
  m.monto = null;
  m.tipo_movimiento = "DESCONOCIDO";
  if (m.debito !== null && m.credito !== null) {
    const d = centavos(m.debito);
    const c = centavos(m.credito);
    if (d === 0n && c > 0n) {
      m.monto = m.credito;
      m.tipo_movimiento = "ACREDITACION";
      return;
    }
    if (d !== 0n && c === 0n) {
      m.monto = m.debito;
      m.tipo_movimiento = "DEBITO";
      return;
    }
  }
  advertir(m, "Revisar monto: débito y crédito incompletos o ambiguos.");
}

function variacion(m) {
  if (m.monto === null || m.debito === null || m.credito === null) return null;
  const n = centavos(m.monto);
  return m.tipo_movimiento === "DEBITO" && n > 0n ? -n : n;
}

export function comprobarSaldos(datos) {
  const filas = datos.movimientos;
  const pares = [];
  let votos = 0;
  for (const [i, b] of filas.entries()) {
    b.saldo_coincide = null;
    const a = filas[i - 1];
    if (!a || b.fila !== a.fila + 1 || a.saldo === null || b.saldo === null) continue;
    const delta = centavos(b.saldo) - centavos(a.saldo);
    const asc = variacion(b) === delta;
    const desc = variacion(a) === -delta;
    votos += Number(asc) - Number(desc);
    pares.push({ a, b, asc, desc });
  }
  if (!votos) {
    if (pares.length) datos.observaciones.push("Orden de saldos indeterminado. Revisar manualmente.");
    return;
  }
  for (const { a, b, asc, desc } of pares) {
    const actual = votos > 0 ? b : a;
    if (variacion(actual) === null) continue;
    actual.saldo_coincide = votos > 0 ? asc : desc;
    if (!actual.saldo_coincide)
      advertir(actual, "El movimiento no concuerda con los saldos de filas " + a.fila + " y " + b.fila + ".");
  }
}
