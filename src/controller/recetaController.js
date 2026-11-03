import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export const analizarReceta = async (req, res) => {
  console.log("analizando receta...");
  try {
    if (!req.file) {
      console.log("No se recibió ninguna imagen.");
      return res
        .status(400)
        .json({ success: false, error: "No se recibió ninguna imagen." });
    }

    // Convertimos el buffer binario de la imagen a un string Base64
    const imagenBase64 = req.file.buffer.toString("base64");

    // Armamos el Data URL combinando el tipo de archivo (jpg, png, etc) con el string Base64
    const dataUrl = `data:${req.file.mimetype};base64,${imagenBase64}`;
    // ==========================================

    // 3. Llamar a la API de OpenAI usando GPT-4o
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Eres un asistente experto en optometría y oftalmología. Extrae datos clínicos de recetas de anteojos de forma ultra-precisa.
    
    REGLAS DE FORMATO:
    1. Signos obligatorios (+/-) en ESFERA y CILINDRO.
    2. Formato con dos decimales siempre (ej. "+1.25", "-2.00").
    3. Campos vacíos o "Neutro" deben ser null.
    4. Extrae el nombre del paciente y del médico si figuran.

    REGLAS DE ANÁLISIS:
    5. Analiza minuciosamente si la receta es para "LEJOS", "CERCA" o "AMBOS" (ya sea por etiquetas de texto o por el tipo de graduación).
    6. Si la receta es EXCLUSIVAMENTE de lejos, llena 'graduacion_lejos' y deja todos los campos internos de 'graduacion_cerca' como null.
    7. Si la receta es EXCLUSIVAMENTE de cerca (ej: "Lentes para cerca" o esferas positivas altas sin marcas de lejos), llena 'graduacion_cerca' y deja todos los campos internos de 'graduacion_lejos' como null.
    8. Si la receta contiene tablas o datos independientes para ambos usos (o una tabla de lejos con su respectiva "ADICIÓN"), distribuye los valores correspondientes en ambos bloques según corresponda.`,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Analiza la imagen y devuelve estrictamente este JSON:
        {
          "paciente_nombre": "string o null",
          "medico_nombre": "string o null",
          "graduacion_lejos": {
            "ojo_derecho": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "ojo_izquierdo": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "dp": "string o null"
          },
          "graduacion_cerca": {
            "ojo_derecho": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "ojo_izquierdo": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "dp": "string o null"
          },
          "adicion": "string o null",
          "tipo_lente": "string o null",
          "observaciones": "string o null"
        }`,
            },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      temperature: 0.0,
    });

    // --- NUEVA VALIDACIÓN DE SEGURIDAD ---
    // Imprime la respuesta completa en la consola para auditarla si falla
    console.log(
      "Respuesta cruda de OpenAI:",
      JSON.stringify(response, null, 2),
    );

    if (
      !response.choices ||
      !response.choices[0] ||
      !response.choices[0].message
    ) {
      console.log("La estructura de respuesta de OpenAI no es la esperada.");
      throw new Error(
        "La estructura de respuesta de OpenAI no es la esperada.",
      );
    }

    // Forma segura y moderna de acceder al contenido
    const contenidoTexto = response.choices[0].message.content;

    if (!contenidoTexto) {
      console.log("El contenido del mensaje devuelto por OpenAI está vacío.");
      throw new Error(
        "El contenido del mensaje devuelto por OpenAI está vacío.",
      );
    }

    const datosReceta = JSON.parse(contenidoTexto);
    return res.status(200).json({ success: true, data: datosReceta });
  } catch (error) {
    console.error("Error en Microservicio de IA:", error);
    return res
      .status(500)
      .json({ success: false, error: "Error al procesar la imagen con IA." });
  }
};
export const analizarRecetaBase64 = async (req, res) => {
  console.log("analizando receta...");
  try {
    const { imagen_base64 } = req.body;
    if (!imagen_base64) {
      return res.status(400).json({
        success: false,
        error: "No se recibió ninguna imagen en Base64.",
      });
    }

    // Armamos el Data URL combinando el tipo de archivo (jpg, png, etc) con el string Base64
    const dataUrl = imagen_base64.startsWith("data:")
      ? imagen_base64
      : `data:image/jpeg;base64,${imagen_base64}`;
    // ==========================================

    // 3. Llamar a la API de OpenAI usando GPT-4o
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Eres un asistente experto en optometría y oftalmología. Extrae datos clínicos de recetas de anteojos de forma ultra-precisa.
    
    REGLAS DE FORMATO:
    1. Signos obligatorios (+/-) en ESFERA y CILINDRO.
    2. Formato con dos decimales siempre (ej. "+1.25", "-2.00").
    3. Campos vacíos o "Neutro" deben ser null.
    4. Extrae el nombre del paciente y del médico si figuran.

    REGLAS DE ANÁLISIS:
    5. Analiza minuciosamente si la receta es para "LEJOS", "CERCA" o "AMBOS" (ya sea por etiquetas de texto o por el tipo de graduación).
    6. Si la receta es EXCLUSIVAMENTE de lejos, llena 'graduacion_lejos' y deja todos los campos internos de 'graduacion_cerca' como null.
    7. Si la receta es EXCLUSIVAMENTE de cerca (ej: "Lentes para cerca" o esferas positivas altas sin marcas de lejos), llena 'graduacion_cerca' y deja todos los campos internos de 'graduacion_lejos' como null.
    8. Si la receta contiene tablas o datos independientes para ambos usos (o una tabla de lejos con su respectiva "ADICIÓN"), distribuye los valores correspondientes en ambos bloques según corresponda.`,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Analiza la imagen y devuelve estrictamente este JSON:
        {
          "paciente_nombre": "string o null",
          "medico_nombre": "string o null",
          "graduacion_lejos": {
            "ojo_derecho": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "ojo_izquierdo": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "dp": "string o null"
          },
          "graduacion_cerca": {
            "ojo_derecho": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "ojo_izquierdo": { "esfera": "string o null", "cilindro": "string o null", "eje": "string o null" },
            "dp": "string o null"
          },
          "adicion": "string o null",
          "tipo_lente": "string o null",
          "observaciones": "string o null"
        }`,
            },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      temperature: 0.1,
    });

    // --- NUEVA VALIDACIÓN DE SEGURIDAD ---
    // Imprime la respuesta completa en la consola para auditarla si falla
    console.log(
      "Respuesta cruda de OpenAI:",
      JSON.stringify(response, null, 2),
    );

    if (
      !response.choices ||
      !response.choices[0] ||
      !response.choices[0].message
    ) {
      console.log("La estructura de respuesta de OpenAI no es la esperada.");
      throw new Error(
        "La estructura de respuesta de OpenAI no es la esperada.",
      );
    }

    // Forma segura y moderna de acceder al contenido
    const contenidoTexto = response.choices[0].message.content;

    console.log("Contenido del mensaje devuelto por OpenAI:", contenidoTexto);

    if (!contenidoTexto) {
      console.log("El contenido del mensaje devuelto por OpenAI está vacío.");
      throw new Error(
        "El contenido del mensaje devuelto por OpenAI está vacío.",
      );
    }

    const datosReceta = JSON.parse(contenidoTexto);
    return res.status(200).json({ success: true, data: datosReceta });
  } catch (error) {
    console.error("Error en Microservicio de IA:", error);
    return res
      .status(500)
      .json({ success: false, error: "Error al procesar la imagen con IA." });
  }
};
