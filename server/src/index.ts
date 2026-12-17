// 상태(2026-12): 자체 서버 전환 목표용 골격이다. 현재 제품의 로그인과
// 동기화는 Supabase를 쓰고(learning/auth, learning/sync, server/db/supabase),
// 이 서버는 클라이언트·시험·레시피 어디에도 연결되어 있지 않다.
// 제품 경로로 옮기려면 AGENTS.md 제품 판단 절의 전환 문서를 먼저 확정한다.
import { createServer as createHttpServer } from "node:http";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";

type User = { id: string; email: string; salt: string; hash: string };
type JsonValue = unknown;

const usersByEmail = new Map<string, User>();
const sessions = new Map<string, string>();
const syncStore = new Map<string, JsonValue>();

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

function passwordMatches(password: string, user: User): boolean {
  const candidate = Buffer.from(hashPassword(password, user.salt), "hex");
  const stored = Buffer.from(user.hash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

function issueSession(userId: string): string {
  const token = randomBytes(32).toString("hex");
  sessions.set(token, userId);
  return token;
}

function sessionUserId(req: { headers: Record<string, string | string[] | undefined> }): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return null;
  return sessions.get(header.slice("Bearer ".length)) ?? null;
}

async function readJson(req: AsyncIterable<Buffer>): Promise<Record<string, JsonValue>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null) throw new Error("JSON object required");
  return parsed as Record<string, JsonValue>;
}

function credentials(body: Record<string, JsonValue>): { email: string; password: string } | null {
  const email = body.email;
  const password = body.password;
  if (typeof email !== "string" || !email.includes("@")) return null;
  if (typeof password !== "string" || password.length < 8) return null;
  return { email: email.toLowerCase(), password };
}

export function createServer() {
  return createHttpServer(async (req, res) => {
    const send = (status: number, body: JsonValue): void => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/health") {
        send(200, { ok: true });
        return;
      }
      if (req.method === "POST" && (url.pathname === "/auth/signup" || url.pathname === "/auth/signin")) {
        const creds = credentials(await readJson(req));
        if (!creds) {
          send(400, { error: "email and password (8+ chars) required" });
          return;
        }
        const existing = usersByEmail.get(creds.email);
        if (url.pathname === "/auth/signup") {
          if (existing) {
            send(409, { error: "account exists" });
            return;
          }
          const salt = randomBytes(16).toString("hex");
          const user: User = { id: randomBytes(16).toString("hex"), email: creds.email, salt, hash: hashPassword(creds.password, salt) };
          usersByEmail.set(user.email, user);
          send(201, { token: issueSession(user.id), userId: user.id });
          return;
        }
        if (!existing || !passwordMatches(creds.password, existing)) {
          send(401, { error: "invalid credentials" });
          return;
        }
        send(200, { token: issueSession(existing.id), userId: existing.id });
        return;
      }
      const userId = sessionUserId(req);
      if (!userId) {
        send(401, { error: "session required" });
        return;
      }
      if (req.method === "GET" && url.pathname === "/auth/me") {
        const user = [...usersByEmail.values()].find((u) => u.id === userId);
        send(200, { userId, email: user ? user.email : null });
        return;
      }
      if (req.method === "PUT" && url.pathname === "/sync") {
        const body = await readJson(req);
        syncStore.set(userId, body.value ?? null);
        send(200, { ok: true });
        return;
      }
      if (req.method === "GET" && url.pathname === "/sync") {
        send(200, { value: syncStore.get(userId) ?? null });
        return;
      }
      send(404, { error: "not found" });
    } catch {
      send(400, { error: "bad request" });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? "8787");
  createServer().listen(port, () => {
    console.log(`aiden-game-server listening on ${port}`);
  });
}
