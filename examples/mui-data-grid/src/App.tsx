import { ThemeProvider, createTheme, useTheme } from "@mui/material/styles";
import { DataGrid, type GridCellParams, type GridColDef, useGridApiRef } from "@mui/x-data-grid";
import { indexToColLetters } from "hyperformula-ui";
import type { CSSProperties, JSX, ReactElement } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FormulaBar } from "./components";
import { COLS, ROWS, buildHyperFormula } from "./data";
import { useChangeVersion, useFormulaBuilder, useGridSelection } from "./hooks";

interface RowModel {
  id: number;
  [field: string]: unknown;
}

function fieldOf(col: number): string {
  return `col_${col}`;
}

function buildColumns(): GridColDef<RowModel>[] {
  return Array.from({ length: COLS }, (_unused, col) => ({
    field: fieldOf(col),
    headerName: indexToColLetters(col),
    width: 64,
    filterable: false,
    disableColumnMenu: true,
  }));
}

function buildRows(engine: ReturnType<typeof buildHyperFormula>, sheetId: number): RowModel[] {
  return Array.from({ length: ROWS }, (_unused, row) => {
    const rowModel: RowModel = { id: row };

    for (let col = 0; col < COLS; col++) {
      rowModel[fieldOf(col)] = engine.getCellValue({ sheet: sheetId, row, col });
    }

    return rowModel;
  });
}

function GridBody(): JSX.Element {
  const theme = useTheme();
  const engineRef = useRef<ReturnType<typeof buildHyperFormula> | null>(null);

  if (engineRef.current === null) {
    engineRef.current = buildHyperFormula();
  }

  const engine = engineRef.current;
  const sheetId = engine.getSheetId("") ?? 0;
  const apiRef = useGridApiRef();
  const columns = useMemo(() => buildColumns(), []);
  const [rows, setRows] = useState<RowModel[]>(() => buildRows(engine, sheetId));
  const { version: changeVersion, bump } = useChangeVersion();
  const selection = useGridSelection(apiRef);

  const fb = useFormulaBuilder({
    apiRef,
    columns,
    hyperformula: engine,
    theme,
    selection: selection.host,
  });

  useEffect(() => {
    const onValuesUpdated = (): void => bump();

    engine.on?.("valuesUpdated", onValuesUpdated);

    return () => engine.off?.("valuesUpdated", onValuesUpdated);
  }, [engine, bump]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changeVersion is the refresh trigger, engine/sheetId are read fresh from the closure
  useEffect(() => {
    setRows(buildRows(engine, sheetId));
  }, [engine, sheetId, changeVersion]);

  return (
    <main className="app">
      <h1>MUI X DataGrid (React)</h1>
      <p className="app__hint">
        <strong>Double-click</strong> any cell to edit it inline. Inside the inline editor
        click/drag cells to insert refs. <kbd>Enter</kbd> commits, <kbd>Esc</kbd> cancels. Click a
        column header to sort by it.
      </p>
      <section
        className="grid-wrap"
        ref={fb.containerRef}
        style={
          {
            "--demo-selection-radius": `${theme.shape.borderRadius}px`,
            "--demo-selection-accent": theme.palette.primary.main,
          } as CSSProperties
        }
      >
        <FormulaBar formulaBuilder={fb} className="formula-bar-host" />
        <DataGrid
          apiRef={apiRef}
          rows={rows}
          columns={fb.columns}
          density="compact"
          disableVirtualization
          hideFooter
          disableColumnSelector
          disableRowSelectionOnClick
          disableMultipleRowSelection
          getCellClassName={selection.getCellClassName}
          onCellKeyDown={(params: GridCellParams, event) =>
            selection.handleCellKeyDown(params, event)
          }
          onCellEditStart={fb.gridProps.onCellEditStart}
          onCellEditStop={fb.gridProps.onCellEditStop}
          onCellDoubleClick={fb.gridProps.onCellDoubleClick}
          sx={{
            flex: 1,
            minHeight: 0,
          }}
        />
      </section>
    </main>
  );
}

export function App(): ReactElement {
  const prefersDark = useMemo(() => window.matchMedia("(prefers-color-scheme: dark)").matches, []);
  const theme = useMemo(
    () => createTheme({ palette: { mode: prefersDark ? "dark" : "light" } }),
    [prefersDark],
  );

  return (
    <ThemeProvider theme={theme}>
      <GridBody />
    </ThemeProvider>
  );
}
