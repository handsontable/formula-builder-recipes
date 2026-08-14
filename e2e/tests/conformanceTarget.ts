export interface ExampleCapabilities {
  headerPick?: "none" | "column" | "row" | "both";
  tabTrap?: boolean;
}

export interface ConformanceTarget {
  url: string;
  cellSelector: string;
  scrollContainerSelector: string;
  headerSelector?: string;
  rowHeaderSelector?: string;
  activeCellSelector?: (address: string) => string;
  cellAt?: (row: number, col: number) => string;
  sortControlSelector?: string;
  frozenPanes?: { controlSelector?: string };
  totalRows?: number;
  totalCols?: number;
  filledRows?: number;
  capabilities?: ExampleCapabilities;
}
