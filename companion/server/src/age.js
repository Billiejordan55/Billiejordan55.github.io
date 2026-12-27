// Adults only. Today this trusts the date of birth someone gives. A stronger check (an ID or face check by an age-check
// company) belongs in `ageCheck`: it would return the same answer with a different `how`, and nothing else has to change.
export const ADULT = 18;

export function yearsOld(birthDate, now = new Date()) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(birthDate ?? ''); if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number), born = new Date(Date.UTC(y, mo - 1, d));
  if (born.getUTCFullYear() !== y || born.getUTCMonth() !== mo - 1 || born.getUTCDate() !== d) return null; // 31 February
  const years = now.getUTCFullYear() - y - (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d) ? 1 : 0);
  return years < 0 || years > 120 ? null : years;
}

// The date itself is never stored, only that the person passed, when and how.
export function ageCheck({ birthDate }, now = new Date()) {
  const years = yearsOld(birthDate, now);
  if (years === null) return { ok: false, code: 'BIRTH_DATE_INVALID' };
  return years >= ADULT ? { ok: true, how: 'date of birth given' } : { ok: false, code: 'ADULTS_ONLY' };
}
