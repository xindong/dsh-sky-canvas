import { describe, expect, test } from "bun:test";
import type { MainPanelId, PanelInfo } from "@deepseek-ai/dsh-client-ui-layout/client";
import { installWorkbenchMode, WORKBENCH_EXIT, WORKBENCH_PANEL } from "./navigation.ts";

function fixture() {
  let snapshot: PanelInfo = { activePanelId: null };
  const listeners = new Set<() => void>();
  const layout = {
    panelInfo: {
      getSnapshot: () => snapshot,
      subscribe: (fn: () => void) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
    },
    selectPanel: (activePanelId: MainPanelId | null) => {
      snapshot = { activePanelId };
      for (const fn of [...listeners]) fn();
    },
  };
  return { layout, current: () => snapshot.activePanelId };
}

describe("workbench native navigation", () => {
  test("exit returns to normal chat and the entry can open the workbench again", () => {
    const { layout, current } = fixture();
    const states: boolean[] = [];
    const stop = installWorkbenchMode(
      layout,
      () => true,
      (active) => states.push(active),
    );
    layout.selectPanel(WORKBENCH_PANEL);
    layout.selectPanel(null);
    expect(current()).toBe(WORKBENCH_PANEL);
    expect(states).toEqual([false, true]);
    layout.selectPanel(WORKBENCH_EXIT);
    expect(current()).toBeNull();
    layout.selectPanel(null);
    expect(current()).toBeNull();
    expect(states).toEqual([false, true, false]);
    layout.selectPanel(WORKBENCH_PANEL);
    expect(current()).toBe(WORKBENCH_PANEL);
    expect(states).toEqual([false, true, false, true]);
    stop();
  });
  test("native session clicks keep the workbench and do not revert session selection", () => {
    const { layout, current } = fixture();
    const stop = installWorkbenchMode(layout);
    layout.selectPanel(WORKBENCH_PANEL);
    let session = "A";
    for (const next of ["B", "C", "A"]) {
      session = next; // Host commits its main reference before revealing Conversation.
      layout.selectPanel(null);
      expect(current()).toBe(WORKBENCH_PANEL);
      expect(session).toBe(next);
    }
    stop();
  });
  test("normal chat stays normal before entering the workbench", () => {
    const { layout, current } = fixture();
    const stop = installWorkbenchMode(layout);
    layout.selectPanel(null);
    expect(current()).toBeNull();
    stop();
  });
  test("other tools preserve the mode; selecting a session returns to the workbench", () => {
    const { layout, current } = fixture();
    const stop = installWorkbenchMode(layout);
    layout.selectPanel(WORKBENCH_PANEL);
    layout.selectPanel("plugins" as MainPanelId);
    expect(current()).toBe("plugins" as MainPanelId);
    layout.selectPanel(null);
    expect(current()).toBe(WORKBENCH_PANEL);
    layout.selectPanel("automation" as MainPanelId);
    expect(current()).toBe("automation" as MainPanelId);
    layout.selectPanel(null);
    expect(current()).toBe(WORKBENCH_PANEL);
    layout.selectPanel("plugins" as MainPanelId);
    layout.selectPanel(WORKBENCH_EXIT);
    expect(current()).toBeNull();
    layout.selectPanel(null);
    expect(current()).toBeNull();
    stop();
  });
  test("unloading navigation does not force a missing workbench back into view", () => {
    const { layout, current } = fixture();
    let available = true;
    const stop = installWorkbenchMode(layout, () => available);
    layout.selectPanel(WORKBENCH_PANEL);
    available = false;
    layout.selectPanel(null);
    expect(current()).toBeNull();
    stop();
    layout.selectPanel(WORKBENCH_PANEL);
    layout.selectPanel(null);
    expect(current()).toBeNull();
  });
});

test("a new page restores workbench mode and an explicit exit clears it", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const first = fixture();
  const stopFirst = installWorkbenchMode(first.layout, undefined, undefined, storage);
  first.layout.selectPanel(WORKBENCH_PANEL);
  stopFirst();
  const next = fixture();
  const stopNext = installWorkbenchMode(next.layout, undefined, undefined, storage);
  expect(next.current()).toBe(WORKBENCH_PANEL);
  next.layout.selectPanel(WORKBENCH_EXIT);
  stopNext();
  const last = fixture();
  const stopLast = installWorkbenchMode(last.layout, undefined, undefined, storage);
  expect(last.current()).toBeNull();
  stopLast();
});
