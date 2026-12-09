const CHILD_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
const MIN_HEIGHT = 360,
  SINGLE_MAX = 1600,
  PAGE_HEIGHT = 1280,
  MAX_PAGES = 60;
export function check(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("预览已取消", "AbortError");
}

export function wait<T>(task: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  check(signal);
  return new Promise((resolve, reject) => {
    const finish = (run: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      run();
    };
    const abort = () =>
      finish(() => reject(signal?.reason ?? new DOMException("预览已取消", "AbortError")));
    const timer = setTimeout(() => finish(() => reject(new Error("HTML 预览超时"))), ms);
    signal?.addEventListener("abort", abort, { once: true });
    task.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

/** 保留 head/style/body 与展示控件；脚本清洗 + sandbox 禁脚本 + 子文档 CSP 禁外链。 */
export async function htmlDocument(text: string): Promise<string> {
  const { default: DOMPurify } = await import("dompurify");
  const clean = DOMPurify.sanitize(text, {
    WHOLE_DOCUMENT: true,
    ADD_TAGS: ["style"],
    FORBID_TAGS: [
      "script",
      "iframe",
      "frame",
      "frameset",
      "object",
      "embed",
      "base",
      "link",
      "meta",
      "template",
      "noscript",
      "foreignObject",
      "animate",
      "animateMotion",
      "animateTransform",
      "set",
      "audio",
      "video",
      "source",
      "track",
    ],
    FORBID_ATTR: [
      "srcdoc",
      "srcset",
      "ping",
      "action",
      "formaction",
      "autofocus",
      "autoplay",
      "is",
    ],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of Array.from(doc.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      if (
        ["src", "href", "xlink:href", "poster", "background"].includes(attr.name.toLowerCase()) &&
        !/^(?:data:image\/|#)/i.test(attr.value)
      )
        el.removeAttribute(attr.name);
    }
  }
  const policy = doc.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = CHILD_CSP;
  doc.head.prepend(policy);
  const still = doc.createElement("style");
  still.textContent =
    "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
  doc.head.append(still);
  return "<!doctype html>" + doc.documentElement.outerHTML;
}

export function dimensions(doc: Document) {
  const root = doc.documentElement,
    body = doc.body;
  const height = Math.min(
    MAX_PAGES * PAGE_HEIGHT,
    Math.max(
      MIN_HEIGHT,
      root.scrollHeight,
      body.scrollHeight,
      Math.ceil(body.getBoundingClientRect().bottom),
    ),
  );
  const pageHeight = height <= SINGLE_MAX ? height : PAGE_HEIGHT;
  return { height, pageHeight, pageCount: Math.ceil(height / pageHeight) };
}
