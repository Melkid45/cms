// Order flow of a shop (BUILDER.md → Order flow): names, defaults and texts shared by the admin,
// the buyer's order page and the server. Every part is switched on per website.
import type { ShopOrder, ShopStatus } from "./shop";

export type FlowLocale = "lv" | "ru" | "en" | "de";
export const FLOW_LOCALES = ["lv", "ru", "en", "de"] as const;
export const flowLocale = (locale: string): FlowLocale => (FLOW_LOCALES.includes(locale as FlowLocale) ? (locale as FlowLocale) : "en");
type Words = Partial<Record<FlowLocale, string>>;

export const FLOW_STEPS = ["new", "confirmed", "ready", "shipped", "done"] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

export interface Seller {
  name: string;
  reg: string;
  vat: string;
  address: string;
  phone: string;
  email: string;
  bank: string;
  iban: string;
}
export interface FlowSettings {
  revision: number;
  // The buyer's order page; the other parts belong to it.
  on: boolean;
  ready: boolean;
  shipped: boolean;
  map: boolean;
  sign: boolean;
  warranty: boolean;
  invoice: boolean;
  messages: boolean;
  // Own names of the steps, empty = the standard name.
  names: Partial<Record<FlowStep, Words>>;
  seller: Seller;
  months: { private: number; company: number };
  terms: Words;
  // null = the shop has not said yet; 0 = not registered for VAT.
  vat: number | null;
  invoicePrefix: string;
  nextInvoice: number;
  invoiceDays: number;
}
export const flowDefaults = (): FlowSettings => ({
  revision: 0,
  on: false,
  ready: true,
  shipped: true,
  map: true,
  sign: true,
  warranty: false,
  invoice: false,
  messages: true,
  names: {},
  seller: { name: "", reg: "", vat: "", address: "", phone: "", email: "", bank: "", iban: "" },
  months: { private: 24, company: 12 },
  terms: {},
  vat: null,
  invoicePrefix: "",
  nextInvoice: 1,
  invoiceDays: 7,
});

export interface WarrantyRow {
  name: string;
  sn: string;
  months: number;
}
// What the flow adds to an order.
export interface OrderFlow {
  // Opens the buyer's order page: whoever has the link sees the order.
  key: string;
  due?: { date: string; from: string; to: string };
  rows?: WarrantyRow[];
  sign?: { path: string; name: string; at: string };
  // Who drives or drove the order.
  driver?: { id: string; name: string };
  // The courier's last position, only while the order is on the way.
  courier?: { lat: number; lon: number; at: string };
  invoice?: { number: string; at: string; vat: number };
  // Telegram chat of the buyer, after "Start" in the shared bot.
  telegram?: string;
  messages?: { at: string; status: ShopStatus; state: "sent" | "failed"; text: string }[];
}

export const STEP_NAMES: Record<FlowLocale, Record<FlowStep, string>> = {
  lv: { new: "Pieņemts", confirmed: "Apstiprināts, gatavojam", ready: "Gatavs", shipped: "Ceļā", done: "Piegādāts" },
  ru: { new: "Принят", confirmed: "Подтверждён, собираем", ready: "Готов", shipped: "В пути", done: "Доставлен" },
  en: { new: "Received", confirmed: "Confirmed, in progress", ready: "Ready", shipped: "On the way", done: "Delivered" },
  de: { new: "Eingegangen", confirmed: "Bestätigt, in Arbeit", ready: "Fertig", shipped: "Unterwegs", done: "Geliefert" },
};
const PICKED_UP: Record<FlowLocale, string> = { lv: "Saņemts", ru: "Получен", en: "Picked up", de: "Abgeholt" };
type OrderBits = Pick<ShopOrder, "status" | "delivery">;
export const stepName = (settings: Pick<FlowSettings, "names">, order: Pick<ShopOrder, "delivery">, step: FlowStep, locale: string) =>
  settings.names[step]?.[flowLocale(locale)] || (step === "done" && order.delivery.method === "pickup" ? PICKED_UP : null)?.[flowLocale(locale)] || STEP_NAMES[flowLocale(locale)][step];
