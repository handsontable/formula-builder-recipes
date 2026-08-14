import { HyperFormula } from "hyperformula";

export const ROWS = 5000;
export const COLS = 18;

export function makeSampleData(): (number | string)[][] {
  const data: (number | string)[][] = [];

  for (let row = 0; row < ROWS; row++) {
    const rowData: (number | string)[] = [];

    for (let col = 0; col < COLS; col++) {
      rowData.push((row + 1) * (col + 1));
    }

    data.push(rowData);
  }

  return data;
}

export function buildHyperFormula(): HyperFormula {
  return HyperFormula.buildFromArray(makeSampleData(), {
    licenseKey: "gpl-v3",
  });
}
