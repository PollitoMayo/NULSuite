<script setup lang="ts">
import { computed } from "vue";
import { commands } from "../../data/commands";

const props = defineProps<{ name: string }>();

const cmd = computed(() => {
  const found = commands.find((c) => c.slug === props.name);
  if (!found) throw new Error(`Falta "${props.name}" en commands.ts`);
  return found;
});
</script>

<template>
  <dl class="cmd-facts">
    <div><dt>Quién puede usarlo</dt><dd>{{ cmd.who }}</dd></div>
    <div><dt>Quién ve la respuesta</dt><dd>{{ cmd.seenBy }}</dd></div>
  </dl>
</template>
