/** Run on an owned DSH tab. Creates and cleans only its own fixture; never sends chat. */
export async function verifyPreviewFormat(format) {
  const assert = (value, message) => {
    if (!value) throw new Error(message);
  };
  const wait = async (probe, message, ms = 25000) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const value = await probe();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(message);
  };
  const request = async (path, init) => {
    const response = await fetch("/sky-canvas/api" + path, init);
    assert(response.ok, path + ": " + response.status);
    return response.json();
  };
  const button = (label) =>
    [...document.querySelectorAll("button")].find(
      (item) => (item.getAttribute("aria-label") ?? item.textContent.trim()) === label,
    );
  const click = (label) => {
    assert(button(label), "Missing " + label);
    button(label).click();
  };
  const health = await request("/health");
  assert(
    document.querySelector('style[data-plugin="dsh-sky-canvas"]')?.dataset.sourceId ===
      health.build.sourceId,
    "Stale client",
  );
  if (!button("退出「无界画布」")) click("无界画布");
  await wait(
    () => document.querySelector('[data-sky-board][data-phase="ready"]'),
    "workbench ready",
  );
  const original = document.querySelector("[data-sky-board]").dataset.canvasId;
  const before = (await request("/canvases")).items;
  let own, assetId;
  try {
    click("切换画布");
    await wait(() => button("新建画布"), "menu");
    click("新建画布");
    own = await wait(
      async () =>
        (await request("/canvases")).items.find((item) => !before.some((old) => old.id === item.id))
          ?.id,
      "fixture canvas",
    );
    const host = await wait(() => {
      const h = document.querySelector('[data-sky-board][data-phase="ready"]');
      return h?.dataset.canvasId === own && h;
    }, "fixture ready");
    let file, key;
    if (format === "markdown" || format === "text") {
      file = new File(
        [
          Array.from({ length: 150 }, (_, i) =>
            format === "markdown"
              ? "## Section " + i + "\n\nContent for preview page " + i + "\n\n"
              : "Line " + i + " test document\n",
          ).join(""),
        ],
        format === "markdown" ? "fixture.md" : "fixture.txt",
        { type: format === "markdown" ? "text/markdown" : "text/plain" },
      );
      key = "doc-page-r2";
    } else if (format === "html") {
      file = new File(
        [
          "<!doctype html><html><head><style>body{margin:0;background:#def}section{height:1500px;font:40px sans-serif}</style></head><body><section>PAGE ONE</section><section>PAGE TWO</section><script>parent.__skyUnsafe=true</script></body></html>",
        ],
        "fixture.html",
        { type: "text/html" },
      );
      key = "html-page-r1";
    } else if (format === "pdf") {
      const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 5 0 R >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 6 0 R >>",
        "<< /Length 23 >>\nstream\n1 0 0 rg 0 0 300 400 re f\nendstream",
        "<< /Length 23 >>\nstream\n0 0 1 rg 0 0 300 400 re f\nendstream",
      ];
      let pdf = "%PDF-1.4\n",
        offsets = [0];
      for (let i = 0; i < objects.length; i++) {
        offsets.push(pdf.length);
        pdf += i + 1 + " 0 obj\n" + objects[i] + "\nendobj\n";
      }
      const xref = pdf.length;
      pdf +=
        "xref\n0 7\n0000000000 65535 f \n" +
        offsets
          .slice(1)
          .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
          .join("") +
        "trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n" +
        xref +
        "\n%%EOF";
      file = new File([pdf], "fixture.pdf", { type: "application/pdf" });
      key = "pdf-pages-r2";
    } else if (format === "audio") {
      const samples = 44100 * 3,
        bytes = new ArrayBuffer(44 + samples * 2),
        view = new DataView(bytes);
      const text = (at, value) =>
        [...value].forEach((ch, i) => {
          view.setUint8(at + i, ch.charCodeAt(0));
        });
      text(0, "RIFF");
      view.setUint32(4, 36 + samples * 2, true);
      text(8, "WAVEfmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 44100, true);
      view.setUint32(28, 88200, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      text(36, "data");
      view.setUint32(40, samples * 2, true);
      for (let i = 0; i < samples; i++)
        view.setInt16(44 + i * 2, Math.sin((i * 440 * 2 * Math.PI) / 44100) * 16000, true);
      file = new File([bytes], "fixture.wav", { type: "audio/wav" });
      key = "audio-wave-r3";
    } else if (format === "model") {
      file = new File(
        [
          "solid sample\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid sample",
        ],
        "fixture.stl",
        { type: "model/stl" },
      );
      key = "model-thumbnail-r1";
    } else if (format === "video") {
      // Deterministic 3s VP9/WebM fixture, generated with ffmpeg; no MediaRecorder/rAF dependency.
      const bytes = Uint8Array.from(
        atob(
          "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAARbEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggRF7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAxV0GNTGF2ZjYyLjEyLjEwMUSJiECncAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYi2/8cT2h8CCZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAX14QDgkLCBQLqBQJqBAlWwhFW5gQESVMNnQIBzc6BjwIBnyJpFo4dFTkNPREVSRIeNTGF2ZjYyLjEyLjEwMXNz2mPAi2PFiLb/xxPaHwIJZ8ilRaOHRU5DT0RFUkSHmExhdmM2Mi4yOC4xMDEgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDMuMDAwMDAwMDAwAB9DtnVClOeBAKOugQAAgIJJg0IAA/AD9gA4JBwYSgAAMGAAAGc///7/Tv/////Udh////1fHUTAAKOTgQBkAIYAQJKcAFAAAAMgAABUcKOTgQDIAIYAQJKcAE7gAAMgAABUcKOTgQEsAIYAQJKcAFAAAAMgAABUcKOTgQGQAIYAQJKcAE1AAAMgAABUcKOTgQH0AIYAQJKcAFAAAAMgAABUcKOTgQJYAIYAQJKcAE7gAAMgAABUcKOTgQK8AIYAQJKcAFAAAAMgAABUcKOTgQMgAIYAQJKcAEogAAMgAABUcKOTgQOEAIYAQJKcAFAAAAMgAABUcKOTgQPoAIYAwJKcAEogAAMgAABUcKOTgQRMAIYAQJKcAFAAAAMgAABUcKOTgQSwAIYAQJKcAE1AAAMgAABUcKOTgQUUAIYAQJKcAFAAAAMgAABUcKOTgQV4AIYAQJKcAE7gAAMgAABUcKOTgQXcAIYAQJKcAFAAAAMgAABUcKOTgQZAAIYAQJKcAEogAAMgAABUcKOTgQakAIYAQJKcAFAAAAMgAABUcKOTgQcIAIYAQJKcAE7gAAMgAABUcKOTgQdsAIYAQJKcAFAAAAMgAABUcKOTgQfQAIYAwJKcAEogAAMgAABUcKOTgQg0AIYAQJKcAFAAAAMgAABUcKOTgQiYAIYAQJKcAE7gAAMgAABUcKOTgQj8AIYAQJKcAFAAAAMgAABUcKOTgQlgAIYAQJKcAEogAAMgAABUcKOTgQnEAIYAQJKcAFAAAAMgAABUcKOTgQooAIYAQJKcAE7gAAMgAABUcKOTgQqMAIYAQJKcAFAAAAMgAABUcKOTgQrwAIYAQJKcAE1AAAMgAABUcKOTgQtUAIYAQJKcAFAAAAMgAABUcBxTu2uRu4+zgQC3iveBAfGCAavwgQM=",
        ),
        (ch) => ch.charCodeAt(0),
      );
      file = new File([bytes], "fixture.webm", { type: "video/webm" });
      key = "video-poster-r2";
    } else throw new Error("Unknown fixture");
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.querySelector('[data-sky-workbench] input[type="file"]');
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const doc = await wait(async () => {
      const d = (await request("/canvases/" + own + "/document")).document;
      return d.nodes.length === 1 && d;
    }, "import did not persist");
    assetId = doc.nodes[0].assetRefs.primary.assetId;
    const first = await wait(async () => {
      const response = await fetch("/sky-canvas/api/assets/" + assetId + "/preview?key=" + key);
      return response.ok && JSON.parse(response.headers.get("X-Sky-Preview-Meta"));
    }, format + " preview missing");
    assert(first.width > 0 && first.height > 0, "empty preview");
    assert(!window.__skyUnsafe, "HTML script escaped");
    await wait(() => !input.closest('[role="application"]').inert, "import busy");
    host.focus();
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }));
    await wait(() => button("下载"), "selection actions missing");
    if (["markdown", "text", "html", "pdf"].includes(format)) {
      assert(first.pageCount > 1, "not paginated");
      await wait(() => button("下一页") && !button("下一页").disabled, "pagination missing");
      click("下一页");
      await wait(
        async () =>
          (await request("/canvases/" + own + "/document")).document.nodes[0].props.page === 2,
        "page not persisted",
      );
      await wait(
        async () =>
          (await fetch("/sky-canvas/api/assets/" + assetId + "/preview?key=" + key + "&page=2")).ok,
        "second page not rendered",
      );
      click("上一页");
      await wait(
        async () =>
          (await request("/canvases/" + own + "/document")).document.nodes[0].props.page === 1,
        "previous page failed",
      );
    }
    if (["audio", "video"].includes(format)) {
      assert(first.duration > 0, "duration missing");
      assert(button("播放/暂停"), "playback missing");
    }
    return {
      format,
      buildId: health.build.buildId.slice(0, 12),
      meta: first,
      pagination: first.pageCount > 1,
    };
  } finally {
    if (own) {
      if (button("切换画布")) {
        click("切换画布");
        const row = before.find((item) => item.id === original);
        if (row) {
          await wait(() => button(row.name), "original menu");
          click(row.name);
          await wait(
            () =>
              document.querySelector('[data-sky-board][data-phase="ready"]')?.dataset.canvasId ===
              original,
            "restore original",
          );
        }
      }
      const doc = (await request("/canvases/" + own + "/document")).document;
      const assets = [
        ...new Set(
          doc.nodes.flatMap((node) =>
            Object.values(node.assetRefs ?? {}).map((ref) => ref.assetId),
          ),
        ),
      ];
      await request("/canvases/" + own, { method: "DELETE" });
      if (assets.length)
        await request("/assets/delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ assetIds: assets }),
        });
    }
  }
}
