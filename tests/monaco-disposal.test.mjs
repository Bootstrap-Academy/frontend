// Leaving a page with a code editor: Monaco's editor and its model are each disposed exactly once.
// The Monaco stand-in owns and disposes models the way monaco-editor 0.57 does.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Vue from "vue";
import { component, evaluate, host, settle } from "./helpers/mounted-page.mjs";

function monacoStandIn({ failing } = {}) {
  const models = new Set();
  const editors = new Set();
  const twice = [];
  let created = 0;
  const createModel = (value) => {
    let onWillDispose = null;
    let state = "alive";
    const model = {
      value,
      attach: (listener) => (onWillDispose = listener),
      onDidChangeContent() {
        if (failing) throw new Error("listener refused");
      },
      dispose() {
        if (state !== "alive") twice.push(`model while ${state}`);
        if (state === "disposed") return;
        state = "disposing";
        onWillDispose?.();
        state = "disposed";
        models.delete(model);
      },
    };
    models.add(model);
    return model;
  };
  const create = (_target, options) => {
    created++;
    let model = createModel(options.value);
    let ownsModel = true;
    // standaloneCodeEditor.js, _postDetachModelCleanup
    const detach = () => {
      const detached = model;
      model = null;
      detached?.attach(null);
      if (detached && ownsModel) {
        detached.dispose();
        ownsModel = false;
      }
    };
    // codeEditorWidget.js: a model that goes away is taken off the editor.
    model.attach(detach);
    const editor = {
      getModel: () => model,
      getValue: () => model?.value ?? "",
      setValue: (value) => (model.value = value),
      updateOptions() {},
      onDidChangeModelContent() {
        if (failing) throw new Error("listener refused");
      },
      dispose() {
        if (!editors.delete(editor)) twice.push("editor");
        detach();
      },
    };
    editors.add(editor);
    return editor;
  };
  return {
    api: { editor: { create, setModelLanguage() {} } },
    left: () => ({ models: models.size, editors: editors.size }),
    twice,
    created: () => created,
  };
}

const window = { matchMedia: () => ({ matches: false }) };

async function challengeEditor(monaco) {
  const modules = {
    vue: Vue,
    "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
    "@heroicons/vue/24/outline": { HeartIcon: {} },
    "~/utils/apiError": {},
    "~/utils/monaco": { loadMonaco: async () => monaco.api },
    "~~/composables/codingChallenges": {
      useCodingSubmission: () => Vue.ref(null),
      useEnvironments: () => Vue.ref({ python: { example: "" } }),
      getEnvironments: async () => {},
    },
  };
  return evaluate("components/challenges/CodeEditor.vue", {
    ...Vue,
    window,
    IntersectionObserver: class {
      constructor(callback) {
        this.callback = callback;
      }
      observe() {
        this.callback([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      disconnect() {}
    },
    require: (name) => modules[name],
    getPremiumStatus: async () => {},
    usePremiumInfo: () => Vue.ref({ premium: true }),
    useDailyLearning: () => ({ isDaily: Vue.ref(false) }),
    useDailyAttemptLimit: () => ({ attemptLimit: Vue.ref(null) }),
    useHeartsEmpty: () => ({ heartsEmpty: Vue.ref(false) }),
  });
}

const learningEditor = (monaco) =>
  component(
    "components/learning/CodeEditor.vue",
    { window, useId: () => "code" },
    {
      "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
      "~/utils/monaco": { loadMonaco: async () => monaco.api },
    }
  );

for (const [name, load] of [
  ["challenge", challengeEditor],
  ["learning", learningEditor],
]) {
  const open = async (t, monaco) => {
    const ui = host();
    const app = ui.renderer.createApp(await load(monaco), {
      modelValue: "print(1)",
      language: "python",
      selectedLanguage: "python",
    });
    app.config.warnHandler = () => {};
    app.mount(ui.root);
    let mounted = true;
    const leave = () => {
      if (mounted) app.unmount();
      mounted = false;
    };
    t.after(leave);
    await settle();
    assert.equal(monaco.created(), 1);
    return { ui, leave };
  };

  test(`leaving the ${name} editor disposes editor and model once`, async (t) => {
    const monaco = monacoStandIn();
    const page = await open(t, monaco);
    assert.deepEqual(monaco.left(), { models: 1, editors: 1 });
    page.leave();
    assert.deepEqual(monaco.left(), { models: 0, editors: 0 });
    assert.deepEqual(monaco.twice, []);
  });

  test(`a ${name} editor that fails while starting leaves nothing behind`, async (t) => {
    const monaco = monacoStandIn({ failing: true });
    const page = await open(t, monaco);
    assert.deepEqual(monaco.left(), { models: 0, editors: 0 });
    assert.ok(
      page.ui.all().some((n) => n.type === "textarea"),
      "native editing takes over"
    );
    page.leave();
    assert.deepEqual(monaco.twice, []);
  });
}
