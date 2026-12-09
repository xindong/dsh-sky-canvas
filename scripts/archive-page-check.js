/** Run in an owned managed-browser DSH tab. No model messages or persistent downloads. */
export async function verifyArchives() {
  const assert = (value, message) => {
    if (!value) throw new Error(message);
  };
  const wait = async (probe, message) => {
    const end = performance.now() + 15_000;
    while (performance.now() < end) {
      const value = await probe();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(message);
  };
  const button = (label) =>
    [...document.querySelectorAll("button")].find(
      (item) => (item.getAttribute("aria-label") ?? item.textContent.trim()) === label,
    );
  const click = (label) => {
    const item = button(label);
    assert(item && !item.disabled, `Button unavailable: ${label}`);
    item.click();
  };
  const api = async (path, init) => {
    const result = await fetch(`/sky-canvas/api${path}`, init);
    assert(result.ok, `${path}: ${result.status}`);
    return result.json();
  };
  if (!button("退出「无界画布」")) click("无界画布");
  const before = (await api("/canvases")).items;
  const owned = new Set(),
    assets = new Set();
  const originalClick = HTMLAnchorElement.prototype.click;
  let download;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download.endsWith(".skycanvas.zip")) {
      download = { name: this.download, blob: fetch(this.href).then((result) => result.blob()) };
      return;
    }
    originalClick.call(this);
  };
  const ready = (id) =>
    document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId === id;
  const menu = async () => {
    if (button("切换画布").getAttribute("aria-expanded") !== "true") click("切换画布");
    await wait(() => button("新建画布"), "Menu did not open");
  };
  try {
    await menu();
    click("新建画布");
    const first = await wait(
      async () =>
        (await api("/canvases")).items.find((item) => !before.some((old) => old.id === item.id)),
      "New test canvas missing",
    );
    owned.add(first.id);
    await wait(() => ready(first.id), "Board not ready");
    const host = document.querySelector("[data-sky-board]");
    host.focus();
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));
    const editor = await wait(
      () => document.querySelector('textarea[aria-label="编辑文字"]'),
      "Note editor missing",
    );
    editor.value = "备份往返验证";
    editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
    editor.dispatchEvent(new FocusEvent("blur"));
    const fixture = document.createElement("canvas");
    fixture.width = fixture.height = 16;
    fixture.getContext("2d").fillRect(0, 0, 16, 16);
    const blob = await new Promise((resolve) => fixture.toBlob(resolve));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "archive-page-check.png", { type: "image/png" }));
    const input = document.querySelector(
      '[data-sky-workbench] [role="application"] input[type="file"]',
    );
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const saved = await wait(async () => {
      const doc = (await api(`/canvases/${first.id}/document`)).document;
      return doc.nodes.length === 2 && doc.nodes.some((node) => node.props.text === "备份往返验证")
        ? doc
        : undefined;
    }, "Image/note save failed");
    for (const item of saved.assets) assets.add(item.id);
    await wait(() => !input.closest('[role="application"]').inert, "Import did not complete");
    await menu();
    click("导出画布");
    await wait(() => download, "Export did not initiate a download");
    const zip = await download.blob;
    assert(zip.size > 100, "Export file is empty");
    await wait(() => !document.querySelector('[aria-busy="true"]'), "Export remained locked");
    const archiveInput = document.querySelector('input[aria-label="导入画布备份"]');
    const importing = new DataTransfer();
    importing.items.add(new File([zip], download.name, { type: "application/zip" }));
    archiveInput.files = importing.files;
    archiveInput.dispatchEvent(new Event("change", { bubbles: true }));
    const copy = await wait(
      async () =>
        (await api("/canvases")).items.find(
          (item) => !before.some((old) => old.id === item.id) && item.id !== first.id,
        ),
      "Imported canvas missing",
    );
    owned.add(copy.id);
    await wait(() => ready(copy.id), "Imported board did not open");
    const restored = (await api(`/canvases/${copy.id}/document`)).document;
    for (const item of restored.assets) assets.add(item.id);
    const takenNames = new Set([...before.map((item) => item.name), first.name]);
    const base = first.name.replace(/\s+\d+$/, "");
    let suffix = 2;
    while (takenNames.has(`${base} ${suffix}`)) suffix++;
    assert(copy.name === `${base} ${suffix}`, "Import did not use the smallest free name suffix");
    assert(
      restored.nodes.length === 2 &&
        restored.nodes.some((node) => node.props.text === "备份往返验证"),
      "Import lost content",
    );
    assert(
      restored.nodes.every((node) => !saved.nodes.some((old) => old.id === node.id)),
      "Imported IDs were not isolated",
    );
    await wait(
      () =>
        [...document.querySelectorAll('[role="status"]')].some((item) =>
          item.textContent.includes(copy.name),
        ),
      "Success toast did not show actual canvas name",
    );
    assert(!document.querySelector('[role="alert"]'), "Page reports a runtime error");
    const catalog = await api("/assets");
    assert(
      catalog.assets
        .filter((item) => assets.has(item.assetId))
        .every((item) => item.uses.length === 1),
      "Library usage did not follow the two canvases",
    );
    return {
      checks: [
        "UI export creates ZIP",
        "UI import restores note/image",
        "actual unique-name toast",
        "isolated IDs and tracked asset usage",
        "restored SDK renders without errors",
      ],
    };
  } finally {
    HTMLAnchorElement.prototype.click = originalClick;
    if (before[0]) {
      await menu();
      click(before[0].name);
      await wait(() => ready(before[0].id), "Original canvas did not reopen");
    }
    for (const id of owned) {
      const doc = (await api(`/canvases/${id}/document`)).document;
      for (const item of doc.assets) assets.add(item.id);
      await api(`/canvases/${id}`, { method: "DELETE" });
    }
    if (assets.size)
      await api("/assets/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetIds: [...assets] }),
      });
    document.querySelector('button[aria-label="关闭提示"]')?.click();
  }
}
