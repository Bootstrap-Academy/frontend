// The XP line next to the editor, on the real challenge pages with the real editor;
// services and shared state are stand-ins, and each answer arrives when the test says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Vue from "vue";
import { evaluate, host, settle, tag } from "./helpers/mounted-page.mjs";

const FREE = "pages/challenges/[category]/[challenge].vue";
const COURSE = "pages/challenges/QuizCodingChallenge-[challenge].vue";

// Without a skill the server credits nothing, whatever `xp` says.
const plain = { challenge: { id: "plain", skills: [] }, coding: { id: "plain-code", xp: 5 } };
const skilled = {
  challenge: { id: "skilled", skills: ["algorithms"] },
  coding: { id: "skilled-code", xp: 7 },
};

/** What Nuxt keeps between two pages. */
const session = () => ({ challenge: Vue.ref(null), coding: Vue.ref(null) });

async function open(t, page, state, { challenge, coding }) {
  let answerChallenge, answerCoding;
  const pending = (kept, arrives) =>
    new Promise((resolve) =>
      arrives((value) => {
        kept.value = value;
        resolve();
      })
    );
  const codingChallenges = {
    useCodingChallenge: () => state.coding,
    getCodingChallenge: () => pending(state.coding, (answer) => (answerCoding = answer)),
    useCodingExamples: () => Vue.ref([]),
    useCodingSubmission: () => Vue.ref(null),
    useEnvironments: () => Vue.ref({ python: { example: "" } }),
    getExamples: async () => {},
    getSubmissions: async () => {},
    getEnvironments: async () => {},
  };
  const modules = {
    vue: Vue,
    "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
    "@heroicons/vue/24/outline": { HeartIcon: {} },
    "~/utils/apiError": {},
    "~/utils/monaco": {},
    "~~/composables/codingChallenges": codingChallenges,
    "~~/composables/dialogSlot": {},
  };
  const scope = {
    ...Vue,
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    require: (module) => modules[module],
    useRoute: () => ({
      params: { category: "category", challenge: challenge.id },
      query: { codingChallenge: coding.id },
    }),
    useChallenge: () => state.challenge,
    getChallenge: () => pending(state.challenge, (answer) => (answerChallenge = answer)),
    useChallengeCategory: () => Vue.ref(null),
    useAllCodingChallengesInATask: () => Vue.ref([]),
    useHeartInfo: () => Vue.ref({ hearts: 6 }),
    usePremiumInfo: () => Vue.ref({ premium: true }),
    useDailyLearning: () => ({ isDaily: Vue.ref(false) }),
    useDailyAttemptLimit: () => ({ attemptLimit: Vue.ref(null) }),
    useHeartsEmpty: () => ({ heartsEmpty: Vue.ref(false) }),
  };
  const ui = host();
  const app = ui.renderer.createApp(await evaluate(page, scope));
  app.config.warnHandler = () => {};
  app.component(
    "ChallengesCodeEditor",
    await evaluate("components/challenges/CodeEditor.vue", scope)
  );
  for (const name of ["InputSelect", "InputBtn"]) app.component(name, tag(name));
  app.mount(ui.root);
  let mounted = true;
  const close = () => {
    if (mounted) app.unmount();
    mounted = false;
  };
  t.after(close);
  await settle();
  const line = () => {
    const found = ui.all().filter((n) => n.type === "p" && /XP/.test(ui.text(n)));
    assert.ok(found.length <= 1);
    return found.length ? ui.text(found[0]).replace(/\s+/g, " ").trim() : null;
  };
  return {
    close,
    line,
    // True as soon as the line was rendered once, even if it is gone again.
    shown: () => ui.ever("XP"),
    header: () => ui.all().some((n) => n.type === "InputSelect" && n.props.id === "code-language"),
    async challenge(value = challenge) {
      answerChallenge(value);
      await settle();
    },
    async coding(value = coding) {
      answerCoding(value);
      await settle();
    },
  };
}

for (const order of [
  ["challenge", "coding"],
  ["coding", "challenge"],
]) {
  test(`a free challenge without a skill never shows XP (${order[0]} first)`, async (t) => {
    const page = await open(t, FREE, session(), plain);
    for (const answer of order) await page[answer]();
    assert.equal(page.line(), null);
    assert.equal(page.shown(), false, "not even while loading");
    assert.ok(page.header(), "the rest of the header stays");
  });

  test(`a free challenge with a skill shows its XP (${order[0]} first)`, async (t) => {
    const page = await open(t, FREE, session(), skilled);
    await page[order[0]]();
    assert.equal(page.shown(), false, "both answers are needed");
    await page[order[1]]();
    assert.equal(page.line(), "XP: 7");
  });

  test(`the state of the previous challenge shows no XP (${order[0]} first)`, async (t) => {
    const state = session();
    const first = await open(t, FREE, state, skilled);
    for (const answer of order) await first[answer]();
    assert.equal(first.line(), "XP: 7");
    first.close();

    const second = await open(t, FREE, state, plain);
    assert.equal(second.shown(), false);
    for (const answer of order) await second[answer]();
    assert.equal(second.shown(), false);
    second.close();

    const third = await open(t, FREE, state, skilled);
    await third[order[0]]();
    assert.equal(third.shown(), false, "never the XP of one challenge under the other");
    await third[order[1]]();
    assert.equal(third.line(), "XP: 7");
  });
}

test("a free challenge with a skill but worth no XP shows no line", async (t) => {
  const page = await open(t, FREE, session(), { ...skilled, coding: { id: "zero", xp: 0 } });
  await page.challenge();
  await page.coding();
  assert.equal(page.shown(), false);
});

test("a course task shows no empty XP line, also after a free challenge", async (t) => {
  const state = session();
  const free = await open(t, FREE, state, skilled);
  await free.challenge();
  await free.coding();
  free.close();

  const course = await open(t, COURSE, state, {
    challenge: { id: "course-task" },
    coding: { id: "course-code", xp: 5 },
  });
  await course.coding();
  assert.equal(course.shown(), false);
  assert.ok(course.header(), "the rest of the header stays");
});
