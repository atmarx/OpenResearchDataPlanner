## Electronic Lab Notebook (eLabFTW)

Research procedures, protocols, and experimental documentation involving
{{tier.name}} data will be maintained in eLabFTW, an open-source electronic lab
notebook that {{institution.name}} runs on campus, with appropriate
security controls.

**Notebook Allocation:**
- Lab team spaces: {{number service.estimate}}
- Cost: {{currency service.total_cost}} (campus service, no charge)

**Security Controls:**
Given the {{tier.name}} classification of this data:
- Notebook access restricted to authorized personnel only
- No external collaborators permitted
- All access logged and auditable
- PI approval required for any permission changes

**Appropriate Use:**
eLabFTW is used for:
- Experimental protocols and procedures
- Daily lab notes and observations
- Small supporting files and images
- Documentation of methodologies

**Storage Limitations:**
The campus eLabFTW instance is a notebook, not a data store:
- Maximum upload size: 4 GB per file
- Not suitable for large datasets

Large datasets, raw instrument output, and bulk data files containing
{{tier.name}} information must be stored on managed research storage
infrastructure, with references maintained in the lab notebook.

{{#if service.notes}}
**Additional Notes:**
{{service.notes}}
{{/if}}

**Data Integrity:**
- Complete version history and audit trail
- Trusted timestamping and entry locking for research integrity
- Entries can be signed off by the PI or a designated witness
- All modifications logged with user attribution
- Labs subject to FDA 21 CFR Part 11 must validate the system for that use themselves

**Access Control:**
Notebook access is strictly limited to authorized project personnel.
The PI controls membership with explicit approval required for each
user. All access and modifications are logged and subject to audit.

**Long-Term Retention:**
Lab notebooks containing {{tier.name}} data will be retained for the
required retention period with maintained access controls. At project
conclusion, notebooks can be exported and archived per institutional
records retention policies.
