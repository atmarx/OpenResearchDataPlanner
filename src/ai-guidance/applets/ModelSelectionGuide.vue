<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  Cpu,
  CheckCircle,
  AlertTriangle,
  Info,
  HardDrive,
  Scale,
  Code,
  FileText,
  MessageSquare,
  Globe,
  ExternalLink
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'model-selection-guide'

// Open-weight model families, checked 2026-11-29 against each vendor's Hugging
// Face model card / license (Marvin's sheet, ordp-llm-sheet-2026-11-29.md;
// Qwen4 from its 2026-12-04 addendum — no wider sweep was done then).
// Only what those sources state goes here — no benchmark claims. VRAM figures
// marked "≈ … @4-bit" are estimates: parameters × 0.5 bytes, weights only;
// add 10–30% for KV cache and runtime. "Checkpoint" = on-disk size of the
// official weights, the realistic floor for models shipped in FP4/FP8.
// `cautions` render as license / availability warnings.
const CHECKED = '29 November 2026'

const modelFamilies = [
  {
    id: 'gemma4',
    name: 'Gemma 4',
    provider: 'Google',
    strengths: 'Small to mid-size dense and MoE models, text + image (smaller ones also audio), 256K context (E-models 128K)',
    sizes: ['E2B', 'E4B', '12B', '26B-A4B (3.8B active)', '31B'],
    license: 'Apache 2.0',
    vram: '31B ≈ 16 GB, 26B-A4B ≈ 13 GB, 12B ≈ 6 GB @4-bit (estimates). Google publishes official 4-bit (QAT) checkpoints.',
    cautions: [],
    notes: 'Replaces Gemma 3, and moved from the custom Gemma terms to plain Apache 2.0.'
  },
  {
    id: 'qwen',
    name: 'Qwen4 / Qwen 3.8',
    provider: 'Alibaba',
    strengths: 'The widest size range here, from 0.8B (Qwen 3.5) to 2.4T; 262K native context, extensible to ~1M (Qwen4: 1M native)',
    sizes: ['Qwen4-35B-A3B (3B active; image + video)', '3.8-27B dense (vision + video)', '3.8 Flash-Next 125B (6B active)', '3.8 2.4T (95B active)', '3.5: 0.8B–397B', '3.6: 27B, 35B-A3B'],
    license: 'Qwen4-35B-A3B, 3.8-27B, all of 3.5 and 3.6: Apache 2.0',
    vram: 'Qwen4-35B-A3B ≈ 18 GB (≈ 28 GB counting its 20B n-gram table, which runtimes can keep off the GPU), 3.8-27B ≈ 14 GB, 3.5-35B-A3B ≈ 18 GB, 3.5-122B-A10B ≈ 63 GB, Flash-Next ≈ 90 GB @4-bit (estimates). 2.4T: ≈ 2.5 TB FP8 checkpoint.',
    cautions: [
      'The big Qwen 3.8 models carry conditions.  2.4T (Qwen3.8-Max License): a separate license for model-as-a-service or "AI work assistant" businesses over $50M revenue, and the model name shown above 100M MAU or $20M monthly revenue.  Flash-Next (Qwen Community License 1.0): the same name-display and service terms, and downloads are gated.'
    ],
    notes: 'Qwen4-35B-A3B (released 2026-12-03) is the first Qwen4 model, and runtime support is brand new: llama.cpp (master) and Ollama 0.40.21 run it, vLLM only through a special image so far. Qwen 3.8 supersedes Qwen 3, 3.5 and 3.6. The new licenses only apply at the top end.'
  },
  {
    id: 'mistral',
    name: 'Mistral Small 4 / Medium 3.5 / Large 4',
    provider: 'Mistral AI',
    strengths: 'Small 4: 119B MoE with 6.5B active, text + image, 256K.  Medium 3.5: 128B dense, 256K.  Large 4: ~1T MoE, text + image, 1M context',
    sizes: ['Small 4: 119B (6.5B active)', 'Medium 3.5: 128B', 'Large 4: ~1T (~49B active)'],
    license: 'Small 4: Apache 2.0.  Large 4: Mistral Ecosystem Open-Weight License',
    vram: 'Small 4 ≈ 60 GB, Medium 3.5 ≈ 64 GB @4-bit (estimates). Large 4: 610 GB NVFP4 checkpoint.',
    cautions: [
      'Mistral Medium 3.5 (Modified MIT) grants no rights at all if your company\'s global monthly revenue is over $20M.',
      'Large 4: model-as-a-service businesses need a separate commercial license.',
      'Devstral 2 and Devstral Small 2 are retired from Mistral\'s API (Mistral points to Medium 3.5).  The weights are still on Hugging Face.'
    ],
    notes: 'Supersedes Mistral 3. Mistral\'s API deprecates Large 3 in favour of Large 4.'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek V4-Pro / V4.1-Flash',
    provider: 'DeepSeek',
    strengths: 'Very large MoE models with a built-in thinking mode, 1M context; V4.1-Flash takes image input',
    sizes: ['V4-Pro: 1.6T (49B active)', 'V4.1-Flash: 552B backbone (8B active at prefill, 16B at decode)', 'V4-Flash: 284B (13B active)'],
    license: 'MIT',
    vram: 'Shipped in FP4 + FP8. Checkpoints: V4-Pro ≈ 893 GB, V4.1-Flash ≈ 510 GB, V4-Flash ≈ 160 GB. Data-centre hardware.',
    cautions: [],
    notes: 'Supersedes V3.2 and R1.'
  },
  {
    id: 'llama4',
    name: 'Llama 4',
    provider: 'Meta',
    strengths: 'Multimodal MoE models; still the newest Llama release',
    sizes: ['Scout 109B (17B active)', 'Maverick ~400B (17B active)'],
    license: 'Llama 4 Community License',
    vram: 'Scout: fits one H100 with on-the-fly int4 (Meta), ≈ 54 GB @4-bit. Maverick ≈ 200 GB @4-bit (estimates).',
    cautions: [
      'Needs a separate license from Meta above 700M monthly active users, incorporates Meta\'s Acceptable Use Policy, and downloads are gated.',
      'The Acceptable Use Policy doesn\'t grant rights to the multimodal Llama 4 models to individuals domiciled in the EU or companies based there (end users of a product built on them are exempt). Check before you work with EU collaborators.'
    ],
    notes: 'No Llama 5 has been published. Meta\'s newer open weights ship as Muse (below).'
  },
  {
    id: 'muse',
    name: 'Meta Muse',
    provider: 'Meta',
    strengths: 'Glimmer 30B: dense with a vision encoder, ~131K context.  Spark Open: 816B MoE, 1M context',
    sizes: ['Glimmer 30B', 'Spark Open 816B (42B active)'],
    license: 'Glimmer: Apache 2.0, plus a usage-policy file.  Spark Open: Muse Model License',
    vram: 'Glimmer: under 20 GB at ~4-bit (Meta). Spark Open: NVFP4 needs ≥ 700 GB.',
    cautions: [
      'Spark Open: you must display "Built with Muse Spark Open"; model-as-a-service operators over $20M revenue need a separate agreement with Meta; an acceptable-use policy applies; downloads ask for your legal name, date of birth and organisation.'
    ],
    notes: 'Published by Meta\'s verified meta-models org on Hugging Face.'
  },
  {
    id: 'gptoss',
    name: 'gpt-oss',
    provider: 'OpenAI',
    strengths: 'OpenAI\'s open-weight MoE models',
    sizes: ['gpt-oss-120b: 117B (5.1B active)', 'gpt-oss-20b'],
    license: 'Apache 2.0',
    vram: '120b: fits a single 80 GB GPU (65 GB MXFP4 checkpoint). 20b: runs within 16 GB.',
    cautions: ['Must be used with OpenAI\'s harmony response format.'],
    notes: 'Still OpenAI\'s newest general open-weight model.'
  },
  {
    id: 'nemotron',
    name: 'Nemotron 3.5',
    provider: 'NVIDIA',
    strengths: 'Hybrid Mamba/Transformer MoE, 1M context (Bolt 256K); Super-VL takes images and short video',
    sizes: ['Lightning 30B (3B active)', 'Bolt 74B (9B active)', 'Super-VL 120B (12B active)'],
    license: 'OpenMDW-1.1 (permissive: no use policy or user thresholds, but suing over patents or copyright ends your rights)',
    vram: 'Lightning: one 80 GB GPU in BF16 at ~256K context; 21.6 GB NVFP4 checkpoint. Bolt: a native 2-bit "24 GB" build. Super-VL: 75 GB NVFP4 checkpoint; BF16 on 4× H100.',
    cautions: [],
    notes: ''
  },
  {
    id: 'phi4',
    name: 'Phi-4',
    provider: 'Microsoft',
    strengths: 'Small dense models; the reasoning-vision variant takes image input',
    sizes: ['Phi-4-reasoning-vision-15B', 'Phi-4 14.7B'],
    license: 'MIT',
    vram: '≈ 8 GB @4-bit (estimate). Microsoft recommends BF16 on vLLM (~30 GB).',
    cautions: [],
    notes: 'Phi-4 14.7B: 16K context. No Phi-5 has been published.'
  },
  {
    id: 'glm',
    name: 'GLM-5.3',
    provider: 'Z.AI',
    strengths: 'Large MoE models from Z.AI',
    sizes: ['GLM-5.3-Flash: 320B (18B active)', 'GLM-5.3: 753B'],
    license: 'Flash: MIT.  GLM-5.3: GLM-5.3 License',
    vram: 'Flash ≈ 160 GB @4-bit (estimate); 328 GB FP8 checkpoint. GLM-5.3: 756 GB FP8 checkpoint.',
    cautions: ['GLM-5.3 License: model-as-a-service operators over $10B revenue must pass Z.AI\'s security review.'],
    notes: ''
  },
  {
    id: 'kimi',
    name: 'Kimi K3.1 Pro',
    provider: 'Moonshot AI',
    strengths: 'Very large MoE, text + image, 1M context',
    sizes: ['2.8T (104B active)'],
    license: 'Kimi K3.1-Pro License (MIT-style)',
    vram: '1.56 TB MXFP4 checkpoint. Data-centre only.',
    cautions: ['Model-as-a-service operators over $20M revenue need a separate agreement; products over 100M MAU or $20M monthly revenue must show the model name.'],
    notes: ''
  }
]

