// Choice of delivery in a shop's checkout (cart page and instant popup), for websites with delivery
// ways (lib/builder/delivery-ways.ts): country → the ways that go there → address, parcel locker
// or pickup point. The server checks and prices the choice again when the order is sent.
import { wayPrice, wayText, type Locker, type Way } from "@/lib/builder/delivery-ways";

export interface DeliveryChoice {
  method: "pickup" | "delivery";
  way: string;
  country: string;
  address: string;
  locker: string;
  point: { lat: number; lon: number } | null;
}
export interface DeliveryPicker {
  // The chosen way with its price for this order, or null.
  chosen: () => { name: string; price: number } | null;
  // What to send, or null after showing what is missing.
  read: () => DeliveryChoice | null;
  // The order total changed: "free from" may apply now.
  refresh: () => void;
}
const CSS = `.dpk{display:flex;flex-direction:column;gap:10px;min-width:0;font:inherit;color:inherit}
.dpk [hidden]{display:none!important}
.dpk-f{display:block;width:100%;min-width:0;height:48px;padding:0 14px;border:1px solid rgb(127 127 127/.35);border-radius:10px;background:transparent;color:inherit;font:inherit;font-size:16px;margin:0}
.dpk-f option{color:#111;background:#fff}
.dpk-f:focus-visible,.dpk-w:has(input:focus-visible){outline:2px solid currentColor;outline-offset:1px}
.dpk-l{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;border:0;min-width:0}
.dpk-w{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:10px;background:rgb(127 127 127/.1);cursor:pointer;font-size:16px;line-height:1.35}
.dpk-w input{flex:none;width:18px;height:18px;margin:0;accent-color:currentColor}
.dpk-w>span{flex:1;min-width:0}.dpk-w b{display:block;font-weight:600}.dpk-w small{display:block;font-size:14px;opacity:.75}
.dpk-w>strong{font-weight:600;white-space:nowrap}
.dpk-s{display:flex;flex-direction:column;max-height:264px;overflow:auto;border-radius:10px;background:rgb(127 127 127/.1)}
.dpk-s button{display:block;width:100%;padding:10px 14px;border:0;background:none;color:inherit;font:inherit;font-size:15px;line-height:1.35;text-align:left;cursor:pointer}
.dpk-s button:hover,.dpk-s button:focus-visible{background:rgb(127 127 127/.16)}
.dpk-s small{display:block;font-size:14px;opacity:.75}
.dpk-n{margin:0;font-size:14px;line-height:1.45;opacity:.8}.dpk-e{margin:0;font-size:14px;color:#d92d20}`;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
const BY_ADDRESS = "by-address";

