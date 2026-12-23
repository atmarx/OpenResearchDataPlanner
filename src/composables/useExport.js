import Handlebars from '@/lib/handlebars'
import { startingPointMarkdown } from '@/lib/startingPoint'
import { sizingLabel } from '@/lib/serviceFamilies'
import { useSlateStore } from '@/stores/slateStore'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { computeFanda } from '@/lib/pricing'

// Slate totals plus F&A ("fanda" = Facilities & Administrative, i.e. indirect
// costs) at meta.indirect_costs.default_rate. Per-year figures cover grant-
// period services + software licences; the archive tail runs after the grant
// and is totalled separately (archive*). F&A is charged on everything without
// `fa_exempt: true` — the same base the Results budget uses (computeBudget),
// so annual F&A x grant years + archive F&A matches it. rate_basis (e.g.
// MTDC) is only echoed as a label; sponsor_rates in meta.yaml aren't read.
function buildTotals(slateStore, configStore) {
  const ic = configStore.config?.meta?.indirect_costs
  const rate = ic?.default_rate ?? 0
  const direct = { monthly: slateStore.totalMonthlyCost, annual: slateStore.totalAnnualCost }
  const { perYear, archive } = slateStore.computeSlateFanda(rate)
  return {
    monthly: direct.monthly,
    annual: direct.annual,
    softwareAnnual: slateStore.softwareAnnualTotal,
    fandaRate: rate,
    fandaRateLabel: ic?.rate_label ?? null,
    fandaRateBasis: ic?.rate_basis ?? null,
    fandaBaseMonthly: perYear.baseMonthly,
    fandaBaseAnnual: perYear.baseAnnual,
    fandaExemptMonthly: perYear.exemptMonthly,
    fandaExemptAnnual: perYear.exemptAnnual,
    fandaMonthly: perYear.fandaMonthly,
    fandaAnnual: perYear.fandaAnnual,
    totalMonthlyWithFanda: direct.monthly + perYear.fandaMonthly,
    totalAnnualWithFanda: direct.annual + perYear.fandaAnnual,
    archiveYears: slateStore.archiveYears,
    archive: slateStore.archiveTotalCost,
    archiveFanda: archive.fandaAnnual,
    archiveWithFanda: slateStore.archiveTotalCost + archive.fandaAnnual,
    fandaNote: ic?.note ?? null,
    fandaPolicyUrl: ic?.policy_url ?? null
  }
}

/**
 * Composable for exporting slate data
 */
