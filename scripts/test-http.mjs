import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import pg from "pg";
const db = process.env.TEST_DATABASE_URL;
if (!db || !decodeURIComponent(new URL(db).pathname).endsWith("_test"))
  throw new Error("Use a dedicated TEST_DATABASE_URL ending _test");
const pool = new pg.Pool({ connectionString: db, max: 2 });
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const token = randomBytes(32).toString("base64url");
const password = randomBytes(24).toString("base64url");
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      DATABASE_URL: db,
      APP_ORIGIN: origin,
      BOOKING_MODE: "database",
      PUBLIC_BOOKING_ORIGIN: origin,
      PUBLIC_BOOKING_POLICY_URL: origin + "/sample-policy",
      ADMIN_SETUP_TOKEN_SHA256: createHash("sha256")
        .update(token)
        .digest("hex"),
      ADMIN_SETUP_EXPIRES_AT: new Date(Date.now() + 600000).toISOString(),
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
child.stdout.on("data", (v) => {
  logs = (logs + v).slice(-3000);
});
child.stderr.on("data", (v) => {
  logs = (logs + v).slice(-3000);
});
async function request(
  path,
  { method = "GET", body, cookie, requestOrigin = origin } = {},
) {
  const headers = {};
  if (method !== "GET") headers.Origin = requestOrigin;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(origin + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try {
    data = await r.json();
  } catch {
    data = null;
  }
  return {
    status: r.status,
    data,
    cookie: r.headers.get("set-cookie"),
    headers: r.headers,
  };
}
const ids = [];
let originalHours;
let newService;
try {
  await pool.query("DELETE FROM admin_sessions");
  await pool.query("DELETE FROM admin_users");
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("Test server exited");
    try {
      const r = await request("/api/health");
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "Test server ready");
  assert.equal((await request("/api/admin/snapshot")).status, 401);
  assert.equal(
    (
      await request("/api/admin/setup", {
        method: "POST",
        body: { username: "testadmin", password, setupToken: "invalid" },
      })
    ).status,
    403,
  );
  const setup = await request("/api/admin/setup", {
    method: "POST",
    body: { username: "testadmin", password, setupToken: token },
  });
  assert.equal(setup.status, 200);
  assert.match(setup.cookie, /HttpOnly/i);
  assert.match(setup.cookie, /SameSite=strict/i);
  const cookie = setup.cookie.split(";")[0];
  assert.equal(
    (
      await request("/api/admin/setup", {
        method: "POST",
        body: { username: "otheradmin", password, setupToken: token },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/api/admin/logout", {
        method: "POST",
        cookie,
        requestOrigin: "https://attacker.example",
      })
    ).status,
    403,
  );
  const snapshot = await request("/api/admin/snapshot", { cookie });
  assert.equal(snapshot.status, 200);
  originalHours = snapshot.data.hours;
  assert.equal(originalHours.length, 7);
  const catalog = await request("/api/catalog");
  assert.equal(catalog.status, 200);
  assert.equal(catalog.data.isTest, true);
  assert.ok(catalog.data.services.length);
  const service = catalog.data.services.find((s) => s.id === "blog");
  assert.ok(service);
  let chosen;
  for (let n = 1; n < 8 && !chosen; n++) {
    const day = new Date(Date.now() + n * 86400000 + 3 * 3600000)
      .toISOString()
      .slice(0, 10);
    const availability = await request(
      `/api/availability?${new URLSearchParams({ serviceId: service.id, date: day, durationMinutes: "60" })}`,
    );
    assert.equal(availability.status, 200);
    const slot = availability.data.slots.find((s) => s.available);
    if (slot) chosen = { day, slot };
  }
  assert.ok(chosen);
  const body = {
    serviceId: service.id,
    durationMinutes: 60,
    startsAt: chosen.slot.startsAt,
    customerName: "HTTP Test",
    customerPhone: "8 (000) 000-00-00",
    customerTelegram: "@Http_Test",
    idempotencyKey: randomUUID(),
  };
  for (const fields of [
    { customerPhone: "123" },
    { customerTelegram: "" },
    { customerEmail: "old@example.invalid" },
  ]) {
    const invalid = await request("/api/bookings", {
      method: "POST",
      body: { ...body, ...fields },
    });
    assert.equal(invalid.status, 400);
  }
  const secondBody = { ...body, idempotencyKey: randomUUID() };
  const results = await Promise.all([
    request("/api/bookings", { method: "POST", body }),
    request("/api/bookings", { method: "POST", body: secondBody }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const winner = results.find((r) => r.status === 201);
  ids.push(winner.data.booking.id);
  for (const field of ["customerName", "customerPhone", "customerTelegram"]) {
    assert.equal(Object.hasOwn(winner.data.booking, field), false);
  }
  const admin = await request("/api/admin/snapshot", { cookie });
  assert.equal(admin.status, 200);
  const saved = admin.data.bookings.find(
    (booking) => booking.id === winner.data.booking.id,
  );
  assert.ok(saved);
  assert.equal(saved.customerName, body.customerName);
  assert.equal(saved.customerPhone, "+70000000000");
  assert.equal(saved.customerTelegram, "http_test");
  assert.equal(Object.hasOwn(saved, "customerEmail"), false);
  const winningBody = results[0].status === 201 ? body : secondBody;
  {
    const replay = await request("/api/bookings", {
      method: "POST",
      body: {
        ...winningBody,
        customerPhone: "+7 000 000-00-00",
        customerTelegram: "http_test",
      },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.booking.id, winner.data.booking.id);
    assert.equal(
      (
        await request("/api/bookings", {
          method: "POST",
          body: { ...winningBody, customerTelegram: "different_user" },
        })
      ).status,
      409,
    );
  }
  assert.equal(
    (
      await request("/api/bookings", {
        method: "POST",
        body: { ...body, priceRub: 1, idempotencyKey: randomUUID() },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/api/bookings", {
        method: "POST",
        body: { text: "x".repeat(17000) },
      })
    ).status,
    413,
  );
  const weekDay = new Date(chosen.slot.startsAt).toLocaleDateString("en-US", {
    timeZone: "Europe/Moscow",
    weekday: "short",
  });
  const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const closed = originalHours.map((h) =>
    h.weekday === weekDays.indexOf(weekDay)
      ? { ...h, opensAt: null, closesAt: null }
      : h,
  );
  assert.equal(
    (
      await request("/api/admin/hours", {
        method: "PUT",
        cookie,
        body: { hours: closed },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(`/api/admin/bookings/${winner.data.booking.id}`, {
        method: "PATCH",
        cookie,
        body: { status: "cancelled" },
      })
    ).status,
    200,
  );
  const availabilityPath = `/api/availability?${new URLSearchParams({
    serviceId: service.id,
    date: chosen.day,
    durationMinutes: "60",
  })}`;
  const slotAvailable = async () =>
    (await request(availabilityPath)).data.slots.find(
      (slot) => slot.startsAt === chosen.slot.startsAt,
    ).available;
  const publicBody = { ...body, idempotencyKey: randomUUID() };
  const postRequest = (input, requestOrigin) =>
    request("/api/public/requests", { method: "POST", body: input, requestOrigin });
  assert.equal((await postRequest(publicBody, "https://wrong.example")).status, 403);
  const pending = await postRequest(publicBody);
  assert.equal(pending.status, 201);
  const firstRequest = pending.data.booking;
  ids.push(firstRequest.id);
  assert.equal(firstRequest.status, "pending");
  assert.equal(firstRequest.isTest, false);
  assert.equal(Object.hasOwn(firstRequest, "customerPhone"), false);
  const replayedRequest = await postRequest(publicBody);
  assert.equal(replayedRequest.status, 200);
  assert.equal(replayedRequest.data.booking.id, firstRequest.id);
  const secondRequest = await postRequest({ ...publicBody, idempotencyKey: randomUUID() });
  assert.equal(secondRequest.status, 201);
  ids.push(secondRequest.data.booking.id);
  assert.equal(await slotAvailable(), true);
  const pendingSnapshot = await request("/api/admin/snapshot", { cookie });
  assert.equal(
    pendingSnapshot.data.bookings.find((row) => row.id === firstRequest.id)?.customerPhone,
    "+70000000000",
  );
  const changeRequest = (id, status, session = cookie) =>
    request(`/api/admin/bookings/${id}`, {
      method: "PATCH",
      cookie: session,
      body: { status },
    });
  assert.equal((await changeRequest(firstRequest.id, "confirmed", null)).status, 401);
  const confirmed = await changeRequest(firstRequest.id, "confirmed");
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.booking.status, "confirmed");
  assert.equal(await slotAvailable(), false);
  assert.equal((await changeRequest(secondRequest.data.booking.id, "confirmed")).status, 409);
  assert.equal((await changeRequest(secondRequest.data.booking.id, "cancelled")).status, 200);
  assert.equal((await changeRequest(secondRequest.data.booking.id, "confirmed")).status, 409);
  assert.equal((await changeRequest(firstRequest.id, "cancelled")).status, 200);
  assert.equal(await slotAvailable(), true);
  const preview = await request("/api/booking-preview", {
    method: "POST",
    body: { ...body, customerName: "Борис Доу", idempotencyKey: randomUUID() },
  });
  assert.equal(preview.status, 201);
  const previewBooking = preview.data.booking;
  ids.push(previewBooking.id);
  assert.equal(previewBooking.isTest, true);
  assert.equal(previewBooking.status, "pending");
  assert.equal(await slotAvailable(), true);
  assert.equal((await changeRequest(previewBooking.id, "confirmed")).status, 200);
  assert.equal(await slotAvailable(), false);
  assert.equal((await changeRequest(previewBooking.id, "cancelled")).status, 200);
  assert.equal(await slotAvailable(), true);
  assert.equal(
    (
      await request("/api/admin/hours", {
        method: "PUT",
        cookie,
        body: { hours: closed },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/api/availability?${new URLSearchParams({ serviceId: service.id, date: chosen.day, durationMinutes: "60" })}`,
      )
    ).data.slots.length,
    0,
  );
  assert.equal(
    (
      await request("/api/admin/hours", {
        method: "PUT",
        cookie,
        body: { hours: originalHours },
      })
    ).status,
    200,
  );
  const block = await request("/api/admin/blocks", {
    method: "POST",
    cookie,
    body: {
      startsAt: chosen.slot.startsAt,
      endsAt: chosen.slot.endsAt,
      note: "HTTP test block",
    },
  });
  assert.equal(block.status, 201);
  ids.push(block.data.block.id);
  assert.equal(
    (
      await request("/api/bookings", {
        method: "POST",
        body: { ...body, idempotencyKey: randomUUID() },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(`/api/admin/blocks/${block.data.block.id}`, {
        method: "DELETE",
        cookie,
      })
    ).status,
    200,
  );
  const serviceInput = {
    name: "HTTP test editable service",
    description: "Only a test fixture",
    active: false,
    priceRub: null,
    minDurationMinutes: 60,
    maxDurationMinutes: 180,
    stepMinutes: 60,
    bufferMinutes: 0,
  };
  const created = await request("/api/admin/services", {
    method: "POST",
    cookie,
    body: serviceInput,
  });
  assert.equal(created.status, 201);
  newService = created.data.service.id;
  assert.equal(
    (
      await request(`/api/admin/services/${newService}`, {
        method: "PATCH",
        cookie,
        body: { active: true, name: "HTTP renamed service" },
      })
    ).status,
    200,
  );
  assert.ok(
    (await request("/api/catalog")).data.services.some(
      (s) => s.id === newService && s.name === "HTTP renamed service",
    ),
  );
  const store = await pool.query(
    "SELECT password_hash FROM admin_users WHERE username=$1",
    ["testadmin"],
  );
  assert.ok(!store.rows[0].password_hash.includes(password));
  assert.equal(
    (await request("/api/admin/logout", { method: "POST", cookie })).status,
    200,
  );
  assert.equal((await request("/api/admin/snapshot", { cookie })).status, 401);
  const login = await request("/api/admin/login", {
    method: "POST",
    body: { username: "testadmin", password },
  });
  assert.equal(login.status, 200);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await request("/api/admin/login", {
          method: "POST",
          body: { username: "missing-admin", password: "wrong-pass" },
        })
      ).status,
      401,
    );
  assert.equal(
    (
      await request("/api/admin/login", {
        method: "POST",
        body: { username: "missing-admin", password: "wrong-pass" },
      })
    ).status,
    429,
  );
  console.log(
    JSON.stringify({
      ok: true,
      checks: [
        "unauthorized-admin",
        "one-time-setup",
        "password-hashing",
        "origin-CSRF",
        "HttpOnly-SameSite-session",
        "concurrent-booking-conflict",
        "booking-validation",
        "booking-contacts-admin-only",
        "request-to-manual-confirmation",
        "private-preview-to-manual-confirmation",
        "request-body-limit",
        "schedule-conflict",
        "cancel-and-release",
        "maintenance-block",
        "editable-services",
        "logout-revocation",
        "login-rate-limit",
      ],
    }),
  );
} catch (error) {
  console.error(
    "HTTP integration assertion failed:",
    error instanceof Error ? error.message : "unknown",
  );
  console.error(
    "Server diagnostics suppressed to avoid exposing request data.",
  );
  process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    if (child.exitCode !== null) resolve();
    else {
      child.once("exit", resolve);
      setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 5000).unref();
    }
  });
  if (ids.length)
    await pool.query(
      "DELETE FROM studio_reservations WHERE id=ANY($1::uuid[])",
      [ids],
    );
  if (newService)
    await pool.query("DELETE FROM studio_services WHERE id=$1", [newService]);
  if (originalHours)
    for (const h of originalHours)
      await pool.query(
        "UPDATE studio_weekly_hours SET opens_at=$2,closes_at=$3 WHERE resource_id='main' AND weekday=$1",
        [h.weekday, h.opensAt, h.closesAt],
      );
  await pool.query("DELETE FROM admin_sessions");
  await pool.query("DELETE FROM admin_users");
  await pool.end();
}
