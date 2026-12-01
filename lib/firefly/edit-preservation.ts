/** Existing nested records must have an unambiguous server identity before a PUT. */
export function hasUniqueEditIds(ids: readonly (string | null | undefined)[]): boolean {
  return ids.length > 0 && ids.every(id => typeof id === "string" && /^[1-9]\d*$/.test(id)) && new Set(ids).size === ids.length;
}

/** Compare explicitly projected, stable editor fields. Exclude computed/volatile reads at the caller. */
export function sameEditSnapshot<T>(original: T, current: T): boolean {
  return JSON.stringify(original) === JSON.stringify(current);
}
