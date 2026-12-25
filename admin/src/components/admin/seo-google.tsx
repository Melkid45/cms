"use client";
import { useEffect, useState } from "react";
import type { GoogleRow, GoogleView } from "@/lib/builder/seo/google-shared";
import { useAccess } from "./access-context";
import { message, send } from "./wallet-balance";
// Search Console numbers in the SEO report: shown, clicks, average place and the searches.
const URL = "/api/builder/seo/google";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const number = (n: number) => Math.round(n).toLocaleString("en-GB");
const place = (n: number) => (n ? String(Math.max(1, Math.round(n))) : "–");

function Total({ name, value, before }: { name: string; value: string; before: string }) {
  return (
    <div className="rounded-2xl bg-[#f5f5f5] px-4 py-4">
      <dt className="text-sm text-neutral-600">{name}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="mt-1 text-sm text-neutral-500">Before: {before}</dd>
    </div>
  );
}
function Searches({ title, rows }: { title: string; rows: GoogleRow[] }) {
  return (
    <div className="mt-7">
      <h3 className="text-base font-semibold">{title}</h3>
      <table className="mt-2 w-full text-left text-sm">
        <thead className="text-neutral-500">
          <tr>
            <th className="py-2 font-normal">Search</th>
            <th className="py-2 pl-3 text-right font-normal">Shown</th>
            <th className="py-2 pl-3 text-right font-normal">Clicks</th>
            <th className="py-2 pl-3 text-right font-normal">Place</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((row) => (
            <tr key={row.phrase}>
              <td className="py-2 break-words [overflow-wrap:anywhere]">{row.phrase}</td>
              <td className="py-2 pl-3 text-right">{number(row.shown)}</td>
              <td className="py-2 pl-3 text-right">{number(row.clicks)}</td>
              <td className="py-2 pl-3 text-right font-medium">{place(row.place)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SeoGoogle() {
  const { isOwner } = useAccess();
  const [view, setView] = useState<GoogleView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    send<GoogleView>(URL).then(setView, (e) => setError(message(e)));
  }, []);
  async function choose(property: string) {
    setBusy(true);
    setError("");
    try {
      setView(await send<GoogleView>(URL, { property }));
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }
  // Without a key on the server only our team is told.
  if (!view ? !error : view.state === "off" && !isOwner) return null;
  const { numbers, admin } = view ?? {};
  return (
    <section className="rounded-3xl bg-white p-6 sm:p-8">
      <h2 className="text-lg font-semibold">Your website in Google</h2>
      {numbers ? (
        <>
          <p className="mt-1 text-sm text-neutral-500">
            {day(numbers.from)} to {day(numbers.to)}, compared with the 28 days before. Google sends its numbers a few days late.
          </p>
          <dl className="mt-5 grid gap-3 sm:grid-cols-3">
            <Total name="Shown in Google" value={number(numbers.now.shown)} before={number(numbers.before.shown)} />
            <Total name="Clicks to your website" value={number(numbers.now.clicks)} before={number(numbers.before.clicks)} />
            <Total name="Average place" value={place(numbers.now.place)} before={place(numbers.before.place)} />
          </dl>
          {numbers.agreed.length > 0 && <Searches title="Searches you agreed on" rows={numbers.agreed} />}
          {numbers.top.length > 0 ? (
            <Searches title="How people find you" rows={numbers.top} />
          ) : (
            <p className="mt-5 text-base text-neutral-600">Google has no searches to show for these days yet.</p>
          )}
        </>
      ) : (
        view && (
          <p className="mt-2 text-base leading-7 text-neutral-600">
            {view.state === "off"
              ? "The Google key is not on the server yet. Clients do not see this block."
              : view.state === "error"
                ? "Google does not answer right now. Please look again later."
                : "The numbers from Google are not connected yet. Our team connects them."}
          </p>
        )
      )}
      {admin && (
        <div className="mt-6 rounded-2xl bg-[#f5f5f5] p-4 text-sm">
          <p className="font-medium">Only our team sees this</p>
          {admin.problem && <p className="mt-1 text-amber-700">{admin.problem}</p>}
          {admin.properties.length > 0 && (
            <label className="mt-3 block">
              Website in Search Console
              <select
                className="mt-1.5 block h-10 w-full rounded-xl bg-white px-3 outline-none focus-visible:ring-2 focus-visible:ring-[#2f5bd3]"
                value={admin.property ?? ""}
                disabled={busy}
                onChange={(e) => void choose(e.target.value)}
              >
                {!admin.properties.includes(admin.property ?? "") && (
                  <option value={admin.property ?? ""} disabled>
                    {admin.property ? `${admin.property} (no access)` : "Choose"}
                  </option>
                )}
                {admin.properties.map((p) => (
                  <option key={p} value={p}>
                    {p.replace("sc-domain:", "")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {admin.email && (
            <p className="mt-3 text-neutral-600 [overflow-wrap:anywhere]">
              Not in the list? In Search Console open Settings, Users and permissions, and add {admin.email}
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
