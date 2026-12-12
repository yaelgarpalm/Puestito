"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Mic, MicOff, PhoneOff, Volume2, VolumeX, AlertTriangle } from "lucide-react";
import type { ChatContext } from "@/modules/chat/types";
import {
  createLiveRecognizer,
  isSpeechRecognitionSupported,
  speakAssistant,
  stopSpeakingAudio,
  type LiveRecognizer,
} from "@/modules/voice/conversation";
import { sendChatMessage, startLiveSession } from "@/lib/chat-client";

type Phase =
  | "boot" // verificando proveedor/permisos
  | "idle" // listo para iniciar
  | "listening"
  | "thinking"
  | "speaking"
  | "error";

interface Props {
  context: ChatContext;
  marketId?: string;
  onClose: () => void;
  /** Recibe cada intervención del usuario y la respuesta de Canelito
   *  para reflejarlas en el chat de texto si el usuario cambia de modo. */
  onTranscript?: (role: "user" | "assistant", text: string) => void;
}

const PHASE_LABEL: Record<Phase, string> = {
  boot: "Preparando…",
  idle: "Toca para hablar",
  listening: "Te escucho…",
  thinking: "Canelito está pensando…",
  speaking: "Canelito está hablando",
  error: "Algo salió mal",
};

/**
 * Canelito En Vivo — conversación por voz bidireccional.
 *
 * Implementación actual: modo voz del navegador (Web Speech API STT
 * continuo es-MX + TTS Magpie/navegador). El endpoint /api/v1/chat/live
 * reporta si OpenAI Realtime está configurado; cuando lo esté, esta misma
 * pantalla puede conectar por WebRTC con la credencial efímera sin exponer
 * la clave maestra.
 */
