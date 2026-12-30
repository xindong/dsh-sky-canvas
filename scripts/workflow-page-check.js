/** Verify node runs in the authenticated DSH page with a loopback-only fixture provider. */
export async function verifyNodeWorkflow({ mockOrigin, mockCompiler }) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(mockOrigin)) throw new Error("Loopback mock required");
  const name = `Single-step fixture ${crypto.randomUUID().slice(0, 8)}`;
  const providerId = crypto.randomUUID();
  const model = "gpt-image-2.6-flare";
  const checks = [];
  const assert = (value, label) => {
    if (!value) throw new Error(label);
  };
  const safeCompiler = (plan) =>
    !plan.model ||
    (plan.model.provider === mockCompiler?.provider &&
      mockCompiler.models.includes(plan.model.model));
  async function waitFor(probe, label) {
    const end = performance.now() + 10000;
    while (performance.now() < end) {
      const value = await probe();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(label);
  }
  const request = async (path, json, method = json === undefined ? "GET" : "POST") => {
    const response = await originalFetch(`/sky-canvas/api${path}`, {
      method,
      ...(json === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(json),
          }),
    });
    assert(response.ok, `${path} returned ${response.status}`);
    return response.json();
  };
  const button = (pattern) =>
    [...document.querySelectorAll("button")].find((el) =>
      pattern.test((el.getAttribute("aria-label") ?? el.textContent).trim()),
    );
  async function click(pattern) {
    const item = await waitFor(() => button(pattern), `Missing button ${pattern}`);
    item.click();
    return item;
  }
  const board = () => document.querySelector('[data-sky-board][data-phase="ready"]');
  const originalFetch = window.fetch;
  const before = board()?.dataset.canvasId;
  const original = (await request("/canvases")).items.find((item) => item.id === before);
  const calls = async () => (await (await originalFetch(`${mockOrigin}/calls`)).json()).calls;
  const initialCalls = await calls();
  const previews = [];
  const previewErrors = [];
  let confirms = 0;
  const accepted = new Set();
  const createdTemplates = [];
  let fixture;
  let provider = false;
  window.fetch = async (input, options) => {
    const path = typeof input === "string" ? input : "";
    if (path.endsWith("/workflows/confirm")) {
      const ticketId = JSON.parse(options?.body ?? "{}").id;
      const matched = previews.find((p) => p.id === ticketId);
      assert(
        matched &&
          safeCompiler(matched) &&
          matched.steps
            .filter((s) => s.state === "pending")
            .every((s) => s.type === "llm" || s.generation?.providerId === providerId),
        "Refusing to confirm non-fixture provider in workflow page check",
      );
      confirms++;
    }
    const response = await originalFetch(input, options);
    if (path.endsWith("/workflows/preview")) {
      const value = await response.clone().json();
      if (response.ok) previews.push(value);
      else previewErrors.push(value.error ?? response.status);
    }
    if (path.endsWith("/workflows/confirm") && response.ok)
      accepted.add((await response.clone().json()).id);
    return response;
  };
  try {
    await request("/generation/providers", {
      op: "save",
      key: "local-fixture-key",
      config: {
        id: providerId,
        name,
        protocol: "OpenAI",
        base: mockOrigin,
        auth: "bearer",
        models: [model],
      },
    });
    provider = true;
    fixture = (await request("/canvases", { name })).item.id;
    const path = `/canvases/${fixture}/document`;
    const read = async () => (await request(path)).document;
    const write = (document) => request(path, { document, baseRevision: document.revision }, "PUT");
    const solid = (id, type, x, y, props, parentId) => ({
      id,
      type,
      name: id,
      typeVersion: 1,
      x,
      y,
      width: 132,
      height: 104,
      rotation: 0,
      zIndex: type === "frame" ? 0 : 1,
      props,
      parentId,
    });
    const draft = (intent) => ({
      status: "idle",
      draft: { intent, target: `${providerId}/${model}` },
    });
    const initial = await read();
    initial.viewport = { scale: 1, offset: { x: 20, y: 65 } };
    initial.nodes = [
      { ...solid("frame", "frame", 46, 12, {}), width: 338, height: 336 },
      solid("upstream", "processing", 70, 100, draft("fixture upstream"), "frame"),
      solid("target", "processing", 228, 100, draft("fixture target"), "frame"),
      solid("other", "processing", 70, 220, draft("fixture unrelated"), "frame"),
      solid("root", "processing", 70, 360, draft("fixture root multi-2")),
      solid("fresh", "processing", 228, 360, {
        status: "idle",
        draft: { intent: "fixture default only" },
      }),
      solid("freshNext", "processing", 370, 360, {
        status: "idle",
        draft: { intent: "fixture default next" },
      }),
    ];
    initial.metadata = {
      connections: [
        { id: "link", source: "upstream", target: "target", kind: "data" },
        { id: "freeLink", source: "fresh", target: "freshNext", kind: "data" },
      ],
    };
    await write(initial);
    const open = async (title, id) => {
      await click(/^(切换画布|Switch canvas)$/);
      await click(new RegExp(`^${title}$`));
      await waitFor(() => board()?.dataset.canvasId === id, "Canvas did not open");
    };
    await open(name, fixture);

    const fitViewport = (nodes) => {
      const host = board();
      const rect = host.getBoundingClientRect();
      const panel = host
        .closest("section[data-sky-workbench]")
        ?.querySelector("[data-sky-chat]:not([inert])");
      const width = panel?.getClientRects().length
        ? Math.max(1, panel.getBoundingClientRect().left - rect.left)
        : host.clientWidth;
      const height = host.clientHeight;
      const minX = Math.min(...nodes.map((n) => n.x));
      const minY = Math.min(...nodes.map((n) => n.y));
      const maxX = Math.max(...nodes.map((n) => n.x + n.width));
      const maxY = Math.max(...nodes.map((n) => n.y + n.height));
      const padding = Math.min(72, width / 4, height / 4);
      const scale = Math.min(
        1,
        (width - padding * 2) / Math.max(1, maxX - minX),
        (height - padding * 2) / Math.max(1, maxY - minY),
      );
      return {
        scale,
        offset: {
          x: (width - (minX + maxX) * scale) / 2,
          y: (height - (minY + maxY) * scale) / 2,
        },
      };
    };
    let liveView = fitViewport(initial.nodes);
    const toClient = (x, y, view = liveView) => {
      const rect = board().getBoundingClientRect();
      return {
        clientX: rect.left + view.offset.x + x * view.scale,
        clientY: rect.top + view.offset.y + y * view.scale,
      };
    };
    const pickMenuItem = async (pattern, label) => {
      const item = await waitFor(
        () =>
          [...document.querySelectorAll('[role="menuitem"]')].find((el) =>
            pattern.test(el.textContent),
          ),
        label,
      );
      item.click();
    };
    const openContext = (x, y, view = liveView) => {
      board().dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, ...toClient(x, y, view) }),
      );
    };
    const menu = async (x, y, mode = "only") => {
      openContext(x, y);
      const pattern =
        mode === "downstream"
          ? /从此节点向下游执行|Run Downstream From Here/
          : /仅运行此节点|Run This Step/;
      const run = await waitFor(
        () =>
          [...document.querySelectorAll('[role="menuitem"]')].find(
            (el) => pattern.test(el.textContent) && !el.disabled,
          ),
        "Workflow step context action missing or disabled",
      );
      if (mode === "editor") {
        document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        const editor = await waitFor(() => {
          const item = button(/^(开始生成|Generate)$/);
          return item && !item.disabled && item.getBoundingClientRect().width ? item : undefined;
        }, "Free-canvas generation editor missing or disabled");
        editor.click();
      } else run.click();
    };
    const section = () =>
      document.querySelector('[aria-label="单节点执行"], [aria-label="Step run"]');
    const count = (list, status) => list.filter((s) => s.state === status).length;
    const settled = async (id) =>
      waitFor(async () => {
        if (!accepted.has(id)) return;
        const run = await request(`/workflows/${id}`);
        if (run.status === "running") return;
        assert(run.status === "succeeded", JSON.stringify(run.steps.map((s) => [s.id, s.state])));
        return run;
      }, "Run did not settle");
    await menu(275, 140);
    await waitFor(
      () => previews.length === 1 && accepted.has(previews[0].id),
      "1-click single-node run did not auto-confirm",
    );
    assert(
      !button(/^(确认执行|Confirm and run)$/),
      "Single-node run should not require manual confirm click",
    );
    const first = previews[0];
    assert(first.nodeId === "target" && first.frameId === "frame", "Wrong target preview");
    assert(
      safeCompiler(first) && first.steps.every((s) => s.generation?.providerId === providerId),
      "Fixture requires a loopback DSH model and its own image provider",
    );
    assert(
      first.steps.map((s) => s.id).join() === "upstream,target" &&
        count(first.steps, "pending") === 2,
      "First preview must include the missing upstream only",
    );
    const completed = await settled(first.id);
    await waitFor(
      () =>
        !document.querySelector("[data-run-progress]") &&
        /· (已完成|succeeded)/.test(section()?.textContent ?? ""),
      "Run state was not shown",
    );
    assert(confirms === 1 && (await calls()) === initialCalls + 2, "Duplicate submission");
    const updated = await read();
    assert(
      updated.nodes.find((n) => n.id === "other")?.props.status === "idle",
      "Unrelated node ran",
    );
    const upstream = updated.nodes.find((n) => n.id === "upstream");
    upstream.props.draft.intent = "edited after result";
    await write(updated);
    await menu(275, 140);
    await waitFor(
      () => previews.length === 2 && accepted.has(previews[1].id),
      "Second 1-click single-node run did not auto-confirm",
    );
    const next = previews[1];
    assert(
      safeCompiler(next) &&
        count(next.steps, "pending") === 1 &&
        next.steps[0].state === "cached" &&
        next.steps[0].asset === completed.steps[0].asset &&
        next.steps[1].generation?.providerId === providerId,
      "Second preview must reuse the original upstream asset",
    );
    await settled(next.id);
    assert((await calls()) === initialCalls + 3, "Upstream was submitted again");
    checks.push(
      "frame node 1-click execution, exact once, existing result reuse, unrelated node skipped",
    );

    await menu(110, 140, "downstream");
    await waitFor(
      () => previews.length === 3 && button(/^(确认执行|Confirm and run)$/),
      "Downstream preview missing",
    );
    assert((await calls()) === initialCalls + 3, "Downstream preview reached mock provider");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(
      () => !button(/^(确认执行|Confirm and run)$/),
      "Escape did not close downstream preview",
    );
    assert(
      confirms === 2 && (await calls()) === initialCalls + 3,
      "Escape unexpectedly confirmed downstream preview",
    );

    await menu(110, 140, "downstream");
    await waitFor(
      () => previews.length === 4 && button(/^(确认执行|Confirm and run)$/),
      "Re-opened downstream preview missing",
    );
    const downstream = previews[3];
    assert(
      downstream.nodeId === "upstream" &&
        downstream.mode === "downstream" &&
        downstream.steps.map((s) => s.id).join() === "upstream,target" &&
        count(downstream.steps, "pending") === 2,
      "Downstream preview must schedule anchor and reachable target",
    );
    const confirm = await click(/^(确认执行|Confirm and run)$/);
    confirm.click();
    await waitFor(
      () => document.querySelector("[data-run-progress]") && button(/^(取消执行|Cancel)$/),
      "Active run progress bar or Cancel button missing during execution",
    );
    openContext(275, 140);
    await waitFor(() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) =>
        /仅运行此节点|Run This Step/.test(el.textContent),
      );
      return item?.disabled === true;
    }, "Running step context action was not disabled while frame busy");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(
      () => !document.querySelector('[role="menu"]'),
      "Escape did not close context menu",
    );
    await settled(downstream.id);
    assert(
      confirms === 3 && (await calls()) === initialCalls + 5,
      "Downstream steps did not execute once",
    );
    assert(
      (await read()).nodes.find((n) => n.id === "other")?.props.status === "idle",
      "Unrelated node ran during downstream execution",
    );

    const frameHead = toClient(90, 32);
    board().dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        button: 0,
        buttons: 1,
        pointerId: 1,
        ...frameHead,
      }),
    );
    board().dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        button: 0,
        buttons: 0,
        pointerId: 1,
        ...frameHead,
      }),
    );
    await click(/^(预览执行|Preview)$/);
    await waitFor(
      () => previews.length === 5 && button(/^(确认执行|Confirm and run)$/),
      "Whole-frame preview missing",
    );
    assert(
      previews[4].frameId === "frame" && !previews[4].nodeId,
      "Whole-frame preview scope mismatch",
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(
      () => !button(/^(确认执行|Confirm and run)$/) && button(/^(预览执行|Preview)$/),
      "Escape did not close whole-frame preview while keeping frame selected",
    );
    checks.push(
      "downstream and whole-frame previews, Escape dismiss, live progress/stop, and busy disable feedback",
    );

    await menu(110, 398, "editor");
    await waitFor(
      () => previews.length === 6 && accepted.has(previews[5].id),
      "Root 1-click run did not auto-confirm",
    );
    const root = previews[5];
    assert(
      root.nodeId === "root" &&
        !root.frameId &&
        safeCompiler(root) &&
        root.steps.length === 1 &&
        root.steps[0].generation?.providerId === providerId,
      "Invalid free-canvas scope",
    );
    await settled(root.id);
    const history = await request(`/workflows/history/${fixture}`);
    assert(
      history.find((r) => r.id === root.id)?.status === "succeeded" &&
        (await calls()) === initialCalls + 6,
      "Root run missing from history or was submitted twice",
    );
    await waitFor(
      () =>
        document.querySelector('.media-label[data-node-id="root"]')?.textContent?.includes("IMG") &&
        document.querySelector("[data-selection-actions] [data-edit-generation]") &&
        document.querySelector("[data-cover-pager]")?.textContent?.includes("1 / 2") &&
        button(/^(下载|Download)$/),
      "Completed multi-output processing node did not render media label, cover pager, or actions",
    );
    const rootDocBefore = await read();
    const rootBefore = rootDocBefore.nodes.find((n) => n.id === "root");
    const out0 = rootBefore?.assetRefs?.["output:0"]?.assetId;
    const out1 = rootBefore?.assetRefs?.["output:1"]?.assetId;
    assert(
      out0 && out1 && out0 !== out1 && rootBefore.assetRefs?.primary?.assetId === out0,
      "Multi-output generation node did not persist distinct output:0 and output:1 refs",
    );
    await click(/^(下一张结果|Next result)$/);
    await waitFor(
      () => document.querySelector("[data-cover-pager]")?.textContent?.includes("2 / 2"),
      "Cover pager did not advance to 2 / 2",
    );
    await waitFor(async () => {
      const rootAfter = (await read()).nodes.find((n) => n.id === "root");
      return rootAfter?.assetRefs?.primary?.assetId === out1 && rootAfter?.props?.coverIndex === 1;
    }, "Cover pager did not persist updated primary asset and coverIndex");
    assert(
      !document.querySelector("[data-generation-editor]"),
      "Completed processing node should stay in media view until Edit is clicked",
    );
    document.querySelector("[data-selection-actions] [data-edit-generation]").click();
    await waitFor(
      () =>
        document.querySelector("[data-generation-editor] textarea")?.value ===
        "fixture root multi-2",
      "Clicking Edit on completed processing node did not reopen generation editor",
    );
    document.querySelector("[data-selection-actions] [data-edit-generation]").click();
    checks.push(
      "free-canvas 1-click editor, multi-output < 1 / N > cover paging, re-edit toggle, and run history",
    );

    await menu(294, 398, "only");
    await waitFor(
      () => previews.length === 7 && accepted.has(previews[6].id),
      "Default-model 1-click single-node run did not auto-confirm",
    );
    assert(
      previews[6].nodeId === "fresh" &&
        previews[6].steps.length === 1 &&
        previews[6].steps[0].generation?.providerId === providerId,
      "Default-model single-node menu run did not populate draft.target",
    );
    await settled(previews[6].id);
    assert((await calls()) === initialCalls + 7, "Default-model single-node run did not settle");

    await menu(294, 398, "downstream");
    await waitFor(
      () => previews.length === 8 && button(/^(确认执行|Confirm and run)$/),
      "Default-model downstream preview missing",
    );
    const freshDown = previews[7];
    assert(
      freshDown.nodeId === "fresh" &&
        freshDown.mode === "downstream" &&
        freshDown.steps.map((s) => s.id).join() === "fresh,freshNext" &&
        freshDown.steps.every((s) => s.generation?.providerId === providerId),
      "Default-model downstream menu run did not populate draft.target on chain",
    );
    await click(/^(确认执行|Confirm and run)$/);
    await settled(freshDown.id);
    assert((await calls()) === initialCalls + 9, "Default-model downstream chain did not run once");
    checks.push("default-model context menu runs work for both 1-click single-node and downstream");

    board().dispatchEvent(new MouseEvent("dblclick", { bubbles: true, ...toClient(310, 270) }));
    const quickItems = await waitFor(() => {
      const labels = [...document.querySelectorAll('[role="menuitem"]')].map((el) =>
        el.textContent.trim(),
      );
      return labels.some((t) => /生成|Generate/.test(t)) &&
        labels.some((t) => /LLM 推理节点|LLM Reasoning Node/.test(t)) &&
        labels.some((t) => /添加素材|Add image/.test(t))
        ? labels
        : undefined;
    }, "In-frame double-click quick menu missing");
    assert(quickItems.length >= 4, "In-frame quick menu incomplete");
    await pickMenuItem(/LLM 推理节点|LLM Reasoning Node/, "Quick menu LLM action missing");
    const withLlm = await waitFor(async () => {
      const doc = await read();
      const added = doc.nodes.find((n) => n.type === "llm" && n.parentId === "frame");
      return added ? doc : undefined;
    }, "Quick menu LLM step was not created inside frame");

    openContext(110, 140);
    await pickMenuItem(/复制到创作流外|Copy Outside Flow/, "Copy outside flow action missing");
    const expectedOutX = Math.round(
      withLlm.nodes.find((n) => n.id === "frame").x +
        withLlm.nodes.find((n) => n.id === "frame").width +
        64,
    );
    await waitFor(async () => {
      const doc = await read();
      return doc.nodes.find(
        (n) =>
          !n.parentId &&
          n.type === "processing" &&
          !["root", "fresh", "freshNext"].includes(n.id) &&
          n.x === expectedOutX &&
          n.assetRefs?.primary?.assetId &&
          n.props?.status === "idle" &&
          !n.props?.generationId,
      );
    }, "Copy outside flow did not place clean media copy to the right of frame");

    const beforeTidy = await read();
    const beforeFrame = beforeTidy.nodes.find((n) => n.id === "frame");
    openContext(beforeFrame.x + 40, beforeFrame.y + 20);
    await pickMenuItem(/^(整理|Tidy)/, "Frame tidy menu action missing");
    const afterTidy = await waitFor(async () => {
      const doc = await read();
      const llm = doc.nodes.find((n) => n.type === "llm" && n.parentId === "frame");
      const other = doc.nodes.find((n) => n.id === "other");
      if (!llm || !other) return;
      const separated =
        llm.x + llm.width <= other.x ||
        other.x + other.width <= llm.x ||
        llm.y + llm.height <= other.y ||
        other.y + other.height <= llm.y;
      return doc.revision > beforeTidy.revision && separated ? doc : undefined;
    }, "Frame tidy did not separate intra-frame nodes");
    assert(
      afterTidy.nodes.find((n) => n.id === "root")?.y === 360,
      "Frame tidy unexpectedly moved root canvas nodes",
    );

    const savedTpl = await request("/workflows/templates", {
      canvasId: fixture,
      frameId: "frame",
      name: `${name} Tpl`,
      description: "Browser verified template",
    });
    createdTemplates.push(savedTpl.id);
    assert(
      savedTpl.slotCount === 0 && savedTpl.stepCount === 4,
      "Saved template topology counts mismatch",
    );
    const exportedTpl = await request(`/workflows/templates/${savedTpl.id}`);
    const importedName = `${name} Imported`;
    const importedTpl = await request("/workflows/templates/import", {
      record: { ...exportedTpl, name: importedName },
    });
    createdTemplates.push(importedTpl.id);
    await click(/^(创作流|Workflows)$/);
    await waitFor(
      () => document.querySelector(`[data-template-card="${importedTpl.id}"]`),
      "Imported template card did not render in Library",
    );
    const card = document.querySelector(`[data-template-card="${importedTpl.id}"]`);
    assert(
      /4 个步骤|4 steps/.test(card?.textContent ?? ""),
      "Template card missing topology metadata",
    );
    const expandBtn = [...card.querySelectorAll("button")].find((b) =>
      /^(展开|Insert)$/.test(b.textContent.trim()),
    );
    assert(expandBtn, "Template expand button missing");
    expandBtn.click();
    await waitFor(async () => {
      const doc = await read();
      return doc.nodes.filter((n) => n.type === "frame").length === 2;
    }, "Template expand did not create a second frame on canvas");
    const listAfterExpand = await request(
      `/workflows/templates?query=${encodeURIComponent(importedName)}`,
    );
    assert(
      listAfterExpand.find((t) => t.id === importedTpl.id)?.uses === 1,
      "Template uses counter did not increment after UI expand",
    );
    checks.push("template save, topology metadata, .skyflow.json export/import, and UI expand");

    const postExpand = await read();
    liveView = postExpand.viewport ?? fitViewport(postExpand.nodes);
    const tidiedFrame = postExpand.nodes.find((n) => n.id === "frame");
    openContext(tidiedFrame.x + 40, tidiedFrame.y + 20);
    await pickMenuItem(/解组|Ungroup/, "Frame ungroup menu action missing");
    await waitFor(async () => {
      const doc = await read();
      const ungrouped = ["upstream", "target", "other"].every(
        (id) => doc.nodes.find((n) => n.id === id) && !doc.nodes.find((n) => n.id === id)?.parentId,
      );
      const linked = (doc.metadata?.connections ?? []).some(
        (c) => c.source === "upstream" && c.target === "target",
      );
      return !doc.nodes.some((n) => n.id === "frame") && ungrouped && linked ? doc : undefined;
    }, "Frame ungroup did not detach children while preserving links");
    checks.push("in-frame quick create, copy outside flow, intra-frame tidy, and ungroup");
    return { checks, mockCalls: (await calls()) - initialCalls, confirms };
  } catch (error) {
    const alerts = [...document.querySelectorAll("[data-sky-workbench] [role=alert]")].map(
      (item) => item.textContent,
    );
    throw new Error(
      `${error.message} (${JSON.stringify({ previews: previews.map((p) => p.nodeId), previewErrors, alerts })})`,
    );
  } finally {
    window.fetch = originalFetch;
    if (fixture) {
      if (original) {
        await click(/^(切换画布|Switch canvas)$/);
        await click(new RegExp(`^${RegExp.escape(original.name)}$`));
        await waitFor(
          () => board()?.dataset.canvasId === original.id,
          "Original board did not reopen",
        );
      }
      const { document: doc } = await request(`/canvases/${fixture}/document`);
      const assets = [
        ...new Set(
          doc.nodes.flatMap((n) => Object.values(n.assetRefs ?? {}).map((r) => r.assetId)),
        ),
      ];
      await request(`/canvases/${fixture}`, undefined, "DELETE");
      if (assets.length) await request("/assets/delete", { assetIds: assets });
    }
    for (const id of createdTemplates)
      await request("/workflows/templates/remove", { id }).catch(() => undefined);
    if (provider) await request(`/generation/remove/${providerId}`, {});
  }
}
