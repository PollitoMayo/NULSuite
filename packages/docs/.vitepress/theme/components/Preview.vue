<script setup lang="ts">
import { computed, ref } from "vue";
import { previews } from "../../data/previews";
import DiscordMessage from "./DiscordMessage.vue";

const props = defineProps<{ name: string }>();

const scenes = computed(() => {
  const found = previews[props.name];
  if (!found) throw new Error(`No hay vista previa para "${props.name}" en previews.ts`);
  return found;
});
const current = ref(scenes.value[0].id);
const scene = computed(() => scenes.value.find((s) => s.id === current.value) ?? scenes.value[0]);
</script>

<template>
  <figure class="preview">
    <div v-if="scenes.length > 1" class="preview-tabs" role="group" aria-label="Situaciones">
      <button
        v-for="s in scenes"
        :key="s.id"
        type="button"
        :aria-pressed="s.id === scene.id"
        @click="current = s.id"
      >{{ s.label }}</button>
    </div>

    <div class="dc" aria-live="polite">
      <DiscordMessage
        v-for="(m, i) in scene.messages"
        :key="`${scene.id}-${i}`"
        :message="m"
        @go="current = $event"
      />

      <div v-if="scene.modal" class="dc-modal">
        <div class="dc-modal-title">{{ scene.modal.title }}</div>
        <div v-for="f in scene.modal.fields" :key="f.label" class="dc-modal-field">
          <b>{{ f.label }}</b>
          <span>{{ f.value ?? f.placeholder }}</span>
        </div>
        <div class="dc-modal-actions">
          <button type="button" class="dc-button primary live" @click="scene.modal.to && (current = scene.modal.to)">Enviar</button>
        </div>
      </div>

      <div v-if="scene.composer" class="dc-composer-wrap">
        <div v-if="scene.composer.suggestions" class="dc-suggestions">
          <button
            v-for="s in scene.composer.suggestions"
            :key="s.label"
            type="button"
            @click="s.to && (current = s.to)"
          >{{ s.label }}</button>
        </div>
        <div class="dc-composer">
          <span class="dc-command">/{{ scene.composer.command }}</span>
          <span v-for="o in scene.composer.options" :key="o.name" class="dc-option" :class="{ empty: !o.value }">
            <b>{{ o.name }}</b><i>{{ o.value ?? "" }}</i>
          </span>
        </div>
      </div>
    </div>

    <figcaption>{{ scene.caption }}</figcaption>
  </figure>
</template>
