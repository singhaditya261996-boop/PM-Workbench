import type { DecisionState } from './domain';

/**
 * Decision state machine. Agents may only create decisions in the `proposed` state;
 * every transition is performed by the user, requires a rationale, and is preserved.
 */
const ALLOWED: Record<DecisionState, DecisionState[]> = {
  proposed: ['accepted', 'rejected', 'deferred', 'revised'],
  accepted: ['revised', 'deferred', 'rejected'],
  rejected: ['revised'],
  deferred: ['proposed', 'accepted', 'rejected', 'revised'],
  // A revised decision is superseded by its child and is terminal.
  revised: [],
};

export function allowedTransitions(from: DecisionState): DecisionState[] {
  return ALLOWED[from] ?? [];
}

export function canTransition(from: DecisionState, to: DecisionState): boolean {
  return allowedTransitions(from).includes(to);
}

export interface TransitionCheck {
  ok: boolean;
  reason?: string;
}

export function checkTransition(from: DecisionState, to: DecisionState, rationale: string): TransitionCheck {
  if (from === to) return { ok: false, reason: `the decision is already ${from}` };
  if (!canTransition(from, to)) {
    return { ok: false, reason: `a ${from} decision cannot move to ${to}` };
  }
  if (rationale.trim().length < 3) {
    return { ok: false, reason: 'a short rationale is required for every transition' };
  }
  return { ok: true };
}

/** `revised` supersedes the parent and creates a new proposed version linked to it. */
export const REVISION_CREATES_NEW_PROPOSED = true;
