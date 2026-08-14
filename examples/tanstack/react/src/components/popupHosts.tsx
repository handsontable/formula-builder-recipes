import type { HTMLAttributes, JSX } from "react";
import { type AttachMethods, useBuilderAttachRef } from "../hooks/useBuilderAttachRef";
import type { BuilderSource } from "./types";

export interface PopupHostProps extends HTMLAttributes<HTMLDivElement> {
  formulaBuilder: BuilderSource;
}

const SUGGESTIONS_METHODS: AttachMethods = {
  attach: (builder, element) => builder.attachSuggestionsHost(element),
  detach: (builder) => builder.detachSuggestionsHost(),
};

const FN_HELP_METHODS: AttachMethods = {
  attach: (builder, element) => builder.attachFnHelpHost(element),
  detach: (builder) => builder.detachFnHelpHost(),
};

export function SuggestionsPopupHost(props: PopupHostProps): JSX.Element {
  const { formulaBuilder, ...rest } = props;
  const attachHost = useBuilderAttachRef(formulaBuilder.builder, SUGGESTIONS_METHODS);

  return <div {...rest} ref={attachHost} />;
}

export function FunctionHelpPopupHost(props: PopupHostProps): JSX.Element {
  const { formulaBuilder, ...rest } = props;
  const attachHost = useBuilderAttachRef(formulaBuilder.builder, FN_HELP_METHODS);

  return <div {...rest} ref={attachHost} />;
}
