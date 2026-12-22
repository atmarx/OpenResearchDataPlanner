import { defineAsyncComponent } from 'vue'
import {
  Cpu, Microscope, Camera, Dna, Video, Scan, FileText, Workflow, Atom, Layers, BarChart, Brain, Zap, MessageSquareText
} from 'lucide-vue-next'

// Shared by the calculators page and the wizard's Estimate step.

// Calculator components, keyed by calculator id. Keys must match the ids in
// config/calculators.yaml (enabled_calculators / calculator_config) and the
// per-id switch cases in useCalculator.js; a config id with no entry here
// gets a card but no calculator UI.
export const calculatorComponents = {
  microscopy: defineAsyncComponent(() => import('@/components/estimate/MicroscopyCalculator.vue')),
  photography: defineAsyncComponent(() => import('@/components/estimate/PhotographyCalculator.vue')),
  genomics: defineAsyncComponent(() => import('@/components/estimate/GenomicsStorageCalculator.vue')),
  video: defineAsyncComponent(() => import('@/components/estimate/VideoCalculator.vue')),
  'medical-imaging': defineAsyncComponent(() => import('@/components/estimate/MedicalImagingCalculator.vue')),
  documents: defineAsyncComponent(() => import('@/components/estimate/DocumentsCalculator.vue')),
  'genomics-pipelines': defineAsyncComponent(() => import('@/components/estimate/GenomicsPipelinesCalculator.vue')),
  simulations: defineAsyncComponent(() => import('@/components/estimate/SimulationsCalculator.vue')),
  'batch-processing': defineAsyncComponent(() => import('@/components/estimate/BatchProcessingCalculator.vue')),
  statistics: defineAsyncComponent(() => import('@/components/estimate/StatisticsCalculator.vue')),
  'ml-training': defineAsyncComponent(() => import('@/components/estimate/MLTrainingCalculator.vue')),
  'ml-inference': defineAsyncComponent(() => import('@/components/estimate/MLInferenceCalculator.vue')),
  'gpu-simulation': defineAsyncComponent(() => import('@/components/estimate/GPUSimulationCalculator.vue')),
  'llm-api-costs': defineAsyncComponent(() => import('@/components/estimate/LLMApiCalculator.vue'))
}

// calculators.yaml `icon:` -> component
export const calculatorIcons = {
  microscope: Microscope,
  camera: Camera,
  dna: Dna,
  video: Video,
  scan: Scan,
  'file-text': FileText,
  workflow: Workflow,
  atom: Atom,
  layers: Layers,
  'bar-chart': BarChart,
  brain: Brain,
  zap: Zap,
  cpu: Cpu,
  'message-square-text': MessageSquareText
}
