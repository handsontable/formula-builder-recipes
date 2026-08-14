import type { ColMaps } from "./types";

export function buildColMaps(allFields: string[], visibleFields: string[]): ColMaps {
  const visualIndexByField = new Map<string, number>();
  const hfColByField = new Map<string, number>();

  for (const [index, field] of visibleFields.entries()) {
    visualIndexByField.set(field, index);
  }
  for (const [index, field] of allFields.entries()) {
    hfColByField.set(field, index);
  }

  return {
    fieldByVisualIndex: [...visibleFields],
    visualIndexByField,
    hfColByField,
    fieldByHfCol: [...allFields],
  };
}
