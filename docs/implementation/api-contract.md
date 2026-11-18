# Implementation contract — private test system

All data is explicitly test. No real payments. Exact current types in src/lib/contracts.ts. Numeric prices nullable, editable, not a real offer. Moscow only. One test studio resource, named in DB, multiple services share this resource.

Public:
- GET /api/catalog -> Catalog (only active services)
- GET /api/availability?serviceId=...&date=YYYY-MM-DD&durationMinutes=120 -> Availability
- POST /api/bookings (JSON BookingInput) -> { booking: BookingReceipt }, status201/200 for replay,409 conflicting time.
- POST /api/public/requests accepts the same input when the public booking origin and privacy policy are configured. It creates a pending request and uses a separate rate limit. A pending request leaves the slot available. The receipt excludes contacts.

`BookingInput` requires `serviceId`, `durationMinutes`, `startsAt` with timezone, `customerName`, `customerPhone`, `customerTelegram`, and `idempotencyKey`. Telegram accepts an optional leading `@`. The API normalizes phone numbers and usernames before checking idempotency. Booking receipts omit customer contacts.

Admin (all authentication required; unsafe methods require Origin matching APP_ORIGIN and JSON):
- GET /api/admin/snapshot -> AdminSnapshot (upcoming and recent records; bounded results). Bookings include `customerName`, `customerPhone`, and `customerTelegram`. The latter two can be null for bookings created before migration 003.
- POST /api/admin/services -> { service:StudioService }, body full service fields except id
- PATCH /api/admin/services/{id} -> { service:StudioService }, body partial allowed fields
- PUT /api/admin/hours -> {hours:WeeklyHours[]}, body {hours: full seven-day list}
- POST /api/admin/blocks -> {block:StudioBlock}, body startsAt,endsAt,note
- DELETE /api/admin/blocks/{id} -> {ok:true}
- PATCH /api/admin/bookings/{id} -> {booking:StudioBooking}, body {status:'confirmed'} or {status:'cancelled'}. Confirming revalidates the current service and schedule. A conflict returns 409 and leaves the request pending.

Auth parent-owned:
- POST /api/admin/login {username,password}, login success sets HttpOnly session cookie -> {ok:true}
- POST /api/admin/logout -> {ok:true}
- GET /api/admin/session -> {authenticated:boolean,setupRequired:boolean}
- POST /api/admin/setup {username,password,setupToken} (one-time unguessable bootstrap token)

All API errors {error:string,code?:string}. Admin UI redirects to login on401. Never render raw backend exception/SQL. No automatic submission of user's text or external messaging. Keep user inputs when API errors; accessible live status. Data-changing calls need explicit UI action; cancelling booking/block requires confirmation.
