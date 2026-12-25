<template>
  <div>
    <div class="mb-10 flex items-center justify-between max-sm:flex-col max-sm:space-y-2">
      <div class="flex items-center gap-2">
        <p>{{ t("Headings.Examples") }}:</p>
        <Tooltip :heading="'Headings.ResetExamples'" :placement="'right'" @click="resetExamples()">
          <ArrowPathIcon
            class="h-5 w-5 cursor-pointer text-accent transition-all duration-700 hover:rotate-180"
          />
        </Tooltip>
      </div>
      <Btn @click="testAllExamples()" sm :icon="BeakerIcon"> {{ t("Buttons.TestAgainstAll") }}</Btn>
    </div>

    <section v-for="(example, i) of exampleElements" :key="i" class="relative">
      <div
        class="card-sm my-3 rounded-md border-2 bg-light duration-700"
        :class="{
          'border-light': example.state === 'pending' || example.loading,
          'border-success': example.state === 'solved',
          'border-error': example.state === 'error',
        }"
      >
        <div class="mb-4 flex justify-between">
          <p class="text-heading">{{ t("Headings.Example") }} {{ i + 1 }}</p>
          <div
            v-if="example.state === 'solved' && !example.loading"
            class="flex items-center rounded-md bg-primary px-2 py-1.5 shadow-md"
          >
            <CheckCircleIcon class="mr-2 h-5 w-5 text-accent" />
            <p class="text-sm text-success">
              {{ t("Headings.Solved") }}
            </p>
          </div>
          <InputBtn
            v-else
            secondary
            :icon="PlayIcon"
            :loading="example.loading"
            @click="testExample(example)"
            sm
            class="text-white"
          >
            {{ t("Buttons.Test") }}
          </InputBtn>
        </div>
        <div class="max-sm:space-y-2 sm:flex sm:space-x-4">
          <div class="w-full rounded-md bg-secondary px-4 py-2 text-sm">
            <p class="text-white">
              {{ t("Headings.Input") }}
            </p>
            <p class="whitespace-pre-wrap">{{ example?.input ?? "" }}</p>
          </div>

          <div class="w-full rounded-md bg-secondary px-4 py-2 text-sm">
            <p class="text-white">
              {{ t("Headings.ExpectedOutput") }}
            </p>
            <p class="whitespace-pre-wrap">{{ example?.output ?? "" }}</p>
          </div>
        </div>

        <div
          class="my-4 space-y-3 rounded-md bg-primary px-4 py-2 text-sm"
          v-if="example.state !== 'pending' && !example.loading"
        >
          <div class="flex items-start space-x-3">
            <div class="mt-0.5 min-w-max">
              <component :is="verdictIcons(example.verdict)" class="h-5 w-5" />
            </div>
            <div class="space-y-1">
              <p class="font-semibold">
                {{ exampleVerdictTitle(example) }}
              </p>
              <p v-if="exampleVerdictBody(example)" class="text-body-2 whitespace-pre-wrap text-xs">
                {{ exampleVerdictBody(example) }}
              </p>
            </div>
          </div>

          <div v-if="exampleHasDetails(example)" class="text-xs">
            <button
              class="text-accent hover:underline"
              type="button"
              @click="toggleExampleDetails(example.id)"
            >
              {{
                isExampleDetailsOpen(example.id)
                  ? t("Buttons.HideDetails")
                  : t("Buttons.ShowDetails")
              }}
            </button>
            <div v-if="isExampleDetailsOpen(example.id)" class="text-body-2 mt-2 space-y-3">
              <p v-if="exampleDetailSummary(example)" class="whitespace-pre-wrap">
                {{ exampleDetailSummary(example) }}
              </p>
              <div v-if="example.compile?.stderr">
                <p class="mb-1 font-semibold">{{ t("Headings.CompilerOutput") }}</p>
                <pre class="overflow-x-auto whitespace-pre-wrap rounded-md bg-secondary p-2"
                  >{{ example.compile.stderr }}
                </pre>
              </div>
              <div v-if="example.run?.stderr">
                <p class="mb-1 font-semibold">{{ t("Headings.RuntimeStdErr") }}</p>
                <pre class="overflow-x-auto whitespace-pre-wrap rounded-md bg-secondary p-2"
                  >{{ example.run.stderr }}
                </pre>
              </div>
              <div v-if="example.run?.stdout">
                <p class="mb-1 font-semibold">{{ t("Headings.RuntimeStdOut") }}</p>
                <pre class="overflow-x-auto whitespace-pre-wrap rounded-md bg-secondary p-2"
                  >{{ example.run.stdout }}
                </pre>
              </div>
            </div>
          </div>
        </div>

        <div
          class="my-4 rounded-md bg-primary px-4 py-2 text-sm"
          v-if="!!example?.explanation && !example.loading"
        >
          <p class="mb-2 text-success">{{ t("Headings.Explanation") }}:</p>
          <p class="whitespace-pre-wrap">{{ example?.explanation ?? "" }}</p>
        </div>
      </div>
    </section>
  </div>