// Task type recommendations. `recommended` lists modelFamilies ids; cards
// render in modelFamilies order (recommendedModels filters, doesn't sort), and
// an id with no matching family is silently dropped. Picks lean on what fits
// on hardware a lab can get, not on benchmarks.
const taskRecommendations = {
  'general-purpose': {
    label: 'General Purpose',
    icon: MessageSquare,
    recommended: ['gemma4', 'qwen', 'gptoss', 'llama4'],
    notes: 'Start with what fits your GPU: Gemma 4 31B (≈ 16 GB) or Qwen3.8-27B (≈ 14 GB) at 4-bit fit one card (estimates).'
  },
  'code': {
    label: 'Code Generation',
    icon: Code,
    recommended: ['qwen', 'mistral', 'deepseek', 'gptoss'],
    notes: 'Mistral\'s coding line, Devstral, is retired from its API; the weights remain on Hugging Face. Check licenses before using any of these in a product.'
  },
  'reasoning': {
    label: 'Reasoning & Math',
    icon: Scale,
    recommended: ['deepseek', 'qwen', 'phi4'],
    notes: 'Reasoning variants show their working, which you still have to check step by step. DeepSeek V4 has a thinking mode built in.'
  },
  'writing': {
    label: 'Writing & Text',
    icon: FileText,
    recommended: ['llama4', 'qwen', 'mistral'],
    notes: 'Larger models write more fluently, which makes their mistakes easier to miss. You still rewrite it.'
  },
  'multilingual': {
    label: 'Multilingual',
    icon: Globe,
    recommended: ['qwen', 'gemma4', 'llama4'],
    notes: 'Language coverage varies by family and size. Check the model card for the languages it was trained on.'
  },
  'research': {
    label: 'Research / Experimentation',
    icon: Info,
    recommended: ['gemma4', 'phi4', 'nemotron'],
    notes: 'Small models iterate fastest: Gemma 4 E2B/E4B, Phi-4-reasoning-vision-15B (≈ 8 GB @4-bit) or Nemotron 3.5 Lightning (3B active).'
  }
}

