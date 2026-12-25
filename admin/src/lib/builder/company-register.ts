import "server-only";
import { StoreError } from "./server";

// A company by its registration number, from the public registers (free, no key):
// Latvia: open data of Uzņēmumu reģistrs on data.gov.lv, updated daily; Estonia: e-Business Register.
export interface RegisteredCompany {
  country: "LV" | "EE";
  number: string;
  name: string;
  address: string;
}
const LV = "https://data.gov.lv/dati/lv/api/3/action/datastore_search?resource_id=25e80bf3-f107-4ab4-89ef-251b5b9374e9&limit=1&filters=";
const EE = "https://ariregister.rik.ee/est/api/autocomplete?q=";
const known = new Map<string, RegisteredCompany>();

async function ask(url: string) {
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } catch {
    throw new StoreError("The company register does not answer now. Try again, or enter the name yourself.", 503);
  }
}
const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const missing = () => new StoreError("There is no company with this number. Check the number.", 404);
const closed = () => new StoreError("This company is closed in the register.", 409);

// "40203296018", "LV 40203296018", "10137319": the length tells the country.
export function registerNumber(value: string) {
  const number = value.replace(/^\s*(LV|EE)/i, "").replace(/[\s-]/g, "");
  return /^\d{11}$/.test(number) || /^\d{8}$/.test(number) ? number : null;
}
export async function findCompany(value: string): Promise<RegisteredCompany> {
  const number = registerNumber(value);
  if (!number) throw new StoreError("A Latvian number has 11 digits, an Estonian one 8.");
  const saved = known.get(number);
  if (saved) return saved;
  let company: RegisteredCompany;
  if (number.length === 11) {
    const record = (await ask(LV + encodeURIComponent(JSON.stringify({ regcode: number }))))?.result?.records?.[0];
    if (!record || String(record.regcode) !== number) throw missing();
    if (record.terminated || text(record.closed, 5)) throw closed();
    const index = Number(record.index) ? `LV-${String(record.index).padStart(4, "0")}` : "";
    company = { country: "LV", number, name: text(record.name, 100), address: [text(record.address, 200), index].filter(Boolean).join(", ") };
  } else {
    const list = (await ask(EE + number))?.data;
    const record = Array.isArray(list) ? list.find((item) => String(item.reg_code) === number) : null;
    if (!record) throw missing();
    if (record.status && !["R", "N"].includes(record.status)) throw closed();
    company = { country: "EE", number, name: text(record.name, 100), address: [text(record.legal_address, 200), text(record.zip_code, 10)].filter(Boolean).join(", ") };
  }
  if (!company.name) throw missing();
  if (known.size > 500) known.clear();
  known.set(number, company);
  return company;
}
