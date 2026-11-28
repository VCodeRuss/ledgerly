declare const decimalBrand: unique symbol;
/** Validated, finite, plain decimal string. Never a JS number. */
export type DecimalString = string & { readonly [decimalBrand]: true };

export function decimalString(value: unknown): DecimalString {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value)) {
    throw new TypeError("Expected a plain decimal string");
  }
  return value as DecimalString;
}

export function nullableDecimal(value: unknown): DecimalString | null {
  return value == null ? null : decimalString(value);
}
