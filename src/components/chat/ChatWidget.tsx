import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Check, Mic, Send, Volume2, VolumeX, Wifi, WifiOff, X } from "lucide-react";
import type { HospitalState } from "@/store/useHospitalStore";
import { useHospitalStore } from "@/store/useHospitalStore";
import { suggestTriage } from "@/lib/triage";
import { ESI } from "@/lib/esi";
import { DEFAULT_CHIPS, fallbackAnswer, parseIntent, type ChatIntent, type ChatStateView } from "@/lib/chat/nlp";
import { askGemini, hasGeminiKey, type ChatMessage } from "@/lib/chat/gemini";
import { cn } from "@/utils/cn";

interface Msg extends ChatMessage {
  id: number;
  source?: "gemini" | "rules" | "action";
  intent?: Extract<ChatIntent, { type: "confirm" }>;
  resolved?: boolean;
  chips?: string[];
}

const GREETING = "Hi, I'm the PulseQ assistant. I can see the live queue — ask **Who is next?**, **How many critical patients are waiting?**, **Why was X served before Y?** — or tell me to **Add a patient with chest pain, 62 years old, HR 130**.";

function toView(s: HospitalState): ChatStateView {
  return {
    clock: s.clock,
    startedAt: s.startedAt,
    patients: s.patients,
    waitingIds: s.waitingIds,
    arrivalIds: s.arrivalIds,
    triageCurrentId: s.triageCurrentId,
    bays: s.bays,
    events: s.events,
    alerts: s.alerts,
    settings: s.settings,
    sim: s.sim,
  };
}

