## AI/ML Services (High-Risk Data)

This project will utilize {{institution.name}}'s StratusQuo AI (Thought Bubble)
deployment for natural language processing and AI-powered analysis of
{{tier.name}} data, operating under the Business Associate Agreement (BAA)
terms of the institution's data processing agreement with StratusQuo.

**Service Allocation:**
- Estimated usage: {{number service.estimate}} million tokens per month
- Grant period total: {{number service.total_estimate}} million tokens
- Estimated cost: {{currency service.total_cost}}

**Data Handling (Regulated Data):**
- All API calls are processed within the university's StratusQuo project under
  the institutional BAA terms; data does not leave the institutional cloud boundary
- Prompts and completions are not used to train or improve foundation models;
  the service may retain them briefly for abuse monitoring unless the
  institution has an approved exemption
- Protected Health Information is permitted only after review and approval, and
  only for personnel authorized on the IRB-approved protocol
- Access is logged and auditable; prompt/response logging is restricted to the
  minimum necessary for operations and security

{{#if service.notes}}
**Usage Guidelines:**
{{service.notes}}
{{/if}}

**Available Models:**
- Commercial frontier models for complex reasoning tasks
- Smaller, faster models for high-volume tasks
- Open models (Llama, Mistral, Qwen) where a project prefers them
- Text embedding models for semantic search and RAG applications

**Access Control:**
Access to the StratusQuo AI deployment for {{tier.name}} data requires:
- Active university credentials with MFA
- Completed cloud security assessment and required training
- Project-specific endpoint/key allocation scoped to authorized personnel
- Acceptance of the acceptable use policy and applicable BAA terms

**Compliance:**
- Use is governed by the BAA terms of the StratusQuo data processing agreement
- Suitable for HIPAA and FERPA data within the approved project configuration
- Not approved for Restricted (L4) data; use the Secure Enclave for L4 workloads
