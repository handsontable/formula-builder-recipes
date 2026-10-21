import type { FormulaBuilder } from "hyperformula-ui";
import { useCallback } from "react";

export interface AttachMethods {
  attach(builder: FormulaBuilder, element: HTMLElement): void;
  detach(builder: FormulaBuilder): void;
}

export function useBuilderAttachRef(
  builder: FormulaBuilder | null,
  methods: AttachMethods,
): (element: HTMLDivElement | null) => void {
  return useCallback(
    (element: HTMLDivElement | null) => {
      if (builder === null) {
        return;
      }

      if (element === null) {
        methods.detach(builder);

        return;
      }

      methods.attach(builder, element);
    },
    [builder, methods],
  );
}