export default function LivePanel({ context, marketId, onClose, onTranscript }: Props) {
  const [phase, setPhase] = useState<Phase>("boot");
  const [liveMode, setLiveMode] = useState<"browser-voice" | "openai-realtime">("browser-voice");
  const [muted, setMuted] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [userText, setUserText] = useState("");
  const [botText, setBotText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [level, setLevel] = useState(0); // 0..1 para la animación de ondas

  const recognizerRef = useRef<LiveRecognizer | null>(null);
  const activeRef = useRef(false);
  const phaseRef = useRef<Phase>("boot");
  const conversationIdRef = useRef<string | null>(null);
  const historyRef = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const levelTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const shownLevel = phase === "listening" || phase === "thinking" || phase === "speaking" ? level : 0;

  const setPhaseBoth = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  // Animación de ondas: pulso suave mientras escucha/piensa/habla.
  useEffect(() => {
    if (phase === "listening" || phase === "thinking" || phase === "speaking") {
      levelTimer.current = setInterval(() => {
        setLevel(0.35 + Math.random() * 0.5);
      }, 180);
    } else if (levelTimer.current) {
      clearInterval(levelTimer.current);
    }
    return () => {
      if (levelTimer.current) clearInterval(levelTimer.current);
    };
  }, [phase]);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    recognizerRef.current?.abort();
    recognizerRef.current = null;
    stopSpeakingAudio();
  }, []);

  useEffect(() => cleanup, [cleanup]);

  /** Envía la intervención del usuario y reproduce la respuesta. */
  const handleUtterance = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !activeRef.current) return;
      if (phaseRef.current === "speaking") return; // eco del TTS

      setUserText(trimmed);
      setBotText("");
      onTranscript?.("user", trimmed);
      historyRef.current.push({ role: "user", content: trimmed });
      if (historyRef.current.length > 12) {
        historyRef.current = historyRef.current.slice(-12);
      }

      setPhaseBoth("thinking");
      recognizerRef.current?.pause();

      try {
        const data = await sendChatMessage({
          message: trimmed,
          context,
          marketId,
          conversationId: conversationIdRef.current,
          history: historyRef.current,
        });
        if (!activeRef.current) return;
        if (data?.conversationId) {
          conversationIdRef.current = data.conversationId;
        }
        const replyText = data?.reply ?? "No pude responder. Intenta de nuevo.";
        setBotText(replyText);
        onTranscript?.("assistant", replyText);
        historyRef.current.push({ role: "assistant", content: replyText });

        if (soundOn && !muted) {
          setPhaseBoth("speaking");
          await speakAssistant(replyText);
        }
        if (activeRef.current) setPhaseBoth("listening");
        recognizerRef.current?.resume();
      } catch {
        if (activeRef.current) {
          setPhaseBoth("listening");
          recognizerRef.current?.resume();
        }
      }
    },
    [context, marketId, muted, onTranscript, setPhaseBoth, soundOn],
  );

  const startSession = useCallback(async () => {
    if (!isSpeechRecognitionSupported()) {
      setErrorMsg(
        "Tu navegador no soporta reconocimiento de voz. Usa Chrome o Edge, o escribe en el chat.",
      );
      setPhaseBoth("error");
      return;
    }

    setPhaseBoth("boot");
    setErrorMsg("");

    // Consultar proveedor de voz en vivo (OpenAI Realtime si está
    // configurado; si no, modo voz del navegador).
    try {
      const live = await startLiveSession();
      if (live?.mode === "openai-realtime") setLiveMode("openai-realtime");
    } catch {
      // Si el endpoint falla, seguimos con el modo navegador.
    }

    activeRef.current = true;
    const rec = createLiveRecognizer({
      onInterim: (t) => {
        if (phaseRef.current === "listening") setUserText(t);
      },
      onFinal: (t) => {
        void handleUtterance(t);
      },
      onError: (err) => {
        if (err === "not-allowed" || err === "service-not-allowed") {
          setErrorMsg(
            "No se pudo acceder al micrófono. Revisa los permisos del navegador.",
          );
          setPhaseBoth("error");
          cleanup();
        }
      },
    });
    if (!rec) {
      setErrorMsg("No se pudo iniciar el reconocimiento de voz.");
      setPhaseBoth("error");
      return;
    }
    recognizerRef.current = rec;
    setPhaseBoth("listening");
  }, [cleanup, handleUtterance, setPhaseBoth]);

  const endSession = useCallback(() => {
    cleanup();
    onClose();
  }, [cleanup, onClose]);

  const interrupt = useCallback(() => {
    stopSpeakingAudio();
    if (phaseRef.current === "speaking") setPhaseBoth("listening");
    recognizerRef.current?.resume();
  }, [setPhaseBoth]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#302D24] text-[#EFE3C9]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="h-10 w-10 overflow-hidden rounded-full border border-white/30 bg-[#F7DCCB]">
            <Image
              src="/image/canelito-avatar.png"
              alt="Canelito"
              width={40}
              height={40}
              className="h-full w-full object-cover"
            />
          </span>
          <div>
            <p className="text-sm font-bold">Canelito En Vivo</p>
            <p className="text-[11px] text-white/60">
              {liveMode === "openai-realtime"
                ? "Voz en tiempo real"
                : "Voz del navegador · es-MX"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={endSession}
          aria-label="Terminar conversación de voz"
          className="grid h-10 w-10 place-items-center rounded-full bg-[#C0392B] text-white hover:bg-[#96281B] transition"
        >
          <PhoneOff size={18} />
        </button>
      </div>

      {/* Escenario central */}
      <div className="flex flex-1 flex-col items-center justify-center px-6">
        {/* Esfera reactiva */}
        <div className="relative mb-8">
          <div
            className="absolute inset-0 rounded-full bg-[#B75D29]/30 blur-2xl transition-all duration-300"
            style={{ transform: `scale(${1 + shownLevel * 0.9})`, opacity: 0.4 + shownLevel * 0.5 }}
          />
          <div
            className="relative h-36 w-36 overflow-hidden rounded-full border-4 transition-all duration-300 md:h-44 md:w-44"
            style={{
              borderColor:
                phase === "listening"
                  ? "#96A24C"
                  : phase === "speaking"
                    ? "#B75D29"
                    : phase === "thinking"
                      ? "#D99D48"
                      : "rgba(255,255,255,0.25)",
              transform: `scale(${1 + shownLevel * 0.12})`,
            }}
          >
            <Image
              src="/image/canelito-avatar.png"
              alt="Canelito"
              width={400}
              height={400}
              unoptimized
              className="h-full w-full object-cover"
            />
          </div>
          {/* Ondas */}
          {phase !== "idle" && phase !== "boot" && phase !== "error" && (
            <div className="absolute -inset-4 -z-10 flex items-center justify-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-2 w-2 animate-ping rounded-full bg-[#D99D48]"
                  style={{ animationDelay: `${i * 300}ms`, animationDuration: "1.4s" }}
                />
              ))}
            </div>
          )}
        </div>

        <p className="text-lg font-semibold">{PHASE_LABEL[phase]}</p>
        {phase === "idle" && (
          <p className="mt-2 max-w-xs text-center text-sm text-white/60">
            Habla con naturalidad. Canelito te escucha, piensa y responde en voz alta.
          </p>
        )}
        {phase === "error" && errorMsg && (
          <p className="mt-3 flex max-w-sm items-start gap-2 rounded-xl bg-[#C0392B]/20 px-4 py-3 text-sm text-[#F2C4BE]">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {errorMsg}
          </p>
        )}

        {/* Subtítulos */}
        {(userText || botText) && phase !== "idle" && (
          <div className="mt-8 w-full max-w-md space-y-3">
            {userText && (
              <div className="rounded-2xl rounded-br-md bg-[#B75D29] px-4 py-2.5 text-sm text-white">
                {userText}
              </div>
            )}
            {botText && (
              <div className="rounded-2xl rounded-bl-md border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-[#EFE3C9]">
                {botText}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Controles */}
      <div className="flex items-center justify-center gap-4 px-6 pb-8">
        {phase === "idle" || phase === "error" ? (
          <button
            type="button"
            onClick={startSession}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-[#96A24C] text-white shadow-lg transition hover:scale-105 active:scale-95"
            aria-label="Iniciar conversación de voz"
          >
            <Mic size={26} />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                if (!muted) stopSpeakingAudio();
              }}
              className={`grid h-12 w-12 place-items-center rounded-full border transition ${
                muted
                  ? "border-[#C0392B]/50 bg-[#C0392B]/20 text-[#F2A9A2]"
                  : "border-white/20 bg-white/10 text-white hover:bg-white/15"
              }`}
              aria-label={muted ? "Activar audio" : "Silenciar audio"}
              title={muted ? "Activar audio" : "Silenciar audio"}
            >
              {muted ? <MicOff size={19} /> : <Volume2 size={19} />}
            </button>

            {phase === "speaking" && (
              <button
                type="button"
                onClick={interrupt}
                className="rounded-full bg-[#D99D48] px-5 py-3 text-sm font-bold text-[#302D24] transition hover:bg-[#E4B96A] active:scale-95"
              >
                Interrumpir
              </button>
            )}

            <button
              type="button"
              onClick={endSession}
              className="grid h-12 w-12 place-items-center rounded-full bg-[#C0392B] text-white transition hover:bg-[#96281B] active:scale-95"
              aria-label="Finalizar sesión de voz"
            >
              <PhoneOff size={20} />
            </button>
          </>
        )}

        {phase !== "idle" && phase !== "error" && (
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className={`grid h-10 w-10 place-items-center rounded-full border transition ${
              soundOn
                ? "border-white/20 bg-white/10 text-white"
                : "border-white/10 bg-transparent text-white/40"
            }`}
            aria-label={soundOn ? "Desactivar respuestas de voz" : "Activar respuestas de voz"}
            title={soundOn ? "Silenciar voz" : "Activar voz"}
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        )}
      </div>
    </div>
  );
}
