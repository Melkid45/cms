"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { chatTexts, MAX_TEXT, type VisitorMessage } from "@/lib/builder/chat-shared";
import styles from "./site-chat.module.css";

// Chat of a published page (lib/builder/chat.ts). Nothing is stored in the browser before the
// visitor writes; then only the key of their own conversation.
type Saved = { id: string; key: string };
// Dark or light text on the website's colour.
function textOn(color: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "#fff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#15171c" : "#fff";
}
// Links of the AI answers (the server lets through only links of this website).
const Linked = ({ text }: { text: string }) =>
  text.split(/(https?:\/\/[^\s<>"')]*[^\s<>"').,;:!?])/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part}>
        {part.replace(/^https?:\/\/(www\.)?/, "")}
      </a>
    ) : (
      part
    ),
  );
export function SiteChat({ siteId, page, locale, color }: { siteId: string; page: string; locale: string; color: string }) {
  const t = chatTexts(locale);
  const storage = `cms-chat:${siteId}`;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [messages, setMessages] = useState<VisitorMessage[]>([]);
  const [seen, setSeen] = useState(0);
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [contactState, setContactState] = useState<"ask" | "saved">("ask");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const trap = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storage) || "null") as Saved | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's storage is read once
      if (value?.id && value.key) setSaved(value);
    } catch {}
  }, [storage]);
  const load = useCallback(async () => {
    if (!saved) return;
    try {
      const response = await fetch(`/api/chat?site=${encodeURIComponent(siteId)}&id=${encodeURIComponent(saved.id)}`, { headers: { "x-chat-key": saved.key }, cache: "no-store" });
      if (response.status === 404) {
        // Deleted by the team: the next message starts a new conversation.
        localStorage.removeItem(storage);
        setSaved(null);
        setMessages([]);
      } else if (response.ok) setMessages(((await response.json()) as { messages: VisitorMessage[] }).messages);
    } catch {}
  }, [saved, siteId, storage]);
  // An open chat is fresh every 3 s, a closed one every 20 s; a hidden tab does not ask.
  useEffect(() => {
    if (!saved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), open ? 3000 : 20000);
    return () => window.clearInterval(timer);
  }, [load, open, saved]);
  const answers = messages.filter((m) => !m.mine).length;
  useEffect(() => {
    if (!open) return;
    list.current?.scrollTo({ top: list.current.scrollHeight });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- everything on screen is read
    setSeen(answers);
  }, [open, messages.length, answers]);

  async function post(body: Record<string, unknown>) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site: siteId, ...saved, page, locale, website: trap.current?.value || "", ...body }),
    });
    if (!response.ok) throw new Error();
    return (await response.json()) as { id?: string; key?: string };
  }
  async function send(event?: FormEvent) {
    event?.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { id, key } = await post({ text: value });
      setText("");
      setMessages((all) => [...all, { id: `local-${all.length}`, at: "", mine: true, text: value }]);
      if (id && key) {
        const next = { id, key };
        try {
          localStorage.setItem(storage, JSON.stringify(next));
        } catch {}
        setSaved(next);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  async function leaveContact(event: FormEvent) {
    event.preventDefault();
    if (!contact.trim()) return;
    try {
      await post({ contact: contact.trim() });
      setContactState("saved");
    } catch {
      setFailed(true);
    }
  }
  const look = { "--chat": color || "#15171c", "--chat-text": textOn(color || "#15171c") } as CSSProperties;
  if (!open)
    return (
      <div className={styles.root} style={look}>
        <button type="button" className={styles.launch} aria-label={t.open} title={t.open} onClick={() => setOpen(true)}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z" />
          </svg>
          {answers > seen && <span className={styles.badge} />}
        </button>
      </div>
    );
  return (
    <div className={`${styles.root} ${styles.open}`} style={look}>
      <div role="dialog" aria-label={t.open} className={styles.panel} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        <div className={styles.head}>
          {t.open}
          <button type="button" className={styles.close} aria-label={t.close} onClick={() => setOpen(false)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div ref={list} className={styles.list} aria-live="polite">
          <div className={styles.message}>{t.hello}</div>
          {messages.map((m) => (
            <div key={m.id} className={`${styles.message} ${m.mine ? styles.mine : ""}`}>
              {m.ai && <span className={styles.ai}>{t.ai}</span>}
              {m.ai ? <Linked text={m.text} /> : m.text}
            </div>
          ))}
        </div>
        {saved && messages.length > 0 && (
          <form className={styles.contact} onSubmit={leaveContact}>
            {contactState === "saved" ? (
              t.saved
            ) : (
              <>
                {t.contact}
                <div className={styles.row}>
                  <input className={styles.field} aria-label={t.contactPlace} placeholder={t.contactPlace} maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
                  <button type="submit" className={styles.send} disabled={!contact.trim()}>
                    {t.save}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
        <form className={styles.write} onSubmit={send}>
          <input ref={trap} className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          {failed && (
            <p role="alert" className={styles.error}>
              {t.failed}
            </p>
          )}
          <div className={styles.row}>
            <textarea
              autoFocus
              rows={1}
              className={styles.field}
              aria-label={t.place}
              placeholder={t.place}
              maxLength={MAX_TEXT}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button type="submit" className={styles.send} aria-label={t.send} disabled={busy || !text.trim()}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
