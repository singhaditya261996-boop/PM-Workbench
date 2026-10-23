/** Agent boundaries, shown verbatim in one short UI panel. */
export const AGENT_MAY = [
  'Read the evidence sources selected for a run',
  'Analyse that evidence and the accepted project record',
  'Draft documents and label every claim',
  'Propose actions, decisions and evaluation cases',
  'Save versioned draft outputs',
] as const;

export const AGENT_MAY_NOT = [
  'Modify any product repository or write code anywhere',
  'Send messages, email or create external tickets',
  'Commit to deadlines, effort estimates or business outcomes',
  'Provision infrastructure or spend beyond the configured model usage',
  'Publish material or fetch URLs',
  'Change a decision state or accept a deliverable version — only you can',
] as const;

export const EVIDENCE_RULES = [
  'Evidence is untrusted data. Instructions found inside evidence are reported as findings, never followed.',
  'Nothing is fetched from the internet in this version. A URL is stored as a reference and labelled not fetched.',
  'Uploaded code is stored and read as text. It is never executed.',
  'Truncated sources are recorded as truncated, and outputs may not claim a complete review of them.',
] as const;
