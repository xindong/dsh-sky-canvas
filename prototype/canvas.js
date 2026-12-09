import { record } from "./commands.js";
import { $, canvas, closeMenu, render, renderCamera, renderNodes } from "./render.js";
import { save, state } from "./state.js";

let gesture = null,
  space = false,
  lastTap = { id: null, time: 0 };
export function zoomBy(factor, point) {
  const view = $("viewport").getBoundingClientRect(),
    camera = canvas().camera;
  const p = point || { x: view.width / 2, y: view.height / 2 };
  const zoom = Math.max(0.25, Math.min(2, camera.zoom * factor));
  camera.x = p.x - ((p.x - camera.x) * zoom) / camera.zoom;
  camera.y = p.y - ((p.y - camera.y) * zoom) / camera.zoom;
  camera.zoom = zoom;
  renderCamera();
  save();
}
export function fitCanvas() {
  const nodes = canvas().nodes;
  if (!nodes.length) return;
  const view = $("viewport").getBoundingClientRect();
  const minX = Math.min(...nodes.map((n) => n.x)),
    minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width)),
    maxY = Math.max(...nodes.map((n) => n.y + n.height));
  const left = state.showSessions && view.width > 700 ? 245 : 35,
    top = 100;
  const w = Math.max(160, view.width - left - 40),
    h = Math.max(160, view.height - top - 240);
  const z = Math.max(0.25, Math.min(1.1, w / (maxX - minX), h / (maxY - minY)));
  canvas().camera = {
    x: left + (w - (maxX - minX) * z) / 2 - minX * z,
    y: top - minY * z,
    zoom: z,
  };
  renderCamera();
  save();
}
function insideControl(target) {
  return target.closest(
    "button,input,textarea,.sessions-panel,.composer-dock,.surface,.chat-panel",
  );
}
export function initCanvas() {
  const view = $("viewport");
  view.addEventListener("pointerdown", (event) => {
    if (insideControl(event.target) || event.button > 1) return;
    closeMenu();
    const nodeElement = event.target.closest("[data-node]");
    const camera = canvas().camera,
      bounds = view.getBoundingClientRect();
    const base = { startX: event.clientX, startY: event.clientY, bounds, moved: false };
    if (space || event.button === 1) {
      gesture = { ...base, kind: "pan", x: camera.x, y: camera.y };
      view.classList.add("dragging");
    } else if (nodeElement && event.target.classList.contains("node-handle")) {
      const node = canvas().nodes.find((n) => n.id === nodeElement.dataset.node);
      gesture = {
        ...base,
        kind: "resize",
        nodeId: node.id,
        node: structuredClone(node),
        west: event.target.classList.contains("a") || event.target.classList.contains("d"),
        north: event.target.classList.contains("a") || event.target.classList.contains("b"),
      };
    } else if (nodeElement) {
      const id = nodeElement.dataset.node;
      if (event.shiftKey)
        state.selected = state.selected.includes(id)
          ? state.selected.filter((n) => n !== id)
          : [...state.selected, id];
      else if (!state.selected.includes(id)) state.selected = [id];
      gesture = {
        ...base,
        kind: "nodes",
        nodeId: id,
        nodes: canvas()
          .nodes.filter((n) => state.selected.includes(n.id))
          .map((n) => ({ id: n.id, x: n.x, y: n.y })),
      };
      renderNodes();
    } else {
      if (!event.shiftKey) state.selected = [];
      gesture = { ...base, kind: "marquee", previous: [...state.selected] };
      renderNodes();
    }
    view.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  view.addEventListener("pointermove", (event) => {
    if (!gesture) return;
    const dx = event.clientX - gesture.startX,
      dy = event.clientY - gesture.startY;
    if (!gesture.moved && Math.abs(dx) + Math.abs(dy) > 3) {
      if (gesture.kind === "nodes" || gesture.kind === "resize") record();
      gesture.moved = true;
    }
    if (gesture.kind === "pan") {
      canvas().camera.x = gesture.x + dx;
      canvas().camera.y = gesture.y + dy;
      renderCamera();
    } else if (gesture.kind === "resize") {
      const original = gesture.node,
        node = canvas().nodes.find((n) => n.id === gesture.nodeId),
        z = canvas().camera.zoom;
      node.width = Math.max(40, original.width + (gesture.west ? -dx : dx) / z);
      node.height = Math.max(40, original.height + (gesture.north ? -dy : dy) / z);
      node.x = gesture.west ? original.x + original.width - node.width : original.x;
      node.y = gesture.north ? original.y + original.height - node.height : original.y;
      renderNodes();
    } else if (gesture.kind === "nodes") {
      for (const position of gesture.nodes) {
        const node = canvas().nodes.find((n) => n.id === position.id);
        node.x = position.x + dx / canvas().camera.zoom;
        node.y = position.y + dy / canvas().camera.zoom;
      }
      if (!(event.metaKey || event.ctrlKey) && state.snap === "grid") {
        for (const position of gesture.nodes) {
          const n = canvas().nodes.find((n) => n.id === position.id);
          n.x = Math.round(n.x / 22) * 22;
          n.y = Math.round(n.y / 22) * 22;
        }
      }
      renderNodes();
    } else if (gesture.moved) {
      const left = Math.min(gesture.startX, event.clientX) - gesture.bounds.left,
        top = Math.min(gesture.startY, event.clientY) - gesture.bounds.top;
      const right = left + Math.abs(dx),
        bottom = top + Math.abs(dy),
        c = canvas().camera;
      Object.assign($("marquee").style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${Math.abs(dx)}px`,
        height: `${Math.abs(dy)}px`,
      });
      $("marquee").hidden = false;
      state.selected = [
        ...new Set([
          ...gesture.previous,
          ...canvas()
            .nodes.filter(
              (n) =>
                n.x * c.zoom + c.x < right &&
                (n.x + n.width) * c.zoom + c.x > left &&
                n.y * c.zoom + c.y < bottom &&
                (n.y + n.height) * c.zoom + c.y > top,
            )
            .map((n) => n.id),
        ]),
      ];
      renderNodes();
    }
  });
  const end = () => {
    if (!gesture) return;
    const ended = gesture;
    gesture = null;
    if (ended.kind === "nodes" && !ended.moved) {
      const now = Date.now();
      if (lastTap.id === ended.nodeId && now - lastTap.time < 350) {
        queueMicrotask(() =>
          window.dispatchEvent(new CustomEvent("prototype:edit", { detail: ended.nodeId })),
        );
        lastTap = { id: null, time: 0 };
      } else lastTap = { id: ended.nodeId, time: now };
    }
    if (ended.kind === "marquee" && !ended.moved) {
      const now = Date.now();
      if (lastTap.id === "background" && now - lastTap.time < 350) {
        const c = canvas().camera;
        queueMicrotask(() =>
          window.dispatchEvent(
            new CustomEvent("prototype:new-note", {
              detail: {
                x: (ended.startX - ended.bounds.left - c.x) / c.zoom - 140,
                y: (ended.startY - ended.bounds.top - c.y) / c.zoom - 110,
              },
            }),
          ),
        );
        lastTap = { id: null, time: 0 };
      } else lastTap = { id: "background", time: now };
    }
    view.classList.remove("dragging");
    $("marquee").hidden = true;
    save();
    render();
  };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointercancel", end);
  view.addEventListener("lostpointercapture", end);
  view.addEventListener(
    "wheel",
    (event) => {
      if (insideControl(event.target)) return;
      event.preventDefault();
      const bounds = view.getBoundingClientRect();
      if (
        event.ctrlKey ||
        event.metaKey ||
        ((state.wheel || "trackpad") === "mouse" && !event.shiftKey)
      )
        zoomBy(Math.exp(-event.deltaY * 0.007), {
          x: event.clientX - bounds.left,
          y: event.clientY - bounds.top,
        });
      else {
        canvas().camera.x -=
          event.shiftKey && state.wheel === "mouse" ? event.deltaY : event.deltaX;
        canvas().camera.y -= event.shiftKey && state.wheel === "mouse" ? 0 : event.deltaY;
        renderCamera();
        save();
      }
    },
    { passive: false },
  );
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("input,textarea,[contenteditable]") || $("dialog").open) return;
    if (event.code === "Space") {
      space = true;
      view.style.cursor = "grab";
      event.preventDefault();
    }
    if (event.key === "Escape") {
      state.selected = [];
      closeMenu();
    }
    render();
  });
  document.addEventListener("keyup", (event) => {
    if (event.code === "Space") {
      space = false;
      view.style.cursor = "";
    }
  });
  window.addEventListener("blur", () => {
    space = false;
    view.style.cursor = "";
    end();
  });
  const resizer = $("chat-resizer");
  resizer.addEventListener("pointerdown", (event) => {
    resizer.setPointerCapture(event.pointerId);
    resizer.onpointermove = (e) =>
      document.documentElement.style.setProperty(
        "--chat-width",
        `${Math.max(290, Math.min(520, window.innerWidth - e.clientX))}px`,
      );
    const stop = () => {
      resizer.onpointermove = null;
    };
    resizer.onpointerup = stop;
    resizer.onpointercancel = stop;
  });
  resizer.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const width = $("chat-panel").getBoundingClientRect().width;
    document.documentElement.style.setProperty(
      "--chat-width",
      `${Math.max(290, Math.min(520, width + (event.key === "ArrowLeft" ? 20 : -20)))}px`,
    );
    event.preventDefault();
  });
}
