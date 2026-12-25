import "server-only";
import {
  randomBytes,
  randomUUID,
  scrypt as derive,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { database, dataDirectory, StoreError } from "./server";
import type { Identity } from "./permissions";
import { legacyScope, type AccessScope } from "./access";
import type { StaffArea } from "./staff-areas";
const scrypt = promisify(derive);
interface Account extends Identity {
  hash: string;
  salt: string;
  disabled: boolean;
  // Staff: the website whose client manages this account.
  staffOf?: string;
}
const store = globalThis as typeof globalThis & {
  accountQueue?: Promise<unknown>;
};
async function accounts<T>(
  fn: (items: Account[]) => T | Promise<T>,
  write = false,
): Promise<T> {
  const sql = await database();
  if (sql)
    return (await sql.begin(async (tx) => {
      await tx`INSERT INTO harbstone_project(id,document) VALUES ('accounts','[]'::jsonb) ON CONFLICT DO NOTHING`;
      const [row] =
        await tx`SELECT document FROM harbstone_project WHERE id='accounts' FOR UPDATE`;
      const result = await fn(row.document);
      if (write)
        await tx`UPDATE harbstone_project SET document=${tx.json(row.document)} WHERE id='accounts'`;
      return result;
    })) as T;
  if (process.env.VERCEL)
    throw new StoreError("Account storage is not configured.", 503);
  const operation = (store.accountQueue ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const file = path.join(dataDirectory, "accounts.json");
      let items: Account[];
      try {
        items = JSON.parse(await readFile(file, "utf8"));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
        items = [];
      }
      const result = await fn(items);
      if (write) {
        await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
        await writeFile(file + ".tmp", JSON.stringify(items), { mode: 0o600 });
        await rename(file + ".tmp", file);
      }
      return result;
    });
  store.accountQueue = operation;
  return operation;
}
const publicAccount = ({
  id,
  email,
  name,
  role,
  version,
  disabled,
  scope,
  areas,
  staffOf,
}: Account) => ({
  id,
  email,
  name,
  role,
  version,
  disabled,
  // Accounts created before multi-site support keep access to the first website only.
  scope: scope ?? legacyScope(),
  // A staff account without a list sees nothing rather than everything.
  ...(staffOf ? { staffOf, areas: areas ?? [] } : {}),
});
export const listAccounts = () => accounts((items) => items.map(publicAccount));
export const emailFree = async (value: string) => {
  const email = value.trim().toLowerCase();
  return email !== process.env.CMS_ADMIN_EMAIL?.toLowerCase() && !(await accounts((items) => items.some((a) => a.email === email)));
};
export const accountIdentity = (id: string, version: number) =>
  accounts((items) => {
    const item = items.find(
      (a) => a.id === id && a.version === version && !a.disabled,
    );
    return item ? publicAccount(item) : null;
  });
export async function accountLogin(email: unknown, password: unknown) {
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    password.length > 256
  )
    return null;
  const item = await accounts((items) =>
    items.find((a) => a.email === email.trim().toLowerCase()),
  );
  // Derive for unknown users too, to avoid a cheap account-existence timing signal.
  const hash = (await scrypt(
    password,
    item?.salt || "harbstone-unknown-account",
    64,
  )) as Buffer;
  if (
    !item ||
    item.disabled ||
    !timingSafeEqual(hash, Buffer.from(item.hash, "hex"))
  )
    return null;
  return publicAccount(item);
}
export async function saveAccount(input: {
  id?: string;
  name?: string;
  email?: string;
  password?: string;
  disabled?: boolean;
  scope?: AccessScope;
  role?: "client" | "designer";
  areas?: StaffArea[];
  // Set by staff.ts: a new person of this website, or a change of one of its people only.
  staffOf?: string;
}) {
  const credentials = input.password
    ? { salt: randomBytes(24).toString("hex"), hash: "" }
    : undefined;
  if (credentials)
    credentials.hash = (
      (await scrypt(input.password!, credentials.salt, 64)) as Buffer
    ).toString("hex");
  return accounts((items) => {
    if (input.id) {
      const item = items.find((a) => a.id === input.id);
      if (!item || (input.staffOf && item.staffOf !== input.staffOf)) throw new StoreError("Account not found.", 404);
      if (input.staffOf && input.name) item.name = input.name;
      if (item.staffOf && input.areas) item.areas = input.areas;
      if (input.scope) item.scope = input.scope;
      // Scopes are re-read on every request, so changing them keeps sessions valid.
      if (!credentials && input.disabled === undefined)
        return publicAccount(item);
      if (credentials) Object.assign(item, credentials);
      if (input.disabled !== undefined) item.disabled = input.disabled;
      item.version++;
      return publicAccount(item);
    }
    const email = input.email!.trim().toLowerCase();
    if (
      email === process.env.CMS_ADMIN_EMAIL?.toLowerCase() ||
      items.some((a) => a.email === email)
    )
      throw new StoreError("This email already has an account.", 409);
    if (items.length >= 1000) throw new StoreError("Account limit reached.");
    const item: Account = {
      id: randomUUID(),
      email,
      name: input.name!,
      role: input.role ?? "client",
      version: 1,
      disabled: false,
      ...credentials!,
      ...(input.scope ? { scope: input.scope } : {}),
      ...(input.staffOf ? { staffOf: input.staffOf, areas: input.areas ?? [] } : {}),
    };
    items.push(item);
    return publicAccount(item);
  }, true);
}
export const removeStaff = (id: string, staffOf: string) =>
  accounts((items) => {
    const at = items.findIndex((a) => a.id === id && a.staffOf === staffOf);
    if (at < 0) throw new StoreError("Account not found.", 404);
    items.splice(at, 1);
  }, true);
export async function changeOwnPassword(
  id: string,
  version: number,
  currentPassword: string,
  newPassword: string,
) {
  const salt = randomBytes(24).toString("hex");
  const hash = ((await scrypt(newPassword, salt, 64)) as Buffer).toString(
    "hex",
  );
  return accounts(async (items) => {
    const item = items.find(
      (account) =>
        account.id === id && account.version === version && !account.disabled,
    );
    if (!item)
      throw new StoreError("Sign in again before changing your password.", 401);
    const current = (await scrypt(currentPassword, item.salt, 64)) as Buffer;
    if (!timingSafeEqual(current, Buffer.from(item.hash, "hex")))
      throw new StoreError("Your current password is incorrect.", 400);
    Object.assign(item, { salt, hash, version: item.version + 1 });
    return publicAccount(item);
  }, true);
}
