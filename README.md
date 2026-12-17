# Ubakyt - online booking for a beauty salon in Bishkek

**Live app:** https://nursultan666.github.io/ubakyt/

**Code:** https://github.com/Nursultan666/ubakyt

*Ubakyt* means "time" in Kyrgyz.

## The problem

Most small salons in Bishkek still take bookings by phone and WhatsApp and write them in a notebook. Because of that:
- two clients are booked to the same master at the same time;
- clients call many times to ask "is there a free time tomorrow?";
- the owner does not know how much each master earned, which hours are busy and how many clients did not come.

## Who uses it

| User | What they do |
|---|---|
| **Client / administrator** | books a visit: service, master, day, free time |
| **Administrator** | sees the day schedule, marks visits Done / No-show / Cancelled, searches a client |
| **Owner (manager)** | changes prices and services, adds masters, reads the report to plan staff and prices |

## Main features

1. **Booking with free time slots.** The app shows only the times when the master is free, the visit fits before closing (20:00) and is not in the past.
2. **No double booking.** Checked in the browser *and* by the database itself (exclusion constraint), so even two people pressing "Book" at the same second cannot book the same master.
3. **Schedule with statuses.** Day view by master, previous/next day, filter by master. A visit in the future can only be cancelled; after it starts it can be marked Done or No-show.
4. **Search** a client by name or phone in all days.
5. **Services & team.** Add and edit services (category, duration, price) and masters. Things are turned off instead of deleted, so old visits keep their data.
6. **Report for the owner.** Money earned, visits, average check, % cancelled or missed, money per day, visits by hour, money by master, most booked services and short advice (for example "Most visits start at 18:00. Plan more masters for that time").

## Database (Supabase / PostgreSQL)

```
services (1) ───< appointments >─── (1) masters
```

| Table | Columns |
|---|---|
| `services` | id, name, category, duration_min, price_som, active |
| `masters` | id, name, skill, active |
| `appointments` | id, client_name, client_phone, **service_id → services**, **master_id → masters**, starts_at, ends_at, price_som, status, note, created_at |

Important decisions:
- **`price_som` is copied into the appointment** when it is booked. If the owner raises the price later, old visits and the report stay correct.
- **`no_double_booking`**: `exclude using gist (master_id with =, tstzrange(starts_at, ends_at) with &&) where (status <> 'Cancelled')`. Cancelled visits free the time.
- **Checks in the database**: phone format `+996` + 9 digits, duration 15-240 in steps of 15, price 50-100 000, status only Booked / Done / No-show / Cancelled.
- **Security**: Row Level Security is on. The site uses only the public publishable key. First `revoke all`, then only the needed rights: nothing can be deleted, and an appointment can only change its `status`, and only while it is `Booked`.

SQL files: `database/01_tables.sql` and `database/02_example_data.sql`.

## Business rules (all in `js/rules.js`)

- The salon works 09:00-20:00. A visit starts every 30 minutes and must end by 20:00.
- Free slot = inside working hours, not in the past, and does not overlap a visit of the same master (two visits overlap if each starts before the other ends).
- The master must do this kind of service (Hair, Nails, Face, Massage).
- Phone `0555 12 34 56`, `+996 555 123 456` and `996555123456` are all saved as `+996555123456`.
- Status: only a Booked visit can change. Cancel any time; Done / No-show only after the start time.
- Report: money = only Done visits; "cancelled or missed" = (Cancelled + No-show) / visits with a result.

## Error handling

- Every form checks its fields first. Wrong or empty input shows a red text under the field and nothing is saved.
- Database errors are translated into clear text (for example "This master is already busy at that time").
- Every list shows a loading text, an empty text ("No visits on this day") or an error.

## Project structure

```
index.html            Book page
schedule.html         Schedule page
catalog.html          Services & team page
report.html           Report page
css/main.css          design (phone first)
js/config.js          Supabase URL + publishable key
js/store.js           all database calls
js/rules.js           business rules, pure functions (tested)
js/ui.js              shared helpers: elements, toasts, charts
js/pages/*.js         code for each page
database/*.sql        tables, security, example data
tests/rules.test.js   tests for the rules
```

## How to run

1. Create a free project at [supabase.com](https://supabase.com).
2. SQL Editor → run `database/01_tables.sql`, then `database/02_example_data.sql`.
3. Project Settings → API Keys → copy the Project URL and the **publishable** key into `js/config.js` (this key is public by design; the data is protected by RLS; never use the secret key).
4. Start a local server in the folder: `python3 -m http.server 8000` and open http://localhost:8000 (ES modules do not work from `file://`).
5. Tests: `npm test` (Node 18+).
6. Deploy: GitHub → Settings → Pages → branch `main`, folder `/ (root)`.

## Example data

The salon, 5 masters, 11 services and about 500 visits are invented. Client phones use `+996 000 000 xxx`, which is not a real operator code. Dates are relative to the day the data is loaded: the last 30 days of history and the next 3 days of bookings.

## AI tools

I used **Claude (Anthropic)** to plan the tables, write the code, SQL and tests and to test the pages in a browser. Things that were wrong at first and were fixed after testing:
- the first example data had only 2 weeks of visits, so half of the 30-day chart was empty - extended to 30 days;
- two browser tests themselves were wrong (one read the message before it appeared, one expected no daily chart for "All time");
- Supabase gives the public role all rights on new tables, so the SQL takes them back before giving only the needed ones.

## What I would improve

- Login for staff, so client phones are visible only to the salon.
- SMS / Telegram reminder the day before (the report shows how many clients do not come).
- Working hours and days off for each master.
