import { expect, test } from "bun:test";
import { playbookFromMarkdown, playbookToMarkdown } from "./markdown.js";

test("playbook markdown round trips and accepts SKILL.md style front matter", () => {
  const source = {
    name: "海报: 复古",
    description: "说明",
    whenToUse: "做海报时",
    keywords: ["海报", "复古"],
    body: "第一步\n第二步",
  };
  expect(playbookFromMarkdown(playbookToMarkdown(source))).toEqual(source);
  const skill = playbookFromMarkdown("---\nname: x\ntags: [a, b]\n---\nbody", "f.md");
  expect(skill).toMatchObject({ name: "x", keywords: ["a", "b"], body: "body" });
  expect(playbookFromMarkdown("纯正文", "我的.md").name).toBe("我的");
});
