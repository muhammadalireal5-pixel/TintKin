import { INGREDIENT_CLASSES } from './knowledge.js';
import { CONFLICT_PAIRS } from './conflicts.js';

export const SHELF_MAX = 30;

export const SHELF_BADGES = {
  fit: 'Good fit',
  care: 'Use with care',
  avoid: 'Not for you right now',
};

/** Collapses the four product verdicts into the plain three-state shelf badge. */
export function shelfBadge(verdict) {
  if (verdict === 'avoid') return { key: 'avoid', label: SHELF_BADGES.avoid };
  if (verdict === 'caution') return { key: 'care', label: SHELF_BADGES.care };
  return { key: 'fit', label: SHELF_BADGES.fit };
}

/**
 * Pulls the non-trace ingredient classes out of a saved product report.
 * @param {{classes?: Array<{cls: string, trace?: boolean}>}} report
 * @returns {string[]}
 */
export function activeClasses(report) {
  const out = [];
  for (const c of report?.classes ?? []) {
    if (!c || c.trace || !INGREDIENT_CLASSES[c.cls]) continue;
    if (!out.includes(c.cls)) out.push(c.cls);
  }
  return out;
}

const label = (cls) => INGREDIENT_CLASSES[cls].label.toLowerCase();
const join = (names) => names.map((n) => n || 'an unnamed product').join(' and ');

/** Finding kinds: clashes are safety advice (always shown); the rest is the audit proper. */
export const AUDIT_KINDS = Object.freeze({ CONFLICT: 'conflict', REDUNDANT: 'redundant', MISMATCH: 'mismatch' });

// Actives where owning two is wasted money. Hydrators are left out on purpose: nearly every formula has one.
const REDUNDANT_CLASSES = ['vitc', 'niacinamide', 'peptide', 'azelaic'];

/**
 * Whole-shelf audit: clashes, doubled-up products and products that do not
 * suit the person. Items carry a fresh report so the answer follows the
 * person's current profile, not the one they had when they saved the product.
 * @param {Array<{name?: string, classes: string[], verdict?: string, fit?: Array<{label: string}>, flagMsg?: string}>} items
 * @returns {{status: 'clear'|'review', findings: Array<{kind: string, level: 'caution'|'info', msg: string, fix?: string}>, headline: string}}
 */
