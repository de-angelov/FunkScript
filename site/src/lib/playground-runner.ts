import runtimeUrl from "./generated/runtime.txt?url";

type Output = (
  kind: "log" | "warn" | "error" | "info" | "debug",
  text: string,
) => void;

// Use a fresh opaque origin per run. Only this fixed bootstrap runs in the frame.
// The program itself only reaches the disposable worker via structured messages.
const bootstrap = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'">
<script>
addEventListener("message", event => {
  if (event.source !== parent) return;
  const port = event.ports[0];
  const { runtime, program } = event.data;
  const fail = text => port.postMessage({kind: "failed", text});
  try {
    const url = URL.createObjectURL(new Blob([runtime], {type: "text/javascript"}));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    const timer = setTimeout(() => worker.terminate(), 5000);
    port.onmessage = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    let remaining = 200;
    worker.onmessage = ({ data }) => {
      if (!data || typeof data.kind !== "string") return;
      if (--remaining < 0 && data.kind !== "done" && data.kind !== "failed") return;
      port.postMessage({kind: data.kind.slice(0, 10), text: typeof data.text === "string" ? data.text.slice(0,8192) : ""});
    };
    worker.onerror = event => fail(event.message || "The browser could not start the runner.");
    worker.postMessage(program);
  } catch (error) {
    fail(error.message);
  }
}, {once:true});
<\/script>`;

export function runProgram(
  source: string,
  jsx: boolean,
  output: Output,
  finish: (status: string) => void,
) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.srcdoc = bootstrap;
  const { port1, port2 } = new MessageChannel();
  const controller = new AbortController();
  const stop = (status = "Stopped") => {
    if (controller.signal.aborted) return;
    controller.abort();
    window.clearTimeout(timer);
    port1.postMessage("stop");
    port1.close();
    frame.remove();
    finish(status);
  };
  let timer = window.setTimeout(() => stop("Runner download timed out"), 30000);
  port1.onmessage = ({ data: { kind, text } }) => {
    if (kind === "done") stop("Finished");
    else if (kind === "failed") {
      output("error", text);
      stop("Failed");
    } else if (["log", "warn", "error", "debug", "info"].includes(kind)) {
      output(kind, text);
    }
  };
  frame.onload = async () => {
    try {
      const response = await fetch(runtimeUrl, { signal: controller.signal });
      if (!response.ok) throw new Error("Cannot load the playground runtime.");
      const runtime = await response.text();
      if (controller.signal.aborted) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => stop("Timed out after 5 seconds"), 5000);
      frame.contentWindow!.postMessage(
        { runtime, program: { source, jsx } },
        "*",
        [port2],
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      output("error", String(error));
      stop("Failed");
    }
  };
  document.body.append(frame);
  return stop;
}
