/**
 * Order numbers: «LH-1078», «LH-1079»… (sequence row `LH`, started right after L077).
 * Old orders keep their L0XX / LP0XX numbers.
 */
export const ORDER_NUMBER_PREFIX = {
  REGULAR: 'LH',
} as const;

export const ORDER_NUMBER_SEPARATOR = '-';
/** First value of the LH sequence: L077 was the last old-style number. */
export const ORDER_NUMBER_START = 1078;
