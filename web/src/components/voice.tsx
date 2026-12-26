import { useEffect, useRef, useState } from "react";
import { ApiError, messageOf, request } from "../lib/api";

export const canVoice = !!navigator.mediaDevices?.getUserMedia && "MediaRecorder" in window;

export type Heard = { text: string; shown: string; sure: boolean; card?: string };
/** A finished reply. Without an id the server can't read it, so the browser does. */
export type Reply = { id?: string; aloud: string };
type State = "off" | "starting" | "listening" | "hearing" | "thinking" | "speaking";

export const SAYS: Record<State, string> = {
  off: "",
  starting: "Starting the mic",
  listening: "Listening. Speak in Hindi, English or both.",
  hearing: "Listening. Speak in Hindi, English or both.",
  thinking: "Working on it",
  speaking: "Genie is speaking",
};
const STEP = 50; // ms between looks at the loudness
const PATIENCE = 5000; // ms that someone still talking, or a noisy room, may hold up what comes next
const REMEMBER = "twiggy-voice";
const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));

type Live = { over: boolean; stop: AbortController; stream?: MediaStream; ctx?: AudioContext; speaker?: AudioContext; release?: () => void };
type Page = {
  busy: () => boolean;
  /** The order on the screen. Taken when someone starts to speak, so a late yes can't mean a newer one. */
  card: () => string | undefined;
  send: (heard: Heard) => Promise<unknown>;
};

/** One tap keeps the microphone on: hear, send, read the reply aloud, hear again. */
export function useVoice(page: Page) {
  const [state, setState] = useState<State>("off");
  const [note, setNote] = useState("");
  const now = useRef(page);
  now.current = page;
  const live = useRef<Live | null>(null);
  const reply = useRef<Reply | null>(null); // waiting to be read aloud

  function stop(why = "") {
    const v = live.current;
    live.current = null;
    reply.current = null;
    if (v) {
      v.over = true;
      v.stop.abort();
      v.stream?.getTracks().forEach((t) => t.stop());
      void v.ctx?.close();
      void v.speaker?.close();
      v.release?.();
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    }
    setState("off");
    setNote(why);
  }

  async function start(tapped: boolean) {
    if (live.current) return;
    const v: Live = { over: false, stop: new AbortController() };
    live.current = v;
    setNote("");
    setState("starting");
    try {
      // Two tabs would both hear and send the same words.
      const free = await new Promise<boolean>((tell) => {
        if (!navigator.locks) return tell(true);
        void navigator.locks.request("twiggy-mic", { ifAvailable: true }, (lock) => {
          tell(!!lock);
          return lock ? new Promise<void>((done) => (v.release = done)) : undefined;
        });
      });
      if (!free) return stop("The mic is on in another Twiggy tab.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      v.stream = stream;
      v.ctx = new AudioContext();
      v.speaker = new AudioContext(); // apart from the mic's, so that Genie can pause and still hear
      // Before the first tap on a page, browsers may keep sound switched off.
      await Promise.race([Promise.all([v.ctx.resume(), v.speaker.resume()]), sleep(1000)]);
      if (v.over) {
        stream.getTracks().forEach((t) => t.stop());
        v.release?.();
        return;
      }
      if (v.ctx.state !== "running") return stop("Tap the mic to talk.");
      if (tapped) localStorage.setItem(REMEMBER, "on");
      await listen(v);
    } catch (e) {
      if (v.over) return v.release?.();
      const refused = e instanceof DOMException && e.name === "NotAllowedError";
      stop(refused ? "Allow the microphone in your browser to speak, or just type." : e instanceof ApiError ? e.message : "The mic didn't work. You can type instead.");
    }
  }

  async function listen(v: Live) {
    const ctx = v.ctx!;
    const meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    ctx.createMediaStreamSource(v.stream!).connect(meter);
    let misses = 0;
    let writing: Promise<Heard> | null = null;
    const { signal } = v.stop;
    /** Records the next sentence. Gives up when `enough`, unless the person is already talking. */
    const hear = async (enough: () => boolean) => {
      const waiting = () => {
        setState(writing || now.current.busy() ? "thinking" : "listening");
        return enough();
      };
      return record(v, meter, () => setState("hearing"), waiting, now.current.card);
    };
    const write = async (sound: Blob): Promise<Heard> => (await request("/api/listen", { body: sound, signal })).json();

    while (!v.over) {
      const next = reply.current;
      if (next) {
        reply.current = null;
        setState("speaking");
      }
      const talk = next && play(v, next);
      const finish = async () => {
        if (!talk) return;
        if (!v.over) setState("speaking");
        talk.pause(false);
        await talk.done;
        await sleep(350); // the room's echo of the last word
      };
      // The mic also hears while Genie works, so "...and no paneer" after a pause isn't lost. While
      // Genie speaks the browser takes its voice out of the sound, and whoever cuts in is heard.
      let got = talk
        ? await record(v, meter, () => (talk.pause(true), setState("hearing")), () => talk.deaf, () => undefined, true)
        : await hear(() => !!reply.current);
      if (v.over || !got || (talk && got === "quiet")) {
        await finish();
        continue;
      }
      if (got === "quiet") return stop("The mic went off after two quiet minutes. Tap it to talk.");
      const { card } = got;
      const parts: Heard[] = [];
      try {
        // Whoever goes on talking while the words are written down is still in the same message.
        // Not for ever: in a noisy room, something always goes on.
        const began = performance.now();
        let enough = false;
        while (got && got !== "quiet") {
          let written = false;
          const done = () => void (written = true);
          writing = write(got.sound);
          writing.then(done, done);
          got = enough ? null : await hear(() => written);
          const part = await writing;
          parts.push(part);
          enough = !part.text || performance.now() - began > 2 * PATIENCE;
        }
        writing = null;
      } catch (e) {
        if (v.over) return;
        writing = null;
        if (!(e instanceof ApiError) || !["TOO_LONG", "TOO_MANY", "OFFLINE"].includes(e.code)) throw e;
        setNote(messageOf(e));
        await sleep(4000);
        setNote("");
        await finish();
        continue;
      }
      if (v.over) return;
      const said = parts.filter((p) => p.text);
      if (talk) {
        if (!said.length || echoes(said.map((p) => p.shown).join(" "), next.aloud)) {
          await finish();
          continue;
        }
        talk.stop();
      }
      if (!said.length) {
        // A noisy room must not use up everyone's voice quota.
        if (now.current.busy() || reply.current) continue;
        if (++misses >= 4) return stop("It's too noisy to hear you. Tap the mic to try again, or type.");
        continue;
      }
      misses = 0;
      setState("thinking");
      while (now.current.busy() && !v.over) await sleep(50);
      if (v.over) return;
      reply.current = null; // the answer to what they have just added comes next
      const join = (key: "text" | "shown") => said.map((p) => p[key]).join(" ");
      void now.current.send({ text: join("text"), shown: join("shown"), sure: parts.every((p) => p.sure), card });
      await sleep(50); // until the page knows that it is busy
    }
  }

  // Someone who used voice before gets it back by itself, if the browser already allows the mic.
  useEffect(() => {
    if (!canVoice) return;
    let left = false;
    async function again() {
      if (localStorage.getItem(REMEMBER) !== "on") return;
      const allowed = await navigator.permissions?.query({ name: "microphone" as PermissionName }).catch(() => null);
      if (!left && !document.hidden && allowed?.state === "granted") void start(false);
    }
    let paused = false;
    const look = () => {
      if (document.hidden) {
        paused = !!live.current;
        if (paused) stop();
      } else if (paused) void again();
    };
    void again();
    document.addEventListener("visibilitychange", look);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", look);
      stop();
    };
  }, []);

  return {
    state,
    note,
    on: state !== "off",
    stop: () => live.current && stop(),
    toggle() {
      if (!live.current) return void start(true);
      localStorage.removeItem(REMEMBER);
      stop();
    },
    /** Reads this aloud next, if voice is on. */
    say(next: Reply) {
      if (live.current && next.aloud.trim()) reply.current = next;
    },
  };
}

