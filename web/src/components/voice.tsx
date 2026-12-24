import { useEffect, useRef, useState } from "react";
import { Icon } from "./bits";

// TypeScript has no types for this API yet, so this lists only what is used.
type Recognition = {
  lang: string;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
type Speech = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const { SpeechRecognition, webkitSpeechRecognition } = window as Speech;
const Recognizer = SpeechRecognition ?? webkitSpeechRecognition;

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Allow the microphone in your browser to speak, or just type.",
  "no-speech": "Didn't hear anything. Try again, or type.",
  network: "Voice needs a connection. Type instead.",
};

/** Speech goes into the text box, so people can fix it before they send. onEnd gets the final words. */
export function Voice({ onText, onEnd }: { onText: (text: string) => void; onEnd: (text: string) => void }) {
  const [lang, setLang] = useState("en-IN");
  const [on, setOn] = useState(false);
  const [note, setNote] = useState("");
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  if (!Recognizer) return null;

  function toggle() {
    if (on) return current.current?.stop();
    const r = new Recognizer!();
    r.lang = lang;
    r.interimResults = true;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results, (x) => x[0].transcript).join(" ");
      onText(heard);
    };
    r.onerror = (e) => setNote(PROBLEMS[e.error] ?? "Voice didn't work. Type instead.");
    r.onend = () => {
      setOn(false);
      if (heard) onEnd(heard);
    };
    current.current = r;
    setNote("");
    setOn(true);
    r.start();
  }
  return (
    <>
      <button type="button" className={on ? "round on" : "round"} aria-pressed={on} aria-label="Speak instead of typing" title="Speak instead of typing" onClick={toggle}>
        <Icon name="mic" />
      </button>
      <button
        type="button"
        className="round lang"
        aria-label={lang === "en-IN" ? "Voice language: English. Switch to Hindi" : "Voice language: Hindi. Switch to English"}
        disabled={on}
        onClick={() => setLang(lang === "en-IN" ? "hi-IN" : "en-IN")}
      >
        {lang === "en-IN" ? "EN" : "हि"}
      </button>
      <span className={note ? "voice-note" : "sr"} role="status">
        {on ? "Listening" : note}
      </span>
    </>
  );
}

export const canListen = !!Recognizer;
export const canSpeak = "speechSynthesis" in window;
export function speak(text: string) {
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text.replaceAll("**", ""));
  words.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
  speechSynthesis.speak(words);
}
