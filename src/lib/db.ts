export type Env = {
  DB: D1Database;
  X_CLIENT_ID: string;
  X_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  PRICE_API_BASE_URL: string; // e.g. https://api.coingecko.com/api/v3
};

export function newId(): string {
  return crypto.randomUUID();
}

export async function first<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T | null> {
  const row = await db.prepare(sql).bind(...params).first<T>();
  return row ?? null;
}

export async function all<T>(db: D1Database, sql: string, ...params: unknown[]): Promise<T[]> {
  const res = await db.prepare(sql).bind(...params).all<T>();
  return res.results ?? [];
}

export async function run(db: D1Database, sql: string, ...params: unknown[]): Promise<void> {
  await db.prepare(sql).bind(...params).run();
}
