// Puts an order into the buyer's account (api/shop/account, action "claim"). A buyer without an
// account gets one from the order; a buyer whose e-mail already has one signs in first, and the order
// is remembered in this browser until then (account-widgets.ts).
const pendingKey = (siteId: string) => `cms:claim:${siteId}`;
export type ClaimState = "created" | "linked" | "signin" | "taken" | "none";

export const ACCOUNT_TEXT = {
  lv: {
    home: "Sākums",
    created: "Izveidojām jums personīgo kabinetu: tur ir pasūtījuma statuss un dokumenti.",
    signin: "Ar šo e-pastu jau ir kabinets. Ieejiet, un pasūtījums tajā parādīsies.",
    open: "Atvērt kabinetu",
    enter: "Ieiet",
    keep: "Saglabāt manā kabinetā",
    noPassword: "Izdomājiet paroli, lai kabinetu varētu atvērt arī citā ierīcē.",
    setPassword: "Izveidot paroli",
    photo: "Mainīt foto",
    photoBad: "Šo attēlu nevar izmantot. Izvēlieties citu.",
  },
  ru: {
    home: "Главная",
    created: "Мы создали вам личный кабинет: в нём статус заказа и документы.",
    signin: "С этим e-mail уже есть кабинет. Войдите, и заказ появится в нём.",
    open: "Открыть кабинет",
    enter: "Войти",
    keep: "Сохранить в мой кабинет",
    noPassword: "Придумайте пароль, чтобы открывать кабинет и на другом устройстве.",
    setPassword: "Создать пароль",
    photo: "Сменить фото",
    photoBad: "Эту картинку не получилось использовать. Выберите другую.",
  },
  en: {
    home: "Home",
    created: "We made an account for you: it has the order status and documents.",
    signin: "This e-mail already has an account. Sign in and the order will appear there.",
    open: "Open my account",
    enter: "Sign in",
    keep: "Save to my account",
    noPassword: "Choose a password to open your account on other devices too.",
    setPassword: "Create a password",
    photo: "Change photo",
    photoBad: "This picture cannot be used. Choose another one.",
  },
  de: {
    home: "Startseite",
    created: "Wir haben ein Konto für Sie angelegt: mit Bestellstatus und Dokumenten.",
    signin: "Zu dieser E-Mail gibt es schon ein Konto. Melden Sie sich an, dann erscheint die Bestellung dort.",
    open: "Konto öffnen",
    enter: "Anmelden",
    keep: "In meinem Konto speichern",
    noPassword: "Wählen Sie ein Passwort, um das Konto auch auf anderen Geräten zu öffnen.",
    setPassword: "Passwort erstellen",
    photo: "Foto ändern",
    photoBad: "Dieses Bild kann nicht verwendet werden. Bitte ein anderes wählen.",
  },
};
export const accountText = (locale?: string) => ACCOUNT_TEXT[(locale || "").slice(0, 2) as "lv"] ?? ACCOUNT_TEXT.en;

export async function claimOrder(siteId: string, code: string): Promise<ClaimState> {
  try {
    const res = await fetch(`/api/shop/account?site=${encodeURIComponent(siteId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "claim", site: siteId, code }),
    });
    const { state } = (await res.json()) as { state?: ClaimState };
    if (!res.ok || !state) return "none";
    if (state === "signin") localStorage.setItem(pendingKey(siteId), code);
    if (state === "created" || state === "linked") window.dispatchEvent(new CustomEvent("cms:account-change"));
    return state;
  } catch {
    return "none";
  }
}
// After signing in: the order that was waiting for it.
export async function claimPending(siteId: string) {
  let code: string | null = null;
  try {
    code = localStorage.getItem(pendingKey(siteId));
    if (code) localStorage.removeItem(pendingKey(siteId));
  } catch {}
  return code ? claimOrder(siteId, code) : null;
}
