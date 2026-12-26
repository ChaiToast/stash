/**
 * The STASH button, first half. It opens the small STASH window and stands in for Chrome's messages, so that
 * the script that reads the page is the very same one the extension uses. Only that window is ever written to.
 */

type Answer = { stop?: boolean; value?: unknown };
type Listener = (message: unknown, sender: object, reply: () => void) => void;
type Bridge = {
  listener: Listener | null;
  port: MessagePort | null;
  reader: Window | null;
  waiting: Map<number, (answer: Answer) => void>;
  next: number;
  /** An older reading that has to end before a new one starts. */
  halt: boolean;
  chrome: unknown;
};

const page = window as unknown as { stashBridge?: Bridge; stashReading?: boolean };
const known = /^(www\.instagram\.com|x\.com)$/.test(location.hostname);

if (!page.stashBridge) {
  const made: Bridge = { listener: null, port: null, reader: null, waiting: new Map(), next: 0, halt: false, chrome: null };
  page.stashBridge = made;
  made.chrome = {
    runtime: {
      id: "button",
      onMessage: { addListener: (listener: Listener) => void (made.listener = listener) },
      sendMessage: (message: unknown) =>
        new Promise<Answer>((resolve) => {
          if (made.halt || !made.port || made.reader?.closed) return resolve({ stop: true });
          const id = (made.next += 1);
          // Closing the small window stops the reading.
          const watch = setInterval(() => made.reader?.closed && answer({ stop: true }), 1000);
          const answer = (what: Answer) => {
            clearInterval(watch);
            made.waiting.delete(id);
            resolve(what);
          };
          made.waiting.set(id, answer);
          made.port.postMessage({ id, message });
        }),
    },
  };
  const begin = (request: unknown) => {
    made.halt = Boolean(page.stashReading);
    if (made.halt) setTimeout(() => begin(request), 100);
    else made.listener?.(request, {}, () => {});
  };
  addEventListener("message", (event) => {
    if (event.origin !== new URL(APP).origin || event.source !== made.reader || event.data !== "stash-ready") return;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }: MessageEvent<{ id?: number; answer?: Answer; read?: unknown }>) => {
      if (data.read) begin(data.read);
      else if (data.id) made.waiting.get(data.id)?.(data.answer ?? {});
    };
    made.port = port1;
    made.reader!.postMessage("stash-port", new URL(APP).origin, [port2]);
  });
}

const bridge = page.stashBridge;
// Pressed again while reading: that reading ends, and what it was told to wait for never comes.
bridge.port = null;
for (const answer of [...bridge.waiting.values()]) answer({ stop: true });
// Anywhere else, the button opens the library. The time makes a window that is still open start afresh.
bridge.reader = known
  ? open(`${APP}read.html?${Date.now()}#${BUTTON}`, "stash-read", `popup,width=400,height=360,left=${screen.availWidth - 420},top=60`)
  : open(APP, "stash-library");
if (!bridge.reader) alert("The browser stopped the STASH window. Allow pop-ups for this site, then press STASH again.");
(globalThis as unknown as { stashChrome: unknown }).stashChrome = bridge.chrome;
