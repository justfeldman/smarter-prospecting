/** Dictation as claude.ai offers it to a page. */
import type { Listener } from "../../src/features/checkin/speech.ts";

type Dictation = {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(listener: (event: { text: string }) => void): void;
  onFinal(listener: (event: { text: string }) => void): void;
  onState(listener: (event: { state: string }) => void): void;
};
let dictation: Dictation | null = null;
let current: Listener | null = null;
let ready: Promise<boolean> | undefined;

const end = (problem?: string) => {
  const listener = current;
  current = null;
  listener?.onEnd(problem);
};

export const canListen = () =>
  (ready ??= (async () => {
    dictation = (await window.claude?.use("dictation")) ?? null;
    dictation?.onPartial(({ text }) => current?.onGuess(text));
    dictation?.onFinal(({ text }) => {
      current?.onGuess("");
      current?.onText(text);
    });
    dictation?.onState(({ state }) => state === "idle" && end());
    return !!dictation;
  })().catch(() => false));

export function listen(listener: Listener): () => void {
  current = listener;
  dictation!.start().catch((error: { code?: string }) => {
    end(
      error?.code === "dismissed"
        ? undefined
        : "It cannot use the microphone. Type it instead.",
    );
  });
  return () =>
    void dictation!.stop().then(
      () => end(),
      () => end(),
    );
}
