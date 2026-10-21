import type { ICellRendererComp, ICellRendererParams } from "ag-grid-community";
import { formatCellValue } from "hyperformula-ui";

export interface FormulaCellRendererHost {
  resolveHfRow(params: ICellRendererParams): number | null;
  markCell(cell: HTMLElement, rawValue: unknown): void;
}

export function createFormulaCellRenderer(
  getHost: () => FormulaCellRendererHost | null,
): new () => ICellRendererComp {
  class FormulaCellRenderer implements ICellRendererComp {
    private gui!: HTMLSpanElement;

    init(params: ICellRendererParams): void {
      this.gui = document.createElement("span");
      this.render(params);
    }

    getGui(): HTMLElement {
      return this.gui;
    }

    refresh(params: ICellRendererParams): boolean {
      this.render(params);

      return true;
    }

    private render(params: ICellRendererParams): void {
      const host = getHost();

      if (!host || host.resolveHfRow(params) === null) {
        this.gui.textContent = "";

        return;
      }

      host.markCell(params.eGridCell, params.value);
      this.gui.textContent = formatCellValue(params.value);
    }
  }

  return FormulaCellRenderer;
}
