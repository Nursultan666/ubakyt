// Report page: numbers and charts for the salon owner.
import * as store from "../store.js";
import { buildReport, periodRange } from "../rules.js";
import { h, $, som, placeholder, barChart, columnChart } from "../ui.js";

const data = { services: [], masters: [], appointments: [] };

function kpi(label, value, hint) {
  return h("div", { class: "kpi" }, h("span", { class: "kpi-value" }, value), h("span", { class: "kpi-label" }, label), hint ? h("span", { class: "kpi-hint" }, hint) : null);
}

function render() {
  const kind = $("#period").value;
  const r = buildReport(data.appointments, data.services, data.masters, periodRange(kind, new Date()));

  $("#kpis").replaceChildren(
    kpi("Money earned", som(r.revenue), "only Done visits"),
    kpi("Visits done", String(r.visits)),
    kpi("Average check", r.averageCheck === null ? "-" : som(r.averageCheck)),
    kpi("Cancelled or missed", r.lostRate === null ? "-" : r.lostRate + "%", `${r.cancelled} cancelled, ${r.noShow} no-show`),
    kpi("Booked, not done yet", String(r.upcoming)));

  $("#advice").replaceChildren(...r.advice.map((t) => h("li", {}, t)));

  const shortSom = (n) => (n >= 1000 ? Math.round(n / 100) / 10 + "k" : String(n));
  const days = r.byDay.map((d) => ({ label: d.label.slice(8) + "." + d.label.slice(5, 7), value: d.value }));
  $("#byDay").replaceChildren(days.length ? columnChart(days, som, days.length > 10 ? 5 : 1) : placeholder("Choose 7 or 30 days to see money per day."));
  $("#byHour").replaceChildren(columnChart(r.byHour.map((x) => ({ label: x.label.slice(0, 2), value: x.value }))));
  $("#byMaster").replaceChildren(barChart(r.revenueByMaster, shortSom));
  $("#topServices").replaceChildren(barChart(r.topServices.map((s) => ({ label: s.label, value: s.value })), (n) => n + " visits"));
}

async function start() {
  $("#kpis").replaceChildren(placeholder("Loading the report..."));
  if (!store.isConfigured) {
    $("#notice").replaceChildren(placeholder("Setup needed: add the Supabase URL and publishable key in js/config.js.", "error"));
    $("#kpis").replaceChildren();
    return;
  }
  try {
    [data.services, data.masters, data.appointments] = await Promise.all([store.listServices(), store.listMasters(), store.listAppointments()]);
  } catch (err) {
    $("#kpis").replaceChildren(placeholder("Could not load the report: " + err.message, "error"));
    return;
  }
  $("#period").addEventListener("change", render);
  render();
}

start();
