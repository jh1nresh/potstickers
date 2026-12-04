import { NextResponse } from "next/server";
import { getDashboardMetrics, getDefaultProject } from "@/lib/db";
import { detectDatabaseRuntime } from "@/lib/db-adapter";
import { getEnterpriseLicenseStatus } from "@ee/license";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const project = getDefaultProject();
    const metrics = getDashboardMetrics(project.id);
    return NextResponse.json({
      ok: true,
      service: "potstickers",
      project: project.id,
      metrics: {
        savedMrrCents: metrics.savedMrrCents,
        saveRatePercent: metrics.saveRatePercent,
        totalCompletedSessions: metrics.totalCompletedSessions,
      },
      database: detectDatabaseRuntime(),
      enterprise: getEnterpriseLicenseStatus(),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Health check failed" },
      { status: 500 }
    );
  }
}
