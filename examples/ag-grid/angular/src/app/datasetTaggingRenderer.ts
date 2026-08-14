import type { ICellRendererComp, ICellRendererParams } from "ag-grid-community";
import { defaultHfColForColId } from "../../../adapter/src";

function tagDataset(params: ICellRendererParams): void {
  const hfRow = (params.data as { hfRow?: number } | undefined)?.hfRow;
  const hfCol = params.column ? defaultHfColForColId(params.column.getColId()) : null;

  if (hfRow === undefined || hfCol === null) {
    return;
  }

  params.eGridCell.dataset.row = String(hfRow);
  params.eGridCell.dataset.col = String(hfCol);
}

export function createDatasetTaggingRenderer(
  InnerRenderer: new () => ICellRendererComp,
): new () => ICellRendererComp {
  return class DatasetTaggingRenderer implements ICellRendererComp {
    private readonly inner = new InnerRenderer();

    init(params: ICellRendererParams): void {
      this.inner.init?.(params);
      tagDataset(params);
    }

    getGui(): HTMLElement {
      return this.inner.getGui();
    }

    refresh(params: ICellRendererParams): boolean {
      const result = this.inner.refresh ? this.inner.refresh(params) : true;

      tagDataset(params);

      return result;
    }

    destroy(): void {
      this.inner.destroy?.();
    }
  };
}
