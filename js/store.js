// store.js - the only file that talks to the database (Supabase).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

export const isConfigured = SUPABASE_URL.startsWith("https://") && !SUPABASE_KEY.startsWith("PASTE_");
const db = isConfigured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

/** Database error -> sentence for a person */
function explain(error) {
  switch (error.code) {
    case "23P01": return "This master is already busy at that time. Please choose another time.";
    case "23505": return "Something with this name already exists.";
    case "23514": return "One of the values is not allowed.";
    case "23503": return "The chosen service or master does not exist any more.";
    case "42501": return "This action is not allowed.";
    case "PGRST116": return "This record was changed by someone else. Reload the page.";
    default:
      if (/fetch|network/i.test(error.message || "")) return "No internet connection to the database.";
      return error.message || "Unknown database error.";
  }
}

async function call(request) {
  if (!db) throw new Error("The app is not connected yet: add the Supabase URL and key in js/config.js.");
  const { data, error } = await request;
  if (error) {
    const err = new Error(explain(error));
    err.code = error.code;
    throw err;
  }
  return data;
}

// ---------- services ----------
export const listServices = () => call(db.from("services").select("*").order("category").order("name"));
export const addService = (s) => call(db.from("services").insert(s).select().single());
export const updateService = (id, s) => call(db.from("services").update(s).eq("id", id).select().single());

// ---------- masters ----------
export const listMasters = () => call(db.from("masters").select("*").order("name"));
export const addMaster = (m) => call(db.from("masters").insert(m).select().single());
export const updateMaster = (id, m) => call(db.from("masters").update(m).eq("id", id).select().single());

// ---------- appointments ----------
/** All appointments, or only those starting from a date (Date object) */
export function listAppointments(from) {
  let q = db ? db.from("appointments").select("*") : null;
  if (q && from) q = q.gte("starts_at", from.toISOString());
  return call(q ? q.order("starts_at") : null);
}
export const addAppointment = (a) => call(db.from("appointments").insert(a).select().single());
export const setStatus = (id, status) =>
  call(db.from("appointments").update({ status }).eq("id", id).eq("status", "Booked").select().single());
