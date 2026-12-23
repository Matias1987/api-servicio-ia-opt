import sharp from "sharp";
import openai from "../openai.js";
import prompt from "../acreditaciones/prompt.js";
import { schema, validar } from "../acreditaciones/schema.js";

export const formatos = new Map([
  ["image/jpeg", "jpeg"], ["image/png", "png"], ["image/webp", "webp"],
]);

export async function analizar(file, res, signal, banco) {
  let url;
  try {
    const imagen = sharp(file.buffer, { limitInputPixels: 25000000, failOn: "warning" });
    const { format, pages, width, height } = await imagen.metadata();
    if (signal.aborted) return;
    if (format !== formatos.get(file.mimetype) || pages > 1)
      return res.status(415).json({ error: "Formato incompatible o imagen animada." });
    // Decodificar todos los píxeles para detectar archivos truncados.
    if (Math.max(width, height) < 1024) {
      const png = await imagen.rotate().resize(width * 2, height * 2, { fit: "inside" })
        .normalize().png().toBuffer();
      url = "data:image/png;base64," + png.toString("base64");
    } else {
      await imagen.stats();
      url = "data:" + file.mimetype + ";base64," + file.buffer.toString("base64");
    }
  } catch {
    if (!signal.aborted) res.status(422).json({ error: "Imagen dañada o demasiado grande en píxeles." });
    return;
  }
  if (signal.aborted) return;

  try {
    const respuesta = await openai.chat.completions.create({
      model: "gpt-4o",
      temperature: 0,
      response_format: {
        type: "json_schema",
        json_schema: { name: "acreditaciones", strict: true, schema },
      },
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: [{ type: "image_url", image_url: { url, detail: "high" } }] },
      ],
    }, { signal, maxRetries: 0 });
    if (signal.aborted) return;
    const opcion = respuesta.choices?.[0];
    if (opcion?.finish_reason === "stop" && !opcion.message.refusal) {
      const datos = validar(JSON.parse(opcion.message.content));
      if (datos) {
        if (banco) datos.banco_informado = banco;
        return res.json(datos);
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    if (error?.name === "APIConnectionTimeoutError")
      return res.status(504).json({ error: "Tiempo de análisis agotado." });
  }
  return res.status(502).json({ error: "No se obtuvo un análisis válido de OpenAI." });
}
