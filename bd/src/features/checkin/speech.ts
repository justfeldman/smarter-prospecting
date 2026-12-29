/** Speech to text by the browser itself. The preview has its own version of this. */
export type Listener = {
  /** Words that are settled. */
  onText(text: string): void;
  /** A guess at what is being said right now. */
  onGuess(text: string): void;
  onEnd(problem?: string): void;
};

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { resultIndex: number; results: Result[] }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
};
const engine = () => {
  const names = window as unknown as Record<
    string,
    (new () => Recognition) | undefined
  >;
  return names.SpeechRecognition ?? names.webkitSpeechRecognition;
};

/** Whether this browser can listen. */
export const canListen = async () => !!engine();

/** Starts listening, from a click. Returns what stops it. */
export function listen({ onText, onGuess, onEnd }: Listener): () => void {
  const recognition = new (engine()!)();
  let problem: string | undefined;
  recognition.lang = navigator.language;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = ({ resultIndex, results }) => {
    let guess = "";
    for (const result of Array.from(results).slice(resultIndex))
      if (result.isFinal) onText(result[0].transcript);
      else guess += result[0].transcript;
    onGuess(guess);
  };
  recognition.onerror = ({ error }) => {
    if (error === "not-allowed")
      problem = "The browser may not use the microphone. Type it instead.";
    else if (error !== "no-speech" && error !== "aborted")
      problem = "Listening stopped. Try again, or type it.";
  };
  recognition.onend = () => onEnd(problem);
  recognition.start();
  return () => recognition.stop();
}
