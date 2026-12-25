import { getDatabasePool } from "@/lib/database";

export async function GET() {
  try {
    await getDatabasePool().query("SELECT 1");
    return Response.json({ status: "ok" });
  } catch (error) {
    console.error("Database health check failed:", error instanceof Error ? error.message : error);
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
