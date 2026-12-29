// ChaosHub server-verified Discord ranks Edge Function.
// Deploy: verify_jwt = false (performs Discord OAuth2 + x-rank-session auth itself).
// Required Supabase secret: DISCORD_CLIENT_ID (1586616994428493898).
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DISCORD_CLIENT_ID = (Deno.env.get("DISCORD_CLIENT_ID") ?? "").trim();

const HOUR = 3_600_000;
const LEASE_MS = 24 * HOUR;
const SESSION_MS = 7 * 24 * HOUR;
const MIN_ACCOUNT_AGE_MS = 30 * 24 * HOUR;

const db = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

const reply = (body: unknown, status = 200) => Response.json(body, { status });
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function ok<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error;
  return res;
}

async function checkRateLimit(bucket: string, max: number, windowSecs: number): Promise<boolean> {
  if (!db) return false;
  const res = ok(
    await db.rpc("check_rank_rate_limit", {
      p_bucket: bucket,
      p_max: max,
      p_window_secs: windowSecs,
    }),
  );
  return res.data === true;
}

async function getClientIpHash(req: Request): Promise<string> {
  const fwd = req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip") ?? "unknown";
  const first = fwd.split(",")[0].trim().slice(0, 64) || "unknown";
  return (await sha256(`ip:${first}`)).slice(0, 24);
}

const rankOf = async (id: string): Promise<string> => {
  const res = ok(await db!.rpc("rank_of", { p_discord_id: id }));
  return String(res.data ?? "free");
};

async function login(req: Request, accessToken: unknown) {
  if (typeof accessToken !== "string" || accessToken.length < 10 || accessToken.length > 512) {
    return reply({ error: "bad_request" }, 400);
  }
  const ipHash = await getClientIpHash(req);
  if (!(await checkRateLimit(`login:${ipHash}`, 15, 300))) {
    return reply({ error: "rate_limited" }, 429);
  }

  const res = await fetch("https://discord.com/api/oauth2/@me", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return reply({ error: "unauthorized" }, 401);

  const info = await res.json();
  // Strict audience check: token MUST be issued to our Discord app ID.
  if (
    !DISCORD_CLIENT_ID ||
    info?.application?.id !== DISCORD_CLIENT_ID ||
    typeof info?.user?.id !== "string" ||
    !/^\d{17,20}$/.test(info.user.id)
  ) {
    return reply({ error: "unauthorized" }, 401);
  }

  const discordId: string = info.user.id;
  const token = randomSessionToken();
  const tokenHash = await sha256(token);

  ok(await db!.from("rank_sessions").delete().lt("expires_at", iso(0)));
  ok(
    await db!.from("rank_sessions").insert({
      token_hash: tokenHash,
      discord_id: discordId,
      expires_at: iso(SESSION_MS),
    }),
  );

  return reply({
    session: token,
    discordId,
    rank: await rankOf(discordId),
  });
}

async function logout(tokenHash: string) {
  ok(await db!.from("rank_sessions").delete().eq("token_hash", tokenHash));
  return reply({ ok: true });
}

async function heartbeat(id: string, hasAd: unknown, puuid: unknown) {
  if (hasAd === false) {
    ok(await db!.from("promo_leases").delete().eq("discord_id", id));
    return reply({ rank: await rankOf(id) });
  }
  if (hasAd !== true || typeof puuid !== "string" || !/^[0-9a-f-]{36,78}$/i.test(puuid)) {
    return reply({ error: "bad_request" }, 400);
  }
  // Discord snowflake embeds account creation timestamp (anti-throwaway guard).
  const created = Number((BigInt(id) >> 22n) + 1420070400000n);
  if (Date.now() - created < MIN_ACCOUNT_AGE_MS) {
    return reply({ error: "account_too_new" }, 403);
  }

  ok(await db!.from("promo_leases").delete().lt("expires_at", iso(0)));
  const { error } = await db!.from("promo_leases").upsert({
    discord_id: id,
    puuid_hash: await sha256(puuid.toLowerCase()),
    last_seen: iso(0),
    expires_at: iso(LEASE_MS),
  });
  if (error?.code === "23505") return reply({ error: "lol_account_in_use" }, 409);
  if (error) throw error;
  return reply({ rank: await rankOf(id) });
}

async function admin(actor: string, action: string, target: unknown) {
  if ((await rankOf(actor)) !== "dev") return reply({ error: "forbidden" }, 403);
  if (!(await checkRateLimit(`admin:${actor}`, 30, 60))) {
    return reply({ error: "rate_limited" }, 429);
  }
  if (typeof target !== "string" || !/^\d{17,20}$/.test(target)) {
    return reply({ error: "bad_request" }, 400);
  }

  if (action === "grant") ok(await db!.from("premium_grants").upsert({ discord_id: target }));
  if (action === "revoke") ok(await db!.from("premium_grants").delete().eq("discord_id", target));
  if (action === "ban") {
    ok(await db!.from("rank_bans").upsert({ discord_id: target }));
    ok(await db!.from("promo_leases").delete().eq("discord_id", target));
  }
  if (action === "unban") ok(await db!.from("rank_bans").delete().eq("discord_id", target));

  ok(await db!.from("rank_audit").insert({ actor, action, target }));
  return reply({ target, rank: await rankOf(target) });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  // Hard startup/config guard: refuse everything if secrets are missing.
  if (!db || !DISCORD_CLIENT_ID) {
    console.error("ranks edge function misconfigured: missing required env secrets");
    return reply({ error: "server_misconfigured" }, 500);
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return reply({ error: "bad_request" }, 400);

    if (body.action === "login") return await login(req, body.accessToken);

    const session = (req.headers.get("x-rank-session") ?? "").trim();
    if (!/^[0-9a-f]{64}$/.test(session)) return reply({ error: "unauthorized" }, 401);

    const tokenHash = await sha256(session);
    if (!(await checkRateLimit(`sess:${tokenHash.slice(0, 24)}`, 60, 60))) {
      return reply({ error: "rate_limited" }, 429);
    }

    const { data } = ok(
      await db
        .from("rank_sessions")
        .select("discord_id")
        .eq("token_hash", tokenHash)
        .gt("expires_at", iso(0))
        .maybeSingle(),
    );
    if (!data?.discord_id) return reply({ error: "unauthorized" }, 401);

    switch (body.action) {
      case "me":
        return reply({ discordId: data.discord_id, rank: await rankOf(data.discord_id) });
      case "logout":
        return await logout(tokenHash);
      case "heartbeat":
        return await heartbeat(data.discord_id, body.hasAd, body.puuid);
      case "grant":
      case "revoke":
      case "ban":
      case "unban":
        return await admin(data.discord_id, body.action, body.target);
      default:
        return reply({ error: "bad_request" }, 400);
    }
  } catch (e) {
    console.error(e);
    return reply({ error: "server_error" }, 500);
  }
});
