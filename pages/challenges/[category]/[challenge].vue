<!--
❌ Responsive UI
✅ Page Title
✅ Translation
❌ Animation
✅ middleware

✅ Tested on chrome
✅ Tested on firefox
✅ Tested on safari
❌ Tested on android mobile
❌ Tested on apple mobile

✅ Handle loading if data already exists
✅ Handle loading if data is empty
✅ Display data
✅ Handle empty state

✅ Api implemented
-->
<template>
  <div>
    <section v-if="hearts == 0" class="flex justify-end px-8 pt-3">
      <UserCoins />
    </section>
    <main
      class="md:h-screen-inner card grid grid-cols-1 grid-rows-[auto_auto_auto_minmax(0,70vh)] gap-card md:grid-cols-2 md:grid-rows-[auto_minmax(0,1fr)]"
    >
      <Head>
        <Title>Solve Challenge - {{ challenge?.title ?? "" }}</Title>
      </Head>

      <header class="items-items flex w-fit gap-card">
        <div>
          <template v-for="(path, i) of breadcrumbs" :key="i">
            <NuxtLink v-if="path.to" :to="path.to" class="text-body-2 inline-block">
              {{ t(path.label) }}
            </NuxtLink>
            <h1 v-else class="text-heading-2 inline-block capitalize">
              {{ t(path.label) }}
            </h1>

            <span v-if="Number(i) < breadcrumbs.length - 1" class="mx-3 text-accent"> / </span>
          </template>
        </div>
        <p class="h-fit w-fit rounded bg-warning px-3 py-1 text-primary">
          {{ t("Headings.Active") }}
        </p>
      </header>

      <div class="h-fit w-fit bg-secondary style-box"></div>

      <aside
        class="card grid grid-cols-1 overflow-auto bg-secondary pt-card-sm style-card gap-card"
      >
        <ChallengesItemSubmission
          :data="challenge"
          :challengeId="challengeID"
          :codingChallengeId="codingChallengeId"
        />
        <ChallengesItemDescription :data="codingChallenge" />
        <ChallengesItemExamples
          :code="code"
          :environment="environment"
          :examples="examples"
          :challengeId="challengeID"
          :codingChallengeId="codingChallengeId"
        />
      </aside>

      <ChallengesCodeEditor
        :challengeId="challengeID"
        :codingChallengeId="codingChallengeId"
        :showButtons="true"
        @environment="environment = $event"
        :selectedLanguage="environment"
        v-model="code"
        :xp="xp"
      />
    </main>
  </div>
</template>

<script lang="ts">
import { useI18n } from "vue-i18n";
import {
  getSubmissions,
  getSubmission,
  getCodingChallenge,
  useCodingChallenge,
  getExamples,
  useCodingExamples,
} from "~~/composables/codingChallenges";

definePageMeta({
  layout: "inner",
  middleware: ["auth"],
});

export default {
  head: {
    title: "Solve Challenge",
  },
  setup() {
    const { t } = useI18n();
    const isSolved = ref(false);
    const loading = ref(true);
    const challenge = useChallenge();
    const category = useChallengeCategory();
    const codingChallenge: any = useCodingChallenge();
    const examples: any = useCodingExamples();
    const environment = ref();
    const allCodingChallenges: Ref<import("~/types/codingChallengeViews").CodingTaskView[]> =
      useAllCodingChallengesInATask();
    const route = useRoute();
    const code = ref("// write your code here");
    const breadcrumbs = computed(() => {
      return [
        {
          label: "Headings.Challenges",
          to: "/challenges/all",
        },
        {
          label: category.value?.title ?? "",
          to: `/challenges/all?category=${category.value?.id ?? ""}&challenge=${
            challenge.value?.id ?? ""
          }`,
        },
        {
          label: challenge.value?.title ?? "",
        },
      ];
    });
    const categoryID = computed((): string => {
      return <string>route?.params?.category ?? "";
    });
    const codingChallengeId: any = computed(() => {
      return route.query?.codingChallenge ?? "";
    });
    const challengeID = computed((): string => {
      return <string>route?.params?.challenge ?? "";
    });
    // XP is credited to the skills of a challenge; without a skill there is none to show.
    // Both states are shared between pages, so only the answers for this page count.
    const xp = computed((): number => {
      if (challenge.value?.id !== challengeID.value || !challenge.value.skills?.length) return 0;
      if (codingChallenge.value?.id !== codingChallengeId.value) return 0;
      return codingChallenge.value.xp ?? 0;
    });
    const heartInfo: any = useHeartInfo();
    const hearts = computed(() => {
      return heartInfo.value?.hearts ?? 0;
    });

    onMounted(async () => {
      await Promise.all([
        getChallengeCategory(categoryID.value),
        getChallenge(categoryID.value, challengeID.value),
        getSubmissions(challengeID.value, codingChallengeId.value),
        getCodingChallenge(challengeID.value, codingChallengeId.value),
        getExamples(challengeID.value, codingChallengeId.value),
        getHearts(),
        getBalance(),
      ]);
      loading.value = false;
    });
    return {
      t,
      loading,
      challenge,
      category,
      breadcrumbs,
      code,
      environment,
      allCodingChallenges,
      codingChallengeId,
      challengeID,
      codingChallenge,
      xp,
      examples,
      isSolved,
      hearts,
    };
  },
};
</script>

<style scoped></style>
