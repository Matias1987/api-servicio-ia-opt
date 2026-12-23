import { test, after, mock } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import sharp from "sharp";

process.env.OPENAI_API_KEY = "mock";
process.env.ACREDITACIONES_MAX_BYTES = "1024";
process.env.ACREDITACIONES_TIMEOUT_MS = "1000";
const { default: openai } = await import("../src/openai.js");
let salida;
const create = mock.method(openai.chat.completions, "create", async (body, opts) => {
  if (typeof salida === "function") return salida(opts);
  const content = typeof salida === "string" ? salida : JSON.stringify(salida);
  return { choices: [{ finish_reason: "stop", message: { content } }] };
});
const app = express();
app.use("/api/acreditaciones", (await import("../src/route/acreditaciones.js")).default);
app.use("/api/ia", (await import("../src/route/iaRoutes.js")).default);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => server.close());

const png = await sharp({ create: {
  width: 20, height: 20, channels: 3, background: "white",
} }).png().toBuffer();

async function enviar(status, datos, bytes = png, type = "image/png", ruta = "acreditaciones/analizar", banco) {
  salida = datos;
  const body = new FormData();
  if (banco) body.append("banco", banco);
  if (bytes) body.append("imagen", new Blob([bytes], { type }), "foto");
  const antes = create.mock.callCount();
  const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/" + ruta,
    { method: "POST", body });
  const json = await res.json();
  assert.equal(res.status, status, JSON.stringify(json));
  assert.equal(create.mock.callCount() - antes, status >= 400 && status < 500 ? 0 : 1);
  return json;
}

const fila = {
  credito: null, debito: null, saldo: null, codigo: null,
  fila: 1, fecha: "2024-02-29", hora: "11:40:03", monto: "50000.00",
  descripcion: "ACREDITACION", referencia: "001", tipo_movimiento: "ACREDITACION",
  confianza: "alta", advertencias: [],
};
function resultado(...filas) {
  return { banco_detectado: null, movimientos: filas, observaciones: [],
    cantidad_movimientos: filas.length };
}

function conSaldos(datos) {
  return { ...datos, movimientos: datos.movimientos.map(m => ({ ...m, saldo_coincide: null })) };
}

const abono = { ...fila, monto: null, tipo_movimiento: "DESCONOCIDO",
  credito: "10.20", debito: "0.00", saldo: "100.00", codigo: "001" };
test("orden descendente, diferencia de 8000 y banco informado", async () => {
  const datos = resultado({ ...abono, credito: "180015.18", saldo: "3576788.41" },
    { ...abono, fila: 2, saldo: "3388773.23" },
    { ...abono, fila: 3, saldo: "3388763.03" });
  const r = await enviar(200, datos, png, "image/png", undefined, "Banco de prueba");
  assert.equal(r.banco_informado, "Banco de prueba");
  assert.equal(r.banco_detectado, null);
  assert.deepEqual(r.movimientos.map(m => m.saldo_coincide), [false, true, null]);
  assert.equal(r.movimientos[0].monto, "180015.18");
  assert.equal(r.movimientos[0].confianza, "baja");
  assert.match(r.movimientos[0].advertencias[0], /saldos/);
  assert.equal(r.movimientos[0].tipo_movimiento, "ACREDITACION");
});
test("orden ascendente y débito sin depender del concepto", async () => {
  const r = await enviar(200, resultado(abono, { ...abono, fila: 2, saldo: "99.99",
    debito: "0.01", credito: "0.00" }));
  assert.equal(r.movimientos[1].tipo_movimiento, "DEBITO");
  assert.equal(r.movimientos[1].saldo_coincide, true);
});
test("no completar columnas dudosas ni convertir negativos en créditos", async () => {
  for (const credito of ["0.00", "-2.00", null]) {
    const r = await enviar(200, resultado({ ...abono, credito }));
    assert.equal(r.movimientos[0].tipo_movimiento, "DESCONOCIDO");
    assert.equal(r.movimientos[0].monto, null);
    assert.ok(r.movimientos[0].advertencias.length);
  }
});
test("dos columnas activas y salto de fila", async () => {
  const r = await enviar(200, resultado({ ...abono, debito: "3.00" },
    { ...abono, fila: 3, saldo: "110.20" }));
  assert.equal(r.movimientos[0].monto, null);
  assert.equal(r.movimientos[1].saldo_coincide, null);
});
test("banco vacío", async () => {
  await enviar(400, null, png, "image/png", undefined, "  ");
});

