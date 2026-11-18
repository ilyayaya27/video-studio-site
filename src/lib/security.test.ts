import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../server/passwords";
import {
  ApiError,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "../server/http";

test("password hashes use independent salts and reject wrong or malformed hashes", async () => {
  const password = "Only-for-a-local-unit-test";
  const a = await hashPassword(password);
  const b = await hashPassword(password);
  assert.notEqual(a, b);
  assert.ok(!a.includes(password));
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword("wrong-password", a), false);
  assert.equal(await verifyPassword(password, "malformed"), false);
});

test("unsafe API actions reject a forged origin and cross-site context", () => {
  const prior = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://studio.example.test";
  try {
    assert.throws(
      () =>
        requireSameOrigin(
          new Request("https://studio.example.test/api/admin/logout", {
            method: "POST",
            headers: { origin: "https://attacker.example" },
          }),
        ),
      ApiError,
    );
    assert.throws(
      () =>
        requireSameOrigin(
          new Request("https://studio.example.test/api/admin/logout", {
            method: "POST",
            headers: {
              origin: "https://studio.example.test",
              "sec-fetch-site": "cross-site",
            },
          }),
        ),
      ApiError,
    );
    requireSameOrigin(
      new Request("https://studio.example.test/api/admin/logout", {
        method: "POST",
        headers: { origin: "https://studio.example.test" },
      }),
    );
  } finally {
    if (prior === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = prior;
  }
});

test("JSON requests enforce body size and do not expose arbitrary errors", async () => {
  await assert.rejects(
    () =>
      readJson(
        new Request("https://studio.example.test/api/bookings", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: "x".repeat(17000) }),
        }),
      ),
    (error: unknown) => error instanceof ApiError && error.status === 413,
  );
  const response = errorResponse(
    new Error("DATABASE_URL=secret-private-password"),
  );
  assert.equal(response.status, 503);
  assert.ok(!(await response.text()).includes("secret-private-password"));
});
