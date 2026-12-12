import { useCallback, useEffect, useRef, useState } from "react";
import { stripWordJoiners } from "@/features/vocabulary/lib/word-joiner";

type VoiceStatus = "idle" | "waiting" | "speaking" | "done" | "unavailable";
const START_TIMEOUT_MS = 1500;

/** The lab uses an installed voice only; draft text is not sent to a speech service. */
export function useTeacherVoice({
  text,
  accent,
  pace,
  animated,
  playing,
}: {
  text: string;
  accent: string;
  pace: number;
  animated: boolean;
  playing: boolean;
}) {
  const [status, setStatus] = useState<VoiceStatus>(animated ? "waiting" : "idle");
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const started = useRef(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const autoStarted = useRef(false);

  const stop = useCallback(() => {
    clearTimeout(timeout.current);
    started.current = false;
    const utterance = current.current;
    if (!utterance) return;
    current.current = null;
    utterance.onstart = utterance.onend = utterance.onerror = null;
    window.speechSynthesis.cancel();
  }, []);

  const watchStart = useCallback(
    (utterance: SpeechSynthesisUtterance) => {
      clearTimeout(timeout.current);
      timeout.current = setTimeout(() => {
        if (current.current === utterance && !started.current) {
          stop();
          setStatus("unavailable");
        }
      }, START_TIMEOUT_MS);
    },
    [stop],
  );

  const speak = useCallback(() => {
    stop();
    const synth = window.speechSynthesis;
    const voices =
      synth
        ?.getVoices()
        .filter(({ localService, lang }) => localService && /^en(?:[-_]|$)/i.test(lang)) ?? [];
    const voice =
      voices.find(({ lang }) => lang.toLowerCase().replace("_", "-") === accent.toLowerCase()) ??
      voices[0];
    if (!voice || typeof SpeechSynthesisUtterance === "undefined") {
      setStatus("unavailable");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(stripWordJoiners(text));
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = Math.min(1.25, Math.max(0.7, 0.92 / pace));
    const finish = (result: VoiceStatus) => {
      if (current.current !== utterance) return;
      clearTimeout(timeout.current);
      current.current = null;
      setStatus(result);
    };
    utterance.onstart = () => {
      if (current.current !== utterance) return;
      started.current = true;
      clearTimeout(timeout.current);
      setStatus("speaking");
    };
    utterance.onend = () => finish("done");
    utterance.onerror = () => finish("unavailable");
    current.current = utterance;
    setStatus("waiting");
    try {
      if (synth.paused) synth.resume();
      watchStart(utterance);
      synth.speak(utterance);
    } catch {
      finish("unavailable");
    }
  }, [accent, pace, stop, text, watchStart]);

  useEffect(() => {
    if (playing && animated && !autoStarted.current) {
      autoStarted.current = true;
      speak();
    } else if (current.current) {
      if (playing) {
        if (!started.current) watchStart(current.current);
        window.speechSynthesis.resume();
      } else {
        clearTimeout(timeout.current);
        window.speechSynthesis.pause();
      }
    }
  }, [animated, playing, speak, watchStart]);

  useEffect(
    () => () => {
      autoStarted.current = false;
      stop();
    },
    [stop],
  );

  return { status, speak };
}
