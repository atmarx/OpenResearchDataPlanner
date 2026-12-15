/**
 * IRB/Human Subjects applet decision flow (/ai → IRB Workflow).
 *
 * Pure data (no Vue deps) so tests can walk every path the way DecisionFlow.vue
 * does — see tests/decisionFlows.test.js.  The final status comes from
 * resolveIrbStatus (src/lib/irbStatus.js), and must be a key of
 * IRB_STATUS_INFO.  Icons are attached in IrbWorkflow.vue.
 */

export const IRB_QUESTIONS = [
  {
    id: 'protocol-mentions',
    question: 'Does your IRB protocol mention AI or machine learning tools?',
    helpText: 'Check your approved protocol document for any mention of AI, ML, or computational analysis.',
    options: [
      {
        value: 'explicit-yes',
        label: 'Yes — explicitly permits AI/ML tools',
        description: 'Protocol names specific tools or categories that are approved',
        setsOutput: { status: 'covered', protocolMentions: 'explicit' },
        next: 'which-tools'
      },
      {
        value: 'explicit-no',
        label: 'Yes — explicitly prohibits AI/ML tools',
        description: 'Protocol forbids use of AI or external data processing',
        setsOutput: { status: 'prohibited', protocolMentions: 'prohibits' },
        setsFlags: ['irb-prohibits-ai'],
        next: 'complete'
      },
      {
        value: 'no-mention',
        label: 'No mention of AI or computational analysis',
        description: 'Protocol is silent on this topic',
        setsOutput: { protocolMentions: 'none' },
        next: 'consent-check'
      }
    ]
  },
  {
    id: 'which-tools',
    question: 'Which AI tools are covered by your protocol?',
    helpText: 'Document the specific tools or categories approved.',
    options: [
      {
        value: 'specific',
        label: 'Specific tools are named',
        description: 'Protocol lists particular AI services',
        setsOutput: { toolsCovered: 'specific' },
        next: 'baa-check'
      },
      {
        value: 'categories',
        label: 'Categories are described',
        description: 'E.g., "institutionally approved AI tools"',
        setsOutput: { toolsCovered: 'categories' },
        next: 'baa-check'
      },
      {
        value: 'broad',
        label: 'Broad computational analysis language',
        description: 'May or may not cover AI specifically',
        setsOutput: { toolsCovered: 'broad', status: 'consult_irb' },
        setsFlags: ['irb-consult-recommended'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'consent-check',
    question: 'Do participant consent forms mention AI-assisted analysis?',
    helpText: 'Review what participants agreed to regarding data analysis methods.',
    options: [
      {
        value: 'mentions-ai',
        label: 'Yes — consent mentions AI/ML analysis',
        description: 'Participants were informed AI might be used',
        setsOutput: { consentCovers: true },
        next: 'cloud-sharing'
      },
      {
        value: 'mentions-computational',
        label: 'Mentions "computational analysis" broadly',
        description: 'General language that might include AI',
        setsOutput: { consentCovers: 'unclear' },
        setsFlags: ['consent-unclear'],
        next: 'cloud-sharing'
      },
      {
        value: 'silent',
        label: 'No mention of analysis methods',
        description: 'Consent doesn\'t address how data will be analyzed',
        setsOutput: { consentCovers: false },
        setsFlags: ['consent-silent'],
        next: 'cloud-sharing'
      }
    ]
  },
  {
    id: 'cloud-sharing',
    question: 'Does using cloud AI constitute "data sharing" under your protocol?',
    helpText: 'Sending data to OpenAI, Anthropic, etc. means sharing with a third party.',
    learnMore: {
      title: 'Why this matters',
      content: `When you paste data into a cloud AI service, that data is transmitted to servers owned by the AI vendor. This is technically "sharing data with a third party."

Your IRB protocol may have restrictions on third-party data sharing, and the Common Rule ties permissible uses to what participants consented to (45 CFR § 46.116). Even if the AI vendor promises not to use your data for training, the act of transmission itself may require disclosure — and for PHI, a Business Associate Agreement (45 CFR § 164.502(e)).

Local AI models (running on your own computer) do not involve third-party data sharing. Check that the model really is local: Ollama's ":cloud" models, for example, run on Ollama's servers even though you start them from your own machine.`
    },
    options: [
      {
        value: 'allowed',
        label: 'Protocol allows third-party data processors',
        description: 'Sharing for analysis purposes is permitted',
        setsOutput: { sharingAllowed: true },
        next: 'baa-check'
      },
      {
        value: 'unclear',
        label: 'Unclear — protocol doesn\'t address this',
        description: 'May need clarification from IRB',
        setsOutput: { sharingAllowed: 'unclear', status: 'consult_irb' },
        setsFlags: ['sharing-unclear'],
        next: 'complete'
      },
      {
        value: 'prohibited',
        label: 'Protocol prohibits external data sharing',
        description: 'Cannot use cloud AI tools',
        setsOutput: { sharingAllowed: false, status: 'local_only' },
        setsFlags: ['cloud-prohibited'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'baa-check',
    question: 'For HIPAA data: Does the AI tool provider have a BAA?',
    helpText: 'Business Associate Agreements are required before a vendor may handle HIPAA PHI (45 CFR § 164.502(e), § 164.504(e)).',
    options: [
      {
        value: 'not-hipaa',
        label: 'Not applicable — data is not HIPAA-covered',
        description: 'No PHI involved',
        setsOutput: { baaRequired: false, status: 'covered' },
        next: 'complete'
      },
      {
        value: 'has-baa',
        label: 'Yes — using enterprise tool with BAA',
        description: 'Institution has BAA with AI provider',
        setsOutput: { baaRequired: true, baaInPlace: true, status: 'covered' },
        next: 'complete'
      },
      {
        value: 'no-baa',
        label: 'No — personal/consumer account without BAA',
        description: 'Any personal account, paid or not: ChatGPT Free/Plus/Pro, Claude Free/Pro/Max, personal Gemini',
        setsOutput: { baaRequired: true, baaInPlace: false, status: 'prohibited' },
        setsFlags: ['no-baa-prohibited'],
        next: 'complete'
      },
      {
        value: 'unknown',
        label: 'I don\'t know',
        description: 'Need to check with institution',
        setsOutput: { baaRequired: true, baaInPlace: 'unknown', status: 'consult_irb' },
        setsFlags: ['baa-check-needed'],
        next: 'complete'
      }
    ]
  }
]

export const IRB_STATUS_INFO = {
  covered: {
    label: 'Covered',
    description: 'Your IRB protocol appears to cover AI tool use. Proceed with the tools specified or permitted. You still own every output: check it before it goes into your analysis or paper.',
    color: 'green',
  },
  consult_irb: {
    label: 'Consult IRB',
    description: 'Some aspects are unclear. Contact your IRB for a determination before proceeding.',
    color: 'yellow',
  },
  amendment_needed: {
    label: 'Amendment Needed',
    description: 'Your protocol likely needs an amendment to cover AI tool use. Contact your IRB.',
    color: 'orange',
  },
  local_only: {
    label: 'Local Models Only',
    description: 'Cloud AI tools are not permitted. You may use local models that don\'t transmit data.',
    color: 'blue',
  },
  prohibited: {
    label: 'AI Use Prohibited',
    description: 'Your current protocol does not permit AI tool use for this data. Consider a protocol amendment.',
    color: 'red',
  }
}