// Resolves to null when the website has no delivery ways: the checkout then works as before.
export async function mountDeliveryPicker(
  before: (box: HTMLElement) => void,
  options: { siteId: string; locale: string; signal: AbortSignal; subtotal: () => number; money: (n: number) => string; onChange: () => void },
): Promise<DeliveryPicker | null> {
  const { siteId, signal } = options;
  const t = wayText(options.locale);
  const get = async (query: Record<string, string>) => {
    const response = await fetch(`/api/shop/delivery?${new URLSearchParams({ site: siteId, locale: options.locale, ...query })}`, { signal });
    if (!response.ok) throw new Error("delivery");
    return response.json();
  };
  const start: { on: boolean; home: string; countries: { code: string; name: string }[]; pickup: boolean } | null = await get({}).catch(() => null);
  if (!start?.on || signal.aborted) return null;

  const box = make("div", "dpk");
  const style = make("style");
  style.textContent = CSS;
  const country = make("select", "dpk-f");
  country.setAttribute("aria-label", t.country);
  const countries = start.countries.some((c) => c.code === start.home) || !start.pickup ? start.countries : [{ code: start.home, name: t.home }, ...start.countries];
  for (const c of countries) country.append(new Option(c.name, c.code, false, c.code === start.home));
  country.hidden = countries.length < 2;
  const list = make("div", "dpk-l");
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", t.how);
  const address = make("input", "dpk-f");
  address.placeholder = t.address;
  address.setAttribute("aria-label", t.address);
  address.autocomplete = "street-address";
  address.maxLength = 300;
  const search = make("input", "dpk-f");
  search.placeholder = t.findLocker;
  search.setAttribute("aria-label", t.findLocker);
  search.maxLength = 80;
  const found = make("div", "dpk-s");
  const note = make("p", "dpk-n");
  const problem = make("p", "dpk-e");
  problem.setAttribute("role", "alert");
  box.append(style, country, list, address, search, found, note, problem);
  before(box);

  let ways: Way[] = [];
  let asksAddress = false;
  let way = "";
  let point: DeliveryChoice["point"] = null;
  let locker: Locker | null = null;
  let turn = 0;
  let turnBusy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const current = () => ways.find((w) => w.id === way);
  const isCourier = (w: Way) => w.kind === "courier" || w.kind === "post";
  const later = (run: () => void, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => !signal.aborted && run(), ms);
  };

  function draw() {
    const chosen = current();
    list.replaceChildren();
    const row = (id: string, name: string, about: string, price: string) => {
      const label = make("label", "dpk-w");
      const input = make("input");
      input.type = "radio";
      input.name = `dpk-${siteId}`;
      input.checked = way === id;
      input.addEventListener("change", () => pick(id), { signal });
      const copy = make("span");
      copy.append(make("b", "", name));
      if (about) copy.append(make("small", "", about));
      label.append(input, copy, make("strong", "", price));
      list.append(label);
    };
    for (const w of ways) {
      const price = wayPrice(w, options.subtotal());
      row(w.id, t.name(w), [w.kind === "pickup" ? w.address : "", t.term(w.term)].filter(Boolean).join(" · "), price ? options.money(price) : t.free);
    }
    // The courier's price depends on the address: asked first.
    if (asksAddress && !ways.some(isCourier)) row(BY_ADDRESS, t.courier, "", t.byAddress);
    const byAddress = way === BY_ADDRESS || (!!chosen && isCourier(chosen));
    address.hidden = !byAddress;
    search.hidden = chosen?.kind !== "locker" || !!locker;
    if (chosen?.kind !== "locker" && !byAddress) found.replaceChildren();
    found.hidden = !found.childElementCount;
    note.textContent = "";
    if (way === BY_ADDRESS && address.value.trim().length > 5 && !turnBusy) note.textContent = t.notThere;
    if (chosen?.kind === "locker" && locker) {
      note.replaceChildren(`${locker.name}, ${locker.address} `);
      const again = make("button", "", t.change);
      again.type = "button";
      again.style.cssText = "border:0;background:none;color:inherit;font:inherit;text-decoration:underline;cursor:pointer;padding:0";
      again.addEventListener("click", () => { locker = null; draw(); void findLockers(); }, { signal });
      note.append(again);
    }
    note.hidden = !note.textContent;
    options.onChange();
  }
  async function load() {
    const mine = ++turn;
    const was = current();
    turnBusy = true;
    const query: Record<string, string> = { country: country.value };
    if (address.value.trim()) query.address = address.value.trim();
    if (point) Object.assign(query, { lat: String(point.lat), lon: String(point.lon) });
    const next = await get(query).catch(() => null);
    if (mine !== turn || signal.aborted) return;
    turnBusy = false;
    if (!next) {
      problem.textContent = t.failed;
      return;
    }
    problem.textContent = "";
    asksAddress = next.needsAddress;
    // Without an address the price of a courier is not known yet.
    ways = (next.ways as Way[]).filter((w) => !(asksAddress && !query.address && isCourier(w)));
    if (!current()) {
      // The same kind of delivery under another rule (a town, a distance) stays chosen.
      const wanted = way === BY_ADDRESS || (was && isCourier(was));
      way = (wanted && (ways.find(isCourier)?.id ?? (asksAddress ? BY_ADDRESS : ""))) || "";
    }
    draw();
  }
  function pick(id: string) {
    way = id;
    problem.textContent = "";
    locker = null;
    found.replaceChildren();
    draw();
    if (current()?.kind === "locker") void findLockers();
    else if (!address.hidden) address.focus({ preventScroll: true });
  }
  const suggest = (rows: { title: string; about?: string; run: () => void }[]) => {
    found.replaceChildren(
      ...rows.map(({ title, about, run }) => {
        const button = make("button", "", title);
        button.type = "button";
        if (about) button.append(make("small", "", about));
        button.addEventListener("click", run, { signal });
        return button;
      }),
    );
    found.hidden = !rows.length;
  };
  async function findLockers() {
    const chosen = current();
    if (chosen?.kind !== "locker") return;
    const text = search.value.trim();
    const data = await get({ country: country.value, lockers: chosen.carrier!, q: text }).catch(() => null);
    if (signal.aborted || way !== chosen.id || locker || search.value.trim() !== text) return;
    suggest(((data?.lockers ?? []) as Locker[]).map((l) => ({ title: l.name, about: l.address, run: () => { locker = l; found.replaceChildren(); problem.textContent = ""; draw(); } })));
    note.textContent = data ? (data.lockers.length ? "" : t.noLocker) : t.failed;
    note.hidden = !note.textContent;
  }
  country.addEventListener("change", () => { point = null; locker = null; way = ""; address.value = ""; search.value = ""; found.replaceChildren(); void load(); }, { signal });
  search.addEventListener("input", () => later(() => void findLockers(), 250), { signal });
  address.addEventListener("input", () => {
    point = null;
    problem.textContent = "";
    later(async () => {
      const text = address.value.trim();
      // Address register suggestions exist for Latvia only.
      if (country.value === "LV" && text.length >= 4) {
        const rows: unknown = await fetch(`/api/shop/lv?address=${encodeURIComponent(text)}`, { signal }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
        if (address.value.trim() !== text || address.hidden) return;
        suggest(
          (Array.isArray(rows) ? rows : []).map((x: { label: string; lat: number; lon: number }) => ({
            title: x.label,
            run: () => { address.value = x.label; point = { lat: x.lat, lon: x.lon }; found.replaceChildren(); found.hidden = true; void load(); },
          })),
        );
      } else suggest([]);
      if (asksAddress) void load();
    }, 400);
  }, { signal });
  await load();
  if (signal.aborted) return null;

  const fail = (message: string, target?: HTMLElement) => {
    problem.textContent = message;
    target?.focus();
    box.scrollIntoView({ block: "nearest" });
    return null;
  };
  return {
    chosen: () => {
      const w = current();
      return w ? { name: t.name(w), price: wayPrice(w, options.subtotal()) } : null;
    },
    read: () => {
      const w = current();
      if (way === BY_ADDRESS) return address.value.trim() ? fail(t.notThere, address) : fail(t.enterAddress, address);
      if (!w) return fail(t.chooseWay, list.querySelector("input") ?? undefined);
      if (w.kind === "locker" && !locker) return fail(t.chooseLocker, search);
      if (isCourier(w) && address.value.trim().length < 5) return fail(t.enterAddress, address);
      problem.textContent = "";
      return { method: w.kind === "pickup" ? "pickup" : "delivery", way: w.id, country: country.value, address: isCourier(w) ? address.value.trim() : "", locker: locker?.id ?? "", point: isCourier(w) ? point : null };
    },
    refresh: draw,
  };
}
