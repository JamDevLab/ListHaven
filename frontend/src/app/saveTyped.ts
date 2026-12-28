/** Fields save when they lose the focus. Call this before their page goes away without a tap elsewhere (Back, pulling down). */
export const saveTyped = (): void => (document.activeElement as HTMLElement | null)?.blur()
