import type { HTMLAttributes, JSX } from "react";
import { type AttachMethods, useBuilderAttachRef } from "../hooks/useBuilderAttachRef";
import type { BuilderSource } from "./types";

export interface FormulaBarProps extends HTMLAttributes<HTMLDivElement> {
  formulaBuilder: BuilderSource;
}

const FORMULA_BAR_METHODS: AttachMethods = {
  attach: (builder, element) => builder.attachFormulaBar(element),
  detach: (builder) => builder.detachFormulaBar(),
};

export function FormulaBar(props: FormulaBarProps): JSX.Element {
  const { formulaBuilder, ...rest } = props;
  const attachBar = useBuilderAttachRef(formulaBuilder.builder, FORMULA_BAR_METHODS);

  return <div {...rest} ref={attachBar} />;
}
