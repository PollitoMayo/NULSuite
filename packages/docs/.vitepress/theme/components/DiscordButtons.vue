<script setup lang="ts">
import type { Button } from "../../data/discord";

defineProps<{ buttons: Button[] }>();
const emit = defineEmits<{ go: [to: string] }>();
</script>

<template>
  <div class="dc-buttons">
    <button
      v-for="(b, i) in buttons"
      :key="i"
      type="button"
      class="dc-button"
      :class="[b.style ?? 'secondary', { live: b.to && !b.disabled }]"
      :disabled="b.disabled || !b.to"
      :data-off="b.disabled || undefined"
      @click="b.to && emit('go', b.to)"
    >
      <span v-if="b.emoji">{{ b.emoji }}</span>
      <span v-if="b.label">{{ b.label }}</span>
    </button>
  </div>
</template>
