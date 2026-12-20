"use strict";
const crypto = require("crypto");
class UserError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const cleanName = s => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 50);
const normal = s => cleanName(s).toLocaleLowerCase("es");
const codeOf = s => String(s ?? "").trim().toUpperCase();
const validCode = s => /^[A-Z0-9]{6}$/.test(s);
const makeCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const makeKey = () => crypto.randomBytes(18).toString("hex");
const has = (obj, key) => Object.hasOwn(obj, key);
function validateNames(raw) {
  if (!Array.isArray(raw) || raw.some(n => typeof n !== "string")) throw new UserError(400, "La lista de participantes no es válida.");
  const names = raw.map(cleanName).filter(Boolean);
  if (names.length < 3 || names.length > 200) throw new UserError(400, "Agrega entre 3 y 200 participantes.");
  if (new Set(names.map(normal)).size !== names.length) throw new UserError(400, "Hay nombres repetidos. Cada participante debe tener un nombre único.");
  return names;
}
function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; --i) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function makeAssignments(names, known = []) {
  if (!Array.isArray(known)) throw new UserError(400, "Las asignaciones conocidas deben ser una lista.");
  const byName = new Map(names.map(n => [normal(n), n]));
  const fixed = new Map(), used = new Set();
  for (const pair of known) {
    const from = byName.get(normal(pair?.participante));
    const to = byName.get(normal(pair?.destinatario));
    if (!from || !to || from === to || fixed.has(from) || used.has(to)) {
      throw new UserError(400, "Asignaciones conocidas incompatibles: revisa nombres, autoasignaciones y destinatarios repetidos.");
    }
    fixed.set(from, to); used.add(to);
  }
  const pending = names.filter(n => !fixed.has(n));
  const free = names.filter(n => !used.has(n));
  // Emparejamiento bipartito: conserva pares fijos y busca una solución completa.
  // El orden aleatorio no pretende ser una muestra uniforme de todas las permutaciones.
  const candidates = new Map(pending.map(n => [n, shuffle(free.filter(r => r !== n))]));
  const owner = new Map();
  function augment(n, seen) {
    for (const r of candidates.get(n)) {
      if (seen.has(r)) continue;
      seen.add(r);
      if (!owner.has(r) || augment(owner.get(r), seen)) { owner.set(r, n); return true; }
    }
    return false;
  }
  for (const n of shuffle(pending)) {
    if (!augment(n, new Set())) throw new UserError(400, "No es posible completar el sorteo respetando todos los pares conocidos. No se guardó nada.");
  }
  return Object.fromEntries([...fixed, ...Array.from(owner, ([to, from]) => [from, to])]);
}
function createRoom({ code, title, names, adminKey, known = [] }) {
  const validated = validateNames(names);
  const assignments = makeAssignments(validated, known);
  const drawn = Object.fromEntries(known.map(pair => {
    const name = validated.find(n => normal(n) === normal(pair.participante));
    return [name, { recipient: assignments[name], at: new Date().toISOString(), recovered: true }];
  }));
  return {
    code, title: String(title || "Amigo secreto navideño").trim().slice(0, 70) || "Amigo secreto navideño",
    names: validated, assignments, drawn, started: known.length > 0, adminKey,
    generation: makeKey(), createdAt: new Date().toISOString()
  };
}
function publicRoom(room) {
  return { code: room.code, title: room.title, names: room.names, drawn: Object.keys(room.drawn),
    started: room.started, generation: room.generation, complete: Object.keys(room.drawn).length === room.names.length };
}
function draw(room, name, generation) {
  if (generation && generation !== room.generation) throw new UserError(409, "El sorteo cambió. Actualiza la página.");
  const key = room.names.find(n => normal(n) === normal(name));
  if (!key) throw new UserError(400, "Ese nombre no está en la lista de participantes.");
  if (has(room.drawn, key)) throw new UserError(409, "Este participante ya realizó su sorteo.");
  const recipient = room.assignments[key];
  const drawn = { ...room.drawn, [key]: { recipient, at: new Date().toISOString() } };
  return { room: { ...room, drawn, started: true }, recipient };
}
function authorized(room, key) {
  return typeof key === "string" && key.length === room.adminKey.length &&
    Buffer.byteLength(key) === Buffer.byteLength(room.adminKey) &&
    crypto.timingSafeEqual(Buffer.from(key), Buffer.from(room.adminKey));
}
async function mutate(store, code, transform) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const row = await store.get(code);
    if (!row) throw new UserError(404, "Sorteo no encontrado.");
    const result = transform(row.room);
    if (await store.replace(row, result.room)) return result;
  }
  throw new UserError(503, "El sorteo está ocupado. Actualiza la página e inténtalo nuevamente.");
}
module.exports = { UserError, cleanName, codeOf, validCode, makeCode, makeKey, validateNames, makeAssignments, createRoom, publicRoom, draw, authorized, mutate };
