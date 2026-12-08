## File Sync and Share (ownCloud)

Some project files containing {{tier.name}} data will be stored using
ownCloud, the file sync and share service {{institution.name}} runs on
campus. Because the service is operated by the institution itself, no
outside business associate holds the data.

**Storage Allocation:**
- Estimated usage: {{number service.estimate}} TB
- Cost: {{currency service.total_cost}} ({{#if (eq service.total_cost 0)}}included with university account{{else}}overage charges apply{{/if}})

**Security Controls:**
Given the {{tier.name}} classification of this data:
- Sharing disabled or restricted to authorized personnel only
- High-tier files kept in a dedicated, restricted folder
- External sharing prohibited
- Data remains on institutional servers

**Appropriate Use:**
ownCloud is used for:
- Working documents requiring easy access
- Files shared among authorized team members
- Documents not requiring high-throughput access

**Limitations:**
ownCloud is supplementary storage and not the primary repository for
research data. Large datasets, raw data, and archival copies are stored
on dedicated managed research storage infrastructure.

{{#if service.notes}}
**Additional Notes:**
{{service.notes}}
{{/if}}

**Data Protection:**
- Version history available for 30 days
- Deleted files recoverable from the trash bin for 30 days
- Encryption in transit and at rest
- Operated on campus under institutional security controls

**Access Control:**
Access is restricted to authorized project personnel. Sharing
permissions are managed by the PI with sharing limited to specific
{{institution.name}} accounts. No external sharing permitted for
{{tier.name}} data.
