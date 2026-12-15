/**
 * AI Disclosure Framework applet decision flow (/ai → Disclosure Framework).
 *
 * Pure data (no Vue deps) so tests can walk every path the way DecisionFlow.vue
 * does — see tests/decisionFlows.test.js.  The result is keyed by the
 * `requirement` value the answers write (resolveDisclosureRequirement), and
 * every key must exist in DISCLOSURE_GUIDANCE.  Icons are attached in
 * DisclosureFramework.vue.
 */

export const DISCLOSURE_QUESTIONS = [
  {
    id: 'context',
    question: 'What is the context of this work?',
    helpText: 'Different contexts have different disclosure norms and requirements.',
    options: [
      {
        value: 'course',
        label: 'Course assignment',
        description: 'Work submitted for academic credit',
        setsOutput: { context: 'course' },
        next: 'course-policy'
      },
      {
        value: 'thesis',
        label: 'Thesis or dissertation',
        description: 'Graduate research work',
        setsOutput: { context: 'thesis' },
        next: 'thesis-policy'
      },
      {
        value: 'publication',
        label: 'Publication (journal/conference)',
        description: 'Academic publishing',
        setsOutput: { context: 'publication' },
        next: 'venue-policy'
      },
      {
        value: 'grant',
        label: 'Grant proposal',
        description: 'Funding application',
        setsOutput: { context: 'grant' },
        next: 'sponsor-policy'
      },
      {
        value: 'internal',
        label: 'Internal document',
        description: 'Lab notes, team docs, presentations',
        setsOutput: { context: 'internal', requirement: 'optional' },
        next: 'ai-role'
      },
      {
        value: 'public',
        label: 'Public communication',
        description: 'Blog, social media, outreach',
        setsOutput: { context: 'public' },
        next: 'ai-role'
      },
      {
        value: 'review',
        label: 'Reviewing someone else\'s work',
        description: 'Peer review of a manuscript or grant proposal',
        setsOutput: { context: 'review', requirement: 'review-confidential' },
        setsFlags: ['confidential-review'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'course-policy',
    question: 'Does your instructor have an explicit AI policy?',
    helpText: 'Check your syllabus or ask your instructor.',
    options: [
      {
        value: 'prohibits',
        label: 'Yes — policy prohibits AI',
        description: 'AI use is not permitted for this course/assignment',
        setsOutput: { policyExists: true, policyType: 'prohibits', requirement: 'prohibited' },
        setsFlags: ['ai-prohibited'],
        next: 'complete'
      },
      {
        value: 'requires-disclosure',
        label: 'Yes — requires disclosure',
        description: 'AI is allowed with proper documentation',
        setsOutput: { policyExists: true, policyType: 'disclosure', requirement: 'required' },
        next: 'ai-role'
      },
      {
        value: 'permits',
        label: 'Yes — permits without disclosure',
        description: 'AI use is fine, no documentation required',
        setsOutput: { policyExists: true, policyType: 'permitted', requirement: 'optional' },
        next: 'ai-role'
      },
      {
        value: 'unclear',
        label: 'No policy or unclear',
        description: 'Syllabus doesn\'t address AI',
        setsOutput: { policyExists: false, requirement: 'ask' },
        setsFlags: ['ask-instructor'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'thesis-policy',
    question: 'Does your institution/department have a thesis AI policy?',
    helpText: 'Check with your graduate school or department.',
    options: [
      {
        value: 'has-policy',
        label: 'Yes — explicit policy exists',
        description: 'Graduate school has guidelines',
        setsOutput: { policyExists: true, requirement: 'per-policy' },
        next: 'ai-role'
      },
      {
        value: 'advisor',
        label: 'No policy — advisor discretion',
        description: 'Department defers to advisor',
        setsOutput: { policyExists: false, requirement: 'advisor' },
        setsFlags: ['consult-advisor'],
        next: 'ai-role'
      },
      {
        value: 'unknown',
        label: 'I don\'t know',
        description: 'Need to check',
        setsOutput: { policyExists: 'unknown', requirement: 'check' },
        setsFlags: ['check-policy'],
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'venue-policy',
    question: 'Does the venue (journal/conference) have an AI policy?',
    helpText: 'Check author guidelines and submission requirements.',
    options: [
      {
        value: 'prohibits',
        label: 'Yes — prohibits AI use',
        description: 'Venue does not allow AI-generated content',
        setsOutput: { policyExists: true, policyType: 'prohibits', requirement: 'prohibited' },
        setsFlags: ['venue-prohibits-ai'],
        next: 'complete'
      },
      {
        value: 'requires-disclosure',
        label: 'Yes — requires disclosure',
        description: 'Must disclose AI use in specific format',
        setsOutput: { policyExists: true, policyType: 'disclosure', requirement: 'required' },
        next: 'ai-role'
      },
      {
        value: 'permits',
        label: 'Yes — permits (disclosure optional)',
        description: 'AI allowed, documentation not mandatory',
        setsOutput: { policyExists: true, policyType: 'permitted', requirement: 'recommended' },
        next: 'ai-role'
      },
      {
        value: 'no-policy',
        label: 'No explicit policy',
        description: 'Author guidelines silent on AI',
        setsOutput: { policyExists: false, requirement: 'recommended' },
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'sponsor-policy',
    question: 'Does the funding sponsor have AI guidance?',
    helpText: 'Check the RFP and sponsor policies.',
    options: [
      {
        value: 'nih',
        label: 'NIH',
        description: 'NIH has an explicit rule on AI-developed applications',
        setsOutput: { policyExists: true, sponsor: 'nih', requirement: 'nih' },
        next: 'ai-role'
      },
      {
        value: 'nsf',
        label: 'NSF',
        description: 'NSF encourages disclosure in the Project Description',
        setsOutput: { policyExists: true, sponsor: 'nsf', requirement: 'nsf' },
        next: 'ai-role'
      },
      {
        value: 'has-guidance',
        label: 'Another sponsor that addresses AI',
        description: 'RFP or sponsor policy mentions AI',
        setsOutput: { policyExists: true, requirement: 'per-sponsor' },
        next: 'ai-role'
      },
      {
        value: 'no-guidance',
        label: 'Another sponsor, no explicit guidance',
        description: 'Sponsor silent on AI use (check the RFP first)',
        setsOutput: { policyExists: false, requirement: 'emerging' },
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'ai-role',
    question: 'What role did AI play in this work?',
    helpText: 'Different roles may have different disclosure expectations.',
    options: [
      {
        value: 'brainstorming',
        label: 'Brainstorming / ideation',
        description: 'Used for generating ideas you developed further',
        setsOutput: { aiRole: 'brainstorming', disclosureLevel: 'may-not-require' },
        next: 'complete'
      },
      {
        value: 'drafting',
        label: 'Drafting text',
        description: 'AI produced a draft you then rewrote in your own words',
        setsOutput: { aiRole: 'drafting', disclosureLevel: 'usually-required' },
        next: 'complete'
      },
      {
        value: 'editing',
        label: 'Editing / polishing',
        description: 'AI improved existing text',
        setsOutput: { aiRole: 'editing', disclosureLevel: 'gray-area' },
        next: 'complete'
      },
      {
        value: 'analysis',
        label: 'Analysis / results',
        description: 'AI helped with analysis steps you checked and can defend',
        setsOutput: { aiRole: 'analysis', disclosureLevel: 'definitely-required' },
        next: 'complete'
      },
      {
        value: 'code',
        label: 'Code generation',
        description: 'AI wrote code you read, understood, and tested',
        setsOutput: { aiRole: 'code', disclosureLevel: 'usually-required' },
        next: 'complete'
      },
      {
        value: 'figures-research',
        label: 'Research images',
        description: 'AI made or altered images that are your data: micrographs, gels, scans, photos',
        setsOutput: { aiRole: 'figures-research', disclosureLevel: 'usually-prohibited', requirement: 'research-images' },
        setsFlags: ['research-images'],
        next: 'complete'
      },
      {
        value: 'figures-illustration',
        label: 'Illustrations / schematics',
        description: 'AI helped make diagrams or concept art that aren\'t data',
        setsOutput: { aiRole: 'figures-illustration', disclosureLevel: 'usually-required' },
        next: 'complete'
      }
    ]
  }
]

export const DISCLOSURE_GUIDANCE = {
  prohibited: {
    label: 'AI Use Not Permitted',
    description: 'Based on the policy, you should not use AI for this work.',
    color: 'red',
    action: 'Do not use AI assistance for this work.'
  },
  required: {
    label: 'Disclosure Required',
    description: 'You must disclose AI use according to the relevant policy.',
    color: 'yellow',
    action: 'Document AI use and include disclosure in your submission.'
  },
  recommended: {
    label: 'Disclosure Recommended',
    description: 'While not strictly required, disclosure is best practice for transparency.',
    color: 'blue',
    action: 'Consider including a disclosure statement.'
  },
  optional: {
    label: 'Disclosure Optional',
    description: 'No disclosure requirement, but document for your own records.',
    color: 'green',
    action: 'Keep personal records of AI use for reproducibility.'
  },
  ask: {
    label: 'Clarification Needed',
    description: 'Ask your instructor before using AI for this assignment.',
    color: 'orange',
    action: 'Contact your instructor to clarify the AI policy.'
  },
  'per-policy': {
    label: 'Follow Institutional Policy',
    description: 'Follow your institution\'s specific requirements.',
    color: 'blue',
    action: 'Review and follow the institutional AI policy.'
  },
  'per-sponsor': {
    label: 'Follow Sponsor Guidance',
    description: 'Adhere to the funding agency\'s requirements.',
    color: 'blue',
    action: 'Follow sponsor-specific AI guidance.'
  },
  emerging: {
    label: 'Emerging Norms',
    description: 'Norms are developing. Default to transparency.',
    color: 'blue',
    action: 'Err on the side of disclosure for transparency.'
  },
  check: {
    label: 'Check Policy First',
    description: 'Verify your institution\'s requirements before proceeding.',
    color: 'orange',
    action: 'Contact your graduate school or department for guidance.'
  },
  advisor: {
    label: 'Consult Advisor',
    description: 'Discuss AI use with your thesis advisor.',
    color: 'blue',
    action: 'Talk to your advisor about appropriate AI use and disclosure.'
  },
  'review-confidential': {
    label: 'Don\'t Put It Into an AI Tool',
    description: 'A manuscript or proposal under review is confidential. NIH treats putting it into an AI tool as a breach of confidentiality, NSF bars reviewers from uploading proposal content to non-approved AI tools, and many journals have the same rule.',
    color: 'red',
    action: 'Don\'t upload or paste the work, or your notes on it, into an AI tool. Follow the venue\'s or sponsor\'s reviewer rules.',
    links: [
      { label: 'NIH: Using AI in peer review is a breach of confidentiality', url: 'https://www.csr.nih.gov/reviewmatters/2023/06/23/using-ai-in-peer-review-is-a-breach-of-confidentiality/' },
      { label: 'NSF: AI in merit review', url: 'https://www.nsf.gov/policies/ai/merit-review' }
    ]
  },
  nih: {
    label: 'NIH: The Application Has to Be Yours',
    description: 'NIH won\'t consider applications substantially developed by AI, or with sections substantially developed by AI, to be the applicant\'s original ideas. The same notice limits each PI to six applications per calendar year.',
    color: 'yellow',
    action: 'Write the application yourself. If AI touched it at all, be ready to show the ideas and the words are your own.',
    links: [
      { label: 'NIH NOT-OD-25-132', url: 'https://grants.nih.gov/grants/guide/notice-files/NOT-OD-25-132.html' }
    ]
  },
  nsf: {
    label: 'NSF: Disclosure Encouraged',
    description: 'NSF encourages proposers to say in the Project Description whether and how they used generative AI. You remain responsible for the accuracy and authenticity of everything in the proposal.',
    color: 'blue',
    action: 'Add a short statement on AI use to the Project Description.',
    links: [
      { label: 'NSF: AI in proposals and merit review', url: 'https://www.nsf.gov/policies/ai/merit-review' }
    ]
  },
  'research-images': {
    label: 'AI-Made Research Images: Usually Not Allowed',
    description: 'Major publishers, including Elsevier and Nature Portfolio, don\'t allow generative AI to create or alter images that are research data. The narrow exceptions include AI that is itself part of the research method, described in Methods.',
    color: 'red',
    action: 'Don\'t use AI to make or edit images that are your data. If AI is part of your method, describe it in Methods and check the venue\'s image policy.',
    links: [
      { label: 'Elsevier: Generative AI policies for journals', url: 'https://www.elsevier.com/about/policies-and-standards/generative-ai-policies-for-journals' },
      { label: 'Nature Portfolio: AI editorial policy', url: 'https://www.nature.com/nature-portfolio/editorial-policies/ai' }
    ]
  }
}

// A path that never writes `requirement` gets the 'recommended' card.
export function resolveDisclosureRequirement(output) {
  return output.requirement || 'recommended'
}
