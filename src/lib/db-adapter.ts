/**
 * Database Adapter Abstraction
 *
 * Potstickers boots with zero-config embedded SQLite by default (`DATABASE_PATH`).
 * For high-throughput multi-instance self-hosting, PostgreSQL schema readiness is provided
 * in `db/postgres-schema.sql` and `docker-compose.yml` (`--profile postgres`).
 */

export type DatabaseDialect = "sqlite" | "postgres";

export interface DatabaseRuntimeInfo {
  dialect: DatabaseDialect;
  configuredPathOrUrl: string;
  postgresSchemaPath: string;
  postgresReady: boolean;
}

export function detectDatabaseRuntime(): DatabaseRuntimeInfo {
  const pgUrl = process.env.DATABASE_URL?.trim();
  const defaultSqlitePath = process.env.VERCEL
    ? "/tmp/potstickers/potstickers.db"
    : "./data/potstickers.db";
  const sqlitePath = process.env.DATABASE_PATH?.trim() || defaultSqlitePath;

  if (pgUrl && (pgUrl.startsWith("postgres://") || pgUrl.startsWith("postgresql://"))) {
    return {
      dialect: "postgres",
      configuredPathOrUrl: pgUrl.replace(/:\/\/([^:]+):([^@]+)@/, "://$1:***@"),
      postgresSchemaPath: "db/postgres-schema.sql",
      postgresReady: true,
    };
  }

  return {
    dialect: "sqlite",
    configuredPathOrUrl: sqlitePath,
    postgresSchemaPath: "db/postgres-schema.sql",
    postgresReady: true,
  };
}
