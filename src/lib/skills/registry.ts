// Document skill registry — the app's internal skill system. Each of the four
// document formats has a dedicated skill module (same folder) that owns its
// metadata, import parser, edit guidance and validation wiring. The harness
// (src/lib/harness) routes work to skills through this registry.

import { DocType } from '../types';
import { PPTX_SKILL } from './pptx-skill';
import { XLSX_SKILL } from './xlsx-skill';
import { DOCX_SKILL } from './docx-skill';
import { PDF_SKILL } from './pdf-skill';

export type SkillId = 'pptx' | 'xlsx' | 'pdf' | 'docx';

export interface SkillDef {
  id: SkillId;
  /** the app document type this skill produces */
  docType: DocType;
  name: string;
  description: string;
  /** what the skill can create/produce */
  capabilities: string[];
  /** supported operations (generation, editing, analysis) */
  operations: string[];
  /** npm libraries / infra the skill builds on */
  dependencies: string[];
  /** where the skill plugs into the application */
  integration: string[];
  /** file extensions this skill can import */
  imports: string[];
  /** export format + mime */
  exportFormat: string;
  exportMime: string;
}

export const SKILLS: SkillDef[] = [PPTX_SKILL.meta, XLSX_SKILL.meta, PDF_SKILL.meta, DOCX_SKILL.meta];

export function skillForDocType(type: DocType): SkillDef {
  const s = SKILLS.find(sk => sk.docType === type);
  if (!s) throw new Error(`No skill registered for document type "${type}"`);
  return s;
}

export function skillById(id: SkillId): SkillDef {
  const s = SKILLS.find(sk => sk.id === id);
  if (!s) throw new Error(`No skill registered with id "${id}"`);
  return s;
}

/** Registry summary for /api/skills and the UI. */
export function registrySummary() {
  return {
    count: SKILLS.length,
    skills: SKILLS,
  };
}
