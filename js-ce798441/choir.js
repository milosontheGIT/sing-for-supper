// Choir Night: a sponsor pays for each new pet voice. These rules decide which voices count.
// They never touch a person's own gift: anyone can always donate, whatever the listening model thinks.
import { difference, SAME_RECORDING } from './fingerprint.js';
export const RULES = { perVoice: 2, cap: 1000, perDevicePerDay: 3 };
export const emptyChoir = () => ({ voices: [], paid: 0 });

/** Pure function: returns { ok, reason, pays, choir }. Run it wherever the ledger lives. */
export function admit(choir, { verdict, fp, device, day, name }, rules = RULES) {
  const no = (reason) => ({ ok: false, reason, pays: 0, choir });
  if (verdict !== 'pet')
    return no(verdict === 'human' ? 'human' : verdict === 'silent' ? 'silent' : 'unsure');
  if (!fp || fp.length < 20) return no('short');
  if (choir.voices.filter((v) => v.device === device && v.day === day).length >= rules.perDevicePerDay)
    return no('limit');
  if (choir.voices.some((v) => difference(Uint32Array.from(v.fp), fp) < SAME_RECORDING)) return no('repeat');
  const pays = Math.max(0, Math.min(rules.perVoice, rules.cap - choir.paid));
  return {
    ok: true,
    reason: pays ? 'paid' : 'cap',
    pays,
    choir: { voices: [...choir.voices, { fp: Array.from(fp), device, day, name }], paid: choir.paid + pays },
  };
}
