import "@fontsource-variable/unbounded";
import type { Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";
import CommandHeader from "./components/CommandHeader.vue";
import CommandOptions from "./components/CommandOptions.vue";
import HomePage from "./components/HomePage.vue";
import Preview from "./components/Preview.vue";
import "./site.css";
import "./discord.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("CommandHeader", CommandHeader);
    app.component("CommandOptions", CommandOptions);
    app.component("HomePage", HomePage);
    app.component("Preview", Preview);
  },
} satisfies Theme;
