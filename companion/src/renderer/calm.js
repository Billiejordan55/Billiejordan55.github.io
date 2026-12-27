// Whether to keep movement down: the device's own wish, unless the user has chosen here. forced: true, false, or null for the device's.
const device = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const calm = { forced: null, get matches() { return this.forced ?? device?.matches ?? false; } };
