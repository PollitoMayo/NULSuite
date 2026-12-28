<script setup lang="ts">
import { withBase } from "vitepress";
import { renderMarkdown, type Message } from "../../data/discord";
import DiscordButtons from "./DiscordButtons.vue";

defineProps<{ message: Message }>();
const emit = defineEmits<{ go: [to: string] }>();
</script>

<template>
  <div class="dc-message" :class="{ ephemeral: message.ephemeral }">
    <div v-if="message.command" class="dc-context">
      <b>{{ message.command.user }}</b> ha utilizado <span class="dc-mention">/{{ message.command.name }}</span>
    </div>
    <div v-if="message.replyTo" class="dc-context">
      <b>{{ message.replyTo.user }}</b> {{ message.replyTo.text }}
    </div>

    <div v-if="message.user" class="dc-avatar" aria-hidden="true">{{ message.user[0] }}</div>
    <img v-else class="dc-avatar" :src="withBase('/bell.png')" alt="">

    <div class="dc-body">
      <div class="dc-author">
        <b>{{ message.user ?? "B.E.L.L." }}</b>
        <span v-if="!message.user" class="dc-tag">APP</span>
      </div>

      <div v-if="message.content" class="dc-text" v-html="renderMarkdown(message.content)" />

      <div v-if="message.container" class="dc-container" :style="{ '--bar': message.container.color }">
        <template v-for="(block, i) in message.container.blocks" :key="i">
          <div v-if="block.type === 'text'" class="dc-text" v-html="renderMarkdown(block.text)" />
          <hr v-else-if="block.type === 'separator'">
          <div v-else-if="block.type === 'section'" class="dc-section">
            <div class="dc-text" v-html="renderMarkdown(block.text)" />
            <DiscordButtons :buttons="[block.button]" @go="emit('go', $event)" />
          </div>
          <DiscordButtons v-else :buttons="block.buttons" @go="emit('go', $event)" />
        </template>
      </div>

      <div v-if="message.embed" class="dc-embed" :style="{ '--bar': message.embed.color }">
        <div v-if="message.embed.author" class="dc-embed-author">
          <span class="dc-avatar small" aria-hidden="true">{{ message.embed.author[0] }}</span>{{ message.embed.author }}
        </div>
        <div v-if="message.embed.title" class="dc-embed-title">{{ message.embed.title }}</div>
        <div v-if="message.embed.description" class="dc-text" v-html="renderMarkdown(message.embed.description)" />
        <div v-for="f in message.embed.fields" :key="f.name" class="dc-field">
          <b>{{ f.name }}</b>
          <div class="dc-text" v-html="renderMarkdown(f.value)" />
        </div>
        <div v-if="message.embed.footer" class="dc-footer">{{ message.embed.footer }}</div>
      </div>

      <DiscordButtons v-if="message.buttons" :buttons="message.buttons" @go="emit('go', $event)" />

      <div v-if="message.select" class="dc-select">
        <div class="dc-select-head">{{ message.select.placeholder }}<span aria-hidden="true">⌄</span></div>
        <button
          v-for="o in message.select.options"
          :key="o"
          type="button"
          @click="message.select.to && emit('go', message.select.to)"
        >{{ o }}</button>
      </div>

      <div v-if="message.menu" class="dc-menu">
        <div class="dc-menu-list">
          <span v-for="item in message.menu.items" :key="item">{{ item }}</span>
        </div>
        <div class="dc-menu-list">
          <button type="button" @click="message.menu.to && emit('go', message.menu.to)">{{ message.menu.active }}</button>
        </div>
      </div>

      <div v-if="message.ephemeral" class="dc-ephemeral">👁 Solo tú puedes ver esto</div>
    </div>
  </div>
</template>
