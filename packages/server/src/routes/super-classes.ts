import type { FastifyInstance } from "fastify";
import type { ApiResponse, SuperClassData } from "@nul/shared";
import { parseSuperClassData } from "@nul/shared";
import { getSheetData } from "../services/sheets.js";

const SUPER_CLASSES = "SUPER_CLASS";

export default async function superClassesRoutes(app: FastifyInstance) {
  const auth = { onRequest: [app.authenticate] };

  app.get("/super-classes", auth, async (_req, reply) => {
    const sheet = await getSheetData(SUPER_CLASSES);
    const data = sheet.rows
      .map((row) => parseSuperClassData(row as Record<string, unknown>))
      .filter((s) => s.name);
    return reply.send({ success: true, data } satisfies ApiResponse<SuperClassData[]>);
  });
}