</template>

<script lang="ts" setup>
import { decodeApiError } from "~/utils/apiError";
import { codingVerdictKey } from "~/utils/learningExercise";
import { useI18n } from "vue-i18n";
import type { PropType } from "vue";
import type { CodingExampleView } from "~/types/codingChallengeViews";
import {
  ArrowPathIcon,
  CheckCircleIcon,
  BeakerIcon,
  PlayIcon,
  NoSymbolIcon,
  FlagIcon,
  CircleStackIcon,
  DocumentIcon,
  ShieldExclamationIcon,
  PowerIcon,
  ClockIcon,
  XMarkIcon,
} from "@heroicons/vue/24/outline";

const props = defineProps({
  examples: { type: Array as PropType<any>, default: [] },
  code: { type: String, default: "" },
  environment: { type: String, default: "" },
  challengeId: { type: String, default: "" },
  codingChallengeId: { type: String, default: "" },
});

const { t } = useI18n();
const exampleElements = ref<CodingExampleView[]>([]);
const exampleDetails = ref<Record<string, boolean>>({});

// The service runs only a few tests per person at once and refuses the others with a wait.
const busyRetries = 12;
const busySeconds = 10;

// Counts up when the list is reset or replaced; what was sent before then is out of date.
let round = 0;
let testingAll = false;

function endTests() {
  round++;
  testingAll = false;
  exampleElements.value.forEach((example) => {
    example.loading = false;
  });
}

/** What a test sends, as it is at the click. */
function currentAttempt() {
  return {
    challengeId: props.challengeId,
    codingChallengeId: props.codingChallengeId,
    body: { code: props.code, environment: props.environment },
  };
}

/** Sends one example whose `loading` is already set, and again while the service is busy. */
async function sendExample(example: CodingExampleView, attempt: ReturnType<typeof currentAttempt>) {
  const started = round;
  for (let retries = 0; ; retries++) {
    const [success, error] = await testAgainstCodingExample(
      attempt.challengeId,
      attempt.codingChallengeId,
      example.id,
      attempt.body
    );
    if (started !== round) return;
    const { status, code, retryAfter } = decodeApiError(error);
    const busy = !success && status === 429 && code === "coding_execution_busy";
    if (!busy || retries >= busyRetries) {
      example.loading = false;
      success ? successHandler(success, example) : errorHandler(error);
      return;
    }
    await sleep((retryAfter ?? busySeconds) * 1000);
    if (started !== round) return;
  }
}

async function testExample(example: CodingExampleView) {
  if (!example.id) return openSnackbar("info", "Headings.CannotTestForThisExample");
  if (example.loading) return;
  example.loading = true;
  await sendExample(example, currentAttempt());
}

