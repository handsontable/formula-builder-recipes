import type {
  ColDef,
  ColGroupDef,
  GetRowIdParams,
  GridApi,
  GridOptions,
  GridPreDestroyedEvent,
  GridReadyEvent,
  ICellRendererParams,
  IRowNode,
  ValueFormatterParams,
  ValueGetterParams,
} from "ag-grid-community";
import {
  FormulaBuilder,
  type LayoutDirection,
  type PopupsOptions,
  formatCellValue,
  indexToColLetters,
} from "hyperformula-ui";
import { AgGridAdapter, defaultHfColForColId } from "./agGridAdapter";
import { resolveSheetId } from "./bridge";
import { createFormulaCellEditor } from "./formulaCellEditor";
import { type FormulaCellRendererHost, createFormulaCellRenderer } from "./formulaCellRenderer";
import type { AgGridAdapterOptions, HyperFormulaForAg } from "./types";

export interface SheetDimensions {
  width: number;
  height: number;
}

export interface FormulaGridEngine extends HyperFormulaForAg {
  getSheetDimensions?(sheetId: number): SheetDimensions;
}

export interface WithFormulaBuilderOptions {
  hyperformula: FormulaGridEngine;
  sheetName?: string;
  container?: HTMLElement;
  formulaBar?: HTMLElement | "auto";
  readOnly?: () => boolean;
  popups?: PopupsOptions;
  direction?: LayoutDirection;
  mapping?: Pick<
    AgGridAdapterOptions,
    "hfColForColId" | "colIdForHfCol" | "rowIdForHfRow" | "hfRowOfNode"
  >;
}

export interface FormulaGridHandle {
  gridOptions<TData>(userOptions?: GridOptions<TData>): GridOptions<TData>;
  readonly adapter: AgGridAdapter | null;
  readonly builder: FormulaBuilder | null;
}

interface FormulaRowData {
  hfRow: number;
}

class FormulaGridIntegration implements FormulaGridHandle, FormulaCellRendererHost {
  private adapterInstance: AgGridAdapter | null = null;
  private builderInstance: FormulaBuilder | null = null;
  private readonly cellEditorClass = createFormulaCellEditor(() => this.adapterInstance);
  private readonly cellRendererClass = createFormulaCellRenderer(() => this);
  private readonly sheetId: number;
  private autoBarHost: HTMLElement | null = null;
  private attachedGridApi: GridApi | null = null;

  constructor(private readonly options: WithFormulaBuilderOptions) {
    const hasHfColForColId = options.mapping?.hfColForColId !== undefined;
    const hasColIdForHfCol = options.mapping?.colIdForHfCol !== undefined;

    if (hasHfColForColId !== hasColIdForHfCol) {
      throw new Error(
        "withFormulaBuilder: custom column mapping requires both hfColForColId and colIdForHfCol",
      );
    }

    this.sheetId = resolveSheetId(options.hyperformula, options.sheetName);
  }

  get adapter(): AgGridAdapter | null {
    return this.adapterInstance;
  }

  get builder(): FormulaBuilder | null {
    return this.builderInstance;
  }

  private hfColFor(colId: string): number | null {
    return (this.options.mapping?.hfColForColId ?? defaultHfColForColId)(colId);
  }

  private hfRowFor<TData>(
    node: IRowNode<TData> | null | undefined,
    data: TData | undefined,
  ): number | null {
    const hfRowOfNode = this.options.mapping?.hfRowOfNode;

    if (hfRowOfNode && node) {
      return hfRowOfNode(node);
    }

    if (data !== undefined) {
      return (data as Partial<FormulaRowData>).hfRow ?? null;
    }

    return null;
  }

  resolveHfRow(params: ICellRendererParams): number | null {
    return this.hfRowFor(params.node, params.data);
  }

  markCell(cell: HTMLElement, rawValue: unknown): void {
    this.builderInstance?.markCell(cell, rawValue);
  }

  private rawCellValue(colId: string, hfRow: number): unknown {
    const hfCol = this.hfColFor(colId);

    if (hfCol === null) {
      return undefined;
    }

    return this.options.hyperformula.getCellValue({
      sheet: this.sheetId,
      row: hfRow,
      col: hfCol,
    });
  }

  private injectedColDef<TData>(): ColDef<TData> {
    return {
      editable: () => !(this.options.readOnly?.() ?? false),
      valueGetter: (params: ValueGetterParams<TData>) => {
        const hfRow = this.hfRowFor(params.node, params.data);

        if (hfRow === null) {
          return "";
        }

        return this.rawCellValue(params.column.getColId(), hfRow);
      },
      valueFormatter: (params: ValueFormatterParams<TData>) => formatCellValue(params.value),
      cellRenderer: this.cellRendererClass,
    };
  }

  private generatedColumnDefs<TData>(
    dimensions: SheetDimensions | undefined,
  ): ColDef<TData>[] | null {
    if (!dimensions) {
      return null;
    }

    return Array.from({ length: dimensions.width }, (_, columnIndex) => ({
      colId: this.options.mapping?.colIdForHfCol?.(columnIndex) ?? `c${columnIndex}`,
      headerName: indexToColLetters(columnIndex),
    }));
  }

  private generatedRowData(dimensions: SheetDimensions | undefined): FormulaRowData[] | null {
    if (!dimensions) {
      return null;
    }

    return Array.from({ length: dimensions.height }, (_, rowIndex) => ({ hfRow: rowIndex }));
  }

