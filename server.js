"use strict";
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const { createStore, DatabaseError } = require("./store");
const { UserError, codeOf, validCode, makeCode, makeKey, createRoom, publicRoom, draw, authorized, mutate, makeAssignments } = require("./rooms");
function createApp(store) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  app.disable("x-powered-by");
  app.use((req, res, next) => { res.set("Referrer-Policy", "no-referrer"); if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store"); next(); });
  app.use(express.static(path.join(__dirname, "public")));
  app.use(express.json({ limit: "64kb" }));
  const route = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);
  const safeCode = value => {
    const code = codeOf(value);
    if (!validCode(code)) throw new UserError(404, "Sorteo no encontrado.");
    return code;
  };
  async function getRoom(code) {
    const row = await store.get(safeCode(code));
    if (!row) throw new UserError(404, "Sorteo no encontrado.");
    return row.room;
  }
  app.get("/health", route(async (req, res) => { await store.check(); res.json({ ok: true }); }));
  app.post("/api/create", route(async (req, res) => {
    const { title, names } = req.body || {};
    for (let i = 0; i < 10; i++) {
      const room = createRoom({ code: makeCode(), title, names, adminKey: makeKey() });
      if (await store.insert(room)) return res.json({ code: room.code, adminKey: room.adminKey, room: publicRoom(room) });
    }
    throw new UserError(503, "No se pudo generar un código. Intenta de nuevo.");
  }));
  app.get("/api/room/:code", route(async (req, res) => res.json(publicRoom(await getRoom(req.params.code)))));
  app.post("/api/draw", route(async (req, res) => {
    const { code, name, generation } = req.body || {};
    const result = await mutate(store, safeCode(code), room => draw(room, name, generation));
    const visible = publicRoom(result.room);
    io.to(result.room.code).emit("updated", visible);
    res.json({ recipient: result.recipient, room: visible });
  }));
  app.get("/api/admin/:code", route(async (req, res) => {
    const room = await getRoom(req.params.code);
    if (!authorized(room, req.get("X-Admin-Key") || req.query.key)) throw new UserError(403, "Clave de administrador incorrecta.");
    res.json(publicRoom(room));
  }));
  app.post("/api/reset/:code", route(async (req, res) => {
    const result = await mutate(store, safeCode(req.params.code), room => {
      if (!authorized(room, req.body?.key)) throw new UserError(403, "No autorizado.");
      if (req.body?.generation !== room.generation) throw new UserError(409, "Actualiza el panel antes de reiniciar.");
      return { room: { ...room, assignments: makeAssignments(room.names), drawn: {}, started: false, generation: makeKey() } };
    });
    const visible = publicRoom(result.room);
    io.to(result.room.code).emit("updated", visible);
    res.json({ ok: true, room: visible });
  }));
  io.on("connection", socket => {
    socket.on("join", async value => {
      try { const room = await getRoom(value); socket.join(room.code); socket.emit("updated", publicRoom(room)); }
      catch (_) { /* No revelar información privada ni errores de BD al socket. */ }
    });
  });
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    if (err instanceof DatabaseError) {
      console.error("Error de conexión con Supabase. Estado:", err.status || "red");
      return res.status(503).json({ error: "La base de datos no está disponible temporalmente. Intenta de nuevo más tarde; no crees otro sorteo." });
    }
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Solicitud inválida." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Solicitud demasiado grande." });
    console.error("Error interno:", err.name);
    res.status(500).json({ error: "Ocurrió un error inesperado." });
  });
  return { app, server, io };
}
async function main() {
  const store = createStore();
  await store.check();
  const { server } = createApp(store);
  const port = process.env.PORT || 3000;
  server.listen(port, "0.0.0.0", () => console.log("Amigo secreto listo. Supabase conectado. Puerto:", port));
}
if (require.main === module) main().catch(err => { console.error("Inicio fallido:", err instanceof DatabaseError ? "Revisa URL, clave privada, SQL y estado del proyecto Supabase (estado " + err.status + ")." : err.message); process.exitCode = 1; });
module.exports = { createApp };
