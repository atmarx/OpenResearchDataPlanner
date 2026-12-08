## Web Application Hosting

Research web applications will be hosted on {{institution.name}}'s managed
StratusQuo cloud platform, providing containerized application hosting with
CI/CD pipelines and managed database services.

**Resource Allocation:**
- Estimated monthly StratusQuo spend: {{currency service.estimate}}
- Grant period total: {{currency service.total_cost}}

**Service Features:**
- The campus GitLab for source control and CI/CD pipelines
- StratusQuo managed containers for scalable application hosting
- Managed PostgreSQL (or other StratusQuo database services)
- Custom domain and SSL certificate management
- Application monitoring and logging
- Pipeline setup consultation included

{{#if service.notes}}
**Usage Guidelines:**
{{service.notes}}
{{/if}}

**Data Handling:**
Application data is stored in managed StratusQuo database services with
automatic backups. Static assets and uploads can be stored in StratusQuo
object storage or institutional file servers. All data in StratusQuo is
covered by the university's agreement with the provider.

**Access Control:**
Application authentication integrates with campus single sign-on.
Administrative access to infrastructure is managed through the
Research Computing team. Developers receive appropriate permissions
through the project's GitLab group.
