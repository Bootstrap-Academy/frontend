<template>
  <div class="group relative mb-4 cursor-pointer rounded-md bg-secondary p-4 xl:p-5">
    <section>
      <article class="flex justify-between gap-3">
        <p v-if="!!codingChallenge?.description" class="tight text-accent sm:w-3/4">
          <Markdown as="span" :source="codingChallenge?.description ?? ''"></Markdown>
        </p>

        <ArrowRightIcon
          v-if="!codingChallenge.solved"
          class="h-6 w-6 text-accent transition-all duration-500 group-hover:translate-x-1"
        />

        <p
          @click="feedback($event)"
          class="text-success transition-all hover:scale-110"
          v-if="
            codingChallenge?.solved &&
            !!!codingChallenge?.rated &&
            user?.id != codingChallenge?.creator
          "
        >
          {{ t("Headings.Feedback") }}
        </p>
      </article>

      <article v-if="xp > 0" class="flex gap-3">
        <p class="text-sm">{{ t("Headings.XP") }}:{{ xp }}</p>
      </article>

      <section v-if="codingChallenge?.solved" class="absolute -right-1 -top-1">
        <CheckIcon class="h-5 w-5 rounded-full bg-accent p-0.5 text-white" />
      </section>
    </section>

    <DialogSlot
      v-if="dialogCodingChallengeFeedback"
      :label="'Headings.Feedback'"
      :propClass="'modal-width-lg lg:modal-width-sm'"
      :show="dialogSlot"
      @closeFunction="dialogClosed()"
    >
      <CodingChallengeModalFeedback
        @submitted="codingChallenge.rated = true"
        :challengeId="codingChallenge.task_id"
        :codingChallengeId="codingChallenge.id"
      />
    </DialogSlot>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import { ArrowRightIcon, CheckIcon, LockClosedIcon } from "@heroicons/vue/24/outline";

export default defineComponent({
  props: {
    codingChallenge: { type: Object, default: null },
    // Only what solving credits; without it there is no XP line.
    xp: { type: Number, default: 0 },
  },
  components: { ArrowRightIcon, CheckIcon, LockClosedIcon },

  setup() {
    const { t } = useI18n();
    const dialogCodingChallengeFeedback: any = useDialogCodingChallengeFeedback();
    const dialogSlot = useDialogSlot();
    const user: any = useUser();

    function feedback(event: any) {
      event.stopPropagation();
      dialogSlot.value = true;
      dialogCodingChallengeFeedback.value = true;
    }

    function dialogClosed() {
      dialogCodingChallengeFeedback.value = false;
      dialogSlot.value = false;
    }

    return {
      t,
      feedback,
      dialogCodingChallengeFeedback,
      dialogSlot,
      dialogClosed,
      user,
    };
  },
});
</script>

<style scoped></style>
