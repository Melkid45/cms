"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import type { OrderStatusView, OrderView } from "@/lib/builder/order-flow";
import { BUYER_BOT, dueText, flowLocale, flowMoney, flowText } from "@/lib/builder/order-flow-shared";
import { accountText, claimOrder } from "./claim-order";
import { loadLib } from "./map-widgets";
import styles from "./my-order.module.css";

// The buyer's order page: steps, courier on the map, documents. Opened by a personal link, no password.
const intl = (locale: string) => (flowLocale(locale) === "en" ? "en-GB" : flowLocale(locale));
const TRUCK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>';

type Point = { lat: number; lon: number };
function kilometres(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

type Pin = { setLngLat(at: [number, number]): Pin & { addTo(map: unknown): Pin } };
type LiveMap = { remove(): void; fitBounds(b: unknown, o: unknown): void; easeTo(o: unknown): void };
function CourierMap({ courier, home, label }: { courier: Point; home: Point | null; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: LiveMap; pin: Pin } | null>(null);
  const now = useRef({ courier, home });
  useEffect(() => {
    let stopped = false;
    void loadLib().then((lib) => {
      if (!lib || stopped || !box.current) return;
      const { courier: at, home: to } = now.current;
      const map = new lib.Map({ container: box.current, style: "https://tiles.openfreemap.org/styles/positron", center: [at.lon, at.lat], zoom: 13, attributionControl: { compact: true }, cooperativeGestures: true }) as LiveMap;
      const marker = (className: string, html = "") => {
        const element = document.createElement("div");
        element.className = className;
        element.innerHTML = html;
        return new lib.Marker({ element }) as unknown as Pin;
      };
      if (to) marker(styles.home).setLngLat([to.lon, to.lat]).addTo(map);
      const pin = marker(styles.courier, TRUCK).setLngLat([at.lon, at.lat]).addTo(map);
      live.current = { map, pin };
      if (to) map.fitBounds([[Math.min(at.lon, to.lon), Math.min(at.lat, to.lat)], [Math.max(at.lon, to.lon), Math.max(at.lat, to.lat)]], { padding: 60, maxZoom: 15, duration: 0 });
    });
    return () => {
      stopped = true;
      live.current?.map.remove();
      live.current = null;
    };
  }, []);
  useEffect(() => {
    live.current?.pin.setLngLat([courier.lon, courier.lat]);
  }, [courier.lat, courier.lon]);
  return <div ref={box} role="img" aria-label={label} className={styles.map} />;
}

export function ShopLogo({ shop }: { shop: OrderView["shop"] }) {
  return shop.logo ? <img src={shop.logo} alt={shop.name} className={`${styles.logo} ${shop.lightLogo ? styles.black : ""}`} /> : <span className={styles.name}>{shop.name}</span>;
}

export function MyOrder({ order, telegram }: { order: OrderView; telegram: string }) {
  const [state, setState] = useState<OrderStatusView>(order);
  const t = flowText(order.locale);
  const time = (iso: string, day = true) => new Date(iso).toLocaleString(intl(order.locale), { ...(day ? { day: "numeric", month: "short" } : {}), hour: "2-digit", minute: "2-digit", timeZone: order.zone });
  const money = (n: number) => flowMoney(n, order.currency);
  const moving = state.status === "shipped";
  const over = state.status === "done" || state.status === "cancelled";
  useEffect(() => {
    if (over) return;
    const load = () => {
      if (document.hidden) return;
      fetch(`/api/shop/track?site=${order.shop.id}`, { headers: { "x-order": order.code }, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((next) => next && setState(next), () => {});
    };
    const timer = setInterval(load, moving ? 30_000 : 90_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [order.shop.id, order.code, moving, over]);
  // Accounts: an order that is in nobody's account yet can be saved to one; mine opens there.
  const [saved, setSaved] = useState<"" | "mine" | "free" | "signin">("");
  const words = accountText(order.locale);
  const account = order.shop.account;
  useEffect(() => {
    if (!account) return;
    fetch(`/api/shop/account?site=${order.shop.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((a: { orders?: { number: number }[] }) => setSaved(a.orders?.some((o) => o.number === order.number) ? "mine" : order.free ? "free" : ""), () => {});
  }, [account, order.shop.id, order.number, order.free]);
  const keep = async () => {
    const result = await claimOrder(order.shop.id, order.code);
    // A full load: the account page belongs to the website, not to this app.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (result === "created" || result === "linked") location.href = `${account}#order-${order.number}`;
    else setSaved(result === "signin" ? "signin" : "");
  };
  const last = state.steps.findLastIndex((s) => s.done);
  const far = state.courier && order.delivery.point ? kilometres(state.courier, order.delivery.point) : null;
  return (
    <main lang={flowLocale(order.locale)} className={styles.page} style={{ "--accent": order.shop.color } as React.CSSProperties}>
      <header className={styles.top}>
        <a href={order.shop.home}>
          <ShopLogo shop={order.shop} />
        </a>
      </header>
      <div className={styles.wrap}>
        <h1 className={styles.title}>
          {t.order} {order.number}
        </h1>
        <div className={styles.grid}>
          <div className={styles.column}>
            <section className={styles.card}>
              {state.status === "cancelled" ? (
                <p className={styles.cancelled}>{t.cancelled}</p>
              ) : (
                <ol className={styles.steps}>
                  {state.steps.map((step, i) => (
                    <li key={step.id} className={`${step.done ? styles.done : ""} ${i === last ? styles.now : ""}`} aria-current={i === last ? "step" : undefined}>
                      <span className={styles.dot}>
                        {step.done && (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        )}
                      </span>
                      <span className={styles.step}>
                        <b>{step.name}</b>
                        {step.at && <small suppressHydrationWarning>{time(step.at)}</small>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {telegram && !over && (
              <section className={styles.card}>
                <p className={styles.line} style={{ marginBottom: 12 }}>
                  {BUYER_BOT[flowLocale(order.locale)].hint}
                </p>
                <a className={styles.button} href={telegram} target="_blank" rel="noreferrer">
                  {BUYER_BOT[flowLocale(order.locale)].open}
                </a>
              </section>
            )}
            {account && saved && (
              <section className={styles.card}>
                {saved === "signin" && <p className={styles.line} style={{ marginBottom: 12 }}>{words.signin}</p>}
                {saved === "free" ? (
                  <button type="button" className={styles.button} onClick={keep}>
                    {words.keep}
                  </button>
                ) : (
                  <a className={styles.button} href={`${account}${saved === "mine" ? `#order-${order.number}` : "#account"}`}>
                    {saved === "mine" ? words.open : words.enter}
                  </a>
                )}
              </section>
            )}
            {state.courier && (
              <section className={styles.card}>
                <h2>{t.where}</h2>
                <p className={styles.line} style={{ marginBottom: 16 }}>
                  {far !== null && <b>{t.away.replace("{n}", far < 1 ? far.toFixed(1).replace(".", ",") : String(Math.round(far)))} </b>}
                  <span className={styles.muted} suppressHydrationWarning>
                    {t.updated} {time(state.courier.at, false)}
                  </span>
                </p>
                <CourierMap courier={state.courier} home={order.delivery.point} label={t.where} />
              </section>
            )}
            {(state.warranty || state.invoice) && (
              <section className={styles.card}>
                <h2>{t.documents}</h2>
                {state.warranty && (
                  <a className={styles.doc} href={`${order.shop.page}/warranty`}>
                    <b>{t.warranty}</b>
                    <span className={styles.muted}>{t.open}</span>
                  </a>
                )}
                {state.invoice && (
                  <a className={styles.doc} href={`${order.shop.page}/invoice`}>
                    <b>{t.invoice}</b>
                    <span className={styles.muted}>{t.open}</span>
                  </a>
                )}
              </section>
            )}
          </div>
          <div className={styles.column}>
            <section className={styles.card}>
              <h2>{order.method === "pickup" ? t.pickup : t.delivery}</h2>
              {order.delivery.address && <p className={styles.line}>{order.delivery.address}</p>}
              {state.due ? <p className={styles.line}><b>{dueText(state.due, order.locale)}</b></p> : (state.status === "new" || state.status === "confirmed") && <p className={`${styles.line} ${styles.muted}`}>{t.later}</p>}
            </section>
            <section className={styles.card}>
              <h2>{t.items}</h2>
              {order.items.map((item, i) => (
                <div key={i} className={styles.item}>
                  {item.image && <img src={item.image} alt="" />}
                  <div>
                    <b>
                      {item.name}
                      {item.qty > 1 && ` × ${item.qty}`}
                    </b>
                    {item.options.length > 0 && <p className={`${styles.line} ${styles.muted}`}>{item.options.join(", ")}</p>}
                    <p className={styles.line}>{money(item.total)}</p>
                  </div>
                </div>
              ))}
              <dl className={styles.sums}>
                {order.method === "delivery" && (
                  <div>
                    <dt>{t.delivery}</dt>
                    <dd>{order.delivery.price ? money(order.delivery.price) : t.free}</dd>
                  </div>
                )}
                <div className={styles.total}>
                  <dt>{t.total}</dt>
                  <dd>{money(order.total)}</dd>
                </div>
              </dl>
            </section>
            {state.messages.length > 0 && (
              <section className={styles.card}>
                <h2>{t.messages}</h2>
                {state.messages.toReversed().map((m, i) => (
                  <div key={i} className={styles.message}>
                    <span className={styles.muted} suppressHydrationWarning>
                      {time(m.at)}
                    </span>
                    {"\n"}
                    {m.text.split("\n").filter((l) => !l.includes("://")).join("\n")}
                  </div>
                ))}
              </section>
            )}
            {(order.seller.phone || order.seller.email) && (
              <section className={`${styles.card} ${styles.contact}`}>
                <h2>{t.questions}</h2>
                {order.seller.phone && (
                  <p className={styles.line}>
                    <a href={`tel:${order.seller.phone.replace(/[^+\d]/g, "")}`}>{order.seller.phone}</a>
                  </p>
                )}
                {order.seller.email && (
                  <p className={styles.line}>
                    <a href={`mailto:${order.seller.email}`}>{order.seller.email}</a>
                  </p>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className={styles.print} onClick={() => window.print()}>
      {label}
    </button>
  );
}