test("una acreditación y contrato estricto, sin saldo como importe", async () => {
  const datos = resultado({ ...fila, descripcion: "ACREDITACION SALDO 90.000,00" });
  assert.deepEqual(await enviar(200, datos), conSaldos(datos));
  const [body] = create.mock.calls.at(-1).arguments;
  assert.equal(body.response_format.json_schema.strict, true);
  assert.match(body.messages[0].content, /Nunca uses el saldo/);
  assert.match(body.messages[1].content[0].image_url.url, /^data:image\/png;base64,/);
});
test("múltiples acreditaciones con igual fecha e importe", async () => {
  const datos = resultado(fila, { ...fila, fila: 2, referencia: "002" });
  assert.deepEqual(await enviar(200, datos), conSaldos(datos));
});
test("débito negativo y tipos distintos", async () => {
  const datos = resultado(fila, { ...fila, fila: 2, monto: "-10.00",
    descripcion: "DEBITO", tipo_movimiento: "DEBITO" });
  assert.deepEqual(await enviar(200, datos), conSaldos(datos));
});
test("sin movimientos", async () => {
  assert.ok((await enviar(200, resultado())).observaciones.length);
});
test("imagen ilegible", async () => {
  const datos = { ...resultado(), observaciones: ["Imagen ilegible"] };
  assert.deepEqual(await enviar(200, datos), conSaldos(datos));
});
test("referencia incompleta conserva advertencia", async () => {
  const datos = resultado({ ...fila, referencia: null, advertencias: ["Referencia cortada"] });
  assert.deepEqual(await enviar(200, datos), conSaldos(datos));
});
test("fecha incompleta e importe ambiguo", async () => {
  const datos = resultado({ ...fila, fecha: null, monto: null });
  assert.match((await enviar(200, datos)).movimientos[0].advertencias.join(" "), /fecha.*monto/);
});
for (const [nombre, datos] of Object.entries({
  "JSON inválido": "{",
  "fecha imposible": resultado({ ...fila, fecha: "2025-02-29" }),
  "fecha parcial": resultado({ ...fila, fecha: "12-03" }),
  "importe numérico": resultado({ ...fila, monto: 0 }),
  "importe local": resultado({ ...fila, monto: "1.000,00" }),
  "tipo inválido": resultado({ ...fila, tipo_movimiento: "OTRO" }),
  "acreditación negativa": resultado({ ...fila, monto: "-1.00" }),
  "fila duplicada": resultado(fila, fila),
  "campo faltante": resultado({ ...fila, hora: undefined }),
  "conteo incorrecto": { ...resultado(), cantidad_movimientos: 1 },
  "movimientos inválidos": { ...resultado(), movimientos: {} },
  "error de OpenAI": () => { throw Error("interno"); },
})) test(nombre, async () => { await enviar(502, datos); });

for (const [nombre, status, bytes, mime] of [
  ["ausente", 400, null], ["vacío", 400, Buffer.alloc(0)],
  ["exceso de un byte", 413, Buffer.alloc(1025)],
  ["MIME no permitido", 415, png, "text/plain"],
  ["MIME falso", 415, png, "image/jpeg"],
  ["corrupto", 422, png.subarray(0, 45)],
]) test(nombre, async () => { await enviar(status, null, bytes, mime); });

test("tiempo agotado cancela OpenAI", async () => {
  await enviar(504, ({ signal }) => new Promise((resolve, reject) =>
    signal.addEventListener("abort", () => reject(Error("abort")))));
});
test("recetas conserva contrato, modelo y prompt", async () => {
  const data = { paciente_nombre: null };
  const json = await enviar(200, data, png, "image/png", "ia/vision/analizar-receta");
  assert.deepEqual(json, { success: true, data });
  const [body] = create.mock.calls.at(-1).arguments;
  assert.equal(body.model, "gpt-4o");
  assert.equal(body.response_format.type, "json_object");
  assert.match(body.messages[0].content, /optometría/);
});