/** One after the other: the first test compiles the code, the others reuse the program. */
async function testAllExamples() {
  if (testingAll) return;
  if (exampleElements.value.some((example) => !example.id))
    openSnackbar("info", "Headings.CannotTestForThisExample");
  const waiting = exampleElements.value.filter((example) => example.id && !example.loading);
  if (!waiting.length) return;
  testingAll = true;
  const started = round;
  const attempt = currentAttempt();
  waiting.forEach((example) => {
    example.loading = true;
  });
  for (const example of waiting) {
    await sendExample(example, attempt);
    if (started !== round) return;
  }
  testingAll = false;
}

function resetExamples() {
  endTests();
  exampleElements.value.map((example: any) => {
    example.state = "pending";
    example.verdict = null;
    example.message = null;
    example.detail = "";
    example.compile = null;
    example.run = null;
    example.stderr = "";
    example.stdout = "";
    exampleDetails.value[String(example.id ?? "")] = false;
  });
}

function successHandler(success: any, element: CodingExampleView) {
  element.verdict = success?.verdict ?? null;
  element.message = success?.message ?? null;
  element.detail = success?.message?.detail ?? "";
  element.compile = success?.compile ?? null;
  element.run = success?.run ?? null;
  element.stderr = success?.run?.stderr ?? success?.compile?.stderr ?? "";
  element.stdout = success?.run?.stdout ?? success?.compile?.stdout ?? "";
  element.state = success?.verdict === "OK" ? "solved" : "error";
  exampleDetails.value[String(element.id)] = false;
}

function errorHandler(error: any) {
  openSnackbar("error", decodeApiError(error).messageKey);
}

function verdictIcons(verdict: string | null) {
  const verdictIconMapping: { [key: string]: any } = {
    COMPILATION_ERROR: NoSymbolIcon,
    INVALID_OUTPUT_FORMAT: FlagIcon,
    MEMORY_LIMIT_EXCEEDED: CircleStackIcon,
    NO_OUTPUT: DocumentIcon,
    OK: CheckCircleIcon,
    PRE_CHECK_FAILED: ShieldExclamationIcon,
    RUNTIME_ERROR: PowerIcon,
    TIME_LIMIT_EXCEEDED: ClockIcon,
    WRONG_ANSWER: XMarkIcon,
  };
  if (!verdict) return NoSymbolIcon;
  const normalized = verdict.startsWith("Error.Verdict.")
    ? verdict.replace("Error.Verdict.", "")
    : verdict;
  return verdictIconMapping[normalized] ?? NoSymbolIcon;
}

function exampleVerdictTitle(example: any) {
  const message = example.message;
  if (message?.title_key) return t(message.title_key);
  return example.verdict ? t(codingVerdictKey(example.verdict)) : "";
}

function exampleVerdictBody(example: any) {
  const message = example.message;
  if (!message?.body_key) return "";
  const params = message.body_params ?? {};
  return t(message.body_key, params);
}

function exampleDetailSummary(example: any) {
  return example.message?.detail ?? "";
}

function exampleHasDetails(example: any) {
  return (
    !!exampleDetailSummary(example) ||
    !!example.compile?.stderr ||
    !!example.run?.stderr ||
    !!example.run?.stdout
  );
}

function toggleExampleDetails(id: string) {
  const key = String(id ?? "");
  exampleDetails.value[key] = !exampleDetails.value[key];
}

function isExampleDetailsOpen(id: string) {
  const key = String(id ?? "");
  return !!exampleDetails.value[key];
}

watch(
  () => props.examples,
  (newValue: any) => {
    endTests();
    if (!newValue.length) return;
    exampleElements.value = newValue.map((element: any) => {
      exampleDetails.value[String(element.id ?? "")] = false;
      return {
        ...element,
        state: "pending",
        verdict: null,
        message: null,
        detail: "",
        compile: null,
        run: null,
        stdout: "",
        stderr: "",
        loading: false,
      };
    });
  }
);
watch([() => props.challengeId, () => props.codingChallengeId], endTests);
onBeforeUnmount(endTests);
</script>
