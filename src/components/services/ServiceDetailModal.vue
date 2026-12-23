<script setup>
// One service, in full: what it is, where your data tier lets you use it, what
// it costs, how it compares, and the institution's own service page
// (documentation_url) for everything else.  Opened from the services page;
// the page owns the URL hash, so a link to /services#<slug> opens it.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { X, Plus, ExternalLink, Link2, Check, AlertTriangle, Info, XCircle, ShieldCheck, Minus } from 'lucide-vue-next'
import AnnotatedText from '@/components/acronyms/AnnotatedText.vue'
import AnnotatedHtml from '@/components/acronyms/AnnotatedHtml.vue'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'
import { renderMarkdown } from '@/lib/markdown'
import { availabilityFor, complianceFor, priceSummary, featuresFor } from '@/lib/serviceInfo'
import { cloudValue } from '@/lib/cloudValue'
import { useConfigStore } from '@/stores/configStore'

const props = defineProps({
  service: { type: Object, required: true },
  tiers: { type: Array, default: () => [] },
  category: { type: Object, default: null },
  mappingsIndex: { type: Object, default: () => ({}) },
  servicesBySlug: { type: Object, default: () => ({}) },
  tierClass: { type: Function, required: true },
  // The service's family, resolved (lib/serviceFamilies familyView), or null.
  family: { type: Object, default: null },
  // The primary button.  The services page adds to the slate; the wizard
  // adds to (or removes from) the plan.
  addLabel: { type: String, default: 'Add to slate' },
  added: { type: Boolean, default: false },
  // Why this service can't be added from here, in a few words (or null).
  // Shown in place of the primary button: reading about it is still fine.
  addBlocked: { type: String, default: null },
  // Where "Copy link" points.  Off inside the wizard, where a link can't
  // bring anyone back to this step.
  shareable: { type: Boolean, default: true }
})
const emit = defineEmits(['close', 'add', 'open'])

const closeBtn = ref(null)
let returnFocus = null

