## AI/ML Services

This project will utilize {{institution.name}}'s StratusQuo AI
(Thought Bubble) deployment for natural language processing and AI-powered analysis.

**Service Allocation:**
- Estimated usage: {{number service.estimate}} million tokens per month
- Grant period total: {{number service.total_estimate}} million tokens
- Estimated cost: {{currency service.total_cost}}

**Data Handling:**
- All API calls processed through the university's StratusQuo project
- Data does not leave the institutional cloud boundary
- No data retained by the AI service after processing
- Prompts and completions are not used for model training

{{#if service.notes}}
**Usage Guidelines:**
{{service.notes}}
{{/if}}

**Available Models:**
- Commercial frontier models for complex reasoning tasks
- Smaller, faster models for high-volume, lower-complexity tasks
- Open models (Llama, Mistral, Qwen) where a project prefers them
- Text embedding models for semantic search and RAG applications

**Access Control:**
Access to the StratusQuo AI deployment requires:
- Active university credentials
- Project-specific API key allocation
- Acceptance of acceptable use policy
