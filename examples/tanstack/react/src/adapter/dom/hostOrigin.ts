export interface HostOrigin {
  left: number;
  top: number;
}

export function hostOrigin(container: HTMLElement): HostOrigin {
  const hostRect = container.getBoundingClientRect();

  return {
    left: hostRect.left + container.clientLeft,
    top: hostRect.top + container.clientTop,
  };
}