export function auditShelf(items) {
  const list = (Array.isArray(items) ? items : []).map((i) => ({
    name: String(i?.name ?? '').trim(),
    classes: (Array.isArray(i?.classes) ? i.classes : []).filter((c) => INGREDIENT_CLASSES[c]),
    verdict: i?.verdict,
    fit: Array.isArray(i?.fit) ? i.fit : null,
    flagMsg: typeof i?.flagMsg === 'string' ? i.flagMsg : '',
  }));
  const findings = [];
  const having = (cls) => list.filter((i) => i.classes.includes(cls));
  const conflict = (level, msg, fix) => findings.push({ kind: AUDIT_KINDS.CONFLICT, level, msg, ...(fix ? { fix } : {}) });

  const retinoid = having('retinoid');
  const acid = having('acid');
  if (retinoid.length && acid.length) {
    const sameProduct = retinoid.every((r) => acid.includes(r)) && retinoid.length === acid.length;
    conflict(
      'caution',
      sameProduct
        ? `${join(retinoid.map((i) => i.name))} combines a retinoid with an exfoliating acid. Start slowly and don't layer more actives on top of it.`
        : `A retinoid (${join(retinoid.map((i) => i.name))}) and an exfoliating acid such as AHA or BHA (${join(acid.map((i) => i.name))}) should not go in the same routine. Alternate nights instead.`,
      sameProduct ? undefined : 'Alternate nights.',
    );
  }

  // Every other known clash. A single product that holds both is formulated that way, so only separate products count.
  for (const pair of CONFLICT_PAIRS) {
    if (pair.a === 'retinoid' && pair.b === 'acid') continue;
    const bs = having(pair.b);
    const onlyA = having(pair.a).filter((x) => !bs.includes(x));
    const onlyB = bs.filter((x) => !having(pair.a).includes(x));
    if (!onlyA.length || !onlyB.length) continue;
    conflict(
      pair.level,
      `${join(onlyA.map((i) => i.name))} (${label(pair.a)}) and ${join(onlyB.map((i) => i.name))} (${label(pair.b)}) clash: ${pair.why}.`,
      pair.fix,
    );
  }

  for (const cls of ['retinoid', 'acid']) {
    const same = having(cls);
    if (same.length > 1) {
      conflict('caution', `You own ${same.length} products with a ${label(cls)} (${join(same.map((i) => i.name))}). Use only one at a time.`);
    }
  }

  const strongProducts = list.filter((i) => i.classes.some((c) => INGREDIENT_CLASSES[c].strong));
  const strongClasses = new Set(strongProducts.flatMap((i) => i.classes.filter((c) => INGREDIENT_CLASSES[c].strong)));
  if (strongProducts.length >= 3 || (strongProducts.length === 2 && strongClasses.size < 2)) {
    conflict('caution', `${strongProducts.length} of your products contain strong actives. Pick one to use at a time and keep the rest for later.`);
  }

  const azelaic = having('azelaic');
  if (azelaic.length && strongClasses.size) {
    conflict('info', `Azelaic acid (${join(azelaic.map((i) => i.name))}) is gentler, but on nights you use a strong active, keep it to the morning.`);
  }

  for (const cls of REDUNDANT_CLASSES) {
    const same = having(cls);
    if (same.length > 1) {
      findings.push({
        kind: AUDIT_KINDS.REDUNDANT,
        level: 'info',
        msg: `${join(same.map((i) => i.name))} all do the same job (${label(cls)}). One is enough.`,
        fix: 'Keep the one you like best and save the rest for later.',
      });
    }
  }

  for (const item of list) {
    const who = item.name || 'An unnamed product';
    if (item.verdict === 'avoid') {
      findings.push({ kind: AUDIT_KINDS.MISMATCH, level: 'caution', msg: `${who} doesn't suit you right now. ${item.flagMsg}`.trim() });
    } else if (item.fit && item.fit.length === 0 && item.classes.length > 0) {
      findings.push({ kind: AUDIT_KINDS.MISMATCH, level: 'info', msg: `${who} has actives, but none of them target your goals.`, fix: 'It may not be earning its place on your shelf.' });
    }
  }

  const count = (k) => findings.filter((f) => f.kind === k).length;
  const bits = [
    count(AUDIT_KINDS.CONFLICT) && `${count(AUDIT_KINDS.CONFLICT)} clash${count(AUDIT_KINDS.CONFLICT) > 1 ? 'es' : ''}`,
    count(AUDIT_KINDS.REDUNDANT) && `${count(AUDIT_KINDS.REDUNDANT)} doubled up`,
    count(AUDIT_KINDS.MISMATCH) && `${count(AUDIT_KINDS.MISMATCH)} not right for you`,
  ].filter(Boolean);
  const headline = bits.length
    ? bits.join(', ')
    : list.length < 2 ? 'Add more products to audit your shelf.' : 'Your shelf looks good.';

  return { status: findings.some((f) => f.level === 'caution') ? 'review' : 'clear', findings, headline };
}

/**
 * Free accounts keep every clash warning (it is safety advice) but only see how
 * many doubled-up or mismatched products there are; paid accounts see which.
 */
export function gateAudit(audit, canSeeDetail) {
  if (canSeeDetail) return { ...audit, locked: 0 };
  const open = audit.findings.filter((f) => f.kind === AUDIT_KINDS.CONFLICT);
  return { ...audit, findings: open, locked: audit.findings.length - open.length };
}
