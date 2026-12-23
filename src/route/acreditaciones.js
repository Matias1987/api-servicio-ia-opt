import { Router } from "express";
import multer from "multer";
import { analizar, formatos } from "../controller/acreditaciones.js";

function limite(nombre, valor) {
  const n = Number(process.env[nombre] ?? valor);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new Error(nombre + " inválido");
  return n;
}

const timeout = limite("ACREDITACIONES_TIMEOUT_MS", 60000);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: limite("ACREDITACIONES_MAX_BYTES", 5 * 1024 * 1024),
    files: 1, fields: 1, fieldSize: 256, parts: 2,
  },
  fileFilter: (req, file, cb) => cb(formatos.has(file.mimetype) ? null : new Error("mime"), true),
}).single("imagen");

const router = Router();
router.post("/analizar", (req, res) => {
  const abort = new AbortController();
  const timer = setTimeout(() => {
    abort.abort();
    if (!req.complete) res.set("Connection", "close");
    res.status(req.complete ? 504 : 408).json({ error: "Tiempo de solicitud agotado." });
  }, timeout);
  res.once("close", () => {
    clearTimeout(timer);
    abort.abort();
  });

  upload(req, res, error => {
    if (abort.signal.aborted) return;
    if (error?.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({ error: "La imagen supera el tamaño permitido." });
    if (error?.message === "mime")
      return res.status(415).json({ error: "Se requiere JPEG, PNG o WebP." });
    if (error || !req.file?.size)
      return res.status(400).json({ error: "Envíe una sola imagen en el campo imagen." });
    const banco = req.body.banco;
    if (Object.keys(req.body).some(k => k !== "banco") ||
        (banco !== undefined && (typeof banco !== "string" ||
          !/^[\p{L}\p{M}\d .&'()-]{1,80}$/u.test(banco.trim()))))
      return res.status(400).json({ error: "Banco inválido o campo inesperado." });
    return analizar(req.file, res, abort.signal, banco?.trim());
  });
});

export default router;
