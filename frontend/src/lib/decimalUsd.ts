/** Add the decimal prices before comparing a limit or making a receipt.
 * Most rates fit in millionths. A measured duration can need more places.
 * Mirror money.decimal_usd for binary noise from rate × quantity. */
export function decimalUsd(amounts: readonly (number | string)[], times = 1): string {
  let total = 0n;
  let places = 6;
  for (const amount of amounts) {
    // A string is already an exact decimal from a previous multiplication.
    if (!Number.isFinite(Number(amount))) return String(amount);
    if (typeof amount === 'number') {
      const micros = amount * 1e6;
      const nearest = Math.round(micros);
      if (Number.isSafeInteger(nearest)
        && Math.abs(micros - nearest) <= Math.min(1e-7, Math.abs(micros) * Number.EPSILON * 4)) {
        total += BigInt(nearest) * 10n ** BigInt(places - 6);
        continue;
      }
    }
    const [digits, exponent = '0'] = String(amount).split('e');
    const scale = (digits.split('.')[1]?.length ?? 0) - Number(exponent);
    if (scale > places) {
      total *= 10n ** BigInt(scale - places);
      places = scale;
    }
    total += BigInt(digits.replace('.', '')) * 10n ** BigInt(places - scale);
  }
  total *= BigInt(times);
  const digits = (total < 0n ? -total : total).toString().padStart(places + 1, '0');
  const fraction = digits.slice(-places).replace(/0+$/, '');
  return (total < 0n ? '-' : '') + digits.slice(0, -places) + (fraction ? '.' + fraction : '');
}

/** An inclusive preference. Subtract in decimal units, including when
 * ten individual 10-cent lines are compared with a one-dollar limit. */
export function reachesUsd(amounts: readonly (number | string)[], threshold: number): boolean {
  return !decimalUsd([...amounts, -threshold]).startsWith('-');
}
