import Ajv from "ajv";
import { clasificar, comprobarSaldos } from "./columnas.js";

const texto = { type: ["string", "null"] };
const notas = { type: "array", items: { type: "string" } };
const objeto = properties => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});

const decimal = { ...texto, pattern: "^-?[0-9]+[.][0-9]{2}$" };
const fila = objeto({
  fila: { type: "integer", minimum: 1 },
  fecha: { ...texto, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
  hora: { ...texto, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$" },
  descripcion: texto,
  referencia: texto,
  debito: decimal,
  credito: decimal,
  saldo: decimal,
  codigo: texto,
  monto: decimal,
  tipo_movimiento: { type: "string", enum: [
    "ACREDITACION", "TRANSFERENCIA", "DEPOSITO", "DEBITO", "DESCONOCIDO",
  ] },
  confianza: { type: "string", enum: ["alta", "media", "baja"] },
  advertencias: notas,
});

export const schema = objeto({
  banco_detectado: texto,
  movimientos: { type: "array", items: fila },
  observaciones: notas,
  cantidad_movimientos: { type: "integer", minimum: 0 },
});

const valido = new Ajv().compile(schema);

export function validar(datos) {
  if (!valido(datos) || datos.cantidad_movimientos !== datos.movimientos.length) return null;
  let anterior = 0;
  for (const m of datos.movimientos) {
    if (!Number.isSafeInteger(m.fila) || m.fila <= anterior) return null;
    anterior = m.fila;
    if (m.fecha !== null) {
      const fecha = new Date(m.fecha + "T00:00:00Z");
      if (m.fecha.startsWith("0000") || !Number.isFinite(fecha.getTime()) ||
          fecha.toISOString().slice(0, 10) !== m.fecha) return null;
    }
    if (!m.monto && !m.debito && !m.credito && !m.descripcion?.trim() && !m.referencia?.trim()) return null;
    clasificar(m);
    if (m.monto?.startsWith("-") && m.tipo_movimiento === "ACREDITACION") return null;
    const faltan = ["fecha", "hora", "monto", "descripcion", "referencia"]
      .filter(campo => !m[campo]?.trim());
    if (faltan.some(campo => !m.advertencias.some(a => a.toLowerCase().includes(campo)))) {
      m.advertencias.push("Datos sin identificar: " + faltan.join(", "));
    }
  }
  if (!datos.movimientos.length && !datos.observaciones.some(o => o.trim())) {
    datos.observaciones.push("No se identificaron movimientos legibles en la imagen.");
  }
  comprobarSaldos(datos);
  return datos;
}
