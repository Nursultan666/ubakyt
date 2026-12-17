// Book page: choose service -> master -> day -> free time -> client, then save.
import * as store from "../store.js";
import { validateBooking, freeSlots, busyRanges, dateKey, localDate, startOfDay, CATEGORIES } from "../rules.js";
import { h, $, som, dayOf, timeOf, placeholder, toast, showErrors, setBusy } from "../ui.js";

const data = { services: [], masters: [], appointments: [] };
const form = $("#bookForm");

const selectedService = () => data.services.find((s) => s.id === Number(form.service_id.value));
const selectedMaster = () => data.masters.find((m) => m.id === Number(form.master_id.value));

function fillServices() {
  const groups = CATEGORIES.map((cat) => h("optgroup", { label: cat },
    data.services.filter((s) => s.active && s.category === cat)
      .map((s) => h("option", { value: s.id }, `${s.name} · ${s.duration_min} min · ${som(s.price_som)}`))));
  form.service_id.replaceChildren(h("option", { value: "" }, "Choose a service"), ...groups.filter((g) => g.children.length));
}

function fillMasters() {
  const service = selectedService();
  const fitting = service ? data.masters.filter((m) => m.active && m.skill === service.category) : [];
  form.master_id.replaceChildren(
    h("option", { value: "" }, service ? (fitting.length ? "Choose a master" : "No master for this service") : "Choose a service first"),
    ...fitting.map((m) => h("option", { value: m.id }, m.name)));
  if (fitting.length === 1) form.master_id.value = String(fitting[0].id);
  form.master_id.disabled = fitting.length === 0;
}

function drawSlots() {
  const box = $("#slots");
  const service = selectedService();
  const master = selectedMaster();
  form.time.value = "";
  if (!service || !master || !form.date.value) {
    box.replaceChildren(placeholder("Choose a service, a master and a day to see free time."));
    drawSummary();
    return;
  }
  const slots = freeSlots(form.date.value, service.duration_min, busyRanges(master.id, data.appointments), new Date());
  if (slots.length === 0) {
    box.replaceChildren(placeholder(`${master.name} has no free time on this day. Try another day.`));
  } else {
    box.replaceChildren(...slots.map((t) => h("button", {
      type: "button", class: "slot", role: "radio", "aria-checked": "false", "data-time": t,
      onclick: (e) => pickSlot(e.currentTarget),
    }, t)));
  }
  drawSummary();
}

function pickSlot(button) {
  $("#slots").querySelectorAll(".slot").forEach((b) => b.setAttribute("aria-checked", String(b === button)));
  form.time.value = button.dataset.time;
  drawSummary();
}

function drawSummary() {
  const service = selectedService();
  const master = selectedMaster();
  const start = form.time.value ? localDate(form.date.value, form.time.value) : null;
  const rows = [
    ["Service", service ? service.name : "-"],
    ["Master", master ? master.name : "-"],
    ["When", start ? `${dayOf(start)}, ${timeOf(start)}-${timeOf(new Date(start.getTime() + service.duration_min * 60000))}` : "-"],
    ["Price", service ? som(service.price_som) : "-"],
  ];
  $("#summary").replaceChildren(...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
}

async function submit(event) {
  event.preventDefault();
  $("#confirmation").replaceChildren();
  const raw = Object.fromEntries(new FormData(form));
  raw.master_id = form.master_id.value; // disabled selects are not in FormData
  const check = validateBooking(raw, { ...data, now: new Date() });
  showErrors(form, check.errors);
  if (!check.ok) {
    toast("Please fix the marked fields. The visit was not booked.", "error");
    return;
  }
  const button = $("#bookBtn");
  setBusy(button, true, "Booking...");
  try {
    const saved = await store.addAppointment(check.value);
    data.appointments.push(saved);
    const service = selectedService();
    $("#confirmation").replaceChildren(h("div", { class: "confirm" },
      h("strong", {}, "Booked!"),
      h("p", {}, `${saved.client_name}, ${service.name} with ${selectedMaster().name}`),
      h("p", {}, `${dayOf(saved.starts_at)} at ${timeOf(saved.starts_at)} · ${som(saved.price_som)}`)));
    toast("The visit is booked.");
    form.client_name.value = "";
    form.client_phone.value = "";
    form.note.value = "";
    drawSlots();
  } catch (err) {
    toast(err.message, "error");
    if (err.code === "23P01") { // someone else took this time a moment ago
      data.appointments = await store.listAppointments(startOfDay(new Date())).catch(() => data.appointments);
      drawSlots();
      showErrors(form, { time: err.message });
    }
  } finally {
    setBusy(button, false);
  }
}

async function start() {
  const today = dateKey(new Date());
  form.date.value = today;
  form.date.min = today;
  $("#slots").replaceChildren(placeholder("Loading free time..."));
  if (!store.isConfigured) {
    $("#notice").replaceChildren(placeholder("Setup needed: add the Supabase URL and publishable key in js/config.js.", "error"));
    $("#slots").replaceChildren();
    return;
  }
  try {
    [data.services, data.masters, data.appointments] = await Promise.all([
      store.listServices(), store.listMasters(), store.listAppointments(startOfDay(new Date())),
    ]);
  } catch (err) {
    $("#notice").replaceChildren(placeholder("Could not load the salon data: " + err.message, "error"));
    $("#slots").replaceChildren();
    return;
  }
  fillServices();
  fillMasters();
  drawSlots();
  form.service_id.addEventListener("change", () => { fillMasters(); drawSlots(); });
  form.master_id.addEventListener("change", drawSlots);
  form.date.addEventListener("change", drawSlots);
  form.addEventListener("submit", submit);
}

start();
