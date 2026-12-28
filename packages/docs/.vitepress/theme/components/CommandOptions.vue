<script setup lang="ts">
import { computed } from "vue";
import { commands } from "../../data/commands";

const props = defineProps<{ name: string }>();
const options = computed(() => commands.find((c) => c.slug === props.name)?.options ?? []);
</script>

<template>
  <table>
    <thead><tr><th>Opción</th><th>Qué es</th><th>Valores</th></tr></thead>
    <tbody>
      <tr v-for="o in options" :key="o.name">
        <td><code>{{ o.name }}</code><br><small>{{ o.required ? "Obligatoria" : "Opcional" }}</small></td>
        <td>{{ o.description }}</td>
        <td>{{ o.limits ?? "—" }}</td>
      </tr>
    </tbody>
  </table>
</template>
