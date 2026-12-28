<script setup lang="ts">
import { withBase } from "vitepress";
import { groups } from "../../data/commands";
import Preview from "./Preview.vue";
</script>

<template>
  <div class="home">
    <header class="home-hero">
      <div>
        <h1>Comandos de NUL</h1>
        <p>Qué hace cada comando del bot y cómo se ve en Discord. Las vistas previas funcionan: pulsa sus botones.</p>
      </div>
      <Preview name="tienda" />
    </header>

    <section v-for="g in groups" :key="g.name" class="home-group">
      <h2>{{ g.name }}</h2>
      <ul>
        <li v-for="c in g.commands" :key="c.slug">
          <a :href="withBase(`/comandos/${c.slug}`)">
            <span class="home-emoji" aria-hidden="true">{{ c.emoji }}</span>
            <span><b>{{ c.title }}</b><small>{{ c.description }}</small></span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>
