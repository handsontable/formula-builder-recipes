import type {
  FormulaBuilder,
  FunctionHelpOptions,
  PopupHostOption,
  PopupsOptions,
  SuggestionsOptions,
} from "hyperformula-ui";
import type { MuiDataGridAdapter } from "../adapter/muiDataGridAdapter";
import type {
  HyperFormulaForMui,
  MuiApiRef,
  MuiColDefLike,
  MuiGridProps,
  MuiInjectedColDef,
  MuiSelectionController,
  MuiThemeLike,
} from "../adapter/types";

export type ReactPopupsOptions = Omit<PopupsOptions, "suggestions" | "fnHelp"> & {
  suggestions?: Omit<SuggestionsOptions & PopupHostOption, "container">;
  fnHelp?: Omit<FunctionHelpOptions & PopupHostOption, "container">;
};

export interface UseFormulaBuilderOptions<ColDef extends MuiColDefLike = MuiColDefLike> {
  apiRef: MuiApiRef;
  columns: ColDef[];
  hyperformula: HyperFormulaForMui;
  theme?: MuiThemeLike;
  sheetName?: string;
  popups?: ReactPopupsOptions;
  selection?: MuiSelectionController;
}

export interface MuiFormulaBuilderConnectors<ColDef extends MuiColDefLike = MuiColDefLike> {
  containerRef: (element: HTMLElement | null) => void;
  columns: (ColDef & MuiInjectedColDef)[];
  gridProps: MuiGridProps;
  readonly adapter: MuiDataGridAdapter | null;
  readonly builder: FormulaBuilder | null;
}

export interface BuilderInstances {
  adapter: MuiDataGridAdapter;
  builder: FormulaBuilder;
}

export interface LiveState<ColDef extends MuiColDefLike> {
  sheetName: string | undefined;
  injectedColumns: (ColDef & MuiInjectedColDef)[];
  instances: BuilderInstances | null;
}
