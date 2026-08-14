export function mouseEvent(init: MouseEventInit = {}): MouseEvent {
  return new MouseEvent("mousedown", { bubbles: true, cancelable: true, ...init });
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export function highlightTop(container: HTMLElement): string | undefined {
  return container.querySelector<HTMLElement>(".hfe-highlight__item")?.style.top;
}
