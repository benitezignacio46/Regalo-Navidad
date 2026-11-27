// ============================================================
//  Servidor del Regalo Navideño
//  - Sirve la página (carpeta /public)
//  - POST /reclamar  → asigna el rol de Discord con tu bot
//  Requiere Node 18+ (usa fetch nativo).
// ============================================================
require("dotenv").config();
const express = require("express");
const rateLimit = require("express-rate-limit");

const { DISCORD_TOKEN, GUILD_ID, ROLE_ID, PORT = 3000 } = process.env;

// Si falta algo en el .env, avisamos al arrancar y salimos
for (const [k, v] of Object.entries({ DISCORD_TOKEN, GUILD_ID, ROLE_ID })) {
  if (!v) {
    console.error(`❌ Falta ${k} en el archivo .env (copia .env.example a .env y complétalo)`);
    process.exit(1);
  }
}

const DISCORD_API = "https://discord.com/api/v10";
const headers = {
  Authorization: `Bot ${DISCORD_TOKEN}`,
  "Content-Type": "application/json",
  "User-Agent": "RegaloNavidad (https://github.com, 1.0)",
};

const app = express();
app.set("trust proxy", 1); // necesario detrás de Render/Railway/etc. para ver la IP real
app.use(express.json({ limit: "1kb" }));
app.use(express.static("public")); // sirve public/index.html

// Límite anti-abuso: 10 intentos cada 15 minutos por IP
app.use(
  "/reclamar",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: "Demasiados intentos. Prueba más tarde." },
  })
);

app.post("/reclamar", async (req, res) => {
  const userId = String(req.body?.userId ?? "").trim();

  // Misma validación que la página: 17 a 20 dígitos
  if (!/^\d{17,20}$/.test(userId)) {
    return res.status(400).json({ ok: false, error: "ID inválido" });
  }

  try {
    // 1) ¿Está en el servidor? ¿Ya tiene el rol?
    const miembro = await fetch(`${DISCORD_API}/guilds/${GUILD_ID}/members/${userId}`, { headers });

    if (miembro.status === 404) {
      return res.status(404).json({ ok: false, error: "Ese usuario no está en el servidor" });
    }
    if (!miembro.ok) {
      console.error("Error al consultar miembro:", miembro.status, await miembro.text());
      return res.status(502).json({ ok: false, error: "Error al hablar con Discord" });
    }

    const datos = await miembro.json();
    if (datos.roles?.includes(ROLE_ID)) {
      // Ya lo tenía: lo tratamos como éxito para que la página muestre el mensaje de listo
      return res.json({ ok: true, yaLoTenia: true });
    }

    // 2) Asignar el rol
    const put = await fetch(`${DISCORD_API}/guilds/${GUILD_ID}/members/${userId}/roles/${ROLE_ID}`, {
      method: "PUT",
      headers,
    });

    if (put.status === 204) {
      console.log(`🎁 Rol entregado a ${userId}`);
      return res.json({ ok: true });
    }

    // 403 casi siempre = el rol del bot está por debajo del rol navideño, o falta "Gestionar roles"
    console.error("Error al asignar rol:", put.status, await put.text());
    return res.status(502).json({ ok: false, error: "No se pudo asignar el rol" });
  } catch (err) {
    console.error("Error inesperado:", err);
    return res.status(500).json({ ok: false, error: "Error interno" });
  }
});

app.listen(PORT, () => console.log(`🎄 Servidor listo en http://localhost:${PORT}`));