export function useExport() {
  const slateStore = useSlateStore()
  const configStore = useConfigStore()
  const sessionStore = useSessionStore()

  /**
   * Generate a safe filename from project name
   * Uses descriptive suffixes: .share.json (for IT), .draft.md (for researcher)
   */
  function generateFilename(projectName, format) {
    const date = new Date().toISOString().slice(0, 10)
    const safeName = projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')

    const suffix = format === 'json' ? 'share.json' : 'draft.md'
    return `${safeName}-${date}.${suffix}`
  }

  /**
   * Build context for export templates
   */
  function buildExportContext(projectName, finalNotes, contact = null) {
    const tier = sessionStore.selectedTier
      ? configStore.tiersBySlug[sessionStore.selectedTier]
      : null

    return {
      projectName,
      finalNotes,
      exportedAt: new Date().toISOString(),
      tier,
      items: slateStore.slate.items.map(item => ({
        ...item,
        serviceName: configStore.servicesBySlug[item.service]?.name || item.service,
        // "2 x nimbus.m8 at $0.42/hr, 730 hr/mo": what a dollar budget stands for
        sizingLabel: sizingLabel(item.sizing) || null,
        archiveTotal: item.archiveYears ? (item.annualEstimate || 0) * item.archiveYears : null
      })),
      software: slateStore.slate.software,
      totals: buildTotals(slateStore, configStore),
      contact: contact || slateStore.slate.contact,
      institution: configStore.config?.meta?.institution,
      // Opens every exported file: a draft for discussion, not a finished plan.
      startingPoint: startingPointMarkdown(configStore.config)
    }
  }

  /**
   * Export slate as JSON (for Support Workbench import)
   */
  function exportJSON(projectName, finalNotes, contact = null) {
    const context = buildExportContext(projectName, finalNotes, contact)

    // Researcher -> Support Workbench interchange file. schema_version must
    // match what workbenchStore.exportPlanJSON writes back ('1.3');
    // WorkbenchDashboard only accepts files carrying schema_version (or the
    // export_version that sessionStore/slateStore exports use).
    // 1.3 adds the answers a reviewer needs and the planner already holds:
    // classification_flags, grant_period, retention.  Additive — a 1.2 reader
    // ignores them, and the workbench treats them as optional.
    const session = sessionStore.session || {}
    const data = {
      schema_version: '1.3',
      exported_at: context.exportedAt,
      project_name: projectName,
      institution: context.institution?.name || 'Unknown',
      tier: context.tier?.slug || null,
      tier_name: context.tier?.name || null,
      classification_flags: [...(session.classification_flags || [])],
      grant_period: session.grant_period ? { ...session.grant_period } : null,
      retention: session.retention
        ? { longest_years: session.retention.longest_years ?? null, schedules: [...(session.retention.schedules || [])] }
        : null,
      final_notes: finalNotes || null,
      // The plan itself, so this one file also opens in the planner (lib/planFile)
      session: { ...session, name: session.name || projectName || null },
      contact: contact || null,
      slate: {
        ...slateStore.slate,
        projectName,
        finalNotes
      },
      // Versioning fields for Support Workbench round-trip
      slate_version: 1,
      slate_history: [{
        version: 1,
        timestamp: context.exportedAt,
        actor: 'researcher',
        actor_name: contact?.name || null,
        change_note: 'Initial submission',
        items: slateStore.slate.items.map(item => item.id)
      }],
      totals: buildTotals(slateStore, configStore)
    }

    const json = JSON.stringify(data, null, 2)
    downloadFile(json, generateFilename(projectName, 'json'), 'application/json')
  }

  /**
   * Export slate as Markdown (human-readable)
   */
  function exportMarkdown(projectName, finalNotes, contact = null) {
    const templateSource = configStore.config?.exportTemplates?.['slate-export']

    if (!templateSource) {
      console.error('Export template not found: slate-export')
      // Fallback to basic format
      const context = buildExportContext(projectName, finalNotes, contact)
      const markdown = generateFallbackMarkdown(context)
      downloadFile(markdown, generateFilename(projectName, 'md'), 'text/markdown')
      return
    }

    const context = buildExportContext(projectName, finalNotes, contact)
    let markdown
    try {
      markdown = Handlebars.compile(templateSource)(context)
    } catch (e) {
      // A broken institution template shouldn't eat the download — hand over
      // the plain version and say why in the console.
      console.error('slate-export template failed, using fallback markdown:', e)
      markdown = generateFallbackMarkdown(context)
    }
    downloadFile(markdown, generateFilename(projectName, 'md'), 'text/markdown')
  }

  /**
   * Generate basic markdown if template is missing
   */
  function generateFallbackMarkdown(context) {
    let md = `# Research Computing Plan (draft): ${context.projectName}\n\n`
    md += `${context.startingPoint}\n\n`
    md += `**Exported:** ${new Date(context.exportedAt).toLocaleDateString()}\n\n`

    if (context.contact) {
      md += `**Contact:** `
      const parts = []
      if (context.contact.name) parts.push(context.contact.name)
      if (context.contact.department) parts.push(context.contact.department)
      if (context.contact.email) parts.push(`<${context.contact.email}>`)
      md += parts.join(', ') + '\n\n'
    }

    if (context.tier) {
      md += `**Classification:** ${context.tier.name}\n\n`
    }

    md += `## Requested Services\n\n`

    for (const item of context.items) {
      md += `### ${item.serviceName}\n`
      md += `- Quantity: ${item.quantity} ${item.unit}\n`
      if (item.sizingLabel) md += `- Budgeted as: ${item.sizingLabel}\n`
      if (item.archiveYears) {
        md += `- Archive after the grant: $${item.archiveTotal?.toLocaleString() || 0} ($${item.annualEstimate?.toLocaleString() || 0}/yr x ${item.archiveYears} yr)\n`
      } else if (item.oneTimeEstimate > 0) {
        md += `- One-time cost: $${item.oneTimeEstimate.toLocaleString()} (yearly totals count its share of the grant)\n`
      } else {
        md += `- Annual Cost: $${item.annualEstimate?.toLocaleString() || 0}\n`
      }
      if (item.notes) {
        md += `- Notes: ${item.notes}\n`
      }
      md += '\n'
    }

    md += `## Cost Summary\n\n`
    md += `- Monthly (direct): $${context.totals.monthly?.toLocaleString() || 0}\n`
    md += `- Annual (direct): $${context.totals.annual?.toLocaleString() || 0}\n`
    if (context.totals.fandaRate > 0) {
      md += `- F&A (${context.totals.fandaRateLabel || context.totals.fandaRate * 100 + '%'} ${context.totals.fandaRateBasis || ''}): $${context.totals.fandaAnnual?.toLocaleString() || 0}/yr\n`
      if (context.totals.fandaExemptAnnual > 0) {
        md += `- F&A-exempt services (no F&A charged): $${context.totals.fandaExemptAnnual.toLocaleString()}/yr\n`
      }
      md += `- **Total with F&A (annual): $${context.totals.totalAnnualWithFanda?.toLocaleString() || 0}**\n`
    }
    if (context.totals.archive > 0) {
      md += `- Archive after the grant (${context.totals.archiveYears} yr): $${context.totals.archive.toLocaleString()}`
      md += context.totals.archiveFanda > 0 ? ` + F&A $${context.totals.archiveFanda.toLocaleString()}\n` : '\n'
    }
    md += '\n'

    if (context.finalNotes) {
      md += `## Additional Notes\n\n${context.finalNotes}\n\n`
    }

    md += `---\n\n*Generated by Research Data Planner*\n`

    return md
  }

  /**
   * Trigger file download
   */
  function downloadFile(content, filename, type) {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return {
    generateFilename,
    buildExportContext,
    exportJSON,
    exportMarkdown
  }
}
