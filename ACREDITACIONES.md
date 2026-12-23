# Análisis de acreditaciones

Con Node.js 22.17 y npm, ejecutar `npm ci`, configurar el archivo local `.env` y
arrancar con `node server.js`. Ejecutar `npm test` para las pruebas HTTP con
imágenes sintéticas y OpenAI simulado, sin credenciales reales.

| Variable | Uso |
| --- | --- |
| OPENAI_API_KEY | Obligatoria para el servicio, solo en el servidor |
| PORT | Puerto HTTP, por defecto 4000 |
| ACREDITACIONES_MAX_BYTES | Máximo por archivo, por defecto 5242880 (5 MiB) |
| ACREDITACIONES_TIMEOUT_MS | Plazo desde la entrada a la ruta, por defecto 60000 ms |

Los dos límites son enteros positivos. La ruta de recetas conserva sus propios límites.

## POST /api/acreditaciones/analizar

Enviar un único archivo en el campo `imagen` de `multipart/form-data`. Opcionalmente
enviar `banco` (1 a 80 caracteres). Se devuelve como `banco_informado` solo si se
proporciona y se mantiene separado de la lectura visual de `banco_detectado`.
Admite image/jpeg, image/png e image/webp estáticos, hasta 25 millones
de píxeles. Se comprueban el MIME declarado, el formato real y la decodificación.

```powershell
curl.exe -F "imagen=@pantalla.jpg" -F "banco=Banco Credicoop" http://localhost:4000/api/acreditaciones/analizar
```

Ejemplo ficticio de respuesta HTTP 200

```json
{
  "banco_detectado": null,
  "banco_informado": "Banco Credicoop",
  "movimientos": [
    {
      "fila": 1,
      "fecha": "2026-12-18",
      "hora": "11:40:03",
      "monto": "125450.75",
      "debito": "0.00",
      "credito": "125450.75",
      "saldo": "130000.00",
      "codigo": "001",
      "saldo_coincide": null,
      "descripcion": "TRANSFERENCIA",
      "referencia": null,
      "tipo_movimiento": "ACREDITACION",
      "confianza": "media",
      "advertencias": ["Referencia parcialmente oculta"]
    }
  ],
  "observaciones": [],
  "cantidad_movimientos": 1
}
```

Salvo banco_informado, todos los campos son obligatorios. Banco, fecha, hora, monto, descripción y
referencia admiten null. La fecha usa YYYY-MM-DD y la hora HH:mm:ss. El monto
es texto con signo negativo opcional y dos decimales. La referencia se conserva
como texto. El tipo admite ACREDITACION, TRANSFERENCIA, DEPOSITO, DEBITO o
DESCONOCIDO. La confianza (alta, media o baja) es cualitativa, sin calibración
estadística. Advertencias y observaciones son listas de textos.
Las filas son enteros positivos en orden visual creciente. Pueden quedar saltos
por filas omitidas. El conteo debe coincidir con la longitud del array.
Sin movimientos reconocibles se devuelve HTTP 200, movimientos vacío, conteo cero
y una explicación en observaciones.

## Interpretación de columnas

Débito, crédito y saldo son textos decimales o null. El código es texto o null.
En tablas separadas el servidor clasifica por columna, conservando el signo.
Un crédito positivo con débito cero es ACREDITACION. Un débito distinto de cero
con crédito cero es DEBITO. Los casos ambiguos quedan como DESCONOCIDO con
monto null, confianza baja y advertencia. Para tablas de importe único se conserva
la lectura original del monto y tipo, sin comprobación de saldo.

El servidor compara en centavos los saldos consecutivos en ambos sentidos y usa
el orden con más coincidencias. En empate se abstiene. saldo_coincide es true
si la diferencia concuerda, false si discrepa y null si falta evidencia.
La discrepancia reduce la confianza y requiere revisar ambas filas. No se
corrigen importes por diferencia ni se garantiza la exactitud de otros campos.
Las imágenes de lado mayor inferior a 1024 píxeles se amplían y se normaliza
su contraste antes del análisis.

## Ejemplo desde otro backend Express

Con Node.js 22, Express y Multer instalados, en un módulo donde ya existe app
y el backend tiene su propio manejo de errores de Multer.

```js
import multer from "multer";

const carga = multer({ storage: multer.memoryStorage(), limits: {
  fileSize: 5242880, files: 1, fields: 1, fieldSize: 256,
} });
app.post("/revisar", carga.single("imagen"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Falta imagen" });
  const body = new FormData();
  if (req.body.banco) body.append("banco", req.body.banco);
  body.append("imagen", new Blob([req.file.buffer], { type: req.file.mimetype }), "foto");
  try {
    const r = await fetch("http://localhost:4000/api/acreditaciones/analizar", {
      method: "POST", body, signal: AbortSignal.timeout(65000),
    });
    const datos = await r.json();
    return res.status(r.status).json(datos);
  } catch {
    return res.status(502).json({ error: "Servicio de análisis no disponible" });
  }
});
```

## Errores y límites

Los errores de la ruta devuelven `{"error":"mensaje"}`.

| HTTP | Motivo |
| --- | --- |
| 400 | Carga inválida, archivo ausente, vacío o campos adicionales |
| 408 | Se agotó el tiempo durante la carga |
| 413 | Archivo por encima del límite |
| 415 | MIME no admitido, formato discordante o animación detectada |
| 422 | Imagen dañada, indescifrable o con demasiados píxeles |
| 502 | Fallo de OpenAI, rechazo, respuesta truncada o datos inválidos, incluidas filas repetidas |
| 504 | Se agotó el tiempo de análisis |

La imagen se envía a OpenAI (GPT-4o). El módulo bancario no registra el contenido
en consola ni escribe en disco o base de datos. El servicio carece de autenticación
y límites de frecuencia. Restringir su acceso antes de exponerlo a terceros.
Revisar los datos antes de utilizarlos. Reflejos, baja resolución o columnas
desalineadas pueden producir errores incluso con JSON válido. Solo se detectan
duplicados por número de fila dentro de la respuesta. No se concilian registros
ni se decide qué movimientos registrar.
