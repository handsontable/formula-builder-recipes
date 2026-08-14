import { onBeforeUnmount, onMounted } from "vue";

export function useAgThemeMode(): void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");

  function applyThemeMode(): void {
    document.documentElement.dataset.agThemeMode = media.matches ? "dark" : "light";
  }

  onMounted(() => {
    applyThemeMode();
    media.addEventListener("change", applyThemeMode);
  });

  onBeforeUnmount(() => {
    media.removeEventListener("change", applyThemeMode);
  });
}
