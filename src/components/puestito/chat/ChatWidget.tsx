"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Copy,
  Check,
  RotateCcw,
  Square,
  Sparkles,
  History,
  Trash2,
  PhoneCall,
  Headphones,
  Gauge,
} from "lucide-react";
import {
  isSpeechRecognitionSupported,
  createRecognizer,
  speakAssistant,
  stopSpeakingAudio,
  recognitionErrorMessage,
  loadVoicePrefs,
  saveVoicePrefs,
  type ChatVoicePrefs,
} from "@/modules/voice/conversation";
import {
  sendChatMessageStream,
  listConversations,
  getConversation,
  deleteConversation,
  type ConversationSummary,
} from "@/lib/chat-client";
import LivePanel from "@/components/puestito/chat/LivePanel";
import type { ChatContext, ChatProposalWithSummary } from "@/modules/chat/types";
import { runProposal } from "@/lib/chat-actions-client";

const RATES: { value: number; label: string }[] = [
  { value: 0.85, label: "Lenta" },
  { value: 1, label: "Normal" },
  { value: 1.2, label: "Rápida" },
];

/** Solo rutas internas de Puestito: el chat nunca manda fuera de la app. */
function isInternal(href: string) {
  return href.startsWith("/") && !href.startsWith("//") && !href.includes("\\");
}

interface ChatAction {
  label: string;
  href: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  suggestions?: string[];
  actions?: ChatAction[];
  streaming?: boolean;
  error?: boolean;
  /** Acción propuesta por Canelito, pendiente de confirmar. */
  proposal?: ChatProposalWithSummary;
  proposalState?: "pending" | "running" | "done" | "failed" | "dismissed";
  proposalResult?: { message: string; next?: { label: string; href: string } };
}

const WELCOME: Record<ChatContext, { text: string; suggestions: string[] }> = {
  storefront: {
    text: "¡Hola! Soy Canelito, la mascota y asistente de Puestito 🐾 Puedo ayudarte a buscar productos, comparar precios, ver promociones y encontrar mercados y puestos. ¿Qué se te antoja?",
    suggestions: [
      "Encuentra productos cerca de mí",
      "Compara precios",
      "Busca un mercado",
      "¿Qué promociones hay?",
    ],
  },
  seller: {
    text: "¡Hola! Soy Canelito, tu asistente de Puestito 🐾 Puedo decirte cómo van tus ventas, qué se te está acabando, tu caja y tus pedidos. ¿Qué necesitas?",
    suggestions: ["¿Cuánto vendí hoy?", "¿Qué se me está acabando?", "¿Cómo va mi caja?", "¿Tengo pedidos nuevos?"],
  },
  admin: {
    text: "¡Hola! Soy Canelito, el asistente de Puestito para administradores 🐾 Puedo darte el resumen general, mercados, puestos y ventas. ¿Qué necesitas?",
    suggestions: ["Resumen general", "¿Qué mercados hay?", "¿Cuánto se vendió hoy?"],
  },
};

const TITLES: Record<ChatContext, string> = {
  storefront: "Canelito · Asistente Puestito",
  seller: "Canelito · Asistente de tu puesto",
  admin: "Canelito · Asistente de administración",
};

const QUICK_ACTIONS: Record<ChatContext, { label: string; prompt: string }[]> = {
  storefront: [
    { label: "Buscar producto", prompt: "¿Dónde consigo " },
    { label: "Comparar precios", prompt: "¿Cuál es más barato " },
    { label: "Promociones", prompt: "¿Qué promociones hay?" },
    { label: "Horarios", prompt: "¿A qué hora abren los mercados?" },
  ],
  seller: [
    { label: "Mis ventas", prompt: "¿Cuánto vendí hoy?" },
    { label: "Inventario", prompt: "¿Qué se me está acabando?" },
    { label: "Mi caja", prompt: "¿Cómo va mi caja?" },
    { label: "Pedidos", prompt: "¿Tengo pedidos nuevos?" },
  ],
  admin: [
    { label: "Resumen", prompt: "Resumen general" },
    { label: "Mercados", prompt: "¿Qué mercados hay?" },
    { label: "Ventas", prompt: "¿Cuánto se vendió hoy?" },
  ],
};

