// Services & team page: add and edit services and masters.
import * as store from "../store.js";
import { validateService, validateMaster, CATEGORIES } from "../rules.js";
import { h, $, som, placeholder, toast, showErrors, setBusy } from "../ui.js";

const data = { services: [], masters: [] };
let editingServiceId = null;
let editingMasterId = null;

const serviceForm = $("#serviceForm");
const masterForm = $("#masterForm");

// ---------- services ----------

function drawServices() {
  const cat = $("#categoryFilter").value;
  const list = data.services.filter((s) => !cat || s.category === cat);
  if (list.length === 0) {
    $("#serviceList").replaceChildren(placeholder(data.services.length ? "No services in this category." : "No services yet. Add the first one."));
    return;
  }
  $("#serviceList").replaceChildren(h("ul", { class: "items" }, list.map((s) =>
    h("li", { class: s.active ? "" : "off" },
      h("div", {}, h("strong", {}, s.name), h("span", { class: "muted" }, `${s.category} · ${s.duration_min} min`)),
      h("span", { class: "price" }, som(s.price_som)),
      s.active ? null : h("span", { class: "tag" }, "off"),
      h("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => openService(s) }, "Edit")))));
}

function openService(s) {
  editingServiceId = s ? s.id : null;
  $("#serviceFormTitle").textContent = s ? "Edit: " + s.name : "New service";
  serviceForm.name.value = s ? s.name : "";
  serviceForm.category.value = s ? s.category : CATEGORIES[0];
  serviceForm.duration_min.value = String(s ? s.duration_min : 60);
  serviceForm.price_som.value = s ? s.price_som : "";
  serviceForm.active.checked = s ? s.active : true;
  showErrors(serviceForm, {});
  serviceForm.hidden = false;
  serviceForm.name.focus();
}

async function saveService(event) {
  event.preventDefault();
  const check = validateService({
    name: serviceForm.name.value,
    category: serviceForm.category.value,
    duration_min: serviceForm.duration_min.value,
    price_som: serviceForm.price_som.value,
    active: serviceForm.active.checked,
  });
  showErrors(serviceForm, check.errors);
  if (!check.ok) { toast("Please fix the marked fields. Nothing was saved.", "error"); return; }
  const button = $("#saveService");
  setBusy(button, true, "Saving...");
  try {
    if (editingServiceId) {
      const saved = await store.updateService(editingServiceId, check.value);
      data.services = data.services.map((s) => (s.id === saved.id ? saved : s));
      toast(saved.name + " was updated. New bookings use the new price.");
    } else {
      const saved = await store.addService(check.value);
      data.services.push(saved);
      toast(saved.name + " was added.");
    }
    data.services.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    serviceForm.hidden = true;
    drawServices();
  } catch (err) {
    toast("Could not save: " + err.message, "error");
  } finally {
    setBusy(button, false);
  }
}

// ---------- masters ----------

function drawMasters() {
  if (data.masters.length === 0) { $("#masterList").replaceChildren(placeholder("No masters yet. Add the first one.")); return; }
  $("#masterList").replaceChildren(h("ul", { class: "items" }, data.masters.map((m) =>
    h("li", { class: m.active ? "" : "off" },
      h("div", {}, h("strong", {}, m.name), h("span", { class: "muted" }, m.skill)),
      m.active ? h("span", { class: "tag ok" }, "working") : h("span", { class: "tag" }, "off"),
      h("button", { type: "button", class: "btn btn-ghost btn-small", onclick: () => openMaster(m) }, "Edit")))));
}

function openMaster(m) {
  editingMasterId = m ? m.id : null;
  $("#masterFormTitle").textContent = m ? "Edit: " + m.name : "New master";
  masterForm.name.value = m ? m.name : "";
  masterForm.skill.value = m ? m.skill : CATEGORIES[0];
  masterForm.active.checked = m ? m.active : true;
  showErrors(masterForm, {});
  masterForm.hidden = false;
  masterForm.name.focus();
}

async function saveMaster(event) {
  event.preventDefault();
  const check = validateMaster({ name: masterForm.name.value, skill: masterForm.skill.value, active: masterForm.active.checked });
  showErrors(masterForm, check.errors);
  if (!check.ok) { toast("Please fix the marked fields. Nothing was saved.", "error"); return; }
  const button = $("#saveMaster");
  setBusy(button, true, "Saving...");
  try {
    if (editingMasterId) {
      const saved = await store.updateMaster(editingMasterId, check.value);
      data.masters = data.masters.map((m) => (m.id === saved.id ? saved : m));
      toast(saved.name + " was updated.");
    } else {
      const saved = await store.addMaster(check.value);
      data.masters.push(saved);
      toast(saved.name + " was added.");
    }
    data.masters.sort((a, b) => a.name.localeCompare(b.name));
    masterForm.hidden = true;
    drawMasters();
  } catch (err) {
    toast("Could not save: " + err.message, "error");
  } finally {
    setBusy(button, false);
  }
}

// ---------- start ----------

async function start() {
  CATEGORIES.forEach((c) => {
    serviceForm.category.append(h("option", { value: c }, c));
    masterForm.skill.append(h("option", { value: c }, c));
    $("#categoryFilter").append(h("option", { value: c }, c));
  });
  for (let m = 15; m <= 240; m += 15) serviceForm.duration_min.append(h("option", { value: m }, m + " min"));

  $("#serviceList").replaceChildren(placeholder("Loading services..."));
  $("#masterList").replaceChildren(placeholder("Loading masters..."));
  if (!store.isConfigured) {
    $("#notice").replaceChildren(placeholder("Setup needed: add the Supabase URL and publishable key in js/config.js.", "error"));
    return;
  }
  try {
    [data.services, data.masters] = await Promise.all([store.listServices(), store.listMasters()]);
  } catch (err) {
    $("#notice").replaceChildren(placeholder("Could not load data: " + err.message, "error"));
    $("#serviceList").replaceChildren();
    $("#masterList").replaceChildren();
    return;
  }
  drawServices();
  drawMasters();
  $("#newService").addEventListener("click", () => openService(null));
  $("#newMaster").addEventListener("click", () => openMaster(null));
  $("#categoryFilter").addEventListener("change", drawServices);
  serviceForm.addEventListener("submit", saveService);
  masterForm.addEventListener("submit", saveMaster);
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => { $("#" + b.dataset.close).hidden = true; }));
}

start();
