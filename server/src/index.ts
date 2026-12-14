import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { z } from "zod";
import { FLAGS, planControl } from "./controls";
import { withDevice } from "./della";
import { history } from "./history";
import { backfillOutdoor, geocode } from "./outdoor";
import { getStatus, rememberFlag, requestReset, requestTakeOver, startLoop, tick } from "./loop";
import { loadSettings, saveSettings, settingsSchema, toPublic, type PublicSettings, type Settings } from "./settings";
import type { Status } from "./loop";

export type StatusResponse = { settings: PublicSettings; status: Status };

// Past outside temperatures for readings saved before the weather was set up, or while it couldn't be reached
const fillOutdoor = (settings: Settings) =>
  void backfillOutdoor(settings)
    .then((filled) => filled > 0 && app.log.info({ filled }, "Filled in past outside temperatures"))
    .catch((error: unknown) => app.log.warn({ err: error }, "Couldn't fill in past outside temperatures"));

const port = Number(process.env.PORT ?? 4646);
if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`PORT must be a positive integer, got "${process.env.PORT}"`);
}

const app = Fastify({ logger: true, disableRequestLogging: true });

app.get("/api/status", async (): Promise<StatusResponse> => {
  const settings = loadSettings();
  return { settings: toPublic(settings), status: getStatus(settings.unit) };
});

app.put("/api/settings", async (request, reply) => {
  const parsed = settingsSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: z.prettifyError(parsed.error) });
  // A new place is looked up once here, so each minute's weather call already has coordinates
  const { outdoor } = parsed.data;
  const place = outdoor.place.trim();
  const before = loadSettings().outdoor;
  let located = { place, latitude: null as number | null, longitude: null as number | null };
  if (place && place === before.place && before.latitude !== null) located = before;
  else if (place) {
    try {
      located = await geocode(place);
    } catch (error) {
      return reply.code(400).send({ error: `Outside temperature: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  const saved = saveSettings({ ...parsed.data, outdoor: { ...outdoor, ...located } });
  requestReset();
  void tick(app.log).catch((error: unknown) => app.log.error({ err: error }, "Climate check after save failed"));
  if (located.place !== before.place) fillOutdoor(saved);
  return { settings: toPublic(saved) };
});

app.post("/api/take-over", async () => {
  requestTakeOver();
  await tick(app.log).catch((error: unknown) => app.log.error({ err: error }, "Climate check after take over failed"));
  return { ok: true };
});

const controlBody = z.object({ name: z.string(), value: z.string() });

app.put("/api/controls", async (request, reply) => {
  const parsed = controlBody.safeParse(request.body);
  const plan = parsed.success ? planControl(parsed.data.name, parsed.data.value) : undefined;
  if (!plan || !parsed.success) return reply.code(400).send({ error: "Unknown control or value" });
  const { name, value } = parsed.data;
  const { device } = loadSettings();
  if (!device.ip || !device.id || !device.key) return reply.code(400).send({ error: "Add the mini-split's IP, ID and key in Settings first" });
  try {
    await withDevice(device, async (unit) => {
      const writes = plan(await unit.read());
      if (Object.keys(writes).length > 0) await unit.write(writes);
    });
    if (FLAGS.some((flag) => flag.name === name)) rememberFlag(name, value === "on");
  } catch (error) {
    return reply.code(502).send({ error: `Mini-split: ${error instanceof Error ? error.message : String(error)}` });
  }
  await tick(app.log).catch((error: unknown) => app.log.error({ err: error }, "Climate check after control failed"));
  return { ok: true };
});

const historyQuery = z.object({ hours: z.coerce.number().int().min(1).max(24 * 30).default(24) });

app.get("/api/history", async (request, reply) => {
  const parsed = historyQuery.safeParse(request.query);
  if (!parsed.success) return reply.code(400).send({ error: z.prettifyError(parsed.error) });
  return history(parsed.data.hours, loadSettings().unit);
});

const web = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(web)) await app.register(fastifyStatic, { root: web });

startLoop(app.log);
fillOutdoor(loadSettings());
await app.listen({ host: "0.0.0.0", port });
