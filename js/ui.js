// ui.js - small helpers shared by all pages (building elements, messages, charts).

/** h("p", { class: "x" }, "text", child) -> element. Text is always set as text, never as HTML. */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const $ = (selector) => document.querySelector(selector);

export const som = (n) => Number(n).toLocaleString("ru-RU").replace(/\u00a0/g, " ") + " som";

export function timeOf(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function dayOf(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/** A box that says "Loading...", "Nothing here" or shows an error */
export function placeholder(text, kind = "") {
  return h("div", { class: "placeholder " + kind, role: kind === "error" ? "alert" : "status" }, text);
}

/** Toast message at the bottom of the screen */
let toastTimer;
export function toast(text, kind = "ok") {
  let box = $("#toast");
  if (!box) {
    box = h("div", { id: "toast", role: "status", "aria-live": "polite" });
    document.body.append(box);
  }
  box.textContent = text;
  box.className = "toast show " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = "toast " + kind; }, kind === "error" ? 6000 : 3500);
}

/** Shows each error under its field and marks the field red */
export function showErrors(form, errors) {
  form.querySelectorAll("[data-error]").forEach((p) => { p.textContent = errors[p.dataset.error] || ""; });
  form.querySelectorAll("[name]").forEach((field) => {
    field.toggleAttribute("aria-invalid", Boolean(errors[field.name]));
  });
  const first = form.querySelector("[aria-invalid]");
  if (first) first.focus();
}

export function statusBadge(status) {
  return h("span", { class: "status " + status.toLowerCase().replace(/[^a-z]/g, "") }, status);
}

/** Horizontal bars: [{label, value}] */
export function barChart(items, format = String) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.every((i) => i.value === 0)) return placeholder("No data for this period.");
  return h("div", { class: "hbars" }, items.map((i) =>
    h("div", { class: "hbar" },
      h("span", { class: "hbar-label", title: i.label }, i.label),
      h("span", { class: "hbar-track" }, h("span", { class: "hbar-fill", style: `width:${(i.value / max) * 100}%` })),
      h("span", { class: "hbar-value" }, format(i.value)))));
}

/** Vertical columns: [{label, value}] */
export function columnChart(items, format = String, labelEvery = 1) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.every((i) => i.value === 0)) return placeholder("No data for this period.");
  return h("div", { class: "columns", style: `--n:${items.length}` }, items.map((i, idx) =>
    h("div", { class: "column", title: `${i.label}: ${format(i.value)}` },
      h("span", { class: "column-fill", style: `height:${(i.value / max) * 100}%` }),
      h("span", { class: "column-label" }, idx % labelEvery === 0 ? i.label : ""))));
}

export function setBusy(button, busy, text) {
  if (busy) { button.dataset.text = button.textContent; button.textContent = text; }
  else if (button.dataset.text) button.textContent = button.dataset.text;
  button.disabled = busy;
}
