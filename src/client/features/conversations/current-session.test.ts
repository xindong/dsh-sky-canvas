import { expect, test } from "bun:test";
import type { SessionListState } from "@deepseek-ai/dsh-api-session-controller/client";
import type { SessionId } from "@deepseek-ai/dsh-session/types";
import { currentSidebarSession } from "./current-session.ts";

function list(
  rows: Array<{ id: string; origin?: string; parentId?: string; main?: boolean }>,
): SessionListState {
  return {
    byId: Object.fromEntries(
      rows.map(({ main, ...row }) => [row.id, { ...row, retainedBy: { mainView: main ? 1 : 0 } }]),
    ),
  } as unknown as SessionListState;
}

test("highlight follows the host's viewed session rather than background retention", () => {
  expect(currentSidebarSession(list([{ id: "A" }, { id: "B", main: true }]))).toBe(
    "B" as SessionId,
  );
  expect(currentSidebarSession(list([{ id: "A", main: true }, { id: "B" }]))).toBe(
    "A" as SessionId,
  );
  expect(currentSidebarSession(list([]))).toBeUndefined();
});

test("side sessions select the visible parent; missing and cyclic parents are safe", () => {
  expect(
    currentSidebarSession(
      list([{ id: "A" }, { id: "B", origin: "side", parentId: "A", main: true }]),
    ),
  ).toBe("A" as SessionId);
  expect(
    currentSidebarSession(list([{ id: "B", origin: "subagent", parentId: "gone", main: true }])),
  ).toBe("B" as SessionId);
  expect(
    currentSidebarSession(list([{ id: "B", origin: "side", parentId: "B", main: true }])),
  ).toBe("B" as SessionId);
});