// Steps this order goes through: a pickup is never on the way. A step it is standing on is always shown.
export const stepsOf = (settings: Pick<FlowSettings, "ready" | "shipped">, order: OrderBits): FlowStep[] =>
  FLOW_STEPS.filter((s) => s === order.status || (s === "ready" ? settings.ready : s === "shipped" ? settings.shipped && order.delivery.method === "delivery" : true));
export function nextStep(settings: Pick<FlowSettings, "ready" | "shipped">, order: OrderBits): FlowStep | null {
  const steps = stepsOf(settings, order);
  const at = steps.indexOf(order.status as FlowStep);
  return at < 0 ? null : (steps[at + 1] ?? null);
}

export const FLOW_TEXT = {
  lv: {
    order: "Pasūtījums",
    follow: "Sekot pasūtījumam",
    cancelled: "Pasūtījums ir atcelts",
    where: "Kur ir jūsu pasūtījums",
    updated: "atjaunots",
    away: "Apmēram {n} km no jums",
    delivery: "Piegāde",
    pickup: "Saņemšana uz vietas",
    later: "Datumu un laiku paziņosim, kad pasūtījums būs gatavs.",
    items: "Pasūtījumā",
    total: "Kopā",
    free: "bez maksas",
    documents: "Dokumenti",
    warranty: "Garantijas talons",
    invoice: "Rēķins",
    open: "Atvērt un drukāt",
    messages: "Ziņas",
    questions: "Jautājumi par pasūtījumu",
    print: "Drukāt vai saglabāt PDF",
    back: "Pasūtījums",
    seller: "Pārdevējs",
    buyer: "Pircējs",
    reg: "Reģ. Nr.",
    vatNo: "PVN Nr.",
    goods: "Prece",
    serial: "Sērijas Nr.",
    term: "Garantija",
    months: "mēn.",
    terms: "Garantijas noteikumi",
    received: "Preci saņēmu, komplektāciju pārbaudīju",
    qty: "Skaits",
    price: "Cena",
    sum: "Summa",
    net: "Summa bez PVN",
    vat: "PVN",
    noVat: "Pārdevējs nav PVN maksātājs",
    pay: "Apmaksai",
    payUntil: "Apmaksāt līdz",
    bank: "Banka",
    account: "Konts",
    electronic: "Rēķins sagatavots elektroniski un ir derīgs bez paraksta.",
    say: {
      confirmed: "Pasūtījums Nr. {n} ir apstiprināts, sākam to gatavot.",
      ready: "Pasūtījums Nr. {n} ir gatavs.",
      shipped: "Pasūtījums Nr. {n} ir ceļā pie jums.",
      done: "Pasūtījums Nr. {n} ir nodots. Paldies, ka izvēlējāties mūs!",
      due: "Piegāde: {when}.",
      follow: "Pasūtījuma statuss: ",
    },
  },
  ru: {
    order: "Заказ",
    follow: "Следить за заказом",
    cancelled: "Заказ отменён",
    where: "Где сейчас ваш заказ",
    updated: "обновлено",
    away: "Примерно {n} км от вас",
    delivery: "Доставка",
    pickup: "Самовывоз",
    later: "Дату и время сообщим, когда заказ будет готов.",
    items: "В заказе",
    total: "Итого",
    free: "бесплатно",
    documents: "Документы",
    warranty: "Гарантийный талон",
    invoice: "Счёт",
    open: "Открыть и напечатать",
    messages: "Сообщения",
    questions: "Вопросы по заказу",
    print: "Печать или PDF",
    back: "Заказ",
    seller: "Продавец",
    buyer: "Покупатель",
    reg: "Рег. №",
    vatNo: "№ НДС",
    goods: "Товар",
    serial: "Серийный №",
    term: "Гарантия",
    months: "мес.",
    terms: "Условия гарантии",
    received: "Товар получил, комплектацию проверил",
    qty: "Кол-во",
    price: "Цена",
    sum: "Сумма",
    net: "Сумма без НДС",
    vat: "НДС",
    noVat: "Продавец не является плательщиком НДС",
    pay: "К оплате",
    payUntil: "Оплатить до",
    bank: "Банк",
    account: "Счёт",
    electronic: "Счёт подготовлен электронно и действителен без подписи.",
    say: {
      confirmed: "Заказ № {n} подтверждён, начинаем собирать.",
      ready: "Заказ № {n} готов.",
      shipped: "Заказ № {n} уже в пути к вам.",
      done: "Заказ № {n} вручён. Спасибо, что выбрали нас!",
      due: "Доставка: {when}.",
      follow: "Статус заказа: ",
    },
  },
  en: {
    order: "Order",
    follow: "Follow your order",
    cancelled: "The order is cancelled",
    where: "Where your order is now",
    updated: "updated",
    away: "About {n} km from you",
    delivery: "Delivery",
    pickup: "Pickup",
    later: "We will tell you the date and time when the order is ready.",
    items: "In this order",
    total: "Total",
    free: "free",
    documents: "Documents",
    warranty: "Warranty certificate",
    invoice: "Invoice",
    open: "Open and print",
    messages: "Messages",
    questions: "Questions about the order",
    print: "Print or save as PDF",
    back: "Order",
    seller: "Seller",
    buyer: "Buyer",
    reg: "Reg. No.",
    vatNo: "VAT No.",
    goods: "Item",
    serial: "Serial No.",
    term: "Warranty",
    months: "months",
    terms: "Warranty terms",
    received: "Goods received and checked",
    qty: "Qty",
    price: "Price",
    sum: "Amount",
    net: "Amount without VAT",
    vat: "VAT",
    noVat: "The seller is not registered for VAT",
    pay: "To pay",
    payUntil: "Pay by",
    bank: "Bank",
    account: "Account",
    electronic: "This invoice was prepared electronically and is valid without a signature.",
    say: {
      confirmed: "Order {n} is confirmed, we are starting on it.",
      ready: "Order {n} is ready.",
      shipped: "Order {n} is on its way to you.",
      done: "Order {n} has been handed over. Thank you for choosing us!",
      due: "Delivery: {when}.",
      follow: "Order status: ",
    },
  },
  de: {
    order: "Bestellung",
    follow: "Bestellung verfolgen",
    cancelled: "Die Bestellung ist storniert",
    where: "Wo Ihre Bestellung gerade ist",
    updated: "aktualisiert",
    away: "Etwa {n} km von Ihnen entfernt",
    delivery: "Lieferung",
    pickup: "Abholung",
    later: "Datum und Uhrzeit teilen wir mit, sobald die Bestellung fertig ist.",
    items: "In dieser Bestellung",
    total: "Gesamt",
    free: "kostenlos",
    documents: "Dokumente",
    warranty: "Garantieschein",
    invoice: "Rechnung",
    open: "Öffnen und drucken",
    messages: "Nachrichten",
    questions: "Fragen zur Bestellung",
    print: "Drucken oder als PDF speichern",
    back: "Bestellung",
    seller: "Verkäufer",
    buyer: "Käufer",
    reg: "Reg.-Nr.",
    vatNo: "USt-IdNr.",
    goods: "Artikel",
    serial: "Seriennr.",
    term: "Garantie",
    months: "Mon.",
    terms: "Garantiebedingungen",
    received: "Ware erhalten und geprüft",
    qty: "Menge",
    price: "Preis",
    sum: "Betrag",
    net: "Betrag ohne MwSt.",
    vat: "MwSt.",
    noVat: "Der Verkäufer ist nicht umsatzsteuerpflichtig",
    pay: "Zu zahlen",
    payUntil: "Zahlbar bis",
    bank: "Bank",
    account: "Konto",
    electronic: "Diese Rechnung wurde elektronisch erstellt und ist ohne Unterschrift gültig.",
    say: {
      confirmed: "Bestellung {n} ist bestätigt, wir fangen damit an.",
      ready: "Bestellung {n} ist fertig.",
      shipped: "Bestellung {n} ist auf dem Weg zu Ihnen.",
      done: "Bestellung {n} wurde übergeben. Vielen Dank für Ihr Vertrauen!",
      due: "Lieferung: {when}.",
      follow: "Bestellstatus: ",
    },
  },
} as const;
export const flowText = (locale: string) => FLOW_TEXT[flowLocale(locale)];

