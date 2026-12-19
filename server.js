const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data.json");

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());

let rooms = {};
try {
  if (fs.existsSync(DATA_FILE)) rooms = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch (e) { console.error("No se pudo leer data.json:", e.message); }

function save() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(rooms, null, 2));
}
function cleanName(s) { return String(s || "").trim().replace(/\s+/g, " ").slice(0, 50); }
function makeCode() { return crypto.randomBytes(3).toString("hex").toUpperCase(); }

// Fisher-Yates + rotación aleatoria: crea una permutación sin que nadie se saque a sí mismo.
function makeAssignments(names) {
  const recipients = [...names];

  for (let i = recipients.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [recipients[i], recipients[j]] = [recipients[j], recipients[i]];
  }

  const result = {};
  names.forEach((name, i) => {
    result[name] = recipients[i];
  });

  return result;
}
function publicRoom(room) {
  return {
    code: room.code,
    title: room.title,
    names: room.names,
    drawn: Object.keys(room.drawn),
    started: room.started,
    complete: Object.keys(room.drawn).length === room.names.length
  };
}
function getRoom(code) { return rooms[String(code || "").toUpperCase()]; }

app.post("/api/create", (req, res) => {
  const title = String(req.body.title || "Amigo secreto navideño").trim().slice(0, 70);
  const names = (Array.isArray(req.body.names) ? req.body.names : []).map(cleanName).filter(Boolean);
  const unique = [...new Set(names.map(n => n.toLocaleLowerCase("es")))];
  if (names.length < 3) return res.status(400).json({ error: "Agrega mínimo 3 participantes." });
  if (unique.length !== names.length) return res.status(400).json({ error: "Hay nombres repetidos. Cada participante debe tener un nombre único." });
  let code = makeCode();
  while (rooms[code]) code = makeCode();
  const adminKey = crypto.randomBytes(18).toString("hex");
  rooms[code] = {
    code, title, names,
    assignments: makeAssignments(names),
    drawn: {},
    started: false,
    adminKey,
    createdAt: new Date().toISOString()
  };
  save();
  res.json({ code, adminKey, room: publicRoom(rooms[code]) });
});

app.get("/api/room/:code", (req, res) => {
  const room = getRoom(req.params.code);
  if (!room) return res.status(404).json({ error: "No encontramos ese sorteo." });
  res.json(publicRoom(room));
});

app.post("/api/draw", (req, res) => {
  const room = getRoom(req.body.code);
  if (!room) return res.status(404).json({ error: "Sorteo no encontrado." });
  const name = cleanName(req.body.name);
  const key = room.names.find(n => n.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
  if (!key) return res.status(400).json({ error: "Ese nombre no está en la lista de participantes." });
  if (room.drawn[key]) return res.status(409).json({ error: "Este participante ya realizó su sorteo." });
  room.started = true;
  const recipient = room.assignments[key];
  room.drawn[key] = { recipient, at: new Date().toISOString() };
  save();
  io.to(room.code).emit("updated", publicRoom(room));
  res.json({ recipient, room: publicRoom(room) });
});

app.get("/api/admin/:code", (req, res) => {
  const room = getRoom(req.params.code);
  if (!room) return res.status(404).json({ error: "Sorteo no encontrado." });
  if (req.query.key !== room.adminKey) return res.status(403).json({ error: "Clave de administrador incorrecta." });
  res.json({ ...publicRoom(room), adminKey: room.adminKey, assignments: room.drawn });
});

app.post("/api/reset/:code", (req, res) => {
  const room = getRoom(req.params.code);
  if (!room) return res.status(404).json({ error: "Sorteo no encontrado." });
  if (req.body.key !== room.adminKey) return res.status(403).json({ error: "No autorizado." });
  room.assignments = makeAssignments(room.names);
  room.drawn = {};
  room.started = false;
  save();
  io.to(room.code).emit("updated", publicRoom(room));
  res.json({ ok: true, room: publicRoom(room) });
});

io.on("connection", socket => {
  socket.on("join", code => {
    const room = getRoom(code);
    if (room) socket.join(room.code);
  });
});

const host = "0.0.0.0";
server.listen(PORT, host, () => console.log(`Amigo secreto listo en http://localhost:${PORT}`));
