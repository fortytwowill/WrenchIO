/**
 * Creates a sample company in a running development server:
 *   bun run db:seed            (server from `bun run dev`, on :3201)
 * Refuses anything but a local address.
 */
const API = process.env.SEED_URL ?? "http://localhost:3201";
const ORIGIN = process.env.APP_URL ?? "http://localhost:5190";
const EMAIL = "owner@dev.local";
const PASSWORD = "Dev-Passw0rd!x";

if (!["localhost", "127.0.0.1"].includes(new URL(API).hostname)) throw new Error("db:seed is for local development only");

let cookie = "";
async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API}/api${path}`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
  const cookies = response.headers.getSetCookie().map((c) => c.split(";")[0]!);
  if (cookies.length) cookie = cookies.join("; ");
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

export {};
type Made = { id: number };
const day = 86_400_000;

await post("/auth/signup", {
  email: EMAIL,
  password: PASSWORD,
  firstName: "Dev",
  lastName: "Owner",
  phone: "5550100",
  companyName: "Northern Works",
  employeesCount: 12,
  language: "EN",
});
const plant = await post<Made>("/locations", { name: "Plant A", address: "1 Harbour Road, Montréal", latitude: 45.5, longitude: -73.55 });
const compressor = await post<Made>("/assets", { name: "Air compressor 2", location: { id: plant.id }, acquisitionCost: 8400 });
const press = await post<Made>("/assets", { name: "Hydraulic press", location: { id: plant.id } });
const meter = await post<Made>("/meters", { name: "Run hours", unit: "h", updateFrequency: 7, asset: { id: compressor.id } });
await post("/readings", { value: 1240.5, meter: { id: meter.id } });
await post("/vendors", { name: "Acme", companyName: "Acme Supply" });
await post("/customers", { name: "Northwind", email: "buyer@northwind.test" });
await post("/parts", { name: "Drive belt", cost: 25, quantity: 1, minQuantity: 2, barcode: "BELT-1" });
for (const [title, priority, offset, asset] of [
  ["Replace drive belt — squealing under load", "HIGH", 1, compressor],
  ["Inspect guards", "MEDIUM", 4, press],
  ["Grease bearings", "LOW", -2, press],
] as const) {
  await post("/work-orders", { title, priority, dueDate: new Date(Date.now() + offset * day).toISOString(), asset: { id: asset.id } });
}
await post("/requests", { title: "Door is stuck", priority: "LOW" });
await post("/preventive-maintenances", {
  name: "Monthly compressor check",
  title: "Monthly compressor check",
  startsOn: new Date().toISOString(),
  frequency: 1,
  recurrenceType: "MONTHLY",
  recurrenceBasedOn: "SCHEDULED_DATE",
  asset: { id: compressor.id },
});
console.log(`Sample company created. Sign in as ${EMAIL} / ${PASSWORD}`);
