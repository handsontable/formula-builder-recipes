import type { JSX } from "react";
import { useCallback } from "react";
import type { MuiDataGridAdapter } from "../adapter/muiDataGridAdapter";

export interface FormulaEditCellProps {
  adapter: MuiDataGridAdapter | null;
}

export function FormulaEditCell({ adapter }: FormulaEditCellProps): JSX.Element {
  const mountRef = useCallback(
    (element: HTMLDivElement | null) => {
      if (element === null) {
        adapter?.notifyEditUnmount();

        return;
      }

      adapter?.notifyEditMount(element);
    },
    [adapter],
  );

  return <div className="hfe-mui-edit-mount" ref={mountRef} />;
}