function renderInline(s: string) {
  return s.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? (
      <strong key={i} className="font-semibold text-fg">
        {p.slice(2, -2)}
      </strong>
    ) : p.startsWith("_") && p.endsWith("_") && p.length > 2 ? (
      <em key={i} className="text-fg-muted">
        {p.slice(1, -1)}
      </em>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

function Md({ text }: { text: string }) {
  return (
    <div className="space-y-1">
      {text.split("\n").map((l, i) => {
        if (!l.trim()) return <div key={i} className="h-1" />;
        if (/^\s*[-•]\s+/.test(l)) {
          return (
            <p key={i} className="flex gap-1.5 pl-0.5">
              <span className="text-accent">•</span>
              <span>{renderInline(l.replace(/^\s*[-•]\s+/, ""))}</span>
            </p>
          );
        }
        return <p key={i}>{renderInline(l)}</p>;
      })}
    </div>
  );
}

type SpeechRecognitionLike = { new (): { lang: string; interimResults: boolean; onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void } };

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([{ id: 0, role: "model", text: GREETING, chips: DEFAULT_CHIPS }]);
  const [typing, setTyping] = useState(false);
  const [listening, setListening] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [engine, setEngine] = useState<"gemini" | "rules">(() => (hasGeminiKey() ? "gemini" : "rules"));
  const tts = useHospitalStore((s) => s.settings.tts);
  const critical = useHospitalStore((s) => s.waitingIds.some((id) => s.patients[id]?.status === "waiting" && s.patients[id].triageLevel <= 2));
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(1);
  const busy = useRef(false);
  const recRef = useRef<InstanceType<SpeechRecognitionLike> | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, typing, open]);
  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 260);
  }, [open]);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const push = (m: Omit<Msg, "id">) => setMessages((ms) => [...ms, { ...m, id: seq.current++ }]);
  const speak = (text: string) => {
    if (!tts || typeof window === "undefined" || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, "").slice(0, 420));
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      /* best effort */
    }
  };

  const runAction = (a: Extract<ChatIntent, { type: "action" }>["action"], page: string): string => {
    const st = useHospitalStore.getState();
    switch (a) {
      case "navigate":
        st.setPage(page as HospitalState["page"]);
        return `Opening ${page}.`;
      case "startSim":
        st.startSimulation();
        return "Simulation started — random (Poisson) arrivals are flowing through triage into the heap.";
      case "stopSim":
        st.stopSimulation();
        return "Simulation paused. Existing patients keep moving; the clock still runs.";
      case "surge":
        st.triggerSurge(12);
        return "Surge triggered — **12 patients** arrive over the next two minutes. Level 1–2 victims should bubble to the top of the heap.";
      case "serveNext":
        st.serveNext();
        return "Served the heap root — check the bays panel.";
      case "shortage": {
        st.toggleShortage();
        const on = useHospitalStore.getState().sim.doctorShortage;
        return on ? `Doctor shortage: two bays closed — ${useHospitalStore.getState().bays.length} remain staffed. Watch the queue grow.` : "Staffing restored — all bays are open again.";
      }
      case "demo":
        st.setDemo({ active: true, stepIndex: 0, stepStartedAt: Date.now() });
        st.setPage("dashboard");
        return "Starting the **2-minute guided demo** — follow the coach marks.";
      case "theme": {
        st.updateSettings({ theme: st.settings.theme === "dark" ? "light" : "dark" });
        return `Switched to the **${useHospitalStore.getState().settings.theme}** theme.`;
      }
      case "sound": {
        st.updateSettings({ sound: !st.settings.sound });
        return useHospitalStore.getState().settings.sound ? "Sound on." : "Sound off.";
      }
      default:
        return "Done.";
    }
  };

  const resolveConfirm = (msg: Msg, ok: boolean) => {
    const st = useHospitalStore.getState();
    let reply = "Cancelled — nothing changed.";
    if (ok && msg.intent) {
      if (msg.intent.kind === "addPatient") {
        const p = st.addPatient(msg.intent.input, { source: "chat" });
        reply = p
          ? `Registered **${p.name}** (${p.id}) as **Level ${p.triageLevel} — ${ESI[p.triageLevel].name}**. They joined the FIFO arrival queue and will bubble into the heap after triage (O(log n)).`
          : "I could not register that patient.";
      } else if (msg.intent.kind === "escalate") {
        const before = st.patients[msg.intent.patientId]?.triageLevel;
        st.escalate(msg.intent.patientId, "assistant");
        const p = useHospitalStore.getState().patients[msg.intent.patientId];
        reply = p
          ? `Escalated **${p.name}** from L${before} to **Level ${p.triageLevel}**${p.status === "waiting" ? " — a heap decrease-key moved them up in O(log n)." : " — they'll enter the heap at the new level."}`
          : "Could not escalate.";
      } else if (msg.intent.kind === "reset") {
        st.resetAll("seed");
        reply = "Department reset — the sample shift is reloaded.";
      }
    }
    setMessages((ms) => [...ms.map((m) => (m.id === msg.id ? { ...m, resolved: true } : m)), { id: seq.current++, role: "model", text: reply, source: "action" }]);
    speak(reply);
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy.current) return;
    setInput("");
    push({ role: "user", text });
    const st = useHospitalStore.getState();
    const view = toView(st);
    const intent = parseIntent(text, view);
    busy.current = true;
    try {
      if (intent?.type === "confirm") {
        push({ role: "model", text: intent.text, intent, source: "action" });
        return;
      }
      if (intent?.type === "action") {
        setTyping(true);
        await new Promise((r) => setTimeout(r, 450));
        const reply = runAction(intent.action, intent.action === "navigate" ? intent.page : "");
        setTyping(false);
        push({ role: "model", text: reply, source: "action" });
        speak(reply);
        return;
      }
      if (intent?.type === "answer") {
        setTyping(true);
        await new Promise((r) => setTimeout(r, 550));
        setTyping(false);
        push({ role: "model", text: intent.text, source: "rules", chips: intent.chips });
        speak(intent.text);
        return;
      }
      setTyping(true);
      const history = messages.filter((m) => !m.intent).map((m) => ({ role: m.role, text: m.text }));
      const reply = online ? await askGemini(history, text, view) : null;
      setTyping(false);
      if (reply) {
        push({ role: "model", text: reply, source: "gemini" });
        speak(reply);
      } else {
        if (engine === "gemini") setEngine("rules");
        const fb = fallbackAnswer(text, view);
        push({ role: "model", text: fb, source: "rules" });
        speak(fb);
      }
    } finally {
      busy.current = false;
    }
  };

  const toggleVoice = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: SpeechRecognitionLike; webkitSpeechRecognition?: SpeechRecognitionLike };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      push({ role: "model", text: "Voice input is not supported in this browser — try Chrome or Edge.", source: "rules" });
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const t = e.results[0][0].transcript;
      setInput(t);
      void send(t);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  const lastChips = [...messages].reverse().find((m) => m.role === "model" && m.chips)?.chips ?? DEFAULT_CHIPS;

  return (
    <>
      <motion.button
        type="button"
        aria-label={open ? "Close assistant" : "Open PulseQ assistant"}
        onClick={() => setOpen((o) => !o)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        className="fixed bottom-20 right-4 z-[72] flex h-14 w-14 items-center justify-center rounded-full border border-accent/50 bg-gradient-to-br from-accent to-accent-2 text-[#04121c] shadow-[0_0_36px_-6px_var(--accent)] lg:bottom-6 lg:right-6"
      >
        <span className="absolute inset-0 rounded-full border border-accent/50 motion-safe:animate-ping" />
        {critical && <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg)] bg-l1 anim-blink" />}
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
              <X size={24} />
            </motion.span>
          ) : (
            <motion.span key="bot" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }}>
              <Bot size={26} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="PulseQ assistant"
            initial={{ opacity: 0, y: 24, scale: 0.92, transformOrigin: "bottom right" }}
            animate={{ opacity: 1, y: 0, scale: 1, transformOrigin: "bottom right" }}
            exit={{ opacity: 0, y: 24, scale: 0.92, transformOrigin: "bottom right" }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="glass-strong fixed bottom-36 right-4 z-[73] flex h-[min(640px,calc(100vh-11rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl lg:bottom-24 lg:right-6 lg:h-[min(640px,calc(100vh-8rem))]"
          >
            <header className="flex items-center gap-3 border-b border-line px-4 py-3">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 text-[#04121c]">
                <Bot size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg">PulseQ assistant</p>
                <p className="flex items-center gap-1 text-[10px] text-fg-muted">
                  {engine === "gemini" && online ? (
                    <>
                      <Wifi size={10} className="text-l4" /> Gemini · live queue context
                    </>
                  ) : (
                    <>
                      <WifiOff size={10} className="text-l2" /> Offline rules · live queue context
                    </>
                  )}
                </p>
              </div>
              <button type="button" onClick={() => useHospitalStore.getState().updateSettings({ tts: !tts })} aria-label="Toggle speech" title="Read replies aloud" className={cn("rounded-lg p-1.5 text-fg-muted hover:bg-fg/10 hover:text-fg", tts && "text-accent")}>
                {tts ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-fg-muted hover:bg-fg/10 hover:text-fg">
                <X size={16} />
              </button>
            </header>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
              {messages.map((m) => (
                <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[88%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed", m.role === "user" ? "rounded-br-md bg-accent text-[#04121c]" : "glass rounded-bl-md text-fg-muted")}>
                    {m.role === "user" ? <p>{m.text}</p> : <Md text={m.text} />}
                    {m.source === "rules" && <p className="mt-1 text-[9px] uppercase tracking-wider text-fg-muted/70">rule-based</p>}
                    {m.source === "gemini" && <p className="mt-1 text-[9px] uppercase tracking-wider text-l4/80">Gemini</p>}
                  </div>
                </div>
              ))}
              {typing && (
                <div className="flex justify-start">
                  <div className="glass flex items-center gap-1 rounded-2xl rounded-bl-md px-3 py-2.5">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="anim-blink h-1.5 w-1.5 rounded-full bg-accent" style={{ animationDelay: `${i * 0.18}s` }} />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {messages.map((m) =>
              m.intent && !m.resolved ? (
                <ConfirmCard key={`c${m.id}`} msg={m} onResolve={(ok) => resolveConfirm(m, ok)} />
              ) : null,
            )}

            <div className="hide-scrollbar flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2">
              {lastChips.slice(0, 6).map((c) => (
                <button key={c} type="button" onClick={() => void send(c)} className="shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg-muted transition-colors hover:border-accent/40 hover:text-fg">
                  {c}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="flex items-center gap-2 border-t border-line p-2.5"
            >
              <button type="button" onClick={toggleVoice} aria-label="Voice input" title="Voice input (Web Speech API)" className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line text-fg-muted transition-colors hover:text-fg", listening && "border-l1/60 bg-l1/15 text-l1 anim-pulse-glow")}>
                <Mic size={16} />
              </button>
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? "Listening…" : "Ask about the queue or tell me what to do…"}
                aria-label="Message"
                className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-muted/60 focus:border-accent/60 focus:outline-none"
              />
              <button type="submit" aria-label="Send" disabled={!input.trim()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[#04121c] transition-all hover:brightness-110 active:scale-90 disabled:opacity-40">
                <Send size={16} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function ConfirmCard({ msg, onResolve }: { msg: Msg; onResolve: (ok: boolean) => void }) {
  const intent = msg.intent;
  if (!intent) return null;
  const input = intent.kind === "addPatient" ? intent.input : null;
  const sug = input ? suggestTriage(input) : null;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="border-t border-line bg-surface-2 px-3 py-2.5">
      {input && sug && (
        <div className="mb-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-line bg-surface p-2 text-[11px]">
          <Field k="Name" v={input.name} />
          <Field k="Age" v={`${input.age}`} />
          <Field k="Gender" v={input.gender} />
          <Field k="Arrival" v={input.arrivalMode} />
          <Field k="Symptoms" v={input.symptoms.join(", ") || "—"} />
          <Field k="Suggested" v={`L${sug.level} · ${ESI[sug.level].name}`} color={ESI[sug.level].color} />
          <Field k="HR" v={`${input.vitals.heartRate} bpm`} />
          <Field k="BP" v={`${input.vitals.systolic}/${input.vitals.diastolic}`} />
          <Field k="SpO₂" v={`${input.vitals.spo2}%`} />
          <Field k="Pain" v={`${input.vitals.pain}/10`} />
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => onResolve(true)} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-accent text-xs font-semibold text-[#04121c] hover:brightness-110 active:scale-[0.97]">
          <Check size={13} /> {intent.kind === "addPatient" ? "Confirm & register" : intent.kind === "escalate" ? "Escalate" : "Reset"}
        </button>
        <button type="button" onClick={() => onResolve(false)} className="inline-flex h-8 flex-1 items-center justify-center rounded-lg border border-line text-xs text-fg-muted hover:text-fg">
          Cancel
        </button>
      </div>
      {intent.kind === "addPatient" && <p className="mt-1.5 text-[10px] text-fg-muted">Triage is decision support — the nurse confirms the level at the desk.</p>}
    </motion.div>
  );
}

function Field({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="min-w-0">
      <span className="text-[9px] uppercase tracking-wider text-fg-muted">{k}</span>
      <p className="truncate font-medium" style={{ color: color ?? "var(--fg)" }} title={v}>
        {v}
      </p>
    </div>
  );
}
