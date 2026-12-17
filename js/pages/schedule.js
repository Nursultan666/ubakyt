// Schedule page: one day by master, change status, search clients on all days.
import * as store from "../store.js";
import { allowedStatuses, dateKey, normalizePhone } from "../rules.js";
import { h, $, som, timeOf, dayOf, placeholder, toast, statusBadge } from "../ui.js";

const data = { services: [], masters: [], appointments: [] };
const dayInput = $("#day");
const board = $("#board");

const serviceById = (id) => data.services.find((s) => s.id === id) || { name: "Unknown service" };
const masterById = (id) => data.masters.find((m) => m.id === id) || { name: "Unknown master" };

const ACTION_TEXT = { Done: "Done", "No-show": "No-show", Cancelled: "Cancel" };

function visitCard(a, showDay) {
  const actions = allowedStatuses(a, new Date());
  return h("li", { class: "visit " + a.status.toLowerCase().replace(/[^a-z]/g, "") },
    h("div", { class: "visit-time" }, showDay ? dayOf(a.starts_at) + " " : "", timeOf(a.starts_at), h("small", {}, "–" + timeOf(a.ends_at))),
    h("div", { class: "visit-main" },
      h("strong", {}, a.client_name),
      h("span", {}, serviceById(a.service_id).name + (showDay ? " · " + masterById(a.master_id).name : "")),
      h("a", { href: "tel:" + a.client_phone, class: "phone" }, a.client_phone),
      a.note ? h("em", {}, a.note) : null),
    h("div", { class: "visit-side" },
      h("span", { class: "price" }, som(a.price_som)),
      statusBadge(a.status),
      actions.length ? h("div", { class: "actions" }, actions.map((st) =>
        h("button", { type: "button", class: "btn btn-small " + (st === "Cancelled" ? "btn-danger" : st === "Done" ? "btn-main" : ""), onclick: (e) => change(a, st, e.currentTarget) }, ACTION_TEXT[st]))) : null));
}

function render() {
  const text = $("#search").value.trim().toLowerCase();
  const masterId = Number($("#masterFilter").value) || null;

  // search mode: all days
  if (text) {
    const phoneText = normalizePhone(text) || text.replace(/\s/g, "");
    const found = data.appointments
      .filter((a) => a.client_name.toLowerCase().includes(text) || a.client_phone.includes(phoneText))
      .filter((a) => !masterId || a.master_id === masterId)
      .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
    $("#dayStats").textContent = `Found ${found.length} visit(s) for "${$("#search").value.trim()}".`;
    board.replaceChildren(found.length ? h("ul", { class: "visits" }, found.map((a) => visitCard(a, true))) : placeholder("No client with this name or phone."));
    return;
  }

  // day mode
  const key = dayInput.value;
  const day = data.appointments.filter((a) => dateKey(new Date(a.starts_at)) === key && (!masterId || a.master_id === masterId));
  const done = day.filter((a) => a.status === "Done");
  $("#dayStats").textContent = `${dayOf(key + "T12:00")}: ${day.filter((a) => a.status !== "Cancelled").length} visits · ` +
    `${done.length} done · ${som(done.reduce((s, a) => s + a.price_som, 0))} earned`;

  if (day.length === 0) {
    board.replaceChildren(placeholder("No visits on this day."));
    return;
  }
  const masters = data.masters.filter((m) => day.some((a) => a.master_id === m.id));
  board.replaceChildren(h("div", { class: "board" }, masters.map((m) =>
    h("section", { class: "panel lane" },
      h("h2", {}, m.name, h("small", {}, m.skill)),
      h("ul", { class: "visits" }, day.filter((a) => a.master_id === m.id).map((a) => visitCard(a, false)))))));
}

async function change(appointment, status, button) {
  if (status === "Cancelled" && !confirm(`Cancel the visit of ${appointment.client_name} at ${timeOf(appointment.starts_at)}?`)) return;
  button.disabled = true;
  try {
    const updated = await store.setStatus(appointment.id, status);
    data.appointments = data.appointments.map((a) => (a.id === updated.id ? updated : a));
    toast(`${updated.client_name}: ${updated.status}.`);
    render();
  } catch (err) {
    toast("Could not change the status: " + err.message, "error");
    button.disabled = false;
  }
}

function moveDay(days) {
  const d = new Date(dayInput.value + "T12:00");
  d.setDate(d.getDate() + days);
  dayInput.value = dateKey(d);
  render();
}

async function start() {
  dayInput.value = dateKey(new Date());
  board.replaceChildren(placeholder("Loading the schedule..."));
  if (!store.isConfigured) {
    $("#notice").replaceChildren(placeholder("Setup needed: add the Supabase URL and publishable key in js/config.js.", "error"));
    board.replaceChildren();
    return;
  }
  try {
    [data.services, data.masters, data.appointments] = await Promise.all([store.listServices(), store.listMasters(), store.listAppointments()]);
  } catch (err) {
    board.replaceChildren(placeholder("Could not load the schedule: " + err.message, "error"));
    return;
  }
  data.masters.forEach((m) => $("#masterFilter").append(h("option", { value: m.id }, m.name)));
  $("#prevDay").addEventListener("click", () => moveDay(-1));
  $("#nextDay").addEventListener("click", () => moveDay(1));
  $("#today").addEventListener("click", () => { dayInput.value = dateKey(new Date()); render(); });
  dayInput.addEventListener("change", render);
  $("#masterFilter").addEventListener("change", render);
  $("#search").addEventListener("input", render);
  render();
}

start();
