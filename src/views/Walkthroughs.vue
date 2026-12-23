<script setup>
// Walkthroughs: short narrated videos of the planner in use, from
// help-videos.yaml.  One player, the list beside it, and the narration as text
// underneath.  /walkthroughs#<slug> opens on that video.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Check, Clock, PlayCircle, Video } from 'lucide-vue-next'
import PageShell from '@/components/layout/PageShell.vue'
import { useConfigStore } from '@/stores/configStore'
import { clockText, parseVtt, readyVideos } from '@/lib/walkthroughs'

const route = useRoute()
const router = useRouter()
const configStore = useConfigStore()

const page = computed(() => configStore.config?.help_videos?.walkthroughs || {})
const videos = computed(() => readyVideos(configStore.config))
const current = computed(() => videos.value.find(v => `#${v.slug}` === route.hash) || videos.value[0] || null)
const next = computed(() => videos.value[videos.value.indexOf(current.value) + 1] || null)

const player = ref(null)
const playerTop = ref(null)
const failed = ref(false)
const ended = ref(false)
const watched = ref(new Set())
const cues = ref([])
const now = ref(0)
const activeCue = computed(() => cues.value.findLastIndex(c => now.value >= c.start))

// Picking a video is a click, so it may start with sound; arriving on the page isn't.
let playOnLoad = false
async function choose(video) {
  if (video.slug === current.value?.slug) return play()
  playOnLoad = true
  await router.replace({ hash: `#${video.slug}` })
}
function play() {
  // A browser may still refuse; the player's own button is right there.
  player.value?.play()?.catch(() => {})
}
function jumpTo(cue) {
  if (!player.value) return
  player.value.currentTime = cue.start
  play()
}
function onEnded() {
  ended.value = true
  watched.value = new Set([...watched.value, current.value.slug])
}

watch(() => current.value?.slug, async () => {
  failed.value = false
  ended.value = false
  cues.value = []
  now.value = 0
  const video = current.value
  if (!video) return
  const start = playOnLoad
  playOnLoad = false
  await nextTick()
  if (start) {
    playerTop.value?.scrollIntoView({ block: 'nearest' })
    play()
  }
  try {
    const res = await fetch(video.captions)
    if (res.ok && current.value?.slug === video.slug) cues.value = parseVtt(await res.text())
  } catch { /* no transcript: the video still plays */ }
}, { immediate: true })
</script>

<template>
  <PageShell width="max-w-7xl">
    <template #header>
      <h1 class="text-2xl font-bold text-text">{{ page.title || 'Walkthroughs' }}</h1>
      <p v-if="page.intro" class="mt-1 max-w-3xl text-text-secondary">{{ page.intro }}</p>
    </template>

    <p v-if="!current" class="py-8 text-center text-text-secondary">
      There are no videos here yet.
      <router-link to="/" class="font-medium text-primary hover:underline">Go to the planner</router-link>
    </p>

    <div v-else class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <!-- The video -->
      <section :aria-label="current.title" class="min-w-0">
        <div ref="playerTop" class="scroll-mt-28 overflow-hidden rounded-lg border border-border bg-black">
          <video
            v-if="!failed"
            :key="current.slug"
            ref="player"
            class="aspect-video w-full"
            controls
            playsinline
            preload="metadata"
            :poster="current.poster"
            :aria-label="current.title"
            @timeupdate="now = $event.target.currentTime"
            @play="ended = false"
            @ended="onEnded"
            @error="failed = true"
          >
            <source :src="current.src" type="video/mp4" @error="failed = true">
            <track kind="captions" :src="current.captions" srclang="en" label="English" default>
          </video>
          <div v-else class="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-surface-alt p-6 text-center" role="alert">
            <Video class="h-8 w-8 text-text-muted" aria-hidden="true" />
            <p class="font-medium text-text">This video didn't load.</p>
            <p class="text-sm text-text-secondary">
              Reload the page to try again<template v-if="cues.length">, or read the narration below</template>.
            </p>
          </div>
        </div>

        <div v-if="ended && next" class="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3">
          <p class="min-w-0 flex-1 text-sm text-text-secondary">Up next: <span class="font-medium text-text">{{ next.title }}</span></p>
          <button type="button" class="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-on-primary hover:bg-primary-dark" @click="choose(next)">
            <PlayCircle class="h-4 w-4" aria-hidden="true" /> Play it
          </button>
        </div>

        <div class="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0 flex-1 basis-72">
            <h2 class="text-xl font-semibold text-text">{{ current.title }}</h2>
            <p v-if="current.description" class="mt-1 text-text-secondary">{{ current.description }}</p>
            <p class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
              <span v-if="current.audience">For {{ current.audience }}</span>
              <span v-if="current.filmedOn">Filmed on version {{ current.filmedOn }}</span>
            </p>
          </div>
          <router-link
            v-if="current.tryIt"
            :to="current.tryIt.to"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-text hover:bg-surface-alt"
          >{{ current.tryIt.label }} <ArrowRight class="h-4 w-4" aria-hidden="true" /></router-link>
        </div>

        <!-- The narration, as text.  Each line plays the video from there. -->
        <details v-if="cues.length" class="mt-4 rounded-lg border border-border bg-surface">
          <summary class="cursor-pointer px-4 py-3 text-sm font-medium text-text">Read the narration</summary>
          <ol class="border-t border-border p-2">
            <li v-for="(cue, i) in cues" :key="cue.start">
              <button
                type="button"
                class="flex w-full gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-alt"
                :class="i === activeCue ? 'bg-surface-alt text-text' : 'text-text-secondary'"
                :aria-current="i === activeCue ? 'true' : undefined"
                :disabled="failed"
                @click="jumpTo(cue)"
              >
                <span class="w-10 shrink-0 tabular-nums text-primary"><span class="sr-only">Play from </span>{{ clockText(cue.start) }}</span>
                <span>{{ cue.text }}</span>
              </button>
            </li>
          </ol>
        </details>
      </section>

      <!-- The list -->
      <nav aria-label="All walkthroughs">
        <h2 class="mb-2 text-sm font-semibold text-text">{{ videos.length }} {{ videos.length === 1 ? 'video' : 'videos' }}</h2>
        <ol class="space-y-2">
          <li v-for="v in videos" :key="v.slug">
            <button
              type="button"
              class="flex w-full gap-3 rounded-lg border p-2 text-left transition-colors"
              :class="v.slug === current.slug ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:bg-surface-alt'"
              :aria-current="v.slug === current.slug ? 'true' : undefined"
              @click="choose(v)"
            >
              <img :src="v.poster" alt="" loading="lazy" class="aspect-video w-28 shrink-0 self-start rounded border border-border bg-surface-alt object-cover">
              <span class="min-w-0">
                <span class="block text-sm font-medium leading-snug text-text">{{ v.title }}</span>
                <span class="mt-1 flex items-center gap-1 text-xs text-text-muted">
                  <Clock class="h-3 w-3" aria-hidden="true" />{{ v.minutes }}
                  <template v-if="watched.has(v.slug)"><Check class="ml-1.5 h-3 w-3 text-green-600 dark:text-green-400" aria-hidden="true" />Watched</template>
                </span>
              </span>
            </button>
          </li>
        </ol>
      </nav>
    </div>
  </PageShell>
</template>
