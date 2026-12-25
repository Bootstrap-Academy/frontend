// The XP of a coding challenge: the line next to the editor on the real challenge pages, and
// the one on the task cards of the overview with the real item, list and card; services and shared state are stand-ins, and each answer arrives when the test says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Vue from "vue";
import { evaluate, host, settle, tag } from "./helpers/mounted-page.mjs";

const FREE = "pages/challenges/[category]/[challenge].vue";
const COURSE = "pages/challenges/QuizCodingChallenge-[challenge].vue";
const { creditedXp } = await evaluate("utils/challengeXp.ts", {});

// Without a skill the server credits nothing, whatever `xp` says.
const plain = {
  challenge: { id: "plain", skills: [] },
  coding: { id: "plain-code", task_id: "plain", xp: 5, retired: false },
};
const skilled = {
  challenge: { id: "skilled", skills: ["algorithms"] },
  coding: { id: "skilled-code", task_id: "skilled", xp: 7, retired: false },
};

const worthless = { ...skilled, coding: { ...skilled.coding, xp: 0 } };
// The server credits nothing for it either, with or without a skill.
const retired = { ...skilled, coding: { ...skilled.coding, retired: true } };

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
    creditedXp,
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

for (const [name, content] of [
  ["worth no XP", worthless],
  ["whose task is retired", retired],
]) {
  test(`a free challenge with a skill but ${name} shows no line`, async (t) => {
    const page = await open(t, FREE, session(), content);
    await page.challenge();
    await page.coding();
    assert.equal(page.shown(), false);
    assert.ok(page.header(), "the rest of the header stays");
  });
}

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

/**
 * The overview with one item per challenge on the same route and the same shared list of tasks.
 * Each item has its own tree, so `shown` tells what ever stood under this one challenge.
 */
async function overview(t, ...contents) {
  const query = Vue.reactive({ category: "category" });
  const tasks = Vue.ref([]);
  const requests = [];
  const modules = {
    vue: Vue,
    "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
    "@heroicons/vue/24/outline": { ArrowRightIcon: tag("ArrowRightIcon") },
    "~~/composables/codingChallenges": { useAllCodingChallengesInATask: () => tasks },
  };
  const scope = {
    ...Vue,
    creditedXp,
    console: { ...console, log() {} },
    document: { getElementById: () => null },
    require: (module) => modules[module],
    useRoute: () => ({ path: "/challenges/all", query }),
    useRouter: () => ({
      replace: ({ query: next }) => {
        query.challenge = next.challenge;
      },
    }),
    getAllCodingChallengesInATask: (id) =>
      new Promise((resolve) => {
        requests.push({
          id,
          answer(value) {
            tasks.value = value;
            resolve();
          },
        });
      }),
    useHeartInfo: () => Vue.ref({ hearts: 6 }),
    usePremiumInfo: () => Vue.ref({ premium: true }),
    useDailyLearning: () => ({ isDaily: Vue.ref(false) }),
    useHeartsEmpty: () => ({ heartsEmpty: Vue.ref(false) }),
    useUser: () => Vue.ref({ id: "learner" }),
    useDialogSlot: () => Vue.ref(false),
    useDialogCodingChallengeFeedback: () => Vue.ref(false),
  };
  const item = await evaluate("components/challenges/Item.vue", scope);
  const list = await evaluate("components/CodingChallenge/List.vue", scope);
  const card = await evaluate("components/CodingChallenge/Card.vue", scope);
  const skeleton = await evaluate("components/skeleton/CodingChallengeList.vue", scope);
  const answer = async ({ challenge, coding }) => {
    const waiting = requests.filter((request) => request.id === challenge.id);
    assert.ok(waiting.length, `${challenge.id} was asked for`);
    for (const request of waiting) {
      requests.splice(requests.indexOf(request), 1);
      request.answer([coding]);
    }
    await settle();
  };
  return contents.map((content) => {
    const ui = host();
    const app = ui.renderer.createApp(item, { data: content.challenge });
    app.config.warnHandler = () => {};
    app.component("LazyCodingChallengeList", list);
    app.component("CodingChallengeCard", card);
    for (const name of ["Btn", "ChallengesItemProgress", "ChallengesItemDescription"])
      app.component(name, tag(name));
    app.component("SkeletonCodingChallengeList", skeleton);
    for (const name of ["SkeletonText", "Markdown"]) app.component(name, tag(name));
    app.mount(ui.root);
    t.after(() => app.unmount());
    const click = async (type) => {
      ui.all()
        .find((n) => n.type === type)
        .props.onClick();
      await settle();
    };
    const cards = () => ui.all().filter((n) => n.type === "Markdown");
    return {
      answer: () => answer(content),
      /** Unfolds the challenge and its tasks, as a learner does. */
      async unfold() {
        await click("header");
        await click("Btn");
      },
      cards: () => cards().length,
      // The row goes with its text: an empty one would leave a gap in the card.
      rows: () => ui.all().filter((n) => n.type === "article").length,
      line: () =>
        ui
          .all()
          .filter((n) => n.type === "p" && /XP/.test(ui.text(n)))
          .map((n) => ui.text(n).trim())
          .join(),
      shown: () => ui.ever("XP"),
    };
  });
}

const titled = ({ challenge, coding }) => ({
  challenge,
  coding: { ...coding, description: "Sort the list" },
});

test("the card of a task shows the XP that solving it credits", async (t) => {
  const [item] = await overview(t, titled(skilled));
  await item.unfold();
  assert.equal(item.shown(), false, "not while loading");
  await item.answer();
  assert.equal(item.cards(), 1);
  assert.equal(item.line(), "Headings.XP:7");
  assert.equal(item.rows(), 2);
});

for (const [name, content] of [
  ["of a challenge without a skill", plain],
  ["that is retired", retired],
  ["worth no XP", worthless],
]) {
  test(`the card of a task ${name} never shows XP and leaves no gap`, async (t) => {
    const [item] = await overview(t, titled(content));
    await item.unfold();
    await item.answer();
    assert.equal(item.cards(), 1, "the task itself stays");
    assert.equal(item.shown(), false);
    assert.equal(item.rows(), 1);
  });
}

test("unfolding another challenge never shows the XP of the previous one", async (t) => {
  const [withSkill, without] = await overview(t, titled(skilled), titled(plain));
  await withSkill.unfold();
  await withSkill.answer();
  assert.equal(withSkill.line(), "Headings.XP:7");

  await without.unfold();
  assert.equal(without.shown(), false, "not while its own tasks are on the way");
  await without.answer();
  assert.equal(without.cards(), 1);
  assert.equal(without.shown(), false);

  await withSkill.unfold();
  assert.equal(withSkill.line(), "");
  await withSkill.answer();
  assert.equal(withSkill.line(), "Headings.XP:7");
});

test("tasks of the previous challenge that arrive late show no XP under the next", async (t) => {
  const other = titled({
    challenge: { id: "other", skills: ["algorithms"] },
    coding: { id: "other-code", task_id: "other", xp: 9, retired: false },
  });
  const [first, second] = await overview(t, titled(skilled), other);
  await first.unfold();
  await second.unfold();
  await second.answer();
  assert.equal(second.line(), "Headings.XP:9");
  await first.answer();
  assert.equal(second.line(), "", "7 XP belong to the other challenge");
});
