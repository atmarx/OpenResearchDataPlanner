import Handlebars from 'handlebars'

/**
 * The one place Handlebars helpers get registered. Everything that compiles a
 * template — the DMP generator (useDMPGenerator) and the slate/export
 * templates (useExport) — imports Handlebars from HERE, so the helpers exist
 * no matter which page loaded first. They used to register as a side effect of
 * useDMPGenerator alone, so Export → Markdown from /services or /calculators
 * in a fresh tab threw `Missing helper: "number"`.
 */
function registerHelpers() {
  // Currency formatting helper
  Handlebars.registerHelper('currency', function(value) {
    if (value == null || isNaN(value)) return '$0'
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(value)
  })

  // Number formatting helper
  Handlebars.registerHelper('number', function(value) {
    if (value == null || isNaN(value)) return '0'
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 2
    }).format(value)
  })

  // Equality helper
  Handlebars.registerHelper('eq', function(a, b) {
    return a === b
  })

  // Greater than helper
  Handlebars.registerHelper('gt', function(a, b) {
    return a > b
  })

  // Less than helper
  Handlebars.registerHelper('lt', function(a, b) {
    return a < b
  })

  // Date formatting helper
  Handlebars.registerHelper('date', function(value) {
    if (!value) return ''
    const date = new Date(value)
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
  })

  // Pluralize helper
  Handlebars.registerHelper('pluralize', function(count, singular, plural) {
    return count === 1 ? singular : (plural || singular + 's')
  })

  // Date with a simple format switch, used by the export templates
  Handlebars.registerHelper('formatDate', function(value, format) {
    if (!value) return ''
    const date = new Date(value)

    // Simple format support
    if (format === 'YYYY-MM-DD') {
      return date.toISOString().slice(0, 10) // UTC calendar date
    } else if (format === 'h:mm A') {
      return date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      })
    } else {
      // Default: "February 11, 2026"
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    }
  })
}

registerHelpers()

export default Handlebars
