import { expect, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import { installCanvasSkill } from "./canvas-skill.js";

test("registers one model-invocable skill and disposes it", () => {
  const skills = new Map<string, { description: string; content: string; invocation?: unknown }>();
  const ctx = {
    skills: {
      register: (skill: { name: string; description: string; content: string }) => {
        skills.set(skill.name, skill);
        return () => skills.delete(skill.name);
      },
    },
  } as unknown as Context;
  const dispose = installCanvasSkill(ctx);
  const skill = skills.get("sky-canvas");
  expect(skill?.invocation).toEqual({ modelInvocable: true, userInvocable: false });
  for (const tool of [
    "inspect_canvas",
    "draw_canvas",
    "run_flow",
    "open_canvas",
    "search_playbook",
    "edit_playbook",
  ])
    expect(skill?.content).toContain(tool);
  expect(skill?.content).not.toContain("cindy-media");
  dispose();
  expect(skills.size).toBe(0);
});
