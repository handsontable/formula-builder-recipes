import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createTheme } from "@mui/material/styles";
import { describe, expect, it } from "vitest";
import {
  MUI_THEME_CLASS,
  buildThemeTokens,
  injectThemeStyles,
} from "../../src/adapter/styles/themeTokens";

const STYLES_CSS_PATH = resolve(process.cwd(), "src/styles.css");

describe("buildThemeTokens", () => {
  it("maps light-theme palette to --hfe-* tokens", () => {
    const theme = createTheme();
    const tokens = buildThemeTokens(theme);

    expect(tokens["--hfe-color-focus-ring"]).toBe(theme.palette.primary.main);
    expect(tokens["--hfe-color-background"]).toBe(theme.palette.background.paper);
    expect(tokens["--hfe-color-highlight"]).toBe(theme.palette.action.hover);
    expect(tokens["--hfe-menu-background"]).toBe(theme.palette.background.paper);
    expect(tokens["--hfe-menu-close-bg"]).toBe(theme.palette.background.paper);
    expect(tokens["--hfe-menu-close-hover-bg"]).toBe(
      `color-mix(in srgb, ${theme.palette.text.primary} 8%, ${theme.palette.background.paper})`,
    );
    expect(tokens["--hfe-color-border"]).toBe(theme.palette.divider);
    expect(tokens["--hfe-menu-border-radius"]).toBe(`${theme.shape.borderRadius}px`);
    expect(tokens["--hfe-border-radius"]).toBe(`${theme.shape.borderRadius}px`);
  });

  it("pins the editor box and shadow to the Figma editor variables", () => {
    const theme = createTheme();
    const tokens = buildThemeTokens(theme);

    expect(tokens["--hfe-border-width-focus"]).toBe("1px");
    expect(tokens["--hfe-menu-shadow"]).toBe(
      "var(--hfe-shadow-x) var(--hfe-shadow-y) var(--hfe-shadow-blur) var(--hfe-color-shadow)",
    );
    expect(tokens["--hfe-color-shadow"]).toBe(
      `color-mix(in srgb, ${theme.palette.common.black} var(--hfe-shadow-opacity), transparent)`,
    );
    expect(tokens["--hfe-shadow-y"]).toBe("5px");
    expect(tokens["--hfe-shadow-blur"]).toBe("46px");
    expect(tokens["--hfe-shadow-opacity"]).toBe("8%");
  });

  it("never declares vertical padding tokens the static sheet owns; horizontal padding is token-owned per the original", () => {
    const tokens = buildThemeTokens(createTheme());

    expect(tokens["--hfe-padding-vertical"]).toBeUndefined();
    expect(tokens["--hfe-padding-horizontal"]).toBe("10px");
    expect(tokens["--hfe-formula-bar-padding-vertical"]).toBeUndefined();

    const css = readFileSync(STYLES_CSS_PATH, "utf8");

    expect(css).toContain(".hfe-mui-edit-overlay {");
  });

  it("keeps caret and secondary foreground on core primitives per the Figma bindings", () => {
    const tokens = buildThemeTokens(createTheme());

    expect(tokens["--hfe-color-caret"]).toBeUndefined();
    expect(tokens["--hfe-color-foreground-secondary"]).toBeUndefined();
  });

  it("keeps menus borderless and full-bleed per the design", () => {
    const theme = createTheme();
    const tokens = buildThemeTokens(theme);

    expect(tokens["--hfe-menu-border-width"]).toBeUndefined();
    expect(tokens["--hfe-menu-border-color"]).toBeUndefined();
    expect(tokens["--hfe-menu-kbd-row-border-width"]).toBe("0");
    expect(tokens["--hfe-menu-padding-horizontal"]).toBe("0");
    expect(tokens["--hfe-menu-padding-vertical"]).toBe("8px");
    expect(tokens["--hfe-menu-item-padding-horizontal"]).toBe("16px");
    expect(tokens["--hfe-menu-item-padding-vertical"]).toBe("6px");
    expect(tokens["--hfe-menu-item-border-radius"]).toBe("0");
  });

  it("leaves the kbd chip on the core primitive default (Figma binds it to core/highlight)", () => {
    const tokens = buildThemeTokens(createTheme());

    expect(tokens["--hfe-menu-kbd-row-chip-color"]).toBeUndefined();
  });

  it("keeps accent and error on core defaults so example/match text stays the core accent", () => {
    const theme = createTheme();
    const tokens = buildThemeTokens(theme);

    expect(tokens["--hfe-color-accent"]).toBeUndefined();
    expect(tokens["--hfe-color-error"]).toBeUndefined();
  });

  it("maps the root-aliased derived tokens directly so container overrides reach them", () => {
    const theme = createTheme();
    const tokens = buildThemeTokens(theme);

    expect(tokens["--hfe-formula-bar-background"]).toBe(theme.palette.background.paper);
    expect(tokens["--hfe-formula-bar-foreground"]).toBe(theme.palette.text.primary);
    expect(tokens["--hfe-formula-bar-border"]).toBe(theme.palette.divider);
    expect(tokens["--hfe-formula-bar-border-radius"]).toBe(`${theme.shape.borderRadius}px`);
    expect(tokens["--hfe-editor-color-border"]).toBe(theme.palette.primary.main);
    expect(tokens["--hfe-menu-chip-background"]).toBe(theme.palette.primary.main);
    expect(tokens["--hfe-menu-chip-foreground"]).toBe(theme.palette.background.paper);
  });

  it("elevates dark-mode surfaces the way DataGrid's material variables do", () => {
    const dark = createTheme({ palette: { mode: "dark" } });
    const tokens = buildThemeTokens(dark);
    const paper = dark.palette.background.paper;

    expect(tokens["--hfe-color-foreground"]).toBe(dark.palette.text.primary);
    expect(tokens["--hfe-color-background"]).toBe(`color-mix(in srgb, ${paper} 95%, #fff)`);
    expect(tokens["--hfe-formula-bar-background"]).toBe(`color-mix(in srgb, ${paper} 95%, #fff)`);
    expect(tokens["--hfe-menu-background"]).toBe(`color-mix(in srgb, ${paper} 90%, #fff)`);
    expect(tokens["--hfe-menu-chip-foreground"]).toBe(`color-mix(in srgb, ${paper} 90%, #fff)`);
    expect(tokens["--hfe-menu-close-bg"]).toBe(`color-mix(in srgb, ${paper} 95%, #fff)`);
    expect(tokens["--hfe-menu-close-hover-bg"]).toBe(
      `color-mix(in srgb, ${dark.palette.text.primary} 8%, color-mix(in srgb, ${paper} 95%, #fff))`,
    );
  });

  it("prefers the palette.DataGrid.bg override for the grid-body surface", () => {
    const dark = createTheme({ palette: { mode: "dark" } });
    const themed = { ...dark, palette: { ...dark.palette, DataGrid: { bg: "#123456" } } };
    const tokens = buildThemeTokens(themed);

    expect(tokens["--hfe-color-background"]).toBe("#123456");
    expect(tokens["--hfe-menu-background"]).toBe(
      `color-mix(in srgb, ${dark.palette.background.paper} 90%, #fff)`,
    );

    const light = createTheme();
    const lightThemed = { ...light, palette: { ...light.palette, DataGrid: { bg: "#654321" } } };

    expect(buildThemeTokens(lightThemed)["--hfe-color-background"]).toBe("#654321");
  });
});

describe("overlay host positioning", () => {
  it("makes the virtual scroller content a positioning context so highlights anchor to it", () => {
    const css = readFileSync(STYLES_CSS_PATH, "utf8");

    expect(css).toContain(".MuiDataGrid-virtualScrollerContent {\n  position: relative;\n}");
  });
});

describe("injectThemeStyles", () => {
  it("injects a class-scoped style rule and the remover clears it", () => {
    const theme = createTheme();
    const remove = injectThemeStyles(theme);
    const styleEl = document.head.querySelector("style[data-hfe-mui-theme]");

    expect(styleEl?.textContent).toContain(`.${MUI_THEME_CLASS}{`);
    expect(styleEl?.textContent).toContain(`--hfe-color-focus-ring:${theme.palette.primary.main};`);
    remove();
    expect(document.head.querySelector("style[data-hfe-mui-theme]")).toBeNull();
  });
});
