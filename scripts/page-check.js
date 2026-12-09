/** Run this single function through the managed browser on an owned DSH tab; never sends chat. */
export async function verifyWorkbench() {
  const checks = [];
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const waitFor = async (probe, message, timeout = 10_000) => {
    document.documentElement.dataset.skyCheck = message;
    const until = performance.now() + timeout;
    while (performance.now() < until) {
      const value = await probe();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(message);
  };
  const button = (label) =>
    [...document.querySelectorAll("button")].find(
      (element) => (element.getAttribute("aria-label") ?? element.textContent.trim()) === label,
    );
  const click = (label) => {
    const element = button(label);
    assert(element, `Missing button: ${label}`);
    element.click();
  };
  const request = async (path, init) => {
    const response = await fetch(`/sky-canvas/api${path}`, init);
    assert(response.ok, `API failed: ${path} ${response.status}`);
    return response.json();
  };
  const health = await request("/health");
  assert(health.build?.sourceId, "Running host has no build receipt");
  const style = document.querySelector('style[data-plugin="dsh-sky-canvas"]');
  assert(
    style?.dataset.sourceId === health.build.sourceId,
    "Frontend/backend source fingerprints differ",
  );
  checks.push("frontend/backend build match");
  if (!button("退出「无界画布」")) click("无界画布");
  await waitFor(() => document.querySelector("[data-sky-workbench]"), "Workbench did not open");
  const before = (await request("/canvases")).items;
  let testId;
  try {
    click("切换画布");
    await waitFor(() => button("新建画布"), "Canvas menu did not open");
    click("新建画布");
    testId = await waitFor(
      async () =>
        (await request("/canvases")).items.find((item) => !before.some((old) => old.id === item.id))
          ?.id,
      "New canvas did not persist",
    );
    const host = await waitFor(() => {
      const host = document.querySelector('[data-sky-board][data-phase="ready"]');
      return host?.dataset.canvasId === testId ? host : undefined;
    }, "SDK did not become ready");
    const canvas = host.querySelector("canvas");
    assert(canvas && canvas.width > 0 && canvas.height > 0, "Renderer has no drawing surface");
    checks.push("SDK startup and rendering surface");
    host.focus();
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));
    const editor = await waitFor(
      () => document.querySelector('textarea[aria-label="编辑文字"]'),
      "N did not open a sticky note editor",
    );
    const text = "联调回归：便签编辑与保存";
    await waitFor(() => document.activeElement === editor, "Text editor did not receive focus");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(editor, text);
    editor.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }),
    );
    editor.blur();
    // Managed-browser DOM actions do not always dispatch the native focus transition.
    editor.dispatchEvent(new FocusEvent("blur"));
    host.focus();
    const saved = await waitFor(async () => {
      const value = (await request(`/canvases/${testId}/document`)).document;
      return value.nodes.some((node) => node.props?.text === text) ? value : undefined;
    }, "Edited sticky note was not saved");
    assert(saved.nodes.length === 1, "Duplicate note created");
    checks.push("note creation, editing, persistence");
    // Exercise the real file input using a tiny generated fixture, never user files.
    const fixture = document.createElement("canvas");
    fixture.width = fixture.height = 16;
    fixture.getContext("2d").fillRect(0, 0, 16, 16);
    const blob = await new Promise((resolve) => fixture.toBlob(resolve, "image/png"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "page-check.png", { type: "image/png" }));
    const input = document.querySelector('[data-sky-workbench] input[type="file"]');
    assert(input, "Image import input is missing");
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const imported = await waitFor(async () => {
      const value = (await request(`/canvases/${testId}/document`)).document;
      return value.nodes.some((node) => node.type === "image") ? value : undefined;
    }, "Image import did not persist");
    assert(
      imported.nodes.some((node) => node.props?.text === text),
      "Import lost the note",
    );
    await waitFor(
      () => !input.closest('[role="application"]').inert,
      "Image import did not release the editor",
    );
    checks.push("image file input, persistence, existing content retained");
    const rows = [...document.querySelectorAll('[data-row-key^="session:"]')]
      .filter((row) => row.getBoundingClientRect().width > 0)
      .slice(0, 2);
    assert(rows.length >= 2, "Need two existing sessions for navigation regression");
    for (const row of rows) {
      row.click();
      await waitFor(
        () => document.querySelector('[data-sky-board][data-phase="ready"]') === host,
        "Session switch replaced the board",
      );
      await waitFor(
        () =>
          [...document.querySelectorAll("style")].some(
            (item) =>
              item.textContent.includes(CSS.escape(row.dataset.rowKey)) &&
              item.textContent.includes("background-color"),
          ),
        "Selected session highlight did not follow navigation",
      );
    }
    checks.push("session switching preserves canvas and selection paint");
    click("插件");
    await waitFor(
      () =>
        !document.querySelector("[data-sky-workbench]") ||
        document.querySelector("[data-sky-workbench]").getBoundingClientRect().width === 0,
      "Plugin navigation did not change the view",
    );
    rows[0].click();
    await waitFor(
      () =>
        document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId === testId,
      "Returning from plugins lost the current canvas",
    );
    assert(button("退出「无界画布」"), "Plugin navigation cancelled workbench mode");
    checks.push("plugin navigation preserves workbench mode");
    click("退出「无界画布」");
    await waitFor(() => button("无界画布"), "Exit did not restore the entry label");
    click("无界画布");
    await waitFor(
      () => document.querySelector('[data-sky-board][data-phase="ready"]'),
      "Reopening the board failed",
    );
    assert(
      (await request(`/canvases/${testId}/document`)).document.nodes.some(
        (node) => node.props?.text === text,
      ),
      "Reopen lost saved content",
    );
    checks.push("exit/reopen preserves saved content");
    assert(
      ![...document.querySelectorAll('[role="alert"]')].some((item) => item.textContent.trim()),
      "Workbench contains runtime errors",
    );
    return { buildId: health.build.buildId.slice(0, 12), checks };
  } finally {
    // Only delete the board created by this test. Restore the original board through the UI first.
    if (testId && before[0]) {
      click("切换画布");
      await waitFor(() => button(before[0].name), "Canvas menu did not reopen");
      click(before[0].name);
      await waitFor(
        () =>
          document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId ===
          before[0].id,
        "Original board did not reopen",
      );
      const ownDocument = (await request(`/canvases/${testId}/document`)).document;
      const ownAssets = [
        ...new Set(
          ownDocument.nodes.flatMap((node) =>
            Object.values(node.assetRefs ?? {}).map((ref) => ref.assetId),
          ),
        ),
      ];
      await request(`/canvases/${testId}`, { method: "DELETE" });
      if (ownAssets.length)
        await request("/assets/delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ assetIds: ownAssets }),
        });
    }
  }
}