function renderInline(text: string): React.ReactNode[] {
  // Markdown-lite: **negrita**, *cursiva* y [texto](url)
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(regex)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(text.slice(last, idx));
    const token = m[0];
    if (token.startsWith("**")) {
      parts.push(<strong key={key++} className="font-semibold">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isInternal(linkMatch[2])) {
        parts.push(
          <Link key={key++} href={linkMatch[2]} className="text-[#B75D29] underline underline-offset-2 dark:text-[#D99D48]">
            {linkMatch[1]}
          </Link>,
        );
      } else if (linkMatch) {
        parts.push(linkMatch[1]); // enlaces externos: solo el texto
      }
    }
    last = idx + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Renderiza una línea de texto con listas markdown-lite (• y 1.). */
function BotText({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (!list.length) return;
    const ordered = /^\d+[.)]\s/.test(list[0]);
    const items = list.map((li) => li.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, ""));
    blocks.push(
      ordered ? (
        <ol key={key++} className="list-decimal space-y-0.5 pl-5">
          {items.map((it, i) => (
            <li key={i}>{renderInline(it)}</li>
          ))}
        </ol>
      ) : (
        <ul key={key++} className="list-disc space-y-0.5 pl-5">
          {items.map((it, i) => (
            <li key={i}>{renderInline(it)}</li>
          ))}
        </ul>
      ),
    );
    list = [];
  };

  for (const line of lines) {
    const isItem = /^\s*(?:[-*•]|\d+[.)])\s+/.test(line);
    if (isItem) {
      list.push(line);
    } else {
      flushList();
      if (line.trim() === "") {
        blocks.push(<div key={key++} className="h-1.5" />);
      } else {
        blocks.push(<p key={key++}>{renderInline(line)}</p>);
      }
    }
  }
  flushList();
  return <div className="space-y-1">{blocks}</div>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copiar respuesta"
      title="Copiar"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* portapapeles no disponible */
        }
      }}
      className="grid h-6 w-6 place-items-center rounded-md text-[#6E675A]/60 hover:bg-black/5 hover:text-[#302D24] dark:text-white/50 dark:hover:bg-white/10 dark:hover:text-white"
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

