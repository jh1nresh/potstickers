import path from "path";

export type DatabaseDialect = "sqlite" | "postgres";

export interface DatabaseRuntimeInfo {
  dialect: DatabaseDialect;
  configuredPathOrUrl: string;
  postgresSchemaPath: string;
  postgresReady: boolean;
}

export function getDefaultSqlitePath(): string {
  return process.env.VERCEL ? "/tmp/potstickers/potstickers.db" : "./data/potstickers.db";
}

export function resolveDbPath(overridePath?: string): string {
  const fallback = getDefaultSqlitePath();
  const resolved = (overridePath ?? process.env.DATABASE_PATH?.trim() ?? fallback) || fallback;
  if (resolved === ":memory:") return ":memory:";
  return path.isAbsolute(resolved) ? resolved : path.resolve(process.cwd(), resolved);
}

export function detectDatabaseRuntime(): DatabaseRuntimeInfo {
  const pgUrl = process.env.DATABASE_URL?.trim();
  if (pgUrl && /^postgres(ql)?:\/\//.test(pgUrl)) {
    return {
      dialect: "postgres",
      configuredPathOrUrl: pgUrl.replace(/:\/\/([^:]+):([^@]+)@/, "://$1:***@"),
      postgresSchemaPath: "db/postgres-schema.sql",
      postgresReady: true,
    };
  }
  return {
    dialect: "sqlite",
    configuredPathOrUrl: process.env.DATABASE_PATH?.trim() || getDefaultSqlitePath(),
    postgresSchemaPath: "db/postgres-schema.sql",
    postgresReady: true,
  };
}
