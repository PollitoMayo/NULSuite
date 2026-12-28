import { defineConfig } from "vitepress";
import { groups } from "./data/commands";

export default defineConfig({
  lang: "es",
  title: "NUL",
  description: "Qué hace cada comando del bot de NUL y cómo se ve en Discord",
  cleanUrls: true,
  appearance: "dark",
  srcExclude: ["README.md"],
  head: [["link", { rel: "icon", type: "image/png", href: "/nul-logo.png" }]],
  themeConfig: {
    logo: "/nul-logo.png",
    nav: [{ text: "Comandos", link: "/comandos/info", activeMatch: "/comandos/" }],
    sidebar: groups.map((g) => ({
      text: g.name,
      items: [
        ...g.commands.map((c) => ({ text: `${c.emoji} ${c.title}`, link: `/comandos/${c.slug}` })),
        ...(g.name === "Moderación"
          ? [
              { text: "📍 Canal asignado", link: "/canal-asignado" },
              { text: "🔧 Si un comando no aparece", link: "/activar" },
            ]
          : []),
      ],
    })),
    editLink: {
      pattern: "https://github.com/PollitoMayo/NULSuite/edit/main/packages/docs/:path",
      text: "Editar esta página en GitHub",
    },
    search: {
      provider: "local",
      options: {
        translations: {
          button: { buttonText: "Buscar", buttonAriaLabel: "Buscar" },
          modal: {
            noResultsText: "Sin resultados para",
            resetButtonTitle: "Borrar búsqueda",
            displayDetails: "Mostrar detalles",
            footer: { selectText: "abrir", navigateText: "moverse", closeText: "cerrar" },
          },
        },
      },
    },
    outline: { label: "En esta página" },
    docFooter: { prev: "Anterior", next: "Siguiente" },
    darkModeSwitchLabel: "Apariencia",
    lightModeSwitchTitle: "Cambiar a modo claro",
    darkModeSwitchTitle: "Cambiar a modo oscuro",
    sidebarMenuLabel: "Menú",
    returnToTopLabel: "Volver arriba",
    notFound: {
      title: "Página no encontrada",
      quote: "Puede que el enlace esté mal escrito o que la página se haya movido.",
      linkText: "Ir al inicio",
      linkLabel: "Ir al inicio",
    },
  },
});
