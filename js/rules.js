// rules.js - the business rules of the salon. Pure functions only:
// no page code and no database code, so every rule can be tested with Node.

export const OPEN_MIN = 9 * 60;   // salon opens 09:00
export const CLOSE_MIN = 20 * 60; // salon closes 20:00 (a visit must END by then)
export const SLOT_STEP = 30;      // a visit can start every 30 minutes

export const CATEGORIES = ["Hair", "Nails", "Face", "Massage"];
export const STATUSES = ["Booked", "Done", "No-show", "Cancelled"];

// ---------------- time helpers (local Bishkek time in the browser) ----------------

const pad = (n) => String(n).padStart(2, "0");

/** Date -> "2026-12-18" (local date) */
export function dateKey(date) {
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

/** 615 -> "10:15" */
export function minutesToTime(min) {
  return pad(Math.floor(min / 60)) + ":" + pad(min % 60);
}

/** "10:15" -> 615, bad text -> null */
export function timeToMinutes(text) {
  const m = /^(\d{2}):(\d{2})$/.exec(text || "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** "2026-12-18" + "10:15" -> Date in local time (null if the date is not real) */
export function localDate(key, time) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || "");
  const minutes = timeToMinutes(time);
  if (!m || minutes === null) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Math.floor(minutes / 60), minutes % 60);
  return dateKey(d) === key ? d : null; // catches 2026-02-31
}

export function minutesOfDay(date) {
  return date.getHours() * 60 + date.getMinutes();
}

/** Two time ranges overlap if each one starts before the other ends */
export function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

// ---------------- phone ----------------

/** "0555 12 34 56", "+996 555 123456" -> "+996555123456"; wrong -> null */
export function normalizePhone(text) {
  let digits = String(text || "").replace(/[\s\-()]/g, "");
  if (/^0\d{9}$/.test(digits)) digits = "+996" + digits.slice(1);
  if (/^996\d{9}$/.test(digits)) digits = "+" + digits;
  return /^\+996\d{9}$/.test(digits) ? digits : null;
}

// ---------------- free time ----------------

/** Appointments that keep a master busy (cancelled ones free the time) */
export function busyRanges(masterId, appointments) {
  return appointments
    .filter((a) => a.master_id === masterId && a.status !== "Cancelled")
    .map((a) => ({ start: new Date(a.starts_at), end: new Date(a.ends_at) }));
}

/**
 * Free start times for one master on one day.
 * A slot is free if: the visit ends by closing time, does not overlap another visit,
 * and is not in the past.
 */
export function freeSlots(key, durationMin, busy, now) {
  const slots = [];
  for (let start = OPEN_MIN; start + durationMin <= CLOSE_MIN; start += SLOT_STEP) {
    const from = localDate(key, minutesToTime(start));
    if (!from) return [];
    const to = new Date(from.getTime() + durationMin * 60000);
    if (from <= now) continue;
    if (busy.some((b) => overlaps(from, to, b.start, b.end))) continue;
    slots.push(minutesToTime(start));
  }
  return slots;
}

// ---------------- validation ----------------

/** Checks a new booking. Returns { ok, errors: {field: text}, value } */
export function validateBooking(raw, { services, masters, appointments, now }) {
  const errors = {};

  const name = String(raw.client_name || "").trim();
  if (name.length < 2 || name.length > 60) errors.client_name = "Write the client's name (2 to 60 letters).";

  const phone = normalizePhone(raw.client_phone);
  if (!phone) errors.client_phone = "Phone must look like 0555 123 456 or +996 555 123 456.";

  const service = services.find((s) => s.id === Number(raw.service_id));
  if (!service || !service.active) errors.service_id = "Choose a service.";

  const master = masters.find((m) => m.id === Number(raw.master_id));
  if (!master || !master.active) errors.master_id = "Choose a master.";
  else if (service && master.skill !== service.category) errors.master_id = master.name + " does not do " + service.category + " services.";

  const start = localDate(raw.date, raw.time);
  if (!raw.date || !localDate(raw.date, "12:00")) errors.date = "Choose a date.";
  else if (!start) errors.time = "Choose a free time.";
  else if (start <= now) errors.time = "This time is already in the past.";
  else if (service) {
    const startMin = minutesOfDay(start);
    if (startMin < OPEN_MIN || startMin + service.duration_min > CLOSE_MIN) {
      errors.time = "The salon works 09:00-20:00 and this visit would not fit.";
    } else if ((startMin - OPEN_MIN) % SLOT_STEP !== 0) {
      errors.time = "Visits start every 30 minutes.";
    }
  }

  const note = String(raw.note || "").trim();
  if (note.length > 200) errors.note = "Note is too long (200 letters max).";

  // double booking: only check when everything else is fine
  if (Object.keys(errors).length === 0) {
    const end = new Date(start.getTime() + service.duration_min * 60000);
    const clash = busyRanges(master.id, appointments).some((b) => overlaps(start, end, b.start, b.end));
    if (clash) errors.time = master.name + " is already busy at this time. Choose another time.";
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok ? {
      client_name: name,
      client_phone: phone,
      service_id: service.id,
      master_id: master.id,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + service.duration_min * 60000).toISOString(),
      price_som: service.price_som, // the price is saved at booking time
      note: note || null,
      status: "Booked",
    } : null,
  };
}

