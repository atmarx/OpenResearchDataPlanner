/**
 * Tool Picker categories and gating (/ai → Tool Picker).
 *
 * Pure data (no Vue deps) so tests can check Data Check's sensitivity levels
 * against the gating — see tests/decisionFlows.test.js.  Icons are attached in
 * ToolPicker.vue.
 */

export const TOOL_CATEGORIES = [
  {
    id: 'consumer',
    name: 'Consumer Cloud',
    examples: 'Any personal account, paid or not: ChatGPT Free/Plus/Pro, Claude Free/Pro/Max, personal Gemini',
    description: 'Data may be used for training. No institutional agreement, even on a paid plan.',
    dataPolicy: 'Stored on third-party servers. May be used for model improvement.',
    forSensitivity: ['public'],
    prohibited: ['high', 'restricted'],
    warning: 'Not suitable for sensitive data. Check terms of service.'
  },
  {
    id: 'enterprise',
    name: 'Enterprise Cloud',
    examples: 'Institution-licensed ChatGPT, Claude, Gemini, or Microsoft Copilot (Edu or Enterprise plans), Microsoft Foundry',
    description: 'Data not used for training. BAA possible; confirm yours covers this use.',
    dataPolicy: 'Enterprise agreements. Audit logs. Data isolation.',
    forSensitivity: ['public', 'internal', 'confidential'],
    prohibited: ['restricted'],
    warning: 'Verify institutional agreement is in place. Check BAA status for HIPAA data.'
  },
  {
    id: 'institutional',
    name: 'Institutionally Hosted',
    examples: 'University AI Portal (if available)',
    description: 'Run or contracted by your institution. Institutional policies apply.',
    dataPolicy: 'Depends on how it\'s hosted: many campus AI portals pass your data to a commercial cloud API. Ask IT whether it runs on campus.',
    forSensitivity: ['public', 'internal', 'confidential', 'high'],
    prohibited: [],
    warning: 'Check if your institution offers this. May satisfy IRB "no external sharing" requirements.'
  },
  {
    id: 'local',
    name: 'Local Models',
    examples: 'Open-weight models (Gemma, Qwen, Llama, Mistral) via Ollama or LM Studio — local weights only, not Ollama\'s ":cloud" models',
    description: 'Data stays on your machine, as long as the model really runs there.',
    dataPolicy: 'No external transmission when run locally. Ollama\'s ":cloud" models run on Ollama\'s servers.',
    forSensitivity: ['public', 'internal', 'confidential', 'high'],
    prohibited: [],
    warning: 'Requires technical setup, and the machine itself must be approved for your data. For restricted data, ask your security office first. See Model Selection Guide for help choosing.'
  }
]

// prohibited beats available; a sensitivity in neither list is 'caution'. That
// includes DataCheck's 'variable' (IRB-determined), which lands every category
// on caution, and 'restricted' for local models: a laptop isn't an approved
// environment for CUI or export-controlled data by default, so it's caution,
// not available. FRE arrives as 'high', so it inherits High's gating.
export function getToolStatus(category, sensitivity) {
  if (category.prohibited.includes(sensitivity)) {
    return 'prohibited'
  }
  if (category.forSensitivity.includes(sensitivity)) {
    return 'available'
  }
  return 'caution'
}