  private assertNoColumnCellEditors<TData>(
    defs: (ColDef<TData> | ColGroupDef<TData>)[] | null | undefined,
  ): void {
    for (const def of defs ?? []) {
      if ("children" in def) {
        this.assertNoColumnCellEditors(def.children as (ColDef<TData> | ColGroupDef<TData>)[]);
      } else if (def.cellEditor !== undefined) {
        throw new Error(
          "withFormulaBuilder: per-column cellEditor would override the formula editor while readOnlyEdit discards its value; remove it",
        );
      }
    }
  }

  gridOptions<TData>(userOptions: GridOptions<TData> = {}): GridOptions<TData> {
    this.assertNoColumnCellEditors(userOptions.columnDefs);

    const hasCustomRowMapping =
      this.options.mapping?.rowIdForHfRow !== undefined ||
      this.options.mapping?.hfRowOfNode !== undefined;

    if (hasCustomRowMapping && userOptions.getRowId === undefined) {
      throw new Error("withFormulaBuilder: custom row mapping requires your own getRowId");
    }

    if (!hasCustomRowMapping && userOptions.getRowId !== undefined) {
      throw new Error(
        "withFormulaBuilder: custom getRowId requires matching mapping.rowIdForHfRow/hfRowOfNode",
      );
    }

    const dimensions = this.options.hyperformula.getSheetDimensions?.(this.sheetId);
    const generatedColumnDefs = userOptions.columnDefs
      ? null
      : this.generatedColumnDefs<TData>(dimensions);
    const generatedRowData = userOptions.rowData ? null : this.generatedRowData(dimensions);

    return {
      ...(!hasCustomRowMapping && {
        getRowId: (params: GetRowIdParams<TData>) => String((params.data as FormulaRowData).hfRow),
      }),
      ...userOptions,
      ...(generatedColumnDefs !== null && { columnDefs: generatedColumnDefs }),
      ...(generatedRowData !== null && { rowData: generatedRowData as TData[] }),
      readOnlyEdit: true,
      suppressMovableColumns: true,
      defaultColDef: {
        ...this.injectedColDef<TData>(),
        ...userOptions.defaultColDef,
        cellEditor: this.cellEditorClass,
      },
      onGridReady: (event: GridReadyEvent<TData>) => {
        this.handleGridReady(event.api);
        userOptions.onGridReady?.(event);
      },
      onGridPreDestroyed: (event: GridPreDestroyedEvent<TData>) => {
        this.handleGridPreDestroyed(event.api);
        userOptions.onGridPreDestroyed?.(event);
      },
    };
  }

  private resolveFormulaBarContainer(container: HTMLElement): HTMLElement | null {
    const { formulaBar } = this.options;

    if (formulaBar === undefined) {
      return null;
    }

    if (formulaBar !== "auto") {
      return formulaBar;
    }

    this.autoBarHost = document.createElement("div");
    this.autoBarHost.className = "hfe-ag-formula-bar-host";
    container.insertAdjacentElement("beforebegin", this.autoBarHost);

    return this.autoBarHost;
  }

  private handleGridReady(gridApi: GridApi): void {
    if (this.adapterInstance !== null) {
      throw new Error(
        "withFormulaBuilder: handle already attached to a grid; create a new handle per grid",
      );
    }

    this.attachedGridApi = gridApi;

    const container = this.resolveContainer(gridApi);
    const { hyperformula, sheetName, readOnly, popups, direction, mapping } = this.options;

    this.adapterInstance = new AgGridAdapter({
      gridApi,
      container,
      hyperformula,
      ...(sheetName !== undefined && { sheetName }),
      ...(readOnly !== undefined && { readOnly }),
      ...mapping,
    });

    const themeClassName = this.adapterInstance.themeClassName;
    const formulaBarContainer = this.resolveFormulaBarContainer(container);

    try {
      this.builderInstance = new FormulaBuilder({
        rootEl: container,
        adapter: this.adapterInstance,
        hyperformula,
        sheetId: this.sheetId,
        ...(themeClassName !== undefined && { className: themeClassName }),
        ...(popups !== undefined && { popups }),
        ...(direction !== undefined && { direction }),
        ...(formulaBarContainer !== null && { formulaBarContainer }),
      });
    } catch (error) {
      this.handleGridPreDestroyed();
      throw error;
    }

    gridApi.refreshCells({ force: true });
  }

  private handleGridPreDestroyed(eventApi?: GridApi): void {
    if (eventApi && this.attachedGridApi !== null && eventApi !== this.attachedGridApi) {
      return;
    }

    this.builderInstance?.destroy();
    this.builderInstance = null;
    this.adapterInstance?.destroy();
    this.adapterInstance = null;
    this.autoBarHost?.remove();
    this.autoBarHost = null;
    this.attachedGridApi = null;
  }

  private resolveContainer(gridApi: GridApi): HTMLElement {
    if (this.options.container !== undefined) {
      return this.options.container;
    }

    const rootWrapper = document.querySelector(
      `.ag-root-wrapper[grid-id="${gridApi.getGridId()}"]`,
    );
    const container = rootWrapper?.parentElement;

    if (!container) {
      throw new Error("withFormulaBuilder: grid container not found; pass options.container");
    }

    return container;
  }
}

export function withFormulaBuilder(options: WithFormulaBuilderOptions): FormulaGridHandle {
  return new FormulaGridIntegration(options);
}
