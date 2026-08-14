import "./styles.css";
import { COLS, ROWS, buildHyperFormula } from "./data";
import { requireEl } from "./dom";
import { PlainTableSheet } from "./plainTableSheet";

const table = requireEl<HTMLTableElement>("grid");
const formulaBarEl = requireEl<HTMLDivElement>("formula-bar");

const engine = buildHyperFormula();

new PlainTableSheet({
  table,
  hyperformula: engine,
  rows: ROWS,
  cols: COLS,
  formulaBarContainer: formulaBarEl,
});
