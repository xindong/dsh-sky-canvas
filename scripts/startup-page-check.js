/** Check the running workbench in an isolated browser with a disposable canvas and image. */
export async function verifyStartup() {
  const api = async (path, init) => {
    const response = await fetch(`/sky-canvas/api${path}`, init);
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return response.json();
  };
  const json = (method, value) => ({
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  const waitFor = async (probe, message) => {
    const deadline = performance.now() + 12_000;
    while (performance.now() < deadline) {
      const result = await probe();
      if (result) return result;
      const alert = document.querySelector('[data-sky-workbench] [role="alert"]')?.textContent;
      if (alert) throw new Error(alert);
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
    throw new Error(message);
  };
  const button = (...labels) =>
    [...document.querySelectorAll("button")].find((element) =>
      labels.includes(element.getAttribute("aria-label") ?? element.textContent.trim()),
    );
  const health = await api("/health");
  const style = await waitFor(
    () => document.querySelector('style[data-plugin="dsh-sky-canvas"]'),
    "Canvas frontend did not load",
  );
  if (style.dataset.sourceId !== health.build?.sourceId)
    throw new Error("Canvas frontend and backend builds differ");
  await waitFor(
    () => button("切换画布", "Switch canvas") || button("无界画布", "Sky Canvas"),
    "Canvas entry is missing",
  );
  const { items: existing } = await api("/canvases");
  if (!button("切换画布", "Switch canvas")) button("无界画布", "Sky Canvas")?.click();
  const menu = await waitFor(() => button("切换画布", "Switch canvas"), "Canvas menu did not load");
  const original = existing.length
    ? await waitFor(() => {
        const id = document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId;
        return existing.find((canvas) => canvas.id === id);
      }, "The current canvas did not initialize")
    : (await api("/canvases", json("POST", {}))).item;
  const name = `DSH startup check ${crypto.randomUUID()}`;
  const { item } = await api("/canvases", json("POST", { name }));
  const path = `/canvases/${item.id}`;
  try {
    menu.click();
    const fixture = await waitFor(() => button(name), "Test canvas is missing from the menu");
    fixture.click();
    const board = await waitFor(() => {
      if (document.querySelectorAll("[data-sky-board]").length > 1)
        throw new Error("Canvas switch left the previous board mounted");
      const host = document.querySelector('[data-sky-board][data-phase="ready"]');
      return host?.dataset.canvasId === item.id && host;
    }, "Test canvas did not initialize");
    if (!board.querySelector("canvas")?.width) throw new Error("Canvas renderer did not start");

    await globalThis.dshStartupUpload();
    await waitFor(async () => {
      const { document } = await api(`${path}/document`);
      return (
        document.nodes.some((node) => node.type === "image") &&
        !board.closest('[role="application"]').inert &&
        !!board.closest('[role="application"]').querySelector(".pixiboard-handle")
      );
    }, "Imported image did not appear on the unlocked canvas");
    menu.click();
    (await waitFor(() => button(original.name), "Could not leave the test canvas")).click();
    await waitFor(
      () =>
        document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId ===
        original.id,
      "The real canvas did not reopen",
    );
    return health.build.buildId.slice(0, 12);
  } finally {
    const { document } = await api(`${path}/document`);
    const assetIds = [
      ...new Set(
        document.nodes.flatMap((node) =>
          Object.values(node.assetRefs ?? {}).map((ref) => ref.assetId),
        ),
      ),
    ];
    await api(path, { method: "DELETE" });
    if (assetIds.length) await api("/assets/delete", json("POST", { assetIds }));
  }
}

/** Leave the same verified window on a real canvas after the disposable fixture is gone. */
export async function openReadyCanvas() {
  const deadline = performance.now() + 12_000;
  let clicked = false;
  while (performance.now() < deadline) {
    const board = document.querySelector('[data-sky-board][data-phase="ready"]');
    const surface = board?.closest('[role="application"]');
    const importButton = [...document.querySelectorAll("button")].find((button) =>
      ["导入", "Import"].includes(button.getAttribute("aria-label")),
    );
    if (
      board?.querySelector("canvas")?.width &&
      !surface?.inert &&
      importButton &&
      !importButton.disabled
    )
      return;
    const error = document.querySelector('[data-sky-workbench] [role="alert"]')?.textContent;
    if (error) throw new Error(error);
    if (!clicked) {
      const entry = [...document.querySelectorAll("button")].find((button) =>
        ["无界画布", "Sky Canvas"].includes(
          button.getAttribute("aria-label") ?? button.textContent.trim(),
        ),
      );
      if (entry) {
        clicked = true;
        entry.click();
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  throw new Error("The final canvas was not ready after removing the test fixture");
}
