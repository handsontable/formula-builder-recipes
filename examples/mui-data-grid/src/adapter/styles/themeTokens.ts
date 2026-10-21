import { createStyleInjector } from "hyperformula-ui";
import type { MuiThemeLike } from "../types";

function asCssLength(value: number | string): string {
  return typeof value === "number" ? `${value}px` : value;
}

const GRID_BODY_PAPER_SHARE = "95%";
const GRID_PANEL_PAPER_SHARE = "90%";

function elevatedPaper(theme: MuiThemeLike, paperShare: string): string {
  const paper = theme.palette.background.paper;

  if (theme.palette.mode !== "dark") {
    return paper;
  }

  return `color-mix(in srgb, ${paper} ${paperShare}, #fff)`;
}

export function buildThemeTokens(theme: MuiThemeLike): Record<string, string> {
  const gridBody = theme.palette.DataGrid?.bg ?? elevatedPaper(theme, GRID_BODY_PAPER_SHARE);
  const panelSurface = elevatedPaper(theme, GRID_PANEL_PAPER_SHARE);

  return {
    "--hfe-color-focus-ring": theme.palette.primary.main,
    "--hfe-formula-bar-input-focus-ring": theme.palette.primary.main,
    "--hfe-color-foreground": theme.palette.text.primary,
    "--hfe-color-background": gridBody,
    "--hfe-color-highlight": theme.palette.action.hover,
    "--hfe-menu-background": panelSurface,
    "--hfe-color-border": theme.palette.divider,
    "--hfe-menu-kbd-row-border-width": "0",
    "--hfe-menu-padding-horizontal": "0",
    "--hfe-menu-padding-vertical": "8px",
    "--hfe-menu-item-padding-horizontal": "16px",
    "--hfe-menu-item-padding-vertical": "6px",
    "--hfe-menu-item-border-radius": "0",
    "--hfe-menu-chip-background": theme.palette.primary.main,
    "--hfe-menu-chip-foreground": panelSurface,
    "--hfe-menu-border-radius": asCssLength(theme.shape.borderRadius),
    "--hfe-menu-close-bg": gridBody,
    "--hfe-menu-close-hover-bg": `color-mix(in srgb, ${theme.palette.text.primary} 8%, ${gridBody})`,
    "--hfe-border-radius": asCssLength(theme.shape.borderRadius),
    "--hfe-border-width-focus": "1px",
    "--hfe-padding-horizontal": "10px",
    "--hfe-font-family": theme.typography.fontFamily ?? "",
    "--hfe-font-size": `${theme.typography.fontSize}px`,
    "--hfe-menu-shadow":
      "var(--hfe-shadow-x) var(--hfe-shadow-y) var(--hfe-shadow-blur) var(--hfe-color-shadow)",
    "--hfe-color-shadow": `color-mix(in srgb, ${theme.palette.common.black} var(--hfe-shadow-opacity), transparent)`,
    "--hfe-shadow-y": "5px",
    "--hfe-shadow-blur": "46px",
    "--hfe-shadow-opacity": "8%",
    "--hfe-formula-bar-background": gridBody,
    "--hfe-formula-bar-foreground": theme.palette.text.primary,
    "--hfe-formula-bar-border": theme.palette.divider,
    "--hfe-formula-bar-border-radius": asCssLength(theme.shape.borderRadius),
    "--hfe-editor-color-border": theme.palette.primary.main,
  };
}

export const MUI_THEME_CLASS = "hfe-mui-theme";

export function injectThemeStyles(theme: MuiThemeLike): () => void {
  const declarations = Object.entries(buildThemeTokens(theme))
    .map(([name, value]) => `${name}:${value};`)
    .join("");
  const injector = createStyleInjector(
    "data-hfe-mui-theme",
    `.${MUI_THEME_CLASS}{${declarations}}`,
  );

  injector.inject();

  return () => injector.release();
}
