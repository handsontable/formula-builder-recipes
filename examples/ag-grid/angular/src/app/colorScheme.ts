export type ThemeMode = "light" | "dark";

export interface ColorSchemeWatcher {
  dispose(): void;
}

function modeFor(matches: boolean): ThemeMode {
  return matches ? "dark" : "light";
}

export function watchColorScheme(
  query: MediaQueryList,
  onChange: (mode: ThemeMode) => void,
): ColorSchemeWatcher {
  const listener = (): void => onChange(modeFor(query.matches));

  query.addEventListener("change", listener);
  onChange(modeFor(query.matches));

  return {
    dispose(): void {
      query.removeEventListener("change", listener);
    },
  };
}
