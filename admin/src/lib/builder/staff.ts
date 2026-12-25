import "server-only";
import { z } from "zod";
import { accountPassword } from "./account-input";
import { listAccounts, removeStaff, saveAccount } from "./accounts";
import { StoreError } from "./server";
import { STAFF_AREAS } from "./staff-areas";

// Staff of one website: its client adds people and chooses what each of them sees.
const MAX_STAFF = 30;
const id = z.string().min(1).max(100);
const areas = z
  .array(z.enum(STAFF_AREAS))
  .min(1)
  .max(STAFF_AREAS.length)
  .transform((list) => [...new Set(list)]);
const name = z.string().trim().min(1).max(100);
export const newStaff = z.object({ name, email: z.email().max(254), password: accountPassword, areas }).strict();
export const staffChange = z
  .object({ id, name: name.optional(), areas: areas.optional(), password: accountPassword.optional(), disabled: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 1);
export const staffRef = z.object({ id }).strict();

export const listStaff = async (siteId: string) =>
  (await listAccounts())
    .filter((a) => a.staffOf === siteId)
    .map((a) => ({ id: a.id, name: a.name, email: a.email, areas: a.areas ?? [], disabled: a.disabled }));
export type StaffMember = Awaited<ReturnType<typeof listStaff>>[number];
export async function addStaff(siteId: string, input: z.infer<typeof newStaff>) {
  if ((await listStaff(siteId)).length >= MAX_STAFF) throw new StoreError(`Up to ${MAX_STAFF} people per website.`);
  await saveAccount({ ...input, role: "client", scope: { companies: [], sites: [siteId] }, staffOf: siteId });
}
// saveAccount and removeStaff check that the person belongs to this website.
export const changeStaff = (siteId: string, input: z.infer<typeof staffChange>) => saveAccount({ ...input, staffOf: siteId });
export const deleteStaff = (siteId: string, person: string) => removeStaff(person, siteId);
