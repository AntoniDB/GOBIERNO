import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Sondeo de salud para el proxy inverso / monitor de uptime: 200 si la app responde y la base
// contesta, 503 si no. No devuelve detalles (ni versiones ni errores de la base).
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
