import type { ICellEditorComp, ICellEditorParams } from "ag-grid-community";

export interface FormulaEditorHost {
  isEditingBlocked(): boolean;
  handleEditorStarted(
    cell: HTMLElement,
    eventKey: string | null,
    displayRowIndex: number | null,
    colId: string,
  ): void;
  handleEditorDestroyed(): void;
}

export function createFormulaCellEditor(
  getHost: () => FormulaEditorHost | null,
): new () => ICellEditorComp {
  class FormulaCellEditor implements ICellEditorComp {
    private gui!: HTMLDivElement;
    private params!: ICellEditorParams;
    private attached = false;

    init(params: ICellEditorParams): void {
      this.params = params;
      this.gui = document.createElement("div");
      this.gui.className = "hfe-ag-editor-placeholder";
    }

    getGui(): HTMLElement {
      return this.gui;
    }

    afterGuiAttached(): void {
      const host = getHost();

      if (!host || this.attached) {
        return;
      }

      this.attached = true;
      host.handleEditorStarted(
        this.params.eGridCell,
        this.params.eventKey ?? null,
        this.params.node.rowIndex ?? null,
        this.params.column.getColId(),
      );
    }

    getValue(): unknown {
      return undefined;
    }

    isCancelBeforeStart(): boolean {
      if (this.params.node.rowPinned) {
        return true;
      }

      return getHost()?.isEditingBlocked() ?? true;
    }

    isCancelAfterEnd(): boolean {
      return true;
    }

    destroy(): void {
      if (this.attached) {
        getHost()?.handleEditorDestroyed();
      }
    }
  }

  return FormulaCellEditor;
}
