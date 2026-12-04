import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getEmbedJs } from "@/app/embed.js/route";
import { detectDatabaseRuntime, resolveDbPath } from "@/lib/db-adapter";

const ROOT = path.resolve(process.cwd());

function walkFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

describe("Executable repository invariants (/audit-agent-instructions)", () => {
  it("root-anchors directory rules in .gitignore and tracks zero secrets or SQLite DB files", () => {
    const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    for (const anchored of ["/node_modules/", "/.next/", "/.vercel/", "/out/", "/build/", "/data/", "/coverage/"]) {
      assert.ok(gitignore.includes(anchored), `.gitignore must root-anchor ${anchored}`);
    }
    for (const secretRule of [".env", "*.db", "*.db-wal", "*.db-shm"]) {
      assert.ok(gitignore.includes(secretRule), `.gitignore must exclude ${secretRule}`);
    }

    const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
    for (const file of tracked) {
      assert.ok(
        !/^\.env($|\.(?!example$))/.test(path.basename(file)),
        `Secret env file must never be tracked: ${file}`
      );
      assert.ok(
        !/\.(db|db-wal|db-shm|sqlite|sqlite3)$/.test(file),
        `SQLite database file must never be tracked: ${file}`
      );
    }
  });

  it("ships the full GNU AGPL-3.0 LICENSE text", () => {
    const license = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
    assert.ok(license.length > 30_000, `LICENSE looks truncated (${license.length} bytes)`);
    assert.ok(license.includes("GNU AFFERO GENERAL PUBLIC LICENSE"));
    assert.ok(license.includes("Version 3, 19 November 2007"));
  });

  it("enforces Vercel /tmp SQLite path safety and disables standalone output on VERCEL=1", () => {
    const origVercel = process.env.VERCEL;
    const origDbPath = process.env.DATABASE_PATH;
    const origDbUrl = process.env.DATABASE_URL;
    try {
      process.env.VERCEL = "1";
      delete process.env.DATABASE_PATH;
      delete process.env.DATABASE_URL;
      assert.equal(resolveDbPath(), "/tmp/potstickers/potstickers.db");
      assert.equal(detectDatabaseRuntime().configuredPathOrUrl, "/tmp/potstickers/potstickers.db");

      delete process.env.VERCEL;
      assert.ok(resolveDbPath().endsWith(path.join("data", "potstickers.db")));
    } finally {
      if (origVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origVercel;
      if (origDbPath === undefined) delete process.env.DATABASE_PATH;
      else process.env.DATABASE_PATH = origDbPath;
      if (origDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = origDbUrl;
    }

    const nextCfg = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    assert.ok(nextCfg.includes("process.env.VERCEL ? undefined : \"standalone\""));
  });

  it("enforces zero unslop UI regressions and preserves Emil mobile/motion platform rules", () => {
    const uiFiles = walkFiles(path.join(ROOT, "src"), [".ts", ".tsx", ".css"]);
    for (const file of uiFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      assert.ok(!/\btransition-all\b|transition:\s*all\b/.test(content), `Forbidden transition-all in ${rel}`);
      assert.ok(!/\banimate-(pulse|bounce)\b/.test(content), `Forbidden slop animation in ${rel}`);
      assert.ok(!/\buppercase\b/.test(content), `Forbidden uppercase eyebrow in ${rel}`);
      assert.ok(!/\bmin-h-screen\b|100vh\b/.test(content), `Use 100dvh instead of 100vh/min-h-screen in ${rel}`);
      assert.ok(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/.test(content), `Never disable zoom in ${rel}`);
    }

    const tw = fs.readFileSync(path.join(ROOT, "tailwind.config.ts"), "utf8");
    assert.ok(tw.includes("hoverOnlyWhenSupported: true"), "Tailwind must gate hover behind hoverOnlyWhenSupported");

    const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    for (const required of [
      "-webkit-tap-highlight-color: transparent",
      "touch-action: manipulation",
      "@media (pointer: coarse)",
      "font-size: 16px",
      "@media (hover: hover)",
      "@media (prefers-reduced-motion: reduce)",
    ]) {
      assert.ok(css.includes(required), `globals.css missing required mobile/motion rule: ${required}`);
    }
  });

  it("enforces Open-Core ee/ boundary (core src/ never calls commercial assertions; ee/ fails closed)", () => {
    const srcFiles = walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      const eeImports = content.match(/from\s+["']@ee\/[^"']+["']/g) ?? [];
      for (const imp of eeImports) {
        assert.equal(imp, 'from "@ee/license"', `Core ${rel} must only import read-only status from @ee/license, found ${imp}`);
      }
      assert.ok(!content.includes("assertEnterpriseFeature"), `Core ${rel} must never hard-gate on assertEnterpriseFeature`);
    }

    for (const eeFile of ["sso.ts", "workspaces.ts", "experiments.ts"]) {
      const content = fs.readFileSync(path.join(ROOT, "ee", eeFile), "utf8");
      assert.ok(content.includes("assertEnterpriseFeature("), `ee/${eeFile} must enforce assertEnterpriseFeature`);
    }
  });

  it("serves /embed.js with ETag, Cache-Control, and 304 Not Modified support", async () => {
    const res1 = await getEmbedJs(new NextRequest("http://localhost:3101/embed.js"));
    assert.equal(res1.status, 200);
    const etag = res1.headers.get("etag");
    const cc = res1.headers.get("cache-control");
    assert.ok(etag && etag.startsWith('"'), "Expected quoted ETag on /embed.js");
    assert.ok(cc && cc.includes("max-age="), "Expected Cache-Control max-age on /embed.js");

    const res304 = await getEmbedJs(
      new NextRequest("http://localhost:3101/embed.js", { headers: { "if-none-match": etag! } })
    );
    assert.equal(res304.status, 304);
  });
});
