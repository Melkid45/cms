import type { OrderView } from "@/lib/builder/order-flow";
import { flowLocale, flowMoney, flowText } from "@/lib/builder/order-flow-shared";
import { PrintButton, ShopLogo } from "./my-order";
import styles from "./my-order.module.css";

// Warranty certificate and invoice of an order: a page that prints on one A4 sheet.
const day = (iso: string, order: OrderView, add = 0) =>
  new Date(new Date(iso).getTime() + add * 86_400_000).toLocaleDateString(flowLocale(order.locale) === "en" ? "en-GB" : flowLocale(order.locale), { day: "numeric", month: "long", year: "numeric", timeZone: order.zone });

function Sheet({ order, title, sub, children }: { order: OrderView; title: string; sub: string; children: React.ReactNode }) {
  const t = flowText(order.locale);
  const { seller, customer } = order;
  return (
    <main lang={flowLocale(order.locale)} className={styles.page} style={{ "--accent": order.shop.color } as React.CSSProperties}>
      <div className={styles.bar}>
        <a href={order.shop.page}>
          {t.back} {order.number}
        </a>
        <PrintButton label={t.print} />
      </div>
      <article className={styles.sheet}>
        <header className={styles.head}>
          <ShopLogo shop={order.shop} />
          <div>
            <h1>{title}</h1>
            <p className={styles.muted}>{sub}</p>
          </div>
        </header>
        <div className={styles.sides}>
          <div>
            <p className={`${styles.muted} ${styles.who}`}>{t.seller}</p>
            <p>
              <b>{seller.name}</b>
            </p>
            {seller.reg && <p>{`${t.reg} ${seller.reg}`}</p>}
            {seller.vat && <p>{`${t.vatNo} ${seller.vat}`}</p>}
            {seller.address && <p>{seller.address}</p>}
            <p>{[seller.phone, seller.email].filter(Boolean).join(", ")}</p>
          </div>
          <div>
            <p className={`${styles.muted} ${styles.who}`}>{t.buyer}</p>
            <p>
              <b>{customer.company?.name || customer.name}</b>
            </p>
            {customer.company && <p>{`${t.reg} ${customer.company.reg}`}</p>}
            {customer.company?.address && <p>{customer.company.address}</p>}
            {customer.company && <p>{customer.name}</p>}
            <p>{[customer.phone, customer.email].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        {children}
      </article>
    </main>
  );
}

export function WarrantyDocument({ order }: { order: OrderView }) {
  const t = flowText(order.locale);
  const sold = order.steps.find((s) => s.id === "done")?.at || order.createdAt;
  return (
    <Sheet order={order} title={t.warranty} sub={`${t.order} ${order.number}, ${day(sold, order)}`}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t.goods}</th>
            <th>{t.serial}</th>
            <th className={styles.right}>{t.term}</th>
          </tr>
        </thead>
        <tbody>
          {order.rows.map((row, i) => (
            <tr key={i}>
              <td>{row.name}</td>
              <td>{row.sn}</td>
              <td className={styles.right}>
                {row.months} {t.months}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {order.terms && (
        <section className={styles.terms}>
          <h2>{t.terms}</h2>
          <div className={styles.columns}>{order.terms}</div>
        </section>
      )}
      <footer className={styles.foot}>
        <div>
          <p className={styles.muted}>{t.total}</p>
          <p className={styles.sum}>{flowMoney(order.total, order.currency)}</p>
        </div>
        <div>
          <p className={styles.muted}>{t.received}</p>
          {order.sign ? (
            <svg className={styles.signature} viewBox="0 0 600 230" fill="none" stroke="#111317" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={order.sign.path} />
            </svg>
          ) : (
            <div className={styles.signature} />
          )}
          <p>{order.sign ? `${order.sign.name}, ${day(order.sign.at, order)}` : customer(order)}</p>
        </div>
      </footer>
    </Sheet>
  );
}
const customer = (order: OrderView) => order.customer.company?.name || order.customer.name;

export function InvoiceDocument({ order }: { order: OrderView }) {
  const t = flowText(order.locale);
  const bill = order.bill!;
  const money = (n: number) => flowMoney(Math.round(n * 100) / 100, order.currency);
  // Prices of the shop include VAT.
  const net = Math.round((order.total / (1 + bill.vat / 100)) * 100) / 100;
  return (
    <Sheet order={order} title={`${t.invoice} ${bill.number}`} sub={`${day(bill.at, order)}, ${t.order.toLowerCase()} ${order.number}`}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t.goods}</th>
            <th className={styles.right}>{t.qty}</th>
            <th className={styles.right}>{t.price}</th>
            <th className={styles.right}>{t.sum}</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, i) => (
            <tr key={i}>
              <td>
                {item.name}
                {item.options.length > 0 && <div className={styles.muted}>{item.options.join(", ")}</div>}
              </td>
              <td className={styles.right}>{item.qty}</td>
              <td className={styles.right}>{money(item.unitPrice)}</td>
              <td className={styles.right}>{money(item.total)}</td>
            </tr>
          ))}
          {order.delivery.price > 0 && (
            <tr>
              <td>{order.delivery.name ? `${t.delivery}, ${order.delivery.name}` : t.delivery}</td>
              <td className={styles.right}>1</td>
              <td className={styles.right}>{money(order.delivery.price)}</td>
              <td className={styles.right}>{money(order.delivery.price)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <dl className={styles.totals}>
        {bill.vat > 0 ? (
          <>
            <div>
              <dt>{t.net}</dt>
              <dd>{money(net)}</dd>
            </div>
            <div>
              <dt>
                {t.vat} {String(bill.vat).replace(".", ",")}%
              </dt>
              <dd>{money(order.total - net)}</dd>
            </div>
          </>
        ) : (
          <div className={styles.muted}>{t.noVat}</div>
        )}
        <div className={styles.sum}>
          <dt>{t.pay}</dt>
          <dd>{money(order.total)}</dd>
        </div>
      </dl>
      <div className={styles.pay}>
        <p className={styles.line}>
          {t.payUntil}: <b>{day(bill.at, order, order.invoiceDays)}</b>
        </p>
        {order.seller.iban && (
          <p className={styles.line}>
            {t.account}: <b>{order.seller.iban}</b>
            {order.seller.bank && `, ${order.seller.bank}`}
          </p>
        )}
        <p className={`${styles.line} ${styles.muted}`}>{t.electronic}</p>
      </div>
    </Sheet>
  );
}
