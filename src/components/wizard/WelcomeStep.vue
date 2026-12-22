<script setup>
import StartingPointNote from '@/components/StartingPointNote.vue'
// The home page: the same doors as the header (Plan / AI in Research /
// Browse, as shipped), drawn from the same config/navigation.yaml, with the same lead-card
// state.  Each door says what it's for and offers one clear next step, so an
// institution that rewrites its menus rewrites its front page in the same edit.
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Plus } from 'lucide-vue-next'
import { useConfigStore } from '@/stores/configStore'
import { useSlateStore } from '@/stores/slateStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { useHeaderNav } from '@/composables/useHeaderNav'
import { leadView, doorColumns } from '@/lib/navigation'
import { navIcon } from '@/components/layout/nav/icons'
import PlanList from '@/components/plans/PlanList.vue'

const emit = defineEmits(['next'])
const router = useRouter()
const configStore = useConfigStore()
const slateStore = useSlateStore()
const draftsStore = useDraftsStore()
const { groups, plan, guides, startNewPlan } = useHeaderNav()

const doors = computed(() => groups.value.map(g => {
  const lead = leadView(g.lead, { plan: plan.value, guides: guides.value })
  const guideCount = g.sections.reduce((n, s) => n + s.guides.length, 0)
  return {
    ...g,
    icon: navIcon(g.icon || g.lead?.icon || g.items[0]?.icon),
    view: lead,
    guideCount,
    // Plan leads, the AI door is tinted the way its header pill is, the rest sit quieter.
    tone: g.lead?.live === 'plan' ? 'plan' : g.sections.length ? 'feature' : 'quiet'
  }
}))

// The doors fill the row whatever their number (AI off leaves two; a school
// can add or drop menus), and a narrower row is centred under the title
// rather than leaving an empty column.
const GRID = {
  1: 'max-w-md mx-auto',
  2: 'md:grid-cols-2 max-w-3xl mx-auto',
  3: 'lg:grid-cols-3'
}
const gridClass = computed(() => {
  const cols = doorColumns(doors.value.length)
  return cols === 3 && doors.value.length > 3 ? 'md:grid-cols-2 lg:grid-cols-3' : GRID[cols]
})

function showPlans() {
  document.getElementById('your-plans')?.scrollIntoView({ block: 'center' })
}

function follow(door) {
  // The plan lives on this page: its door steps the wizard forward rather than
  // routing to where we already are.
  if (door.lead?.live === 'plan') emit('next')
  else router.push(door.view.to)
}
</script>

