import { CN, cellErrorMessage, formatCellValue } from "hyperformula-ui";
import { FormulaEditCell } from "../components";
import type { MuiDataGridAdapter } from "./muiDataGridAdapter";
import type {
  HyperFormulaForMui,
  MuiCellParamsLike,
  MuiColDefLike,
  MuiInjectedColDef,
  MuiRowId,
} from "./types";

export interface ColumnInjectionContext {
  adapter: () => MuiDataGridAdapter | null;
  hyperformula: HyperFormulaForMui;
  sheetId: () => number;
  hfColByField: (field: string) => number | undefined;
  hfRowById: (id: MuiRowId) => number | undefined;
}

export function injectColumns<ColDef extends MuiColDefLike>(
  columns: ColDef[],
  ctx: ColumnInjectionContext,
): (ColDef & MuiInjectedColDef)[] {
  return columns.map((column) => {
    const readOnly = column.editable === false;

    const hfRenderCell = (params: MuiCellParamsLike) => {
      const row = ctx.hfRowById(params.id);
      const col = ctx.hfColByField(column.field);

      if (row === undefined || col === undefined) {
        return null;
      }

      const value = ctx.hyperformula.getCellValue({ sheet: ctx.sheetId(), row, col });
      const errorMessage = cellErrorMessage(value);

      if (errorMessage) {
        return (
          <div className={CN.cellError} data-hfe-error={errorMessage} aria-invalid="true">
            {formatCellValue(value)}
          </div>
        );
      }

      return <>{formatCellValue(value)}</>;
    };

    const renderCell = (column.renderCell as MuiInjectedColDef["renderCell"]) ?? hfRenderCell;

    if (readOnly) {
      return { ...column, editable: false, renderCell } as ColDef & MuiInjectedColDef;
    }

    return {
      ...column,
      editable: true,
      renderCell,
      renderEditCell:
        (column.renderEditCell as MuiInjectedColDef["renderEditCell"]) ??
        (() => <FormulaEditCell adapter={ctx.adapter()} />),
    } as ColDef & MuiInjectedColDef;
  });
}
