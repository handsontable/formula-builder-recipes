import type {
  FunctionHelpOptions,
  PopupHostOption,
  PopupsOptions,
  SuggestionsOptions,
} from "hyperformula-ui";
import type { KeyboardEvent, MouseEvent } from "react";

export interface CellCoords {
  row: number;
  col: number;
}

export interface CellProps {
  "data-row": number;
  "data-col": number;
  "data-hfe-error"?: string;
  "data-hfe-in-range"?: string;
  "data-hfe-range-edge"?: string;
  tabIndex: number;
  "aria-selected": boolean;
  "aria-invalid"?: boolean;
  onClick: (event: MouseEvent) => void;
  onDoubleClick: () => void;
  onMouseDown: (event: MouseEvent) => void;
  onMouseEnter: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
  className?: string;
}

export interface ColHeaderProps {
  "data-header-col": number;
}

export interface RowHeaderProps {
  "data-header-row": number;
}

export interface TanStackColumnLike {
  id: string;
  getIsPinned(): "left" | "right" | false;
}

export interface TanStackRowLike {
  index: number;
  id: string;
}

export interface TanStackCellLike {
  row: TanStackRowLike;
  column: { id: string };
}

export interface TanStackHeaderLike {
  column: { id: string };
}

export interface TanStackTableLike {
  getAllLeafColumns(): TanStackColumnLike[];
  getVisibleLeafColumns(): TanStackColumnLike[];
  getTopRows(): TanStackRowLike[];
  getRowModel(): { rows: TanStackRowLike[] };
}

export type ReactPopupsOptions = Omit<PopupsOptions, "suggestions" | "fnHelp"> & {
  suggestions?: Omit<SuggestionsOptions & PopupHostOption, "container">;
  fnHelp?: Omit<FunctionHelpOptions & PopupHostOption, "container">;
};