<template>
  <div class="p-6 md:p-8">
    <div class="max-w-5xl mx-auto">
      <div class="text-center mb-8 md:mb-10">
        <h1 class="text-3xl font-bold mb-3 text-text">
          {{ configStore.config?.meta?.site?.title || 'Research Data Planner' }}
        </h1>
        <p class="text-lg text-text-secondary">
          {{ configStore.config?.meta?.site?.tagline || 'Plan your data infrastructure and budget for grant proposals' }}
        </p>
        <!-- Set the expectation before anyone starts: what comes out of here
             opens a conversation with IT support; it isn't the last word. -->
        <div class="mt-3 flex justify-center">
          <StartingPointNote />
        </div>
      </div>

      <div class="grid gap-5 items-start" :class="gridClass">
        <section
          v-for="door in doors"
          :key="door.id"
          class="door relative flex flex-col rounded-2xl border p-5 md:p-6"
          :class="{
            'door--plan border-primary/40 bg-surface shadow-md': door.tone === 'plan',
            'door--feature border-primary/25': door.tone === 'feature',
            'border-border bg-surface': door.tone === 'quiet'
          }"
          :aria-labelledby="`door-${door.id}`"
        >
          <div class="flex items-center gap-3">
            <span
              class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
              :class="door.tone === 'quiet' ? 'bg-surface-alt text-text-secondary' : 'bg-primary/10 text-primary'"
            >
              <component :is="door.icon" v-if="door.icon" class="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 :id="`door-${door.id}`" class="text-xl font-bold text-text">{{ door.label }}</h2>
          </div>
          <p class="mt-3 text-sm leading-relaxed text-text-secondary">{{ door.blurb }}</p>

          <!-- The one clear next step, with where you are. -->
          <div v-if="door.view" class="mt-5 rounded-xl bg-surface-alt/70 p-4">
            <p class="font-semibold leading-snug text-text">{{ door.view.heading }}</p>
            <p v-if="door.view.detail" class="mt-1 text-sm leading-snug text-text-secondary">{{ door.view.detail }}</p>
            <div v-if="door.view.segments" class="mt-3 flex gap-1" aria-hidden="true">
              <span
                v-for="n in door.view.segments.total"
                :key="n"
                class="h-1.5 flex-1 rounded-full"
                :class="n <= door.view.segments.done
                  ? 'bg-primary'
                  : n === door.view.segments.current ? 'bg-primary/40' : 'bg-border-strong/60'"
              />
            </div>
            <button
              type="button"
              class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 font-semibold text-on-primary shadow-sm transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              @click="follow(door)"
            >
              {{ door.view.cta }}
              <ArrowRight class="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              v-if="door.lead?.live === 'plan' && plan.canStartNew"
              type="button"
              class="mt-2 flex w-full items-center justify-center gap-1.5 text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
              @click="startNewPlan()"
            >
              <Plus class="h-3 w-3" aria-hidden="true" />
              Start a new plan
            </button>
            <button
              v-if="door.lead?.live === 'plan' && draftsStore.drafts.length"
              type="button"
              class="mt-2 block w-full text-center text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
              @click="showPlans"
            >
              See your saved plans ({{ draftsStore.drafts.length }})
            </button>
          </div>

          <!-- The depth behind the AI door: its sections, at a glance. -->
          <div v-if="door.sections.length" class="mt-5">
            <p class="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {{ door.guideCount }} guides
            </p>
            <ul class="mt-2 space-y-1.5">
              <li v-for="s in door.sections" :key="s.id" class="flex items-baseline justify-between gap-3 text-sm">
                <span class="text-text">{{ s.title }}</span>
                <span class="tabular-nums text-text-muted">{{ s.guides.length }}</span>
              </li>
            </ul>
            <router-link
              v-if="door.to"
              :to="door.to"
              class="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {{ door.toLabel }}
              <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
            </router-link>
          </div>

          <!-- Everything else behind this door. -->
          <ul v-if="door.items.length" class="mt-5 space-y-1" :class="{ '-mx-2': true }">
            <li v-for="item in door.items" :key="item.to">
              <router-link
                :to="item.to"
                class="group flex items-start gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-alt"
              >
                <component
                  :is="navIcon(item.icon)"
                  v-if="navIcon(item.icon)"
                  class="mt-0.5 h-4 w-4 flex-shrink-0 text-text-muted group-hover:text-primary"
                  aria-hidden="true"
                />
                <span class="min-w-0">
                  <span class="block text-sm font-medium text-text group-hover:text-primary">
                    {{ item.label }}
                    <span v-if="item.countLabel" class="font-normal text-text-muted tabular-nums">· {{ item.countLabel }}</span>
                  </span>
                  <span class="block text-xs leading-snug text-text-muted">{{ item.blurb }}</span>
                </span>
              </router-link>
            </li>
          </ul>
        </section>
      </div>

      <PlanList class="mt-8" />

      <div
        v-if="slateStore.hasItems"
        class="mt-8 p-3 rounded-lg bg-surface-alt border border-border text-center"
      >
        <p class="text-sm text-text-secondary">
          <strong>{{ slateStore.itemCount }} item{{ slateStore.itemCount !== 1 ? 's' : '' }}</strong>
          in your slate.
          <button
            @click="emit('next')"
            class="font-medium hover:underline text-primary"
          >
            Continue to planning →
          </button>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.door--plan::before {
  content: '';
  position: absolute;
  inset: -1px -1px auto -1px;
  height: 3px;
  border-radius: 1rem 1rem 0 0;
  background: var(--color-primary);
}
.door--feature {
  background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface));
}
</style>