const plain = (text: string) => ` ${text.toLowerCase().match(/[\p{L}\p{M}\d]+/gu)?.join(" ") ?? ""} `;

/** Four or more words exactly as Genie is saying them: the mic heard the speaker, not a person. */
const echoes = (heard: string, aloud: string) => plain(heard).trim().split(" ").length > 3 && plain(aloud).includes(plain(heard));

/** Records until the person has finished a sentence. Null when something else happened first. */
async function record(v: Live, meter: AnalyserNode, onSpeech: () => void, interrupted: () => boolean, card: () => string | undefined, overGenie = false) {
  // What is left of Genie's own voice is a few short, soft clicks (measured on a laptop: 0.03 at most).
  const [least, soft, silence] = overGenie ? [300, 0.02, 2000] : [200, 0.01, 6000];
  const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  const wave = new Float32Array(meter.fftSize);
  const began = performance.now();
  let floor = 0.01;
  for (;;) {
    const pieces: Blob[] = [];
    const recorder = new MediaRecorder(v.stream!, type ? { mimeType: type } : undefined);
    recorder.ondataavailable = (e) => pieces.push(e.data);
    const ended = new Promise<void>((done) => (recorder.onstop = () => done()));
    recorder.start(); // before any sound, so the first soft word ("don't") is never lost
    const from = performance.now();
    let voiced = 0;
    let last = 0;
    let order: string | undefined;
    let result: "again" | "done" | null = null;
    let due = 0; // when somebody started to wait for this sentence to end
    while (!result) {
      await sleep(STEP);
      if (v.over) break;
      if (!interrupted()) due = 0;
      else if (!voiced || performance.now() - (due ||= performance.now()) > PATIENCE) break;
      meter.getFloatTimeDomainData(wave);
      const loudness = Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
      const loud = loudness > Math.max(voiced < least ? soft : 0.01, floor * 2.5);
      // Follows the background: down at once, up slowly, so speech doesn't count as background.
      floor = loudness < floor ? loudness : Math.min(floor * 1.01, loudness);
      const time = performance.now();
      if (loud) {
        voiced += STEP;
        last = time;
      } else if (voiced < least && time - last > 600) voiced = 0; // a click or a cough
      if (voiced >= least && order === undefined) {
        order = card() ?? "";
        onSpeech();
      }
      // With an order waiting, give people time for "yes... no, make it two".
      if (voiced >= least && time - last > (order ? 1600 : 1000)) result = "done";
      else if (voiced >= least && time - from > 20_000) result = "done";
      else if (voiced < least && !loud && time - from > silence) result = "again"; // drops the silence so far
    }
    if (recorder.state !== "inactive") recorder.stop();
    await Promise.race([ended, sleep(1000)]);
    if (!result) return null;
    if (result === "done") return { sound: new Blob(pieces, { type: recorder.mimeType }), card: order || undefined };
    if (performance.now() - began > 120_000) return "quiet" as const;
  }
}