export const flowMoney = (n: number, currency: string) =>
  `${n.toFixed(n % 1 ? 2 : 0).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${currency}`;
export const flowDay = (date: string, locale: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(flowLocale(locale) === "en" ? "en-GB" : flowLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" });
export const dueText = (due: NonNullable<OrderFlow["due"]>, locale: string) =>
  `${flowDay(due.date, locale)}${due.from ? `, ${due.from}${due.to ? `–${due.to}` : ""}` : ""}`;
// Latvian numbers are often written without the country code.
export const waNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, "").replace(/^00/, "");
  return digits.length === 8 ? `371${digits}` : digits;
};
// What the Telegram bot says to a buyer besides the steps, and the button that opens it.
export const BUYER_BOT: Record<FlowLocale, { open: string; hint: string; hello: string; stopped: string; reply: string }> = {
  lv: { open: "Atvērt Telegram", hint: "Telegram nospiediet «Start», un mēs rakstīsim par katru soli.", hello: "Pasūtījums {n}, {shop}. Šeit rakstīsim par katru soli. Lai pārtrauktu, nosūtiet /stop", stopped: "Vairs nerakstīsim par jūsu pasūtījumiem.", reply: "Šeit tiek sūtītas tikai ziņas par pasūtījumu. Jautājumiem: {shop}" },
  ru: { open: "Открыть Telegram", hint: "В Telegram нажмите «Старт», и мы напишем о каждом шаге.", hello: "Заказ {n}, {shop}. Здесь будем писать о каждом шаге. Чтобы остановить, отправьте /stop", stopped: "Больше не будем писать о ваших заказах.", reply: "Сюда приходят только сообщения о заказе. По вопросам: {shop}" },
  en: { open: "Open Telegram", hint: "Press “Start” in Telegram and we will write to you at every step.", hello: "Order {n}, {shop}. We will write here at every step. To stop, send /stop", stopped: "We will no longer write about your orders.", reply: "Only messages about your order come here. For questions: {shop}" },
  de: { open: "Telegram öffnen", hint: "Tippen Sie in Telegram auf „Start“, dann schreiben wir Ihnen bei jedem Schritt.", hello: "Bestellung {n}, {shop}. Hier schreiben wir bei jedem Schritt. Zum Beenden senden Sie /stop", stopped: "Wir schreiben nicht mehr zu Ihren Bestellungen.", reply: "Hier kommen nur Nachrichten zur Bestellung. Bei Fragen: {shop}" },
};
// The message of a step, also behind the admin's WhatsApp button.
export function stepMessage(order: Pick<ShopOrder, "number" | "status" | "locale"> & { flow?: OrderFlow }, link: string) {
  const say = flowText(order.locale).say;
  const main = order.status === "new" || order.status === "cancelled" ? "" : say[order.status].replace("{n}", String(order.number));
  const due = order.flow?.due && (order.status === "ready" || order.status === "shipped") ? say.due.replace("{when}", dueText(order.flow.due, order.locale)) : "";
  return [main, due, link && say.follow + link].filter(Boolean).join("\n");
}

// Rows of the warranty certificate before anybody edits them: the parts of each product, else the product.
export function warrantyRows(order: Pick<ShopOrder, "items" | "customer">, settings: Pick<FlowSettings, "months">): WarrantyRow[] {
  const months = order.customer.type === "company" || order.customer.company ? settings.months.company : settings.months.private;
  return order.items
    .flatMap((item) => {
      const parts = [...(item.specs ?? []).map((s) => `${s.key}: ${s.value}`), ...item.options];
      const names = parts.length > 1 ? parts : [item.name];
      return names.map((name) => ({ name: item.qty > 1 ? `${name} × ${item.qty}` : name, sn: "", months }));
    })
    .slice(0, 60);
}
export const MAX_SIGNATURE = 20000;
export const SIGNATURE = /^M[\dML .-]+$/;
