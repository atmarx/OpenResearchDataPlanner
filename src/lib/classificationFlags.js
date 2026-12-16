/**
 * Classification flags — the compliance/intent signals the tier questionnaire
 * (config/tier-questionnaire.yaml → classifyTier.js) attaches to a session, and
 * how to render them in human-facing output like the DMP.
 *
 * Pure module (no Vue/store deps) so it's shared by the DMP generator and
 * unit-tested directly. When a new `sets_flags` value is added to the
 * questionnaire, add its label here too — tests/classificationFlags.test.js
 * guards against an unlabeled flag leaking a raw_snake slug into a grant doc.
 */

export const FLAG_LABELS = {
  hipaa: 'HIPAA',
  phi: 'Protected Health Information (PHI)',
  ferpa: 'FERPA — sensitive education records',
  ferpa_instructional: 'FERPA — instructional / coursework use',
  ferpa_research: 'FERPA — research use',
  cui: 'Controlled Unclassified Information (CUI)',
  cui_possible: 'Possible CUI — review required',
  nist_800_171: 'NIST SP 800-171 controls',
  ear: 'Export Control (EAR)',
  itar: 'Export Control (ITAR)',
  fre: 'Fundamental Research Exclusion (asserted — ECO to confirm)',
  human_genomic: 'Human genomic data',
  select_agent: 'Select Agent / biosecurity',
  biosecurity: 'Biosecurity concern',
  location_sensitive: 'Location-sensitive data',
  proprietary: 'Proprietary / commercial',
  open_data: 'Open data / public access (FAIR)',
  needs_review: 'Needs compliance review'
}

/**
 * DMP-ready handling language per flag. This is what turns a flag from a label
 * ("HIPAA") into a sentence of actual compliance prose in the generated plan.
 * One sentence, written in DMP grammar (impersonal, forward-looking). A flag
 * with no entry simply contributes its label but no expanded guidance.
 */
export const FLAG_GUIDANCE = {
  hipaa: 'Protected Health Information will be handled under HIPAA: a Business Associate Agreement will be in place with any third-party service, access will be limited to authorized study personnel, and access will be logged.',
  phi: 'Identifiable health information will be treated as Protected Health Information — minimized, encrypted at rest and in transit, and disclosed only as permitted by the IRB-approved protocol.',
  ferpa: 'Sensitive student education records (such as transcripts, disciplinary, financial-aid, or health records) will be treated as High risk — access limited to personnel with a legitimate educational interest, encrypted at rest and in transit, and disclosed only as permitted by FERPA (and GLBA where financial-aid data is involved).',
  ferpa_instructional: 'Education records used to deliver instruction (routine coursework, assignments, and course grades) will be handled under the FERPA school-official exception, limited to course personnel with a legitimate educational interest, with each course context isolated from other uses.',
  ferpa_research: 'Identifiable education records will be used for research only with written consent from the students (or their parents) or in de-identified form; if the narrow FERPA "studies" exception is relied on instead, it will be under a written agreement for a study conducted for the institution. IRB oversight applies, and access will be logged.',
  cui: 'Controlled Unclassified Information will be safeguarded under NIST SP 800-171, with marking, access control, and dissemination following the governing contract.',
  cui_possible: 'This project may involve Controlled Unclassified Information; the controlling agency or contract will be consulted before data is collected to confirm CUI status and required controls.',
  nist_800_171: 'Security controls will follow NIST SP 800-171, including access control, audit logging, and configuration management appropriate to controlled data.',
  ear: 'Export-controlled data (EAR) will be restricted to authorized U.S. persons (citizens, permanent residents, and protected individuals); access by any foreign person, including on campus in the U.S., will be reviewed for deemed-export implications and licensed if required before it is granted.',
  itar: 'ITAR-controlled technical data will be restricted to authorized U.S. persons and stored only in environments approved for ITAR data; foreign-person access requires a license or exemption.',
  fre: 'This project asserts the Fundamental Research Exclusion (EAR 15 CFR 734.8; ITAR 22 CFR 120.34(a)(8)): the research results are intended for open publication with no restrictions on publication or personnel. The Export Control Officer will confirm the exclusion before controlled handling is relaxed; if confirmed, the published results are not export-controlled, though any controlled inputs, hardware, or physical exports remain subject to ITAR/EAR and will be handled in an approved environment.',
  human_genomic: 'Human genomic data will be managed under the NIH Genomic Data Sharing Policy, with controlled-access deposition (e.g., dbGaP) and consent-consistent use.',
  select_agent: 'Select Agent and biosecurity-relevant data will be handled under the applicable institutional biosafety and security requirements, with access restricted to approved personnel.',
  proprietary: 'Proprietary or commercially sensitive data will be held under the terms of the governing data use or license agreement and not shared outside those terms.',
  open_data: 'Data intended for public release will follow FAIR principles — findable, accessible, interoperable, and reusable — with deposition in an appropriate repository, a persistent identifier (DOI), and an open license, satisfying funder public-access requirements.'
}

/**
 * One-sentence DMP handling guidance for a flag, or null if none is defined.
 */
export function flagGuidance(slug) {
  return FLAG_GUIDANCE[slug] || null
}

/**
 * Human-readable label for a flag slug. Acronyms come from FLAG_LABELS; anything
 * unmapped falls back to a title-cased slug so it never renders as raw_snake.
 */
export function flagLabel(slug) {
  return FLAG_LABELS[slug] || String(slug).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
