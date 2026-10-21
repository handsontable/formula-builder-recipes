import { FormulaBuilder } from "hyperformula-ui";
import { useEffect, useReducer, useRef } from "react";
import { GridStateReader, resolveSheetId } from "../adapter/bridge";
import { deepEqual } from "../adapter/equality";
import { MuiDataGridAdapter } from "../adapter/muiDataGridAdapter";
import { MUI_THEME_CLASS } from "../adapter/styles";
import type { MuiColDefLike } from "../adapter/types";
import { scheduleApiRetry } from "./scheduleRetry";
import type { BuilderInstances, UseFormulaBuilderOptions } from "./types";
import { useStableValue } from "./useStableValue";

export interface BuilderLifecycleOptions<ColDef extends MuiColDefLike> {
  options: UseFormulaBuilderOptions<ColDef>;
  container: HTMLElement | null;
  columnDefs: ColDef[];
  hfColumnFields: string[];
  onInstancesChange: (instances: BuilderInstances | null) => void;
}

export function useBuilderLifecycle<ColDef extends MuiColDefLike>({
  options,
  container,
  columnDefs,
  hfColumnFields,
  onInstancesChange,
}: BuilderLifecycleOptions<ColDef>): void {
  const { apiRef, hyperformula, sheetName, selection } = options;
  const stablePopups = useStableValue(options.popups, deepEqual);
  const [, bump] = useReducer((version: number) => version + 1, 0);
  const selectionRef = useRef(selection);
  const columnDefsRef = useRef(columnDefs);
  const emitInstancesRef = useRef(onInstancesChange);

  selectionRef.current = selection;
  columnDefsRef.current = columnDefs;
  emitInstancesRef.current = onInstancesChange;

  useEffect(() => {
    if (container === null) {
      return;
    }

    let disposed = false;
    let instances: BuilderInstances | null = null;

    const publish = (next: BuilderInstances | null): void => {
      emitInstancesRef.current(next);
      bump();
    };

    const create = (): boolean => {
      if (apiRef.current === null) {
        return false;
      }

      const state = new GridStateReader(apiRef);
      const initialSelection = selectionRef.current;
      const adapter = new MuiDataGridAdapter({
        container,
        api: apiRef,
        state,
        hyperformula,
        hfColumnFields,
        isColumnEditable: (field) =>
          columnDefsRef.current.find((column) => column.field === field)?.editable !== false,
        ...(sheetName !== undefined && { sheetName }),
        ...(initialSelection !== undefined && { selection: initialSelection }),
      });
      const builder = new FormulaBuilder({
        rootEl: container,
        adapter,
        className: MUI_THEME_CLASS,
        hyperformula,
        sheetId: resolveSheetId(hyperformula, sheetName),
        ...(stablePopups !== undefined && { popups: stablePopups }),
      });

      adapter.connectGridEvents();
      instances = { adapter, builder };
      publish(instances);

      return true;
    };

    if (!create()) {
      scheduleApiRetry(() => {
        if (!disposed && !create()) {
          console.warn(
            "useFormulaBuilder: apiRef.current is still null after the grid rendered; FormulaBuilder was not created",
          );
        }
      });
    }

    return () => {
      disposed = true;

      if (instances) {
        instances.builder.destroy();
        instances.adapter.destroy();
        publish(null);
      }
    };
  }, [container, apiRef, hyperformula, sheetName, stablePopups, hfColumnFields]);
}
