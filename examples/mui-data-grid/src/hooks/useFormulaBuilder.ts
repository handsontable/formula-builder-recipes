import { useEffect, useMemo, useRef, useState } from "react";
import { resolveSheetId } from "../adapter/bridge";
import { injectColumns } from "../adapter/columns";
import { arraysShallowEqual, columnDefsEqual } from "../adapter/equality";
import type { MuiColDefLike } from "../adapter/types";
import type { LiveState, MuiFormulaBuilderConnectors, UseFormulaBuilderOptions } from "./types";
import { useBuilderLifecycle } from "./useBuilderLifecycle";
import { useStableValue } from "./useStableValue";
import { useThemeSync } from "./useThemeSync";

export function useFormulaBuilder<ColDef extends MuiColDefLike>(
  options: UseFormulaBuilderOptions<ColDef>,
): MuiFormulaBuilderConnectors<ColDef> {
  if (!options.apiRef) {
    throw new Error("useFormulaBuilder requires an apiRef");
  }

  if (!options.hyperformula) {
    throw new Error("useFormulaBuilder requires a HyperFormula instance");
  }

  const [container, setContainer] = useState<HTMLElement | null>(null);
  const stableColumns = useStableValue(options.columns, columnDefsEqual);
  const liveRef = useRef<LiveState<ColDef>>({
    sheetName: undefined,
    injectedColumns: [],
    instances: null,
  });

  const hfColumnFields = useStableValue(
    useMemo(() => stableColumns.map((column) => column.field), [stableColumns]),
    arraysShallowEqual,
  );

  const columns = useMemo(
    () =>
      injectColumns(stableColumns, {
        adapter: () => liveRef.current.instances?.adapter ?? null,
        hyperformula: options.hyperformula,
        sheetId: () => resolveSheetId(options.hyperformula, liveRef.current.sheetName),
        hfColByField: (field) => {
          const index = hfColumnFields.indexOf(field);

          return index < 0 ? undefined : index;
        },
        hfRowById: (id) => liveRef.current.instances?.adapter.hfRowOf(id),
      }),
    [stableColumns, options.hyperformula, hfColumnFields],
  );

  liveRef.current.sheetName = options.sheetName;
  liveRef.current.injectedColumns = columns;

  useBuilderLifecycle({
    options,
    container,
    columnDefs: stableColumns,
    hfColumnFields,
    onInstancesChange: (instances) => {
      liveRef.current.instances = instances;
    },
  });
  const currentAdapter = liveRef.current.instances?.adapter ?? null;

  useEffect(() => {
    currentAdapter?.setSelectionController(options.selection ?? null);
  }, [currentAdapter, options.selection]);
  useThemeSync(options.theme);

  const connectorsRef = useRef<MuiFormulaBuilderConnectors<ColDef> | null>(null);

  if (connectorsRef.current === null) {
    connectorsRef.current = {
      containerRef: setContainer,

      get columns() {
        return liveRef.current.injectedColumns;
      },

      gridProps: {
        onCellEditStart: (params, event) => {
          const adapter = liveRef.current.instances?.adapter;

          if (!adapter) {
            return;
          }

          if (adapter.isOverlayEditing()) {
            event.defaultMuiPrevented = true;

            return;
          }

          const seed =
            params.reason === "printableKeyDown" &&
            typeof event.key === "string" &&
            event.key.length === 1
              ? event.key
              : null;

          if (seed !== null && typeof event.preventDefault === "function") {
            event.preventDefault();
          }

          adapter.setPendingSeed(seed);
          adapter.registerEditStart(params.id, params.field);
        },
        onCellEditStop: (_params, event) => {
          event.defaultMuiPrevented = true;
        },
        onCellDoubleClick: (params) => {
          liveRef.current.instances?.adapter.handleCellDoubleClick(params.id, params.field);
        },
      },

      get adapter() {
        return liveRef.current.instances?.adapter ?? null;
      },

      get builder() {
        return liveRef.current.instances?.builder ?? null;
      },
    };
  }

  return connectorsRef.current;
}
