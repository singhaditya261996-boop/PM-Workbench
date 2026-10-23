/**
 * Claim labels describe the status of a claim's truth, not whether some text exists.
 * These definitions are the single source used by prompts, validation and the UI.
 */
export const CLAIM_LABELS = ['Observed', 'Reported', 'Inferred', 'Proposed', 'Unknown'] as const;

export type ClaimLabel = (typeof CLAIM_LABELS)[number];

export interface ClaimLabelDefinition {
  label: ClaimLabel;
  definition: string;
  example: string;
  requiresSource: boolean;
  requiresReasoning: boolean;
}

export const CLAIM_LABEL_DEFINITIONS: Record<ClaimLabel, ClaimLabelDefinition> = {
  Observed: {
    label: 'Observed',
    definition:
      'Directly verifiable in an inspected artefact such as source code, test output, logs or data.',
    example: 'A test result file shows 7 of 10 cases passed.',
    requiresSource: true,
    requiresReasoning: false,
  },
  Reported: {
    label: 'Reported',
    definition:
      'Asserted by a source (README, notes, the project owner) but not verified by other evidence.',
    example: 'The README says batch mode is supported, and no code or test confirms it.',
    requiresSource: true,
    requiresReasoning: false,
  },
  Inferred: {
    label: 'Inferred',
    definition: 'A reasoned interpretation from cited evidence. The reasoning must be stated.',
    example:
      'Latency values in the results file are all above two seconds, so the current configuration is unlikely to meet an interactive target.',
    requiresSource: true,
    requiresReasoning: true,
  },
  Proposed: {
    label: 'Proposed',
    definition: 'A recommendation or plan. Not a statement about what is true today.',
    example: 'Add a scoring rubric covering refusal behaviour.',
    requiresSource: false,
    requiresReasoning: false,
  },
  Unknown: {
    label: 'Unknown',
    definition: 'The evidence needed is missing.',
    example: 'No evidence describes who the paying buyer is.',
    requiresSource: false,
    requiresReasoning: false,
  },
};

export function isClaimLabel(value: unknown): value is ClaimLabel {
  return typeof value === 'string' && (CLAIM_LABELS as readonly string[]).includes(value);
}

/** Rendered into every agent prompt so labelling rules are identical across agents. */
export function claimLabelRulesForPrompt(): string {
  const lines = CLAIM_LABELS.map((label) => {
    const d = CLAIM_LABEL_DEFINITIONS[label];
    return `- ${label}: ${d.definition} Example: ${d.example}`;
  });
  return [
    'CLAIM LABELS (describe the status of the claim\'s truth, not whether some text exists):',
    ...lines,
    '',
    'Labelling rules:',
    '- Observed and Reported claims must cite at least one evidence source id.',
    '- Observed additionally requires an exact quoted excerpt copied character-for-character from that source.',
    '- Inferred claims must cite the evidence used and state the reasoning in the reasoning field.',
    '- Never label a claim Observed because a document asserts it. A document asserting something is Reported.',
    '- Public discussion of a problem does not prove demand for this product.',
    '- If the evidence needed is absent, use Unknown and say what is missing. Do not guess.',
  ].join('\n');
}