// Rough VRAM by parameter count. Weights only: FP16 = params × 2 bytes,
// 4-bit = params × 0.5 bytes (the convention the family figures use). Add
// 10–30% for KV cache and runtime. For MoE models, TOTAL parameters set the
// memory; active parameters set the speed.
const resourceRequirements = [
  {
    size: '1-4B',
    vramFp16: '~2-8GB',
    vramQuantized: '~0.5-2GB',
    hardware: 'Any recent GPU, even integrated'
  },
  {
    size: '7-15B',
    vramFp16: '~14-30GB',
    vramQuantized: '~4-8GB',
    hardware: 'One 16-24GB consumer GPU at 4-bit (Gemma 4 12B, Phi-4)'
  },
  {
    size: '27-35B',
    vramFp16: '~54-70GB',
    vramQuantized: '~14-18GB',
    hardware: 'One 24-32GB GPU at 4-bit (Gemma 4 31B, Qwen3.8-27B, Nemotron 3.5 Lightning)'
  },
  {
    size: '100B+',
    vramFp16: '~200GB+',
    vramQuantized: '~50GB+',
    hardware: 'One 80GB data-centre GPU (gpt-oss-120b) up to multi-GPU nodes or HPC'
  }
]

// Local inference tools (2026)
const inferenceTools = [
  {
    name: 'Ollama',
    description: 'Easiest setup with native tool calling, auto model management',
    url: 'https://ollama.com',
    bestFor: 'Getting started, single-user, model testing'
  },
  {
    name: 'llama.cpp',
    description: 'Pure C/C++, GGUF format, supports MXFP4 and multimodal',
    url: 'https://github.com/ggml-org/llama.cpp',
    bestFor: 'Maximum efficiency, edge devices, CPU/GPU hybrid'
  },
  {
    name: 'vLLM',
    description: 'PagedAttention, much higher multi-user throughput',
    url: 'https://github.com/vllm-project/vllm',
    bestFor: 'Production serving, multi-user, high throughput'
  },
  {
    name: 'LM Studio',
    description: 'Desktop GUI with model browser and chat interface',
    url: 'https://lmstudio.ai',
    bestFor: 'Visual interface, beginners, quick testing'
  },
  {
    name: 'ExLlamaV3',
    description: 'EXL3 quantization; the successor to the now-archived ExLlamaV2',
    url: 'https://github.com/turboderp-org/exllamav3',
    bestFor: 'Quantized models, multi-GPU speed'
  }
]

