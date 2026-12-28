<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from "vue";
import { withBase } from "vitepress";
import { greeting, infoTexts, questions } from "../../data/bell";
import type { Message } from "../../data/discord";
import DiscordMessage from "./DiscordMessage.vue";

const messages = ref<Message[]>([{ content: greeting }]);
const typing = ref(false);
const draft = ref("");
const log = ref<HTMLElement>();
let last = greeting;
let timer: ReturnType<typeof setTimeout> | undefined;

async function scrollToEnd() {
  await nextTick();
  log.value?.scrollTo({ top: log.value.scrollHeight });
}

/** Una frase de /info distinta de la anterior. */
function randomInfo(): string {
  const others = infoTexts.filter((t) => t !== last);
  return others[Math.floor(Math.random() * others.length)];
}

function say(text: string, answer = randomInfo()) {
  if (typing.value) return;
  messages.value.push({ user: "Héroe", content: text });
  typing.value = true;
  scrollToEnd();
  timer = setTimeout(() => {
    last = answer;
    typing.value = false;
    messages.value.push({ content: answer });
    scrollToEnd();
  }, 900);
}

function send() {
  const text = draft.value.trim();
  if (!text || typing.value) return;
  draft.value = "";
  say(text);
}

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="bell">
    <header class="bell-top">
      <img :src="withBase('/bell.png')" alt="" width="176" height="176">
      <div>
        <h1>B.E.L.L.</h1>
        <p>La única e indiscutible IA de la ciudad del olvido</p>
      </div>
    </header>

    <div class="dc">
      <div ref="log" class="bell-log" role="log" aria-label="Conversación con B.E.L.L." tabindex="0">
        <DiscordMessage v-for="(m, i) in messages" :key="i" :message="m" />
        <div v-if="typing" class="bell-typing">B.E.L.L. está escribiendo…</div>
      </div>

      <div class="bell-questions">
        <button v-for="q in questions" :key="q.ask" type="button" :disabled="typing" @click="say(q.ask, q.answer)">{{ q.ask }}</button>
      </div>

      <form class="bell-form" @submit.prevent="send">
        <input v-model="draft" type="text" maxlength="300" placeholder="Escríbele a B.E.L.L." aria-label="Mensaje para B.E.L.L." autocomplete="off">
        <button type="submit" :disabled="typing || !draft.trim()">Enviar</button>
      </form>
    </div>
  </div>
</template>