export function validateService(raw) {
  const errors = {};
  const name = String(raw.name || "").trim();
  if (name.length < 2 || name.length > 60) errors.name = "Name must be 2 to 60 letters.";
  if (!CATEGORIES.includes(raw.category)) errors.category = "Choose a category.";
  const duration = Number(raw.duration_min);
  if (!Number.isInteger(duration) || duration < 15 || duration > 240 || duration % 15 !== 0) {
    errors.duration_min = "Duration must be 15 to 240 minutes, in steps of 15.";
  }
  const price = raw.price_som === "" ? NaN : Number(raw.price_som);
  if (!Number.isInteger(price) || price < 50 || price > 100000) errors.price_som = "Price must be a whole number from 50 to 100 000 som.";
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, category: raw.category, duration_min: duration, price_som: price, active: Boolean(raw.active) } : null };
}

export function validateMaster(raw) {
  const errors = {};
  const name = String(raw.name || "").trim();
  if (name.length < 2 || name.length > 40) errors.name = "Name must be 2 to 40 letters.";
  if (!CATEGORIES.includes(raw.skill)) errors.skill = "Choose what this master does.";
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { name, skill: raw.skill, active: Boolean(raw.active) } : null };
}

// ---------------- status ----------------

/**
 * What can happen to an appointment now:
 * - only a Booked visit can change;
 * - Cancel is possible any time;
 * - Done and No-show only after the visit has started.
 */
export function allowedStatuses(appointment, now) {
  if (appointment.status !== "Booked") return [];
  const started = new Date(appointment.starts_at) <= now;
  return started ? ["Done", "No-show", "Cancelled"] : ["Cancelled"];
}

// ---------------- report ----------------

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** "7" / "30" -> last N days including today; "all" -> no limit */
export function periodRange(kind, now) {
  if (kind === "all") return { from: null, to: null };
  const days = Number(kind);
  const to = new Date(startOfDay(now).getTime());
  to.setDate(to.getDate() + 1);
  const from = startOfDay(now);
  from.setDate(from.getDate() - (days - 1));
  return { from, to };
}

function inRange(a, range) {
  const t = new Date(a.starts_at);
  return (!range.from || t >= range.from) && (!range.to || t < range.to);
}

function ranked(map) {
  return Object.keys(map)
    .map((label) => ({ label, value: map[label] }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

export function buildReport(appointments, services, masters, range) {
  const list = appointments.filter((a) => inRange(a, range));
  const done = list.filter((a) => a.status === "Done");
  const cancelled = list.filter((a) => a.status === "Cancelled").length;
  const noShow = list.filter((a) => a.status === "No-show").length;
  const finished = done.length + cancelled + noShow; // visits whose result is known
  const revenue = done.reduce((sum, a) => sum + a.price_som, 0);

  const serviceName = Object.fromEntries(services.map((s) => [s.id, s.name]));
  const masterName = Object.fromEntries(masters.map((m) => [m.id, m.name]));

  const byMaster = {};
  masters.forEach((m) => { byMaster[m.name] = 0; });
  done.forEach((a) => { const n = masterName[a.master_id] || "Unknown"; byMaster[n] = (byMaster[n] || 0) + a.price_som; });

  const byService = {};
  list.filter((a) => a.status !== "Cancelled").forEach((a) => {
    const n = serviceName[a.service_id] || "Unknown";
    byService[n] = (byService[n] || 0) + 1;
  });

  const byHour = {};
  for (let h = OPEN_MIN / 60; h < CLOSE_MIN / 60; h++) byHour[pad(h) + ":00"] = 0;
  list.filter((a) => a.status !== "Cancelled").forEach((a) => {
    const key = pad(new Date(a.starts_at).getHours()) + ":00";
    if (key in byHour) byHour[key] += 1;
  });

  const byDay = {};
  if (range.from && range.to) {
    for (let d = new Date(range.from); d < range.to; d.setDate(d.getDate() + 1)) byDay[dateKey(d)] = 0;
  }
  done.forEach((a) => { const k = dateKey(new Date(a.starts_at)); byDay[k] = (byDay[k] || 0) + a.price_som; });

  const hours = Object.keys(byHour).map((label) => ({ label, value: byHour[label] }));
  const lostRate = finished === 0 ? null : Math.round(((cancelled + noShow) / finished) * 100);

  return {
    revenue,
    visits: done.length,
    averageCheck: done.length === 0 ? null : Math.round(revenue / done.length),
    upcoming: list.filter((a) => a.status === "Booked").length,
    cancelled,
    noShow,
    lostRate,
    revenueByMaster: ranked(byMaster),
    topServices: ranked(byService).slice(0, 5),
    byHour: hours,
    byDay: Object.keys(byDay).sort().map((label) => ({ label, value: byDay[label] })),
    advice: makeAdvice(hours, lostRate, ranked(byMaster), revenue),
  };
}

/** Short tips that help the owner decide what to do */
export function makeAdvice(hours, lostRate, revenueByMaster, revenue) {
  const tips = [];
  const busiest = hours.reduce((best, h) => (h.value > best.value ? h : best), { label: "", value: 0 });
  if (busiest.value > 0) tips.push("Most visits start at " + busiest.label + ". Plan more masters for that time.");
  const quiet = hours.filter((h) => h.value === 0).map((h) => h.label);
  if (busiest.value > 0 && quiet.length > 0) tips.push("No visits at " + quiet.slice(0, 3).join(", ") + ". Try a discount for these hours.");
  if (lostRate !== null && lostRate >= 15) tips.push(lostRate + "% of visits were cancelled or missed. Call or message clients the day before.");
  if (revenue > 0 && revenueByMaster.length > 1 && revenueByMaster[0].value / revenue >= 0.4) {
    tips.push(revenueByMaster[0].label + " brings " + Math.round((revenueByMaster[0].value / revenue) * 100) + "% of the money. The salon depends on one master.");
  }
  if (tips.length === 0) tips.push("Not enough finished visits yet to give advice.");
  return tips;
}