// State
const selectedTask = ref(null)
const selectedModel = ref(null)
const showResources = ref(false)

const isComplete = computed(() => selectedTask.value !== null || selectedModel.value !== null)

const recommendedModels = computed(() => {
  if (!selectedTask.value) return []
  const rec = taskRecommendations[selectedTask.value]
  return modelFamilies.filter(m => rec?.recommended.includes(m.id))
})

function selectTask(taskId) {
  selectedTask.value = taskId
  selectedModel.value = null

  aiStore.completeApplet(APPLET_ID, {
    taskType: taskId,
    recommendedModels: taskRecommendations[taskId]?.recommended || []
  })
}

function selectModel(modelId) {
  selectedModel.value = modelId
  const model = modelFamilies.find(m => m.id === modelId)

  aiStore.completeApplet(APPLET_ID, {
    taskType: selectedTask.value,
    selectedModel: modelId,
    modelName: model?.name,
    license: model?.license
  })
}

function getNextApplet() {
  return 'prompt-engineering'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Model Selection Guide"
    core-question="Which local model should I use?"
    :icon="Cpu"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- When This Applies -->
    <div
      class="p-4 rounded-lg border mb-6 bg-surface border-border"
    >
      <p class="text-sm text-text-secondary">
        You've decided to run models locally. Different architectures have different strengths,
        licensing implications, and resource requirements. This guide helps you choose.
      </p>
      <p class="text-xs mt-2 italic text-text-muted">
        Note: This landscape changes rapidly. Check current benchmarks and releases.
      </p>
    </div>

    <!-- Task Selection -->
    <div class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        What's your primary task?
      </h3>
      <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="(config, taskId) in taskRecommendations"
          :key="taskId"
          @click="selectTask(taskId)"
          class="p-3 rounded-lg border-2 text-left transition-all bg-surface"
          :class="
            selectedTask === taskId
              ? 'bg-primary/10 border-primary'
              : 'border-border hover:border-border-strong'
          "
        >
          <div class="flex items-center gap-2">
            <component
              :is="config.icon"
              class="w-4 h-4 flex-shrink-0 text-text-muted"
            />
            <span class="font-medium text-sm text-text">
              {{ config.label }}
            </span>
          </div>
        </button>
      </div>
    </div>

    <!-- Recommended Models -->
    <div v-if="selectedTask && recommendedModels.length > 0" class="mb-6">
      <h3 class="font-semibold mb-2 text-text">
        Recommended for {{ taskRecommendations[selectedTask].label }}
      </h3>
      <p class="text-sm mb-4 text-text-secondary">
        {{ taskRecommendations[selectedTask].notes }}
      </p>

      <div class="space-y-3">
        <div
          v-for="model in recommendedModels"
          :key="model.id"
          @click="selectModel(model.id)"
          class="p-4 rounded-lg border-2 cursor-pointer transition-all bg-surface"
          :class="
            selectedModel === model.id
              ? 'bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-500'
              : 'border-border hover:border-border-strong'
          "
        >
          <div class="flex items-start justify-between">
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <h4 class="font-semibold text-text">
                  {{ model.name }}
                </h4>
                <span
                  class="px-2 py-0.5 text-xs rounded-full bg-surface-alt text-text-secondary"
                >
                  {{ model.provider }}
                </span>
              </div>
              <p class="text-sm mt-1 text-text-secondary">
                {{ model.strengths }}
              </p>
              <div class="flex flex-wrap gap-2 mt-2">
                <span class="text-xs text-text-muted">
                  Sizes: {{ model.sizes.join(', ') }}
                </span>
              </div>
              <p class="text-xs mt-2 text-yellow-700 dark:text-yellow-400">
                <Scale class="w-3 h-3 inline mr-1" />
                {{ model.license }}
              </p>
              <p v-if="model.vram" class="text-xs mt-1 text-text-muted">
                <HardDrive class="w-3 h-3 inline mr-1" />
                {{ model.vram }}
              </p>
              <p
                v-for="c in model.cautions"
                :key="c"
                class="text-xs mt-1 text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle class="w-3 h-3 inline mr-1" />
                {{ c }}
              </p>
            </div>
            <CheckCircle
              v-if="selectedModel === model.id"
              class="w-5 h-5 text-green-500 flex-shrink-0 ml-2"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- All Model Families -->
    <div v-if="!selectedTask" class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        Common Model Families (checked {{ CHECKED }})
      </h3>
      <p class="text-sm mb-3 text-text-muted">
        Models turn over fast. Treat this as a starting list and check the current release and
        license before you rely on any of it.
      </p>
      <div class="space-y-3">
        <div
          v-for="model in modelFamilies"
          :key="model.id"
          class="p-4 rounded-lg border bg-surface border-border"
        >
          <div class="flex items-center gap-2 mb-2">
            <h4 class="font-semibold text-text">
              {{ model.name }}
            </h4>
            <span
              class="px-2 py-0.5 text-xs rounded-full bg-surface-alt text-text-secondary"
            >
              {{ model.provider }}
            </span>
          </div>
          <p class="text-sm text-text-secondary">
            <strong>Strengths:</strong> {{ model.strengths }}
          </p>
          <p class="text-sm mt-1 text-text-secondary">
            <strong>Sizes:</strong> {{ model.sizes.join(', ') }}
          </p>
          <p class="text-xs mt-2 text-yellow-700 dark:text-yellow-400">
            {{ model.license }}
          </p>
          <p v-if="model.vram" class="text-xs mt-1 text-text-muted">
            <strong>VRAM:</strong> {{ model.vram }}
          </p>
          <p
            v-for="c in model.cautions"
            :key="c"
            class="text-xs mt-1 text-amber-700 dark:text-amber-300"
          >
            <AlertTriangle class="w-3 h-3 inline mr-1" />
            {{ c }}
          </p>
          <p v-if="model.notes" class="text-xs mt-1 text-text-muted">
            {{ model.notes }}
          </p>
        </div>
      </div>
    </div>

    <!-- Resource Requirements -->
    <div class="mb-6">
      <button
        @click="showResources = !showResources"
        class="flex items-center gap-2 font-semibold mb-3 text-text"
      >
        <HardDrive class="w-5 h-5" />
        Resource Requirements
        <span class="text-sm font-normal text-text-muted">
          {{ showResources ? '(hide)' : '(show)' }}
        </span>
      </button>

      <div v-if="showResources" class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-border">
              <th class="text-left p-2 border-b text-text-secondary">Model Size</th>
              <th class="text-left p-2 border-b text-text-secondary">VRAM, FP16 (estimate)</th>
              <th class="text-left p-2 border-b text-text-secondary">VRAM, 4-bit (estimate)</th>
              <th class="text-left p-2 border-b text-text-secondary">Hardware</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="req in resourceRequirements"
              :key="req.size"
              class="border-border"
            >
              <td class="p-2 border-b font-medium text-text">{{ req.size }}</td>
              <td class="p-2 border-b text-text-secondary">{{ req.vramFp16 }}</td>
              <td class="p-2 border-b text-text-secondary">{{ req.vramQuantized }}</td>
              <td class="p-2 border-b text-text-secondary">{{ req.hardware }}</td>
            </tr>
          </tbody>
        </table>
        <p class="text-xs mt-2 text-text-muted">
          Estimates for the weights alone (parameters × 2 bytes at FP16, × 0.5 at 4-bit).
          Add 10–30% for context and runtime. For mixture-of-experts models, total parameters
          set the memory and active parameters set the speed.
        </p>
      </div>
    </div>

    <!-- Local Inference Tools -->
    <div
      class="p-4 rounded-lg border bg-surface border-border"
    >
      <h3 class="font-semibold mb-3 text-text">
        Running Locally
      </h3>
      <div class="grid gap-3 sm:grid-cols-2">
        <a
          v-for="tool in inferenceTools"
          :key="tool.name"
          :href="tool.url"
          target="_blank"
          rel="noopener noreferrer"
          class="p-3 rounded-lg border transition-colors flex items-start gap-3 bg-surface-alt border-border hover:border-border-strong"
        >
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <h4 class="font-medium text-sm text-text">
                {{ tool.name }}
              </h4>
              <ExternalLink class="w-3 h-3 text-text-muted" />
            </div>
            <p class="text-xs mt-1 text-text-secondary">
              {{ tool.description }}
            </p>
            <p class="text-xs mt-1 text-primary">
              Best for: {{ tool.bestFor }}
            </p>
          </div>
        </a>
      </div>
    </div>

    <!-- License Warning -->
    <div
      class="mt-6 p-4 rounded-lg border bg-yellow-50 border-yellow-200 dark:bg-yellow-900/20 dark:border-yellow-800"
    >
      <div class="flex items-start gap-3">
        <AlertTriangle class="w-5 h-5 flex-shrink-0 mt-0.5 text-yellow-600 dark:text-yellow-400" />
        <div>
          <h4 class="font-medium text-yellow-800 dark:text-yellow-300">
            Check Licenses Before Deploying
          </h4>
          <p class="text-sm mt-1 text-yellow-700 dark:text-yellow-400">
            Open-weight models have various licenses. Some restrict commercial use, derivative models,
            or have specific attribution requirements. Always verify the license matches your use case.
          </p>
        </div>
      </div>
    </div>
  </AppletFrame>
</template>
