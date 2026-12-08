import { connection } from "next/server";
import { prisma } from "@/lib/db/prisma";

/**
 * Liveness + database check for deployments and uptime monitors.
 * Deliberately reveals nothing beyond up/down and latency.
 */
export async function GET() {
  await connection(); // always run per request, never prerender at build

  const started = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({
      status: "ok",
      database: "up",
      latencyMs: Math.round(performance.now() - started),
    });
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json({ status: "degraded", database: "down" }, { status: 503 });
  }
}
