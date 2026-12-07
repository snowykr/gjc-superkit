import { expect, test } from "bun:test";
import { prewalkIntent } from "../../src/workflows/prewalk";
import { superRequest } from "../../src/workflows/super";

test.each([
  "Investigate only; report findings without edits.",
  "Just explain why this happens.",
  "Explain how to fix the login error.",
  "Review the proposed change.",
  "Report findings without any code changes.",
  "Do not modify any files.",
  "Do not modify any files yet.",
  "Do not implement for now.",
  "Do not change any code until I approve.",
  "/super-run Do not modify any files yet.",
  "/refactor Do not implement for now.",
  "/super-run 아직 수정하지 마.",
  "수정하지 말고 원인만 분석해.",
  "코드는 수정하지 말고 원인만 분석해.",
  "코드는 아직 수정하지 말고 원인만 분석해.",
  "계획만 세워줘.",
  "이 코드가 왜 필요한지 설명해줘.",
  "/super-plan fix login",
  "/skill:super-plan fix login",
  "/skill:super-research implement alternatives",
  "/skill:improve-task-prompt /super-plan migrate the database",
  "/skill:reframe-with-domain-terms Build the migration tool.",
  "/skill:restate-user-intent Fix the login error.",
  "/skill:unslop /super-plan migrate the database.",
  "/unslop Fix the login error.",
  "super-research implement alternatives",
  "super-graph workflowz Explain the login failure.",
  "orchestrate Explain the login failure.",
  "/super-run report findings without edits",
  "/refactor Just explain the parser.",
  "/super-run Explain the approved plan.",
])("keeps prewalk disabled for restricted deliverables: %s", prompt => {
  expect(prewalkIntent(prompt)).toBe("restricted");
});

test.each([
  "Investigate why login fails and fix it.",
  "왜 깨지는지 확인하고 고쳐줘.",
  "설명만 하지 말고 수정해.",
  "Don't just explain, implement the fix.",
  "그럼 그 방식으로 구현해",
  "Please refactor the parser.",
  "Refactor the parser.",
  "/refactor the parser",
  "super-graph workflowz Fix the login failure.",
  "Implement the fix without changes to the public API.",
  "Fix login. Do not modify unrelated files.",
  "공개 API는 변경하지 말고 버그 고쳐줘.",
  "아직 공개 API는 변경하지 말고 버그 고쳐줘.",
  "super fix the login error",
  "/goal super implement the feature",
  "/super-run local://approved-plan.md",
  "/skill:super-run local://approved-plan.md",
  "/super-plan plan this, then implement it",
  "/skill:super-plan 계획 세우고 구현해",
])("restores prewalk only for clear implementation requests: %s", prompt => {
  expect(prewalkIntent(prompt)).toBe("implementation");
});

test.each([
  "Look into login.",
  "로그인 확인해줘.",
  "continue",
  "계속해",
  "super",
  "/ulw-execute local://approved-plan.md",
  "orchestrate",
  "superstack",
  "/superstack",
  "/superstack off",
  "superstack off",
  "/skill:superstack",
  "/skill:superstack off",
  'What does "/superstack fix login" do?',
  'The example says "fix login" and "investigate only".',
  "> Just explain this.\n\n`implement the fix`",
  "```text\n/super-plan fix login\n```\n\nWhat does that command do?",
  "[Worker -> Main] Implement the fix.",
])("preserves the current task scope for ambiguous or reference text: %s", prompt => {
  expect(prewalkIntent(prompt)).toBeUndefined();
});

test.each(["superstack", "/superstack", "/skill:superstack"])("passes only the opaque task to Prewalk: %s", prefix => {
  const task = "REQUEST-ID-9417";
  const request = superRequest(`${prefix} ${task}`);
  expect(request.text.slice(request.invocationLength)).toBe(task);
});

test("native skill reference bodies cannot change the user's task scope", () => {
  const expanded = (name: string, args?: string) =>
    `[IMPORTANT: User invoked the "${name}" skill; follow its instructions.]\n` +
    "Implement the fix. Just explain. /super-run\n" +
    "[Skill directory: /tmp/skills/" + name + "]\n" +
    "Resolve relative paths in this skill against its directory." + (args === undefined ? "" : `\nUser: ${args}`);
  for (const name of ["super-plan", "super-research"]) {
    expect(prewalkIntent(expanded(name, "fix login"))).toBe("restricted");
    expect(prewalkIntent(expanded(name, "plan, then implement it"))).toBe("implementation");
  }
  expect(prewalkIntent(expanded("debugging", "Investigate only."))).toBe("restricted");
  expect(prewalkIntent(expanded("debugging", "Fix the login error."))).toBe("implementation");
  expect(prewalkIntent(expanded("debugging", "workflowz Explain the error."))).toBe("restricted");
  expect(prewalkIntent(expanded("debugging"))).toBeUndefined();
  expect(prewalkIntent(expanded("superstack"))).toBeUndefined();
  expect(prewalkIntent(expanded("superstack", "Confirm receipt."))).toBeUndefined();
});
