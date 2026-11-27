"use client";

import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { askKin, getKinUsage } from "@/app/lib/kin-actions";

const CHIPS = [
  "Can I use vitamin C and retinol together?",
  "Why am I breaking out around my chin?",
  "How much sunscreen should I use?",
  "What should I do if my skin stings?",
];

/**
 * Bottom-sheet chat with Kin for free-form skincare questions. Opened from
 * Kin's quick-link wheel (openKinChat) or the PWA shortcut (?ask=kin).
 */
export default function KinChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quota, setQuota] = useState(null);
  const endRef = useRef(null);

  // Opened from the PWA shortcut (?ask=kin) or from Kin's wheel.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("ask") === "kin") setTimeout(() => setOpen(true), 0);
    const onOpen = () => setOpen(true);
    window.addEventListener("tk-kin-open-chat", onOpen);
    return () => window.removeEventListener("tk-kin-open-chat", onOpen);
  }, []);

  useEffect(() => {
    if (!open || quota) return;
    getKinUsage().then((r) => r?.success && setQuota({ left: r.left, limit: r.limit })).catch(() => {});
  }, [open, quota]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const limitReached = quota != null && quota.left <= 0;

  async function send(raw) {
    const q = raw.trim();
    if (!q || busy || limitReached) return;
    setError("");
    setBusy(true);
    const history = messages.slice(-6);
    setMessages((m) => [...m, { role: "user", content: q }]);
    setText("");
    try {
      const r = await askKin(q, history);
      if (r?.success) {
        setMessages((m) => [...m, { role: "assistant", content: r.reply }]);
        setQuota({ left: r.left, limit: r.limit });
      } else {
        if (r?.limitReached) setQuota({ left: 0, limit: r.limit });
        setError(r?.error || "Kin couldn't answer just now.");
      }
    } catch {
      setError("Kin couldn't answer just now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Ask Kin" onClick={(e) => e.stopPropagation()} className="bg-paper w-full sm:max-w-md h-[80vh] sm:h-[34rem] rounded-t-3xl sm:rounded-3xl flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-line">
              <div>
                <h2 className="text-base font-semibold text-primary">Ask Kin</h2>
                <p className="tk-text-micro text-muted" aria-live="polite">{quota ? `${quota.left} of ${quota.limit} questions left this month` : "Skincare coach, not a doctor"}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="p-2 text-muted"><X size={18} /></button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
              {messages.length === 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted">Try one of these, or ask your own.</p>
                  {CHIPS.map((c) => (
                    <button key={c} type="button" disabled={busy || limitReached} onClick={() => send(c)} className="self-start rounded-full border border-line px-3 py-1.5 text-sm text-primary text-left disabled:opacity-50">{c}</button>
                  ))}
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "self-end bg-accent text-white" : "self-start bg-line text-primary"}`}>{m.content}</div>
              ))}
              {busy && <div className="self-start rounded-2xl bg-line px-3 py-2 text-sm text-muted" aria-live="polite">Kin is typing...</div>}
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
              <div ref={endRef} />
            </div>

            <form className="flex items-center gap-2 px-4 py-3 border-t border-line" onSubmit={(e) => { e.preventDefault(); send(text); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} disabled={limitReached} placeholder={limitReached ? "Monthly limit reached" : "Ask about your skin..."} aria-label="Your question" className="flex-1 rounded-full border border-line bg-transparent px-4 py-2 text-sm text-primary" />
              <button type="submit" disabled={busy || limitReached || !text.trim()} aria-label="Send" className="p-2.5 rounded-full bg-accent text-white disabled:opacity-50"><Send size={16} /></button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
