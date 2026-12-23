// Icon names used in config/navigation.yaml and config/ai-guidance/catalog.yaml,
// mapped to lucide components.  The list of NAMES is NAV_ICON_NAMES in
// src/lib/navigation.js (the config build checks against it without loading
// Vue); tests/navigation.test.js fails if the two lists drift apart.
import {
  AlertTriangle, Book, BookOpen, Calculator, Clock, Compass, Cpu, Database,
  FileCheck, FileText, FlaskConical, Gauge, GraduationCap, Grid, HardDrive,
  HelpCircle, Lightbulb, MessageSquare, Microscope, Package, PlayCircle, Scale, Server,
  Shield, ShieldCheck, ShieldQuestion, Sparkles, Target, UserCircle, Users,
  Workflow, Wrench
} from 'lucide-vue-next'

export const NAV_ICONS = {
  'alert-triangle': AlertTriangle,
  'book': Book,
  'book-open': BookOpen,
  'calculator': Calculator,
  'clock': Clock,
  'compass': Compass,
  'cpu': Cpu,
  'database': Database,
  'file-check': FileCheck,
  'file-text': FileText,
  'flask-conical': FlaskConical,
  'gauge': Gauge,
  'graduation-cap': GraduationCap,
  'grid': Grid,
  'hard-drive': HardDrive,
  'help-circle': HelpCircle,
  'lightbulb': Lightbulb,
  'message-square': MessageSquare,
  'microscope': Microscope,
  'package': Package,
  'play-circle': PlayCircle,
  'scale': Scale,
  'server': Server,
  'shield': Shield,
  'shield-check': ShieldCheck,
  'shield-question': ShieldQuestion,
  'sparkles': Sparkles,
  'target': Target,
  'user-circle': UserCircle,
  'users': Users,
  'workflow': Workflow,
  'wrench': Wrench
}

export function navIcon(name) {
  return (name && NAV_ICONS[name]) || null
}
