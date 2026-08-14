import { useEffect } from "react";
import { themeTokensEqual } from "../adapter/equality";
import { injectThemeStyles } from "../adapter/styles";
import type { MuiThemeLike } from "../adapter/types";
import { useStableValue } from "./useStableValue";

export function useThemeSync(theme: MuiThemeLike | undefined): void {
  const stableTheme = useStableValue(theme, themeTokensEqual);

  useEffect(() => {
    if (stableTheme === undefined) {
      return;
    }

    return injectThemeStyles(stableTheme);
  }, [stableTheme]);
}
