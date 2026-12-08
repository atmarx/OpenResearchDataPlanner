## Web Application Hosting

Research web applications will be hosted on {{institution.name}}'s managed
StratusQuo cloud platform with enhanced security controls appropriate for {{tier.name}}
data, providing secure containerized hosting with compliant infrastructure.

**Resource Allocation:**
- Estimated monthly StratusQuo spend: {{currency service.estimate}}
- Grant period total: {{currency service.total_cost}}

**Security Controls:**
Given the {{tier.name}} classification of this data:
- Private endpoints only (no public internet access)
- Web Application Firewall (WAF) enabled
- DDoS protection enabled
- Data encryption with customer-managed keys
- Security assessment required before deployment
- Network isolation on a private network

**Service Features:**
- The campus GitLab for source control and CI/CD pipelines
- StratusQuo managed containers in an isolated environment
- Managed PostgreSQL with private endpoints
- Application monitoring and security logging
- Incident response integration

{{#if service.notes}}
**Special Considerations:**
{{service.notes}}
{{/if}}

**Data Handling:**
Application data is stored in managed StratusQuo database services with
encryption at rest using customer-managed keys. All data access is
logged and auditable. Backups are encrypted and retained per
compliance requirements.

**Access Control:**
Application authentication requires campus single sign-on with MFA. Administrative
access is restricted to authorized personnel with security training.
All access is logged and subject to periodic review.
