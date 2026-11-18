import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getPool } from "./db";
import { hashPassword, verifyPassword } from "./passwords";
import { ApiError, appOrigin } from "./http";
const SESSION_SECONDS = 12 * 60 * 60;
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
// The HTTPS cookie is host-bound. Local development over HTTP uses a separate name.
const cookieName = () =>
  appOrigin().startsWith("https:")
    ? "__Host-eyecatcher_session"
    : "eyecatcher_session";

// Bound retries for the single-process private test deployment; production may move this to shared storage.
const buckets = new Map<string, { count: number; until: number }>();
export function rateLimit(key: string, maximum: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > 1000)
    for (const [id, value] of buckets)
      if (value.until <= now) buckets.delete(id);
  const current = buckets.get(key);
  if (!current || current.until <= now) {
    buckets.set(key, { count: 1, until: now + windowMs });
    return;
  }
  current.count++;
  if (current.count > maximum)
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Слишком много попыток. Подожди несколько минут.",
    );
}
export async function hasAdmin() {
  return (
    await getPool().query(
      "SELECT EXISTS (SELECT 1 FROM admin_users) AS present",
    )
  ).rows[0].present as boolean;
}
export async function currentAdmin() {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const result = await getPool().query(
    "SELECT u.id, u.username FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>now()",
    [digest(token)],
  );
  return (
    (result.rows[0] as { id: string; username: string } | undefined) ?? null
  );
}
export async function requireAdmin() {
  const admin = await currentAdmin();
  if (!admin) throw new ApiError(401, "UNAUTHORIZED", "Войди в админку.");
  return admin;
}
function credentials(input: Record<string, unknown>, setup: boolean) {
  const username =
    typeof input.username === "string"
      ? input.username.trim().toLowerCase()
      : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (
    !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username) ||
    password.length > 128 ||
    password.length < (setup ? 12 : 1)
  )
    throw new ApiError(
      400,
      "INVALID_INPUT",
      setup
        ? "Логин: 3–64 латинских символа. Пароль: 12–128 символов."
        : "Проверь логин и пароль.",
    );
  return { username, password };
}
async function setSession(adminId: string) {
  const token = randomBytes(32).toString("base64url");
  // Only the browser receives the raw token. PostgreSQL stores its hash and expiry.
  const pool = getPool();
  await pool.query("DELETE FROM admin_sessions WHERE expires_at<=now()");
  await pool.query(
    "INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,now()+interval '12 hours')",
    [digest(token), adminId],
  );
  (await cookies()).set(cookieName(), token, {
    httpOnly: true,
    secure: appOrigin().startsWith("https:"),
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}
export async function login(input: Record<string, unknown>) {
  rateLimit("login-global", 30, 15 * 60 * 1000);
  const { username, password } = credentials(input, false);
  rateLimit(`login:${username}`, 5, 15 * 60 * 1000);
  const result = await getPool().query(
    "SELECT id,password_hash FROM admin_users WHERE username=$1",
    [username],
  );
  const user = result.rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash)))
    throw new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "Неверный логин или пароль.",
    );
  await setSession(user.id);
}
export async function setup(input: Record<string, unknown>) {
  rateLimit("setup-global", 10, 15 * 60 * 1000);
  const expected = process.env.ADMIN_SETUP_TOKEN_SHA256 || "";
  const expiry = Date.parse(process.env.ADMIN_SETUP_EXPIRES_AT || "");
  const token = typeof input.setupToken === "string" ? input.setupToken : "";
  if (
    !/^[a-f0-9]{64}$/.test(expected) ||
    !Number.isFinite(expiry) ||
    Date.now() >= expiry ||
    token.length > 200 ||
    !timingSafeEqual(
      Buffer.from(digest(token), "hex"),
      Buffer.from(expected, "hex"),
    )
  )
    throw new ApiError(
      403,
      "INVALID_SETUP_TOKEN",
      "Ссылка настройки недействительна или истекла. Запроси новую защищённую ссылку.",
    );
  const { username, password } = credentials(input, true);
  const passwordHash = await hashPassword(password);
  const client = await getPool().connect();
  let id: string;
  try {
    await client.query("BEGIN");
    // Serialize initial setup so a valid link cannot create two first administrators.
    await client.query("SELECT pg_advisory_xact_lock(751102)");
    if ((await client.query("SELECT 1 FROM admin_users LIMIT 1")).rowCount)
      throw new ApiError(
        409,
        "SETUP_UNAVAILABLE",
        "Админка уже настроена. Перейди ко входу.",
      );
    id = (
      await client.query(
        "INSERT INTO admin_users(username,password_hash) VALUES($1,$2) RETURNING id",
        [username, passwordHash],
      )
    ).rows[0].id;
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  await setSession(id!);
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (token)
    await getPool().query("DELETE FROM admin_sessions WHERE token_hash=$1", [
      digest(token),
    ]);
  jar.set(cookieName(), "", {
    httpOnly: true,
    secure: appOrigin().startsWith("https:"),
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}