const availability = computed(() => props.tiers.map(t => ({ tier: t, ...availabilityFor(props.service.slug, t.slug, props.mappingsIndex) })))
const compliance = computed(() => complianceFor(props.service.slug, props.mappingsIndex))
const price = computed(() => priceSummary(props.service.cost_model))
const features = computed(() => featuresFor(props.service, props.category))
// What a commercial cloud lists for the same thing (cloud-prices.yaml), or null.
const configStore = useConfigStore()
const cloud = computed(() => cloudValue(props.service, configStore.config?.cloud_prices))
const cloudAsOf = computed(() => cloud.value?.asOf
  ? new Date(`${cloud.value.asOf}T00:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  : null)
const related = computed(() => (props.service.recommended_with || [])
  .map(r => ({ ...r, target: props.servicesBySlug[r.service] }))
  .filter(r => r.target))
// Cost advice from explainers.yaml: the family's (how to keep the bill down),
// then the service's own pricing_explainer.  ExplainerJit skips unknown ids.
const explainerIds = computed(() => [...new Set([...(props.family?.explainers || []), props.service.pricing_explainer].filter(Boolean))])
// A flat unit price is one number in the config; tiered and pass-through
// prices have no single value to point at.
const editablePrice = computed(() => (props.service.cost_model?.type === 'unit' && props.service.cost_model?.unit !== 'USD' && typeof props.service.cost_model?.price === 'number'
  ? `services[slug=${props.service.slug}].cost_model.price`
  : undefined))
const docLabel = computed(() => props.service.documentation_label || 'Full service page')

const STATUS = {
  available: { icon: Check, cls: 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400' },
  review: { icon: AlertTriangle, cls: 'bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400' },
  consultation: { icon: Info, cls: 'bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
  unavailable: { icon: XCircle, cls: 'bg-surface-alt text-text-muted' }
}
const FEATURE = {
  full: { icon: Check, cls: 'text-green-600 dark:text-green-400', label: 'Yes' },
  partial: { icon: Minus, cls: 'text-yellow-600 dark:text-yellow-400', label: 'Partly' },
  none: { icon: X, cls: 'text-text-muted', label: 'No' }
}

// Share link
const copied = ref(false)
async function copyLink() {
  const url = `${window.location.origin}/services#${props.service.slug}`
  try { await navigator.clipboard.writeText(url) } catch { /* clipboard blocked: the URL bar has it too */ }
  copied.value = true
  setTimeout(() => { copied.value = false }, 2000)
}

function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); emit('close') }
}
onMounted(() => {
  returnFocus = document.activeElement
  document.addEventListener('keydown', onKey)
  nextTick(() => closeBtn.value?.focus())
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKey)
  if (returnFocus?.isConnected) returnFocus.focus()
})
// Following a "pairs well with" link swaps the service in place: start at the top.
const scroller = ref(null)
watch(() => props.service.slug, () => { scroller.value?.scrollTo({ top: 0 }); closeBtn.value?.focus() })
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="emit('close')"
    >
      <div
        class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-surface shadow-2xl"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`service-${service.slug}-title`"
      >
        <!-- Header -->
        <div class="flex items-start gap-3 border-b border-border p-5">
          <div class="min-w-0 flex-1">
            <p v-if="category" class="text-xs font-semibold uppercase tracking-wider text-text-muted">{{ category.name }}</p>
            <h2 :id="`service-${service.slug}-title`" class="mt-0.5 text-xl font-semibold text-text">{{ service.name }}</h2>
            <div class="mt-2 flex flex-wrap items-center gap-1.5">
              <span
                v-for="d in service.deployment || []"
                :key="d"
                class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium"
                :class="d === 'cloud'
                  ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'"
              >{{ { 'on-prem': 'On-prem', cloud: 'Cloud', hybrid: 'Hybrid' }[d] || d }}</span>
              <span
                v-for="t in service.tech || []"
                :key="t"
                class="inline-flex items-center rounded border border-border bg-surface-alt px-1.5 py-0.5 text-xs font-medium text-text-secondary"
              >{{ t }}</span>
              <span
                v-if="compliance?.hasBaa"
                class="inline-flex items-center gap-1 rounded bg-teal-100 px-1.5 py-0.5 text-xs font-medium text-teal-700 dark:bg-teal-900/30 dark:text-teal-300"
              ><ShieldCheck class="h-3 w-3" aria-hidden="true" />BAA</span>
            </div>
          </div>
          <button
            ref="closeBtn"
            type="button"
            class="rounded-lg p-2 text-text-muted hover:bg-surface-alt hover:text-text"
            aria-label="Close"
            @click="emit('close')"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <!-- Body -->
        <div ref="scroller" class="flex-1 space-y-6 overflow-y-auto overscroll-contain p-5">
          <div class="md-body text-sm text-text-secondary">
            <AnnotatedHtml v-if="service.long_description" :html="renderMarkdown(service.long_description)" />
            <p v-else><AnnotatedText :text="service.description" /></p>
          </div>

          <!-- What it costs -->
          <section>
            <h3 class="mb-2 text-sm font-semibold text-text">What it costs</h3>
            <div class="rounded-lg border border-border bg-surface-alt/60 p-3">
              <!-- data-edit-path: in suggest-edits mode a click here edits the price itself -->
              <p class="font-semibold text-text">
                <span :data-edit-path="editablePrice">{{ price.headline }}</span>
                <span v-if="price.billing" class="font-normal text-text-muted">· {{ price.billing }}</span>
              </p>
              <table v-if="price.rows.length" class="mt-2 w-full text-sm">
                <tbody>
                  <tr v-for="r in price.rows" :key="r.range" class="border-t border-border first:border-0">
                    <td class="py-1 pr-3 text-text-secondary">{{ r.label }}</td>
                    <td class="py-1 pr-3 tabular-nums text-text-muted">{{ r.range }}</td>
                    <td class="py-1 text-right tabular-nums text-text">{{ r.price }}</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="price.note" class="mt-1 text-sm text-text-muted">{{ price.note }}</p>
              <p v-if="service.fa_exempt" class="mt-1 text-xs text-text-muted">Internal service: no indirect (F&amp;A) costs on top.</p>
              <a
                v-if="service.pricing_url"
                :href="service.pricing_url"
                target="_blank"
                rel="noopener noreferrer"
                class="mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline"
              >Estimate on the provider's pricing calculator <ExternalLink class="h-3 w-3" aria-hidden="true" /></a>
              <!-- The same thing on a commercial cloud (cloud-prices.yaml).  For
                   choosing, not for budgeting: it never reaches a total or an export. -->
              <div v-if="cloud" class="mt-2 border-t border-border pt-2 text-sm text-text-secondary" data-testid="cloud-value">
                <p>
                  {{ cloud.forScale
                    ? `For scale: ${cloud.forScale.charAt(0).toLowerCase()}${cloud.forScale.slice(1)} lists on a commercial cloud at about`
                    : 'A commercial cloud lists the same thing at about' }}
                  <strong class="font-semibold text-text">{{ cloud.range }}</strong> per {{ cloud.per }}.
                  <template v-if="cloud.comparison">{{ cloud.comparison }}</template>
                </p>
                <details class="mt-1">
                  <summary class="cursor-pointer text-xs text-primary hover:underline">Where this number comes from</summary>
                  <div v-for="item in cloud.items" :key="item.slug" class="mt-2">
                    <p class="text-xs font-medium text-text">
                      {{ item.name }}, per {{ item.per }}<span v-if="item.quantity !== 1" class="font-normal text-text-muted"> × {{ item.quantity.toLocaleString('en-US') }}</span>
                    </p>
                    <ul class="mt-1 space-y-1 text-xs">
                      <li v-for="p in item.providers" :key="p.name" class="flex flex-wrap justify-between gap-x-3">
                        <span class="min-w-0">
                          <a :href="p.url" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">{{ p.name }}<span class="sr-only"> price page (opens in a new tab)</span></a>
                          <span class="text-text-muted"> · {{ p.what }}</span>
                        </span>
                        <span class="tabular-nums text-text">{{ p.price }}</span>
                      </li>
                    </ul>
                    <p class="mt-1 text-xs text-text-muted">Low: {{ item.lowBasis }}.  High: {{ item.highBasis }}.</p>
                  </div>
                  <p v-for="x in cloud.excludes" :key="x" class="mt-2 text-xs text-text-muted">Not included: {{ x.charAt(0).toLowerCase() + x.slice(1) }}</p>
                  <p class="mt-1 text-xs text-text-muted">Public list prices<template v-if="cloudAsOf">, checked {{ cloudAsOf }}</template>.  The range above is rounded down.</p>
                </details>
                <p class="mt-1"><ExplainerJit explainer-id="campus-and-cloud-prices" anchor="cloud-value" /></p>
              </div>
              <!-- Cost advice (explainers.yaml): the family's, then the service's own -->
              <ul v-if="explainerIds.length" class="mt-2 space-y-1 border-t border-border pt-2">
                <li v-for="id in explainerIds" :key="id">
                  <ExplainerJit :explainer-id="id" anchor="service-details" />
                </li>
              </ul>
            </div>
          </section>

          <!-- The family: the other choices within this offering -->
          <section v-if="family" :aria-labelledby="`service-${service.slug}-family`">
            <h3 :id="`service-${service.slug}-family`" class="mb-2 text-sm font-semibold text-text">
              {{ family.optionsLabel }} <span class="font-normal text-text-muted">· {{ family.name }}</span>
            </h3>
            <div class="overflow-hidden rounded-lg border border-border">
              <ul class="divide-y divide-border">
                <li v-for="m in family.members" :key="m.slug">
                  <component
                    :is="m.current || !m.available ? 'div' : 'button'"
                    :type="m.current || !m.available ? undefined : 'button'"
                    class="flex w-full items-start gap-3 p-3 text-left text-sm"
                    :class="m.current ? 'bg-primary/5' : m.available ? 'hover:bg-surface-alt' : 'opacity-70'"
                    :aria-current="m.current ? 'true' : undefined"
                    @click="!m.current && m.available && emit('open', m.slug)"
                  >
                    <span
                      class="mt-0.5 h-2 w-2 shrink-0 rounded-full"
                      :class="m.current ? 'bg-primary' : 'bg-border-strong'"
                      aria-hidden="true"
                    />
                    <span class="min-w-0 flex-1">
                      <span class="font-medium" :class="m.current || !m.available ? 'text-text' : 'text-primary'">{{ m.label }}</span>
                      <span v-if="m.current" class="ml-1.5 text-xs text-text-muted">this one</span>
                      <span v-if="!m.available" class="ml-1.5 text-xs text-text-muted">not offered for your data tier</span>
                      <span v-if="m.own" class="block text-xs text-text-muted">{{ family.rateBasis === 'gb_month' ? 'You enter the tier and its price per GB on the Estimate step.' : 'You enter the machine type and its hourly rate on the Estimate step.' }}</span>
                      <span v-else-if="m.specs || m.type" class="block text-xs text-text-muted">
                        <template v-if="m.specs">{{ m.specs }}</template>
                        <template v-if="m.specs && m.type"> · </template>
                        <template v-if="m.type">matches <code class="rounded bg-surface-alt px-1 py-px text-[0.7rem]">{{ m.type }}</code></template>
                      </span>
                    </span>
                    <span class="shrink-0 text-right tabular-nums">
                      <span class="block text-text">{{ m.price }}</span>
                      <span v-if="m.monthlyAlwaysOn" class="block text-xs text-text-muted">about ${{ m.monthlyAlwaysOn.toLocaleString('en-US') }}/mo always on</span>
                    </span>
                  </component>
                </li>
              </ul>
              <div v-if="family.explainer" class="md-body border-t border-border bg-surface-alt/60 px-3 py-2 text-sm text-text-secondary">
                <AnnotatedHtml :html="renderMarkdown(family.explainer)" />
              </div>
              <div v-if="family.pricingUrl" class="border-t border-border bg-surface-alt/60 p-3 text-sm">
                <a
                  :href="family.pricingUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >{{ family.pricingLabel }} <ExternalLink class="h-3 w-3" aria-hidden="true" /><span class="sr-only">(opens in a new tab)</span></a>
                <span v-if="family.own" class="text-text-muted"> · {{ family.rateBasis === 'gb_month' ? 'find your tier there, then bring back its name and price per GB.' : 'find your size there, then bring back its name and hourly rate.' }}</span>
              </div>
            </div>
          </section>

          <!-- Where you can use it -->
          <section>
            <h3 class="mb-2 text-sm font-semibold text-text">Where you can use it</h3>
            <ul class="divide-y divide-border rounded-lg border border-border">
              <li v-for="a in availability" :key="a.tier.slug" class="flex items-start gap-3 p-3">
                <span class="mt-0.5 w-10 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-medium" :class="tierClass(a.tier.slug)">{{ a.tier.short_name }}</span>
                <span class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full" :class="STATUS[a.status].cls">
                  <component :is="STATUS[a.status].icon" class="h-3 w-3" aria-hidden="true" />
                </span>
                <div class="min-w-0 text-sm">
                  <p class="text-text">{{ a.label }} <span class="text-text-muted">· {{ a.tier.name }}</span></p>
                  <div v-if="a.mapping?.notes" class="md-body mt-0.5 text-xs text-text-muted">
                    <AnnotatedHtml :html="renderMarkdown(String(a.mapping.notes).trim())" />
                  </div>
                </div>
              </li>
            </ul>
          </section>

          <!-- Compliance -->
          <section v-if="compliance" class="rounded-lg border border-teal-200 bg-teal-50 p-3 dark:border-teal-800/50 dark:bg-teal-900/20">
            <h3 class="mb-2 flex items-center gap-1.5 text-sm font-semibold text-teal-800 dark:text-teal-300">
              <ShieldCheck class="h-4 w-4" aria-hidden="true" />
              For sensitive data (L3/L4)
            </h3>
            <dl class="space-y-1 text-xs text-teal-900 dark:text-teal-200">
              <div v-if="compliance.hasBaa" class="flex gap-1">
                <dt class="shrink-0 font-medium">BAA:</dt>
                <dd>In place — {{ compliance.baaReference || 'contact IT for details' }}</dd>
              </div>
              <div v-if="compliance.frameworks.length" class="flex gap-1">
                <dt class="shrink-0 font-medium">Frameworks:</dt>
                <dd>{{ compliance.frameworks.map(f => f.toUpperCase().replace(/_/g, ' ')).join(', ') }}</dd>
              </div>
              <div v-if="compliance.timeline" class="flex gap-1">
                <dt class="shrink-0 font-medium">Provisioning:</dt>
                <dd>{{ compliance.timeline }}</dd>
              </div>
              <div v-if="compliance.training.length" class="flex gap-1">
                <dt class="shrink-0 font-medium">Training:</dt>
                <dd>{{ compliance.training.join('; ') }}</dd>
              </div>
            </dl>
          </section>

          <!-- At a glance -->
          <section v-if="features.length">
            <h3 class="mb-2 text-sm font-semibold text-text">At a glance</h3>
            <dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              <div v-for="f in features" :key="f.key" class="flex items-start gap-2 text-sm">
                <component :is="FEATURE[f.value]?.icon || Minus" class="mt-0.5 h-4 w-4 shrink-0" :class="FEATURE[f.value]?.cls" aria-hidden="true" />
                <div class="min-w-0">
                  <dt class="text-text">{{ f.label }} <span class="sr-only">: {{ FEATURE[f.value]?.label }}</span></dt>
                  <dd v-if="f.detail" class="text-xs text-text-muted">{{ f.detail }}</dd>
                </div>
              </div>
            </dl>
          </section>

          <!-- Good to know (the limitations the wizard asks you to acknowledge) -->
          <section v-if="service.acknowledgment?.message || service.acknowledgment?.items?.length" class="rounded-lg border border-border bg-surface-alt/60 p-3 text-sm">
            <h3 class="mb-1 font-semibold text-text">{{ service.acknowledgment.title || 'Good to know' }}</h3>
            <p v-if="service.acknowledgment.message" class="text-text-secondary">{{ service.acknowledgment.message }}</p>
            <ul v-if="service.acknowledgment.items?.length" class="mt-1 list-disc space-y-0.5 pl-5 text-text-secondary">
              <li v-for="(it, i) in service.acknowledgment.items" :key="i">{{ it }}</li>
            </ul>
          </section>

          <!-- Pairs well with -->
          <section v-if="related.length">
            <h3 class="mb-2 text-sm font-semibold text-text">Pairs well with</h3>
            <ul class="space-y-1">
              <li v-for="r in related" :key="r.service">
                <button
                  type="button"
                  class="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-alt"
                  @click="emit('open', r.service)"
                >
                  <span class="font-medium text-primary">{{ r.target.name }}</span>
                  <span v-if="r.reason" class="block text-xs text-text-muted">{{ r.reason }}</span>
                </button>
              </li>
            </ul>
          </section>
        </div>

        <!-- Footer: the two things you came to do -->
        <div class="flex flex-wrap items-center gap-2 border-t border-border bg-surface p-4">
          <button
            v-if="shareable"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-text-muted hover:bg-surface-alt hover:text-text"
            @click="copyLink"
          >
            <component :is="copied ? Check : Link2" class="h-4 w-4" aria-hidden="true" />
            {{ copied ? 'Link copied' : 'Copy link' }}
          </button>
          <div class="ml-auto flex flex-wrap gap-2">
            <a
              v-if="service.documentation_url"
              :href="service.documentation_url"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-4 py-2 text-sm font-medium text-text hover:bg-surface-alt"
            >
              {{ docLabel }}
              <ExternalLink class="h-4 w-4" aria-hidden="true" />
              <span class="sr-only">(opens in a new tab)</span>
            </a>
            <p v-if="addBlocked" class="max-w-[16rem] text-right text-sm text-text-muted">{{ addBlocked }}</p>
            <button
              v-else
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold"
              :class="added
                ? 'border border-border-strong text-text hover:bg-surface-alt'
                : 'bg-primary text-on-primary hover:bg-primary-dark'"
              @click="emit('add', service)"
            >
              <component :is="added ? Check : Plus" class="h-4 w-4" aria-hidden="true" />
              {{ addLabel }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
