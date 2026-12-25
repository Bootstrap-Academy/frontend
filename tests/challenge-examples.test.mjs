// Test the examples of a coding challenge with the real component; service and clock are stand-ins.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Vue from "vue";
import * as apiError from "../utils/apiError.ts";
import { component, host, settle, tag } from "./helpers/mounted-page.mjs";

const icons = new Proxy({}, { get: (_, name) => (name === "__esModule" ? true : tag("icon")) });
const list = (count, prefix = "example") =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i + 1}`, input: "", output: "" }));
const verdict = (name = "OK") => [{ verdict: name }, null];
const refusal = (status, data) => [null, { statusCode: status, data }];
const busy = (retry_after = 7) =>
  refusal(429, { error: "coding_execution_busy", detail: "Error.TooManyRequests", retry_after });

async function open(t, count = 6) {
  const requests = [];
  const sleeps = [];
  const notices = [];
  const props = Vue.reactive({
    examples: [],
    code: "first code",
    environment: "python",
    challengeId: "task",
    codingChallengeId: "coding",
  });
  const scope = {
    testAgainstCodingExample: (challengeId, codingChallengeId, id, body) =>
      new Promise((answer) => {
        requests.push({ challengeId, codingChallengeId, id, body: { ...body }, answer });
      }),
    sleep: (ms) => new Promise((wake) => sleeps.push({ ms, wake })),
    openSnackbar: (...args) => notices.push(args),
  };
  const examples = await component("components/challenges/ItemExamples.vue", scope, {
    "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
    "~/utils/apiError": apiError,
    "~/utils/learningExercise": { codingVerdictKey: (name) => `Verdict.${name}` },
    "@heroicons/vue/24/outline": icons,
  });
  const ui = host();
  const app = ui.renderer.createApp({ render: () => Vue.h(examples, props) });
  app.component("Tooltip", tag("tooltip"));
  app.component("Btn", tag("all"));
  app.component("InputBtn", tag("single"));
  app.config.warnHandler = () => {};
  app.mount(ui.root);
  let mounted = true;
  const unmount = () => {
    if (mounted) app.unmount();
    mounted = false;
  };
  t.after(unmount);
  props.examples = list(count);
  await settle();
  const cards = () => ui.all().filter((n) => n.type === "section");
  const inside = (card, type) => ui.all(card).find((n) => n.type === type);
  return {
    props,
    requests,
    sleeps,
    notices,
    unmount,
    ids: () => requests.map((r) => r.id),
    /** Per example: "loading", "open" (no result) or its verdict. */
    states: () =>
      cards().map((card) => {
        if (inside(card, "single")?.props.loading) return "loading";
        return /Verdict\.(\w+)/.exec(ui.text(card))?.[1] ?? "open";
      }),
    async all() {
      ui.all()
        .find((n) => n.type === "all")
        .props.onClick();
      await settle();
    },
    async single(index) {
      inside(cards()[index], "single").props.onClick();
      await settle();
    },
    async reset() {
      ui.all()
        .find((n) => n.type === "tooltip")
        .props.onClick();
      await settle();
    },
    async answer(index, value) {
      requests[index].answer(value);
      await settle();
    },
    async wake(index) {
      sleeps[index].wake();
      await settle();
    },
  };
}

test("testing all sends one example after the other and shows each result at once", async (t) => {
  const page = await open(t, 6);
  await page.all();
  assert.deepEqual(page.states(), Array(6).fill("loading"));
  for (let i = 0; i < 6; i++) {
    assert.equal(page.requests.length, i + 1, "the next example waits for this answer");
    await page.answer(i, verdict(i === 2 ? "WRONG_ANSWER" : "OK"));
    assert.equal(page.states()[i], i === 2 ? "WRONG_ANSWER" : "OK");
  }
  assert.deepEqual(
    page.ids(),
    list(6).map((e) => e.id)
  );
  assert.deepEqual(page.states(), ["OK", "OK", "WRONG_ANSWER", "OK", "OK", "OK"]);
  assert.deepEqual(page.notices, []);
  await page.all();
  assert.equal(page.requests.length, 7, "a finished run can be started again");
});

test("code and language stay as they were at the click", async (t) => {
  const page = await open(t, 3);
  await page.all();
  page.props.code = "typed later";
  page.props.environment = "rust";
  await page.answer(0, verdict());
  await page.answer(1, busy());
  await page.wake(0);
  await page.answer(2, verdict());
  await page.answer(3, verdict());
  assert.equal(page.requests.length, 4);
  for (const { body } of page.requests)
    assert.deepEqual(body, { code: "first code", environment: "python" });
  await page.all();
  assert.deepEqual(page.requests[4].body, { code: "typed later", environment: "rust" });
});

test("a busy service is waited for in silence, in a run and for a single test", async (t) => {
  const page = await open(t, 5);
  await page.all();
  await page.answer(0, verdict());
  await page.answer(1, busy(7));
  assert.deepEqual(
    page.sleeps.map((s) => s.ms),
    [7000]
  );
  assert.equal(page.states()[1], "loading");
  assert.equal(page.requests.length, 2, "nothing is sent during the wait");
  await page.wake(0);
  assert.deepEqual(page.ids(), ["example-1", "example-2", "example-2"]);
  for (let i = 2; i < 6; i++) await page.answer(i, verdict());
  assert.deepEqual(page.states(), Array(5).fill("OK"));
  assert.deepEqual(page.notices, []);

  const other = await open(t, 5);
  await other.single(3);
  await other.answer(0, busy(null));
  assert.equal(other.sleeps[0].ms, 10_000, "the usual wait when the answer names none");
  assert.equal(other.states()[3], "loading");
  await other.wake(0);
  await other.answer(1, verdict());
  assert.deepEqual(other.ids(), ["example-4", "example-4"]);
  assert.equal(other.states()[3], "OK");
  assert.deepEqual(other.notices, []);
});

test("after the last repetition the message appears and the run goes on", async (t) => {
  const page = await open(t, 2);
  await page.all();
  let sent = 0;
  while (page.requests.at(-1).id === "example-1") {
    assert.deepEqual(page.notices, []);
    assert.ok(sent < 50, "the repetitions have an end");
    await page.answer(sent, busy());
    if (page.sleeps.length > sent) await page.wake(sent);
    sent++;
  }
  assert.equal(sent, 13);
  assert.deepEqual(page.notices, [["error", "Error.TooManyRequests"]]);
  assert.deepEqual(page.states(), ["open", "loading"]);
  await page.answer(sent, verdict());
  assert.deepEqual(page.states(), ["open", "OK"]);
});

test("other refusals are shown at once and never repeated", async (t) => {
  const page = await open(t, 4);
  await page.all();
  await page.answer(0, refusal(429, { error: "too_many_requests", retry_after: 3 }));
  await page.answer(1, refusal(503, { error: "coding_execution_unavailable", retry_after: 3 }));
  await page.answer(2, refusal(503, { error: "coding_execution_busy", retry_after: 3 }));
  await page.answer(3, verdict());
  assert.deepEqual(page.sleeps, []);
  assert.deepEqual(
    page.ids(),
    list(4).map((e) => e.id)
  );
  assert.deepEqual(page.notices, [
    ["error", "Error.TooManyRequests"],
    ["error", "Error.LearningUnavailable"],
    ["error", "Error.LearningUnavailable"],
  ]);
  assert.deepEqual(page.states(), ["open", "open", "open", "OK"]);
});

test("a second click starts nothing and a running example is not sent twice", async (t) => {
  const page = await open(t, 3);
  await page.single(1);
  await page.single(1);
  assert.deepEqual(page.ids(), ["example-2"]);
  await page.all();
  await page.all();
  await page.single(0);
  assert.deepEqual(page.ids(), ["example-2", "example-1"]);
  await page.answer(1, verdict());
  await page.all();
  assert.deepEqual(page.ids(), ["example-2", "example-1", "example-3"]);
  await page.answer(2, verdict());
  await page.answer(0, verdict());
  assert.equal(page.requests.length, 3);
  assert.deepEqual(page.states(), ["OK", "OK", "OK"]);
});

const endings = {
  "leaving the page": async (page) => page.unmount(),
  "another challenge": async (page) => {
    page.props.codingChallengeId = "other";
    // The ids of examples repeat from challenge to challenge.
    page.props.examples = list(3);
  },
  "another challenge whose examples are not there yet": async (page) => {
    page.props.challengeId = "other";
  },
  "a reset": (page) => page.reset(),
};
for (const [name, end] of Object.entries(endings))
  test(`${name} ends the run, during a request and during a wait`, async (t) => {
    for (const waiting of [false, true]) {
      const page = await open(t, 3);
      await page.all();
      if (waiting) await page.answer(0, busy());
      await end(page);
      await settle();
      if (waiting) await page.wake(0);
      else await page.answer(0, verdict("WRONG_ANSWER"));
      assert.equal(page.requests.length, 1, "no further request");
      assert.deepEqual(page.notices, []);
      if (name === "leaving the page") continue;
      assert.deepEqual(page.states(), ["open", "open", "open"], "no old result, nothing loading");

      // The next run is its own; a late answer to the old one cannot end or change it.
      await page.all();
      assert.equal(page.requests.length, 2);
      assert.equal(page.requests[1].codingChallengeId, page.props.codingChallengeId);
      if (waiting) continue;
      await page.answer(1, verdict());
      assert.deepEqual(page.states(), ["OK", "loading", "loading"]);
    }
  });
