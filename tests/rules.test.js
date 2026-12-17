// Tests for js/rules.js. Run: npm test   (or: node tests/rules.test.js)
import * as R from "../js/rules.js";

let failed = 0;
function test(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "BAD "} ${name}${ok ? "" : `\n      got:  ${JSON.stringify(actual)}\n      want: ${JSON.stringify(expected)}`}`);
}

const at = (key, time) => R.localDate(key, time);
const appt = (id, masterId, key, time, minutes, status = "Booked", extra = {}) => {
  const start = at(key, time);
  return { id, master_id: masterId, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + minutes * 60000).toISOString(), status, ...extra };
};

// ---- time helpers ----
test("minutesToTime", R.minutesToTime(615), "10:15");
test("timeToMinutes", R.timeToMinutes("10:15"), 615);
test("timeToMinutes rejects 25:00", R.timeToMinutes("25:00"), null);
test("localDate rejects 31 February", R.localDate("2027-02-31", "10:00"), null);
test("overlap: 10-11 and 10:30-11:30", R.overlaps(1, 3, 2, 4), true);
test("no overlap when one ends as the other starts", R.overlaps(1, 2, 2, 3), false);

// ---- phone ----
test("phone 0555 12 34 56", R.normalizePhone("0555 12 34 56"), "+996555123456");
test("phone +996 (700) 123-456", R.normalizePhone("+996 (700) 123-456"), "+996700123456");
test("phone too short", R.normalizePhone("0555 123"), null);
test("phone of another country", R.normalizePhone("+7 701 123 4567"), null);

// ---- free slots ----
const day = "2030-05-15";
const morning = at(day, "08:00");
const all60 = R.freeSlots(day, 60, [], morning);
test("first slot 09:00", all60[0], "09:00");
test("60-min visit: last slot 19:00 (must end by 20:00)", all60[all60.length - 1], "19:00");
test("60-min visit: 21 slots in an empty day", all60.length, 21);
const busy = R.busyRanges(1, [appt(1, 1, day, "10:00", 60), appt(2, 1, day, "12:00", 60, "Cancelled"), appt(3, 2, day, "14:00", 60)]);
const slots = R.freeSlots(day, 60, busy, morning);
test("busy 10:00-11:00 blocks 09:30, 10:00, 10:30", ["09:30", "10:00", "10:30"].some((s) => slots.includes(s)), false);
test("09:00 still free (ends exactly at 10:00)", slots.includes("09:00"), true);
test("cancelled visit frees the time", slots.includes("12:00"), true);
test("another master's visit does not block", slots.includes("14:00"), true);
test("no past slots today", R.freeSlots(day, 30, [], at(day, "15:10"))[0], "15:30");

// ---- booking validation ----
const services = [
  { id: 1, name: "Haircut", category: "Hair", duration_min: 60, price_som: 1200, active: true },
  { id: 2, name: "Manicure", category: "Nails", duration_min: 60, price_som: 700, active: true },
  { id: 3, name: "Old service", category: "Hair", duration_min: 30, price_som: 500, active: false },
];
const masters = [
  { id: 1, name: "Aigerim", skill: "Hair", active: true },
  { id: 2, name: "Kanykei", skill: "Nails", active: true },
];
const ctx = { services, masters, appointments: [appt(1, 1, day, "10:00", 60)], now: morning };
const good = { client_name: "Aida", client_phone: "0555 000 001", service_id: "1", master_id: "1", date: day, time: "11:00", note: "" };

const ok = R.validateBooking(good, ctx);
test("valid booking", ok.ok, true);
test("price is copied from the service", ok.value.price_som, 1200);
test("end time = start + duration", (new Date(ok.value.ends_at) - new Date(ok.value.starts_at)) / 60000, 60);
test("phone is saved in one format", ok.value.client_phone, "+996555000001");
test("double booking is refused", R.validateBooking({ ...good, time: "10:30" }, ctx).errors.time, "Aigerim is already busy at this time. Choose another time.");
test("wrong master for the service", R.validateBooking({ ...good, master_id: "2" }, ctx).errors.master_id, "Kanykei does not do Hair services.");
test("visit must end by 20:00", R.validateBooking({ ...good, time: "19:30" }, ctx).errors.time, "The salon works 09:00-20:00 and this visit would not fit.");
test("before opening", Boolean(R.validateBooking({ ...good, time: "08:30" }, ctx).errors.time), true);
test("start every 30 minutes", R.validateBooking({ ...good, time: "11:15" }, ctx).errors.time, "Visits start every 30 minutes.");
test("past time", R.validateBooking({ ...good, time: "11:00" }, { ...ctx, now: at(day, "12:00") }).errors.time, "This time is already in the past.");
test("inactive service", Boolean(R.validateBooking({ ...good, service_id: "3" }, ctx).errors.service_id), true);
test("empty name and bad phone", Object.keys(R.validateBooking({ ...good, client_name: " ", client_phone: "12" }, ctx).errors), ["client_name", "client_phone"]);
test("no date", R.validateBooking({ ...good, date: "" }, ctx).errors.date, "Choose a date.");

// ---- services and masters ----
const svc = { name: "Pedicure", category: "Nails", duration_min: "60", price_som: "900", active: true };
test("valid service", R.validateService(svc).ok, true);
test("duration 50 = error", Boolean(R.validateService({ ...svc, duration_min: "50" }).errors.duration_min), true);
test("price 0 = error", Boolean(R.validateService({ ...svc, price_som: "0" }).errors.price_som), true);
test("empty price = error", Boolean(R.validateService({ ...svc, price_som: "" }).errors.price_som), true);
test("valid master", R.validateMaster({ name: "Bakyt", skill: "Massage", active: true }).ok, true);
test("master without skill = error", Boolean(R.validateMaster({ name: "Bakyt", skill: "" }).errors.skill), true);

// ---- status changes ----
const future = appt(9, 1, day, "16:00", 60);
test("future visit: only Cancel", R.allowedStatuses(future, at(day, "15:00")), ["Cancelled"]);
test("started visit: Done, No-show, Cancel", R.allowedStatuses(future, at(day, "16:00")), ["Done", "No-show", "Cancelled"]);
test("Done is final", R.allowedStatuses({ ...future, status: "Done" }, at(day, "18:00")), []);

// ---- report ----
const now = at("2030-05-20", "13:00");
const history = [
  appt(1, 1, "2030-05-18", "10:00", 60, "Done", { service_id: 1, price_som: 1200 }),
  appt(2, 1, "2030-05-19", "18:00", 60, "Done", { service_id: 1, price_som: 1200 }),
  appt(3, 2, "2030-05-19", "18:00", 60, "Done", { service_id: 2, price_som: 700 }),
  appt(4, 2, "2030-05-20", "11:00", 60, "No-show", { service_id: 2, price_som: 700 }),
  appt(5, 1, "2030-05-20", "12:00", 60, "Cancelled", { service_id: 1, price_som: 1200 }),
  appt(6, 1, "2030-05-21", "18:00", 60, "Booked", { service_id: 1, price_som: 1200 }), // tomorrow, outside "7 days"
  appt(7, 1, "2030-04-01", "10:00", 60, "Done", { service_id: 1, price_som: 1200 }),  // too old for "7 days"
];
const week = R.buildReport(history, services, masters, R.periodRange("7", now));
test("revenue counts only Done visits in the period", week.revenue, 3100);
test("visits", week.visits, 3);
test("average check", week.averageCheck, 1033);
test("lost rate = (cancelled + no-show) / finished", week.lostRate, 40);
test("revenue by master", week.revenueByMaster, [{ label: "Aigerim", value: 2400 }, { label: "Kanykei", value: 700 }]);
test("busiest hour 18:00", week.byHour.find((h) => h.label === "18:00").value, 2);
test("7 days in the daily chart", week.byDay.length, 7);
test("advice mentions the busiest hour", week.advice[0], "Most visits start at 18:00. Plan more masters for that time.");
test("advice about missed visits", week.advice.some((t) => t.startsWith("40% of visits")), true);
const allTime = R.buildReport(history, services, masters, R.periodRange("all", now));
test("all time includes old visit and tomorrow's booking", [allTime.revenue, allTime.upcoming], [4300, 1]);
test("empty report", R.buildReport([], services, masters, R.periodRange("30", now)).advice, ["Not enough finished visits yet to give advice."]);

console.log(failed === 0 ? "\nAll rule tests passed." : `\n${failed} test(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