export function ChatWidget({ context, marketId }: { context: ChatContext; marketId?: string }) {
  const [open, setOpen] = useState(false);
  const compact = context === "seller";
  const [liveOpen, setLiveOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [lastUserMessage, setLastUserMessage] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<ChatVoicePrefs>({ rate: 1, handsFree: false });
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const router = useRouter();
  const handsFreeRef = useRef(false);
  const silentTurnsRef = useRef(0);
  const startListeningRef = useRef<(auto?: boolean) => void>(() => {});
  const recognizerRef = useRef<ReturnType<typeof createRecognizer>>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [speechSupported, setSpeechSupported] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSpeechSupported(isSpeechRecognitionSupported());
      const loaded = loadVoicePrefs();
      setPrefs(loaded);
      handsFreeRef.current = loaded.handsFree;
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function updatePrefs(next: ChatVoicePrefs) {
    setPrefs(next);
    handsFreeRef.current = next.handsFree;
    saveVoicePrefs(next);
  }

  const welcome = WELCOME[context];

  function openChat() {
    setOpen(true);
    if (messages.length === 0) {
      setMessages([{ role: "assistant", content: welcome.text, suggestions: welcome.suggestions }]);
    }
  }

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 100);
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  function stopListening() {
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setListening(false);
    setInterim("");
  }

  function startListening(auto = false) {
    if (listening && !auto) { stopListening(); return; }
    stopSpeakingAudio(); // tocar el micrófono interrumpe a Canelito
    setMicNotice(null);
    let heard = false;
    const rec = createRecognizer({
      onInterim: (text) => setInterim(text),
      onFinal: (text) => {
        heard = true;
        silentTurnsRef.current = 0;
        setListening(false);
        setInterim("");
        recognizerRef.current = null;
        void send(text, { spoken: true });
      },
      onEnd: () => {
        setListening(false);
        setInterim("");
        recognizerRef.current = null;
        // Manos libres: si nadie habló dos veces seguidas, deja de escuchar.
        if (!heard && handsFreeRef.current && ++silentTurnsRef.current >= 2) {
          silentTurnsRef.current = 0;
          setMicNotice("Manos libres en pausa: toca el micrófono para seguir.");
        }
      },
      onError: (error) => {
        setListening(false);
        setInterim("");
        recognizerRef.current = null;
        const msg = recognitionErrorMessage(error);
        if (msg) setMicNotice(msg);
      },
    });
    if (!rec) return;
    recognizerRef.current = rec;
    setListening(true);
  }

  /** Detiene la respuesta en curso (streaming o audio). */
  function stopResponse() {
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeakingAudio();
    setBusy(false);
    setMessages((m) => {
      const last = m[m.length - 1];
      if (last?.role === "assistant" && last.streaming) {
        return [...m.slice(0, -1), { ...last, streaming: false }];
      }
      return m;
    });
  }

  function retryLast() {
    if (!lastUserMessage || busy) return;
    // Quitar el último mensaje del asistente (el fallido/vacío) y reenviar.
    setMessages((m) => {
      const last = m[m.length - 1];
      return last?.role === "assistant" ? m.slice(0, -1) : m;
    });
    void send(lastUserMessage);
  }

  const send = useCallback(
    async (raw: string, opts: { spoken?: boolean } = {}) => {
      const trimmed = raw.trim();
      if (!trimmed || busy) return;
      setMicNotice(null);
      setInput("");
      stopSpeakingAudio();
      abortRef.current?.abort();

      const assistantIdx = messages.length + 1;
      setMessages((m) => [
        ...m,
        { role: "user", content: trimmed },
        { role: "assistant", content: "", streaming: true },
      ]);
      setLastUserMessage(trimmed);
      setBusy(true);

      let accumulated = "";
      let actions: ChatAction[] | undefined;
      let navigateTo: string | null = null;
      let streamDone = false;
      let streamFailed = false;

      const finish = () => {
        streamDone = true;
      };

      const controller = sendChatMessageStream(
        { message: trimmed, context, marketId, conversationId },
        {
          onMeta: (cid) => setConversationId(cid),
          onToken: (text) => {
            accumulated += text;
            setMessages((m) => {
              const copy = [...m];
              copy[assistantIdx] = {
                ...copy[assistantIdx],
                content: accumulated,
                streaming: true,
              };
              return copy;
            });
          },
          onDone: (data) => {
            actions = (data.actions ?? []).filter((a) => isInternal(a.href));
            if (typeof data.navigate === "string" && isInternal(data.navigate)) {
              navigateTo = data.navigate;
            }
            // El texto final (ya filtrado en el servidor) reemplaza al transmitido.
            if (data.reply) accumulated = data.reply;
            if (data.conversationId) setConversationId(data.conversationId);
            setMessages((m) => {
              const copy = [...m];
              copy[assistantIdx] = {
                role: "assistant",
                content: accumulated,
                suggestions: data.suggestions,
                actions,
                streaming: false,
                proposal: data.proposal,
                proposalState: data.proposal ? "pending" : undefined,
              };
              return copy;
            });
            finish();
          },
          onError: () => {
            streamFailed = true;
            finish();
          },
        },
      );
      abortRef.current = controller;
      controller.signal.addEventListener("abort", finish);

      // Esperar a que el stream termine (done/error/abort) con timeout.
      const deadline = Date.now() + 45_000;
      while (!streamDone && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 80));
      }

      if (!accumulated && streamFailed) {
        setMessages((m) => {
          const copy = [...m];
          copy[assistantIdx] = {
            role: "assistant",
            content: "No pude responder. Intenta de nuevo.",
            error: true,
          };
          return copy;
        });
      } else {
        setMessages((m) => {
          const copy = [...m];
          const last = copy[assistantIdx];
          if (last) copy[assistantIdx] = { ...last, streaming: false };
          return copy;
        });
      }
      setBusy(false);
      abortRef.current = null;

      // "Llévame a…": navega dentro de la app; el chat sigue abierto.
      if (navigateTo) router.push(navigateTo);

      // Respuesta por voz y, en manos libres, vuelve a escuchar al terminar.
      const finalText = accumulated || "";
      if (voiceOn && finalText && !streamFailed) {
        await speakAssistant(finalText, { rate: prefs.rate });
        if (handsFreeRef.current && (opts.spoken || prefs.handsFree) && silentTurnsRef.current < 2) {
          startListeningRef.current(true);
        }
      }
    },
    [busy, context, marketId, messages, voiceOn, conversationId, prefs, router],
  );

  // El modo manos libres vuelve a escuchar desde send.
  useEffect(() => {
    startListeningRef.current = startListening;
  });

  /** Ejecuta (o descarta) la acción propuesta en el mensaje idx. */
  const resolveProposal = useCallback(
    async (idx: number, accept: boolean) => {
      const target = messages[idx];
      if (!target?.proposal || target.proposalState !== "pending") return;
      if (!accept) {
        setMessages((m) => m.map((x, i) => (i === idx ? { ...x, proposalState: "dismissed" } : x)));
        return;
      }
      setMessages((m) => m.map((x, i) => (i === idx ? { ...x, proposalState: "running" } : x)));
      const result = await runProposal(target.proposal);
      setMessages((m) =>
        m.map((x, i) =>
          i === idx
            ? { ...x, proposalState: result.ok ? "done" : "failed", proposalResult: { message: result.message, next: result.next } }
            : x,
        ),
      );
      if (result.ok) router.refresh();
    },
    [messages, router],
  );

  // Otras pantallas pueden abrir a Canelito con una frase lista:
  // window.dispatchEvent(new CustomEvent("puestito:ask-canelito", { detail: { message } }))
  const askRef = useRef<(message?: string) => void>(() => {});
  useEffect(() => {
    askRef.current = (message?: string) => {
      setOpen(true);
      if (message) void send(message);
      else if (messages.length === 0) {
        setMessages([{ role: "assistant", content: welcome.text, suggestions: welcome.suggestions }]);
      }
    };
  });
  useEffect(() => {
    const onAsk = (e: Event) => {
      const msg = (e as CustomEvent<{ message?: string }>).detail?.message;
      askRef.current(typeof msg === "string" ? msg.slice(0, 300) : undefined);
    };
    window.addEventListener("puestito:ask-canelito", onAsk);
    return () => window.removeEventListener("puestito:ask-canelito", onAsk);
  }, []);

  // Limpiar al cerrar
  useEffect(() => {
    if (!open) {
      recognizerRef.current?.abort();
      recognizerRef.current = null;
      abortRef.current?.abort();
      stopSpeakingAudio();
    }
  }, [open]);

  async function openHistory() {
    setShowHistory(true);
    setConversations(await listConversations(context));
  }

  async function loadConversation(id: string) {
    const conv = await getConversation(id);
    if (!conv) return;
    setConversationId(conv.id);
    setMessages(
      (conv.messages ?? []).map((m: { role: string; content: string }) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })),
    );
    setShowHistory(false);
  }

  async function removeConversation(id: string) {
    await deleteConversation(id);
    setConversations((c) => c.filter((x) => x.id !== id));
    if (conversationId === id) {
      setConversationId(null);
      setMessages([{ role: "assistant", content: welcome.text, suggestions: welcome.suggestions }]);
    }
  }

  function newChat() {
    abortRef.current?.abort();
    stopSpeakingAudio();
    setBusy(false);
    setConversationId(null);
    setMessages([{ role: "assistant", content: welcome.text, suggestions: welcome.suggestions }]);
    setShowHistory(false);
  }

  function closeChat() {
    recognizerRef.current?.abort();
    recognizerRef.current = null;
    abortRef.current?.abort();
    setListening(false);
    setInterim("");
    stopSpeakingAudio();
    setOpen(false);
  }

  function handleLiveTranscript(role: "user" | "assistant", text: string) {
    setMessages((m) => [...m, { role, content: text }]);
  }

  return (
    <>
      {/* Botón flotante */}
      {!open && !liveOpen && (
        <div className={`fixed right-4 z-50 flex flex-col items-end gap-2 md:bottom-6 ${compact ? "bottom-24" : "bottom-20"}`}>
          {/* En el panel del vendedor el saludo tapaba cifras y botones: ahí solo queda el botón. */}
          {!compact && <div
            role="status"
            className="max-w-[min(76vw,250px)] rounded-2xl rounded-br-md border border-[#E7D8D1] bg-white px-3.5 py-2 text-xs font-semibold leading-snug text-[#4A3B2A] shadow-lg shadow-[#4A3B2A]/10 dark:border-white/10 dark:bg-[#3A352C] dark:text-[#EFE3C9]"
          >
            ¡Hola! Soy Canelito, tu chatbot de Puestito 🐾
          </div>}
          <button
            type="button"
            onClick={openChat}
            aria-label="Abrir el chatbot de Canelito"
            className={`canelito-float overflow-hidden ${compact ? "h-14 w-14 md:h-16 md:w-16" : "h-20 w-20 md:h-24 md:w-24"} rounded-[1.75rem] border-2 border-white bg-[#F7DCCB] shadow-xl shadow-[#B75D29]/30 transition hover:scale-110 active:scale-95 motion-reduce:hover:scale-100`}
          >
            <Image
              src="/image/canelito-avatar.png"
              alt="Canelito, chatbot de Puestito"
              width={320}
              height={320}
              unoptimized
              className="h-full w-full object-cover"
            />
          </button>
        </div>
      )}

      {/* Panel de chat */}
      {open && !liveOpen && (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-2 z-50 flex h-[min(70dvh,600px)] max-h-[calc(100dvh-6rem)] w-[calc(100vw-1rem)] max-w-[400px] flex-col overflow-hidden rounded-3xl border border-[#E4D8C3] bg-white shadow-2xl dark:border-white/10 dark:bg-[#26231D] md:bottom-6 md:right-4 md:h-[min(75vh,600px)] md:w-[min(94vw,400px)]">
          {/* Header */}
          <div className="flex items-center gap-3 bg-[#302D24] px-4 py-3 text-white">
            <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/40 bg-[#F7DCCB]">
              <Image
                src="/image/canelito-reference-cutout.png"
                alt="Canelito"
                width={36}
                height={36}
                className="h-full w-full object-cover"
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{TITLES[context]}</p>
              <p className="text-[11px] text-white/70">
                {listening
                  ? "Escuchando…"
                  : prefs.handsFree && voiceOn
                    ? "Manos libres · habla cuando quieras"
                    : voiceOn
                      ? "En línea · responde con voz"
                      : "En línea · responde al instante"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setVoiceOn((v) => { if (v) stopSpeakingAudio(); return !v; }); }}
              aria-label={voiceOn ? "Desactivar respuestas de voz" : "Activar respuestas de voz"}
              title={voiceOn ? "Silenciar voz" : "Activar voz"}
              className="grid h-8 w-8 place-items-center rounded-full text-white/80 hover:bg-white/10"
            >
              {voiceOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
            <button
              type="button"
              onClick={openHistory}
              aria-label="Historial de conversaciones"
              title="Historial"
              className="grid h-8 w-8 place-items-center rounded-full text-white/80 hover:bg-white/10"
            >
              <History size={17} />
            </button>
            <button
              type="button"
              onClick={newChat}
              aria-label="Nueva conversación"
              title="Nueva conversación"
              className="grid h-8 w-8 place-items-center rounded-full text-white/80 hover:bg-white/10"
            >
              <Sparkles size={17} />
            </button>
            <button
              type="button"
              onClick={closeChat}
              aria-label="Cerrar asistente"
              className="grid h-8 w-8 place-items-center rounded-full text-white/80 hover:bg-white/10"
            >
              <X size={18} />
            </button>
          </div>

          {/* Historial */}
          {showHistory && (
            <div className="max-h-56 overflow-y-auto border-b border-[#E4D8C3] bg-[#F7F0E4] dark:border-white/10 dark:bg-[#1E1B16]">
              {conversations.length === 0 ? (
                <p className="px-4 py-3 text-xs text-[#6E675A] dark:text-white/50">
                  No hay conversaciones guardadas todavía.
                </p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2 border-b border-[#E4D8C3]/50 px-4 py-2.5 dark:border-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => void loadConversation(c.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium text-[#302D24] dark:text-[#EFE3C9]">
                        {c.title || "Conversación"}
                      </p>
                      <p className="text-[11px] text-[#6E675A] dark:text-white/50">
                        {c._count.messages} mensajes · {new Date(c.updatedAt).toLocaleDateString("es-MX")}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeConversation(c.id)}
                      aria-label="Eliminar conversación"
                      className="grid h-7 w-7 place-items-center rounded-full text-[#6E675A]/60 hover:bg-black/5 hover:text-[#C0392B] dark:text-white/40 dark:hover:bg-white/10"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Acceso a En Vivo */}
          <button
            type="button"
            onClick={() => { closeChat(); setLiveOpen(true); }}
            className="flex items-center justify-center gap-2 border-b border-[#E4D8C3] bg-gradient-to-r from-[#B75D29]/10 to-[#D99D48]/10 px-4 py-2.5 text-xs font-semibold text-[#B75D29] transition hover:from-[#B75D29]/20 hover:to-[#D99D48]/20 dark:border-white/10"
          >
            <PhoneCall size={15} />
            Probar Canelito En Vivo — habla conmigo
          </button>

          {/* Mensajes */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-[#F7F0E4] px-4 py-4 dark:bg-[#1E1B16]">
            {messages.map((m, i) => (
              <div key={i} className={`group flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                    m.role === "user"
                      ? "rounded-br-md bg-[#B75D29] text-white"
                      : "rounded-bl-md border border-[#E4D8C3] bg-white text-[#302D24] dark:border-white/10 dark:bg-[#302D24] dark:text-[#EFE3C9]"
                  }`}
                >
                  {m.role === "user" ? m.content : <BotText text={m.content} />}
                  {m.role === "assistant" && m.streaming && !m.content && (
                    <span className="inline-flex items-center gap-1 py-1">
                      <CanelitoSticker name="escribiendo-respuesta" size={48} motion="float" className="mr-1" />
                      {[0, 1, 2].map((d) => (
                        <span
                          key={d}
                          className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#B75D29]"
                          style={{ animationDelay: `${d * 120}ms` }}
                        />
                      ))}
                    </span>
                  )}

                  {m.role === "assistant" && (m.suggestions?.length || m.actions?.length) && !m.streaming ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.suggestions?.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void send(s)}
                          disabled={busy}
                          className="rounded-full border border-[#B75D29]/30 bg-[#F3E9D7] px-2.5 py-1 text-[11px] font-medium text-[#302D24] transition hover:bg-[#B75D29]/10 disabled:opacity-50 dark:border-[#B75D29]/40 dark:bg-[#3A352C] dark:text-[#EFE3C9]"
                        >
                          {s}
                        </button>
                      ))}
                      {m.actions?.map((a) => (
                        <Link
                          key={a.href}
                          href={a.href}
                          className="rounded-full bg-[#B75D29] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#302D24]"
                        >
                          {a.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {m.role === "assistant" && m.proposal && !m.streaming && (
                    <ProposalCard
                      proposal={m.proposal}
                      state={m.proposalState ?? "pending"}
                      result={m.proposalResult}
                      onAccept={() => void resolveProposal(i, true)}
                      onDismiss={() => void resolveProposal(i, false)}
                    />
                  )}

                  {m.role === "assistant" && m.error && (
                    <button
                      type="button"
                      onClick={retryLast}
                      className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#C0392B]/10 px-2.5 py-1 text-[11px] font-semibold text-[#C0392B] hover:bg-[#C0392B]/20"
                    >
                      <RotateCcw size={11} /> Reintentar
                    </button>
                  )}

                  {m.role === "assistant" && m.content && !m.streaming && (
                    <div className="mt-1 flex justify-end opacity-0 transition group-hover:opacity-100">
                      <CopyButton text={m.content} />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Acciones rápidas (solo en la bienvenida) */}
          {messages.length === 1 && messages[0].role === "assistant" && (
            <div className="flex gap-1.5 overflow-x-auto border-t border-[#E4D8C3] bg-white px-3 py-2 dark:border-white/10 dark:bg-[#302D24]">
              {QUICK_ACTIONS[context].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    if (q.prompt.endsWith(" ")) {
                      setInput(q.prompt);
                      inputRef.current?.focus();
                    } else {
                      void send(q.prompt);
                    }
                  }}
                  className="shrink-0 rounded-full bg-[#F3E9D7] px-3 py-1.5 text-[11px] font-medium text-[#302D24] hover:bg-[#B75D29]/15 dark:bg-[#3A352C] dark:text-[#EFE3C9]"
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            className="border-t border-[#E4D8C3] bg-white p-3 dark:border-white/10 dark:bg-[#302D24]"
            onSubmit={(e) => { e.preventDefault(); void send(input); }}
          >
            {voiceOn && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px]">
                {speechSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...prefs, handsFree: !prefs.handsFree };
                      updatePrefs(next);
                      silentTurnsRef.current = 0;
                      if (next.handsFree && !listening && !busy) startListening(true);
                      if (!next.handsFree) stopListening();
                    }}
                    aria-pressed={prefs.handsFree}
                    title="Conversa por voz sin tocar la pantalla"
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold transition ${
                      prefs.handsFree
                        ? "border-[#168653] bg-[#168653] text-white"
                        : "border-[#E4E9E6] bg-[#F7F9F7] text-[#68756D] hover:text-[#168653]"
                    }`}
                  >
                    <Headphones size={12} /> Manos libres
                  </button>
                )}
                <span className="ml-auto inline-flex items-center gap-1 text-[#68756D]">
                  <Gauge size={12} /> Voz:
                </span>
                {RATES.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => updatePrefs({ ...prefs, rate: r.value })}
                    aria-pressed={prefs.rate === r.value}
                    className={`rounded-full px-2 py-0.5 font-semibold transition ${
                      prefs.rate === r.value ? "bg-[#E8F5EE] text-[#105C3B]" : "text-[#68756D] hover:text-[#168653]"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            {micNotice && (
              <p className="mb-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs text-amber-900">{micNotice}</p>
            )}
            {listening && interim && (
              <p className="mb-2 rounded-xl bg-[#F3E9D7] px-3 py-1.5 text-xs text-[#302D24] dark:bg-[#3A352C] dark:text-[#EFE3C9]">
                🎙️ {interim}
              </p>
            )}
            <div className="flex items-center gap-2">
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => startListening()}
                  disabled={busy}
                  aria-label={listening ? "Detener escucha" : "Hablar con el asistente"}
                  title={listening ? "Detener" : "Hablar"}
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border transition active:scale-95 disabled:opacity-40 ${
                    listening
                      ? "animate-pulse border-[#D94B4B]/30 bg-[#D94B4B]/10 text-[#D94B4B]"
                      : "border-[#E4D8C3] bg-[#F7F0E4] text-[#B75D29] hover:bg-[#F3E9D7] dark:border-white/10 dark:bg-[#3A352C] dark:text-[#D99D48]"
                  }`}
                >
                  {listening ? <MicOff size={17} /> : <Mic size={17} />}
                </button>
              )}
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? "Escuchando… habla ahora" : speechSupported ? "Escribe o toca el micrófono…" : "Escribe tu pregunta…"}
                maxLength={800}
                className="flex-1 rounded-full border border-[#E4D8C3] bg-[#F7F0E4] px-4 py-2.5 text-sm text-[#302D24] placeholder:text-[#6E675A]/70 focus:border-[#B75D29] focus:outline-none focus:ring-2 focus:ring-[#B75D29]/20 dark:border-white/10 dark:bg-[#1E1B16] dark:text-[#EFE3C9]"
              />
              {busy ? (
                <button
                  type="button"
                  onClick={stopResponse}
                  aria-label="Detener respuesta"
                  title="Detener"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#3E3A30] text-white transition hover:bg-[#302D24] active:scale-95 dark:bg-[#4A453C]"
                >
                  <Square size={14} />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Enviar mensaje"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#B75D29] text-white transition hover:bg-[#302D24] disabled:opacity-40 active:scale-95"
                >
                  <Send size={16} />
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modo En Vivo */}
      {liveOpen && (
        <LivePanel
          context={context}
          marketId={marketId}
          onClose={() => setLiveOpen(false)}
          onTranscript={handleLiveTranscript}
        />
      )}
    </>
  );
}

/** Tarjeta de confirmación: Canelito nunca ejecuta nada sin este "sí". */
function ProposalCard({
  proposal,
  state,
  result,
  onAccept,
  onDismiss,
}: {
  proposal: ChatProposalWithSummary;
  state: "pending" | "running" | "done" | "failed" | "dismissed";
  result?: { message: string; next?: { label: string; href: string } };
  onAccept: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      className="mt-2.5 rounded-xl border border-[#B75D29]/25 bg-[#FBF6EC] p-2.5 text-[12px] text-[#302D24] dark:border-[#B75D29]/40 dark:bg-[#2A2620] dark:text-[#EFE3C9]"
      aria-live="polite"
    >
      <p className="font-semibold leading-snug">{proposal.summary}</p>
      {state === "pending" || state === "running" ? (
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={onAccept}
            disabled={state === "running"}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#B75D29] px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#9A4A20] disabled:opacity-60"
          >
            {state === "running" ? "Haciendo…" : <><Check size={13} /> {proposal.confirmLabel}</>}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            disabled={state === "running"}
            className="rounded-lg border border-[#302D24]/15 px-3 py-1.5 text-[12px] font-semibold text-[#6E675A] transition hover:bg-[#302D24]/5 disabled:opacity-60 dark:border-[#EFE3C9]/20 dark:text-[#EFE3C9]/80"
          >
            No
          </button>
        </div>
      ) : state === "dismissed" ? (
        <p className="mt-1 text-[#6E675A] dark:text-[#EFE3C9]/70">Cancelado, no hice nada.</p>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <p className={state === "done" ? "text-[#2F7D4F]" : "text-[#C0392B]"}>{result?.message}</p>
          {state === "done" && result?.next && isInternal(result.next.href) && (
            <Link
              href={result.next.href}
              className="rounded-full bg-[#302D24] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B75D29]"
            >
              {result.next.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
