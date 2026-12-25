// Website chat: types and texts for both sides (server: chat.ts).
export interface ChatMessage {
  id: string;
  at: string;
  from: "visitor" | "team";
  // As it was typed, and its translation for the other side (when the languages differ).
  text: string;
  translated?: string;
  via?: "cms" | "telegram" | "ai";
}
export interface ChatConversation {
  id: string;
  // Language the visitor writes in.
  lang: string;
  page: string;
  contact: string;
  messages: ChatMessage[];
  unread: number;
  updatedAt: string;
}
export interface ChatOverview {
  on: boolean;
  // The AI answers first and calls a person when it cannot.
  ai: boolean;
  // Language the team reads and writes in.
  lang: string;
  telegram: boolean;
  botName: string;
  translation: boolean;
  revision: number;
  conversations: ChatConversation[];
}
// What the visitor's browser gets.
export interface VisitorMessage {
  id: string;
  at: string;
  mine: boolean;
  text: string;
  ai?: boolean;
}
export const CHAT_LANGUAGES = { lv: "Latviešu", ru: "Русский", en: "English", de: "Deutsch", lt: "Lietuvių", et: "Eesti", pl: "Polski", fr: "Français", es: "Español" } as const;
export const MAX_TEXT = 1000;

const TEXTS = {
  en: { open: "Chat with us", hello: "Hello! Write to us in your own language.", place: "Your message", send: "Send", close: "Close", contact: "Leaving the page? Leave your phone or e-mail and we will answer there.", contactPlace: "Phone or e-mail", save: "Save", saved: "Thank you, we will contact you.", failed: "The message was not sent. Try again.", team: "Our team", ai: "AI assistant" },
  lv: { open: "Rakstiet mums", hello: "Labdien! Rakstiet mums savā valodā.", place: "Jūsu ziņa", send: "Sūtīt", close: "Aizvērt", contact: "Aizverat lapu? Atstājiet tālruni vai e-pastu, un mēs atbildēsim tur.", contactPlace: "Tālrunis vai e-pasts", save: "Saglabāt", saved: "Paldies, mēs ar jums sazināsimies.", failed: "Ziņa netika nosūtīta. Mēģiniet vēlreiz.", team: "Mūsu komanda", ai: "AI asistents" },
  ru: { open: "Напишите нам", hello: "Здравствуйте! Пишите нам на своём языке.", place: "Ваше сообщение", send: "Отправить", close: "Закрыть", contact: "Закрываете страницу? Оставьте телефон или e-mail, и мы ответим туда.", contactPlace: "Телефон или e-mail", save: "Сохранить", saved: "Спасибо, мы с вами свяжемся.", failed: "Сообщение не отправлено. Попробуйте ещё раз.", team: "Наша команда", ai: "AI-помощник" },
  de: { open: "Schreiben Sie uns", hello: "Guten Tag! Schreiben Sie uns in Ihrer Sprache.", place: "Ihre Nachricht", send: "Senden", close: "Schließen", contact: "Sie verlassen die Seite? Hinterlassen Sie Telefon oder E-Mail, wir antworten dort.", contactPlace: "Telefon oder E-Mail", save: "Speichern", saved: "Danke, wir melden uns bei Ihnen.", failed: "Die Nachricht wurde nicht gesendet. Versuchen Sie es erneut.", team: "Unser Team", ai: "KI-Assistent" },
};
export type ChatTexts = (typeof TEXTS)["en"];
export const chatTexts = (locale?: string): ChatTexts => TEXTS[(locale || "en").slice(0, 2) as keyof typeof TEXTS] ?? TEXTS.en;
