import type { MuiRowId, PageRange } from "../types";

export interface RowMaps {
  idByVisualIndex: MuiRowId[];
  visualIndexById: Map<MuiRowId, number>;
  hfRowById: Map<MuiRowId, number>;
  idByHfRow: MuiRowId[];
  fullIndexById: Map<MuiRowId, number>;
  pageRange: PageRange | null;
}

export interface ColMaps {
  fieldByVisualIndex: string[];
  visualIndexByField: Map<string, number>;
  hfColByField: Map<string, number>;
  fieldByHfCol: string[];
}

export interface RangeGeometry {
  columnPositions: number[];
  rowPositions: number[];
  contentHeight: number;
}

export interface GeometrySnapshot extends RangeGeometry {
  scrollLeft: number;
  scrollTop: number;
  originX: number;
  originY: number;
}
