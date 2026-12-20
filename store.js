"use strict";
class DatabaseError extends Error {
  constructor(status) { super("Base de datos no disponible"); this.status = status; }
}
function createStore(env = process.env, fetchImpl = fetch) {
  const url = new URL(env.SUPABASE_URL || "https://invalid.invalid");
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env.SUPABASE_URL || url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.password || !key || key.startsWith("sb_publishable_")) {
    throw new Error("Configura SUPABASE_URL y SUPABASE_SECRET_KEY (clave privada) en el servidor.");
  }
  // Las claves nuevas sb_secret se envían solo mediante apikey.
  const headers = { apikey: key, "Content-Type": "application/json", Prefer: "return=representation" };
  if (!key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + key;
  async function request(method, query = "", body) {
    let response;
    try {
      response = await fetchImpl(url.origin + "/rest/v1/navidad_rooms" + query, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) throw new DatabaseError(response.status);
      return await response.json();
    } catch (err) { throw err instanceof DatabaseError ? err : new DatabaseError(0); }
  }
  return {
    async check() { await request("GET", "?select=code&limit=1"); },
    async get(code) {
      const rows = await request("GET", "?select=code,revision,room&code=eq." + encodeURIComponent(code));
      return rows[0] || null;
    },
    async insert(room) {
      try { return (await request("POST", "", { code: room.code, room, revision: 0 }))[0]; }
      catch (e) { if (e instanceof DatabaseError && e.status === 409) return null; throw e; }
    },
    async replace(row, room) {
      const query = "?code=eq." + encodeURIComponent(row.code) + "&revision=eq." + encodeURIComponent(row.revision);
      return (await request("PATCH", query, { room, revision: Number(row.revision) + 1 }))[0] || null;
    }
  };
}
module.exports = { createStore, DatabaseError };
