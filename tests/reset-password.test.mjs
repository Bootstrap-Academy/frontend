// Submit the real reset form; services, session and router are stand-ins.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Vue from "vue";
import { evaluate, host, settle, tag } from "./helpers/mounted-page.mjs";

async function open(t, answer) {
  const calls = { requests: [], events: [], notices: [], dialogs: [] };
  const scope = {
    require: (module) =>
      ({
        vue: Vue,
        "vue-i18n": { useI18n: () => ({ t: (key) => key }) },
      })[module],
    ref: Vue.ref,
    reactive: Vue.reactive,
    useRouter: () => ({ push: (path) => calls.events.push(["push", path]) }),
    resetPassword: async (body) => {
      calls.requests.push(body);
      return answer;
    },
    setStates: (...args) => calls.events.push(["setStates", ...args]),
    openSnackbar: (...args) => calls.notices.push(args),
    openDialog: (...args) => {
      calls.events.push(["dialog"]);
      calls.dialogs.push(args);
    },
  };
  const ui = host();
  const app = ui.renderer.createApp(await evaluate("components/form/ResetPassword.vue", scope));
  app.component("Input", tag("input"));
  app.component("InputBtn", tag("button"));
  app.mount(ui.root);
  t.after(() => app.unmount());
  await settle();
  const input = (label) => {
    const node = ui.all().find((n) => n.type === "input" && n.props.label === label);
    assert.ok(node, label);
    return node;
  };
  return {
    calls,
    input,
    async fill() {
      for (const [label, value] of [
        ["Inputs.ResetPasswordCode", "AB12-CD34-EF56-GH78"],
        ["Inputs.EmailAddress", "learner@example.invalid"],
        ["Inputs.Password", "NewPassword1"],
      ]) {
        input(label).props["onUpdate:modelValue"](value);
        input(label).props.onValid(true);
      }
      await settle();
    },
    async submit() {
      ui.all()
        .find((n) => n.type === "button")
        .props.onClick();
      await settle();
    },
  };
}

test("reset form names the account and the new password for the password manager", async (t) => {
  const page = await open(t, [true, null]);
  // Without these hints a browser takes the form for a log-in, fills in the saved old
  // password and keeps it after the reset.
  assert.equal(page.input("Inputs.EmailAddress").props.autocomplete, "username");
  assert.equal(page.input("Inputs.Password").props.autocomplete, "new-password");
  assert.equal(page.input("Inputs.Password").props.type, "password");
});

test("a successful reset ends the local session before going to the log-in page", async (t) => {
  const page = await open(t, [true, null]);
  await page.fill();
  await page.submit();
  assert.deepEqual(page.calls.requests, [
    { code: "AB12-CD34-EF56-GH78", email: "learner@example.invalid", password: "NewPassword1" },
  ]);
  // Cleared at once and without a redirect of its own; the dialog stays in front.
  assert.deepEqual(page.calls.events, [["setStates", null, false, false], ["dialog"]]);
  const [type, heading, , , okay] = page.calls.dialogs[0];
  assert.deepEqual([type, heading], ["success", "Success.PasswordChanged"]);
  okay.onclick();
  assert.deepEqual(page.calls.events.at(-1), ["push", "/auth/login"]);
  assert.deepEqual(page.calls.notices, []);
});

test("a refused reset keeps the session and stays on the form", async (t) => {
  const page = await open(t, [null, { detail: "Error.InvalidCode" }]);
  await page.fill();
  await page.submit();
  assert.equal(page.calls.requests.length, 1);
  assert.deepEqual(page.calls.events, []);
  assert.deepEqual(page.calls.notices, [["error", "Error.InvalidCode"]]);
});