/** Genie's own voice, or the browser's when that one is busy or breaks off. `deaf` means that nobody
 * can cut in: it is over, or the browser's voice speaks, which stays in the mic's sound. */
function play(v: Live, reply: Reply) {
  const quit = new AbortController();
  const talk = {
    deaf: false,
    paused: false,
    done: Promise.resolve(),
    pause(on: boolean) {
      talk.paused = on;
      if (!v.over) void (on ? v.speaker!.suspend() : v.speaker!.resume());
    },
    stop() {
      quit.abort();
      talk.pause(false);
    },
  };
  talk.done = speak(v, reply, talk, quit.signal).finally(() => (talk.deaf = true));
  return talk;
}

async function speak(v: Live, reply: Reply, talk: { deaf: boolean; paused: boolean }, quit: AbortSignal) {
  const ctx = v.speaker!;
  const out = ctx.createGain();
  out.connect(ctx.destination);
  try {
    if (!reply.id) throw new Error("not a saved reply");
    const slow = new AbortController();
    const timer = setTimeout(() => slow.abort(), 9000);
    const r = await request("/api/speak", { body: { reply: reply.id }, signal: AbortSignal.any([v.stop.signal, quit, slow.signal]) });
    clearTimeout(timer);
    const reader = r.body!.getReader();
    let end = 0;
    let rest = new Uint8Array(0);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = new Uint8Array(rest.length + value.length);
      bytes.set(rest);
      bytes.set(value, rest.length);
      const count = bytes.length >> 1;
      rest = bytes.slice(count * 2);
      if (!count) continue;
      const samples = new Int16Array(bytes.buffer, 0, count);
      const sound = ctx.createBuffer(1, count, 24000);
      sound.copyToChannel(Float32Array.from(samples, (s) => s / 32768), 0);
      const source = ctx.createBufferSource();
      source.buffer = sound;
      source.connect(out);
      end = Math.max(end, ctx.currentTime + 0.2);
      source.start(end);
      end += sound.duration;
    }
    // Until the speaker is done, not the download, or the mic would hear Genie's own question.
    let left = (end - ctx.currentTime) * 1000 + 2000;
    while (!v.over && !quit.aborted && ctx.currentTime < end + (ctx.outputLatency || 0) && left > 0) {
      await sleep(50);
      if (!talk.paused) left -= 50;
    }
  } catch {
    out.disconnect();
    if (v.over || quit.aborted) return;
    talk.deaf = true;
    await browserVoice(reply.aloud);
  }
  out.disconnect();
}

if ("speechSynthesis" in window) speechSynthesis.getVoices(); // the list loads after the first call

/** An Indian voice if this device has any. Google's Hindi voice reads English with an Indian accent. */
function indianVoice(hindi: boolean) {
  const all = speechSynthesis.getVoices();
  const of = (lang: string) => all.filter((x) => x.lang.replace("_", "-").startsWith(lang));
  const man = (list: SpeechSynthesisVoice[]) => list.find((x) => /prabhat|ravi|madhur|hemant|rishi|male/i.test(x.name) && !/female/i.test(x.name)) ?? list[0];
  return hindi ? man(of("hi-IN")) : (man(of("en-IN")) ?? man(of("hi-IN")));
}

function browserVoice(text: string) {
  if (!("speechSynthesis" in window)) return Promise.resolve();
  return new Promise<void>((done) => {
    const words = new SpeechSynthesisUtterance(text.replaceAll("**", ""));
    const voice = indianVoice(/[\u0900-\u097F]/.test(text));
    if (voice) words.voice = voice;
    words.lang = voice?.lang ?? "en-IN";
    words.onend = words.onerror = () => done();
    setTimeout(done, 4000 + text.length * 110); // some browsers never say they finished
    speechSynthesis.cancel();
    speechSynthesis.speak(words);
  });
}
