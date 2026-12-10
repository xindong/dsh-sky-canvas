/** Exercise the real shell command consumer without sending a model message.
 * Delivery is injected into this owned tab's poll response, so it only exercises the polling fallback
 * (the page polls while its event stream is down; with a live stream commands arrive as `command` events); backend queue/Tool execution is covered separately.
 */
export async function verifyToolBridge() {
  const checks = [];
  const assert = (value, message) => {
    if (!value) throw new Error(message);
  };
  const nativeFetch = window.fetch;
  const request = async (path, init) => {
    const response = await nativeFetch("/sky-canvas/api" + path, init);
    assert(response.ok, "API " + path + " " + response.status);
    return response.json();
  };
  const before = (await request("/canvases")).items;
  const selected = document.querySelector("[data-sky-board]")?.dataset.canvasId ?? before[0]?.id;
  const wasOpen = Boolean(document.querySelector("[data-sky-workbench]"));
  const created = [];
  let active;
  let acknowledged;
  const wait = async (probe, message) => {
    const until = performance.now() + 12_000;
    while (performance.now() < until) {
      if (await probe()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(message);
  };
  try {
    for (let i = 0; i < 2; i++) {
      const result = await request("/canvases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "工具页面验收" }),
      });
      created.push(result.item.id);
    }
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const response = await nativeFetch(input, init);
      if (url.endsWith("/workbench/poll") && active) {
        const payload = await response.json();
        const command = active;
        active = undefined;
        return Response.json({ ...payload, commands: [...payload.commands, command] });
      }
      if (url.endsWith("/workbench/ack")) {
        const payload = JSON.parse(init.body);
        acknowledged = payload;
      }
      return response;
    };
    const reveal = async (canvasId) => {
      const id = crypto.randomUUID();
      acknowledged = undefined;
      active = { id, canvasId };
      await wait(() => acknowledged?.id === id, "Page did not acknowledge open command");
      assert(!acknowledged.error, "Page open error: " + acknowledged.error);
      assert(
        document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId ===
          canvasId,
        "Wrong visible canvas",
      );
    };
    const exit = [...document.querySelectorAll("button")].find((b) =>
      b.textContent.includes("退出「无界画布」"),
    );
    exit?.click();
    await reveal(created[0]);
    checks.push("shell command opens the workspace from normal chat");
    await reveal(created[1]);
    checks.push("newly created canvas becomes ready before acknowledgement");
    if (selected) await reveal(selected);
    checks.push("switching canvas by command preserves native conversation UI");
    assert(document.querySelector("[data-sky-conversation]"), "Missing native conversation");
  } finally {
    window.fetch = nativeFetch;
    for (const id of created)
      await request("/canvases/" + encodeURIComponent(id), { method: "DELETE" });
    if (!wasOpen)
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent.includes("退出「无界画布」"))
        ?.click();
  }
  return { ok: true, checks };
}
