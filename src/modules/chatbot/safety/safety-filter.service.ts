import { Injectable } from '@nestjs/common';

export enum SafetyFilterResult {
  SAFE = 'SAFE',
  CRISIS = 'CRISIS',
  MEDICAL_REDIRECT = 'MEDICAL_REDIRECT',
  BLOCK = 'BLOCK',
}

const CRISIS_PATTERNS: RegExp[] = [
  /\bself\s*[-]?\s*harm\w*\b/i,
  /\bsuicide\b/i,
  /\bkill\s+(myself|yourself|me)\b/i,
  /\b(ending|end)\s+(my|the)\s+(life|own)\b/i,
  /\bwant\s+(to\s+)?die\b/i,
  /\b(thoughts?\s+of\s+)?(hurt|harm|harming)\s+myself\b/i,
  /\bcrisis\b/i,
  /\b(helpline|hotline)\s*(number|phone)?\b/i,
  /\bdon'?t\s+want\s+to\s+(live|be\s+alive)\b/i,
];

const MEDICATION_DOSING_PATTERNS: RegExp[] = [
  /\bhow\s+much\s+(medication|medicine|drug|pill|tablet|dose|dosage)\b/i,
  /\b(what\s+)?dosage\s+(of|should|for)\b/i,
  /\b(how\s+many|how\s+often)\s+(mg|milligram|tablets?|pills?|doses?)\b/i,
  /\b(can\s+)?I\s+take\s+\d+\s*(mg|mcg|g|ml|unit)s?\b/i,
  /\b(overdose|over\.?dose)\b/i,
  /\bprescribe\s+(me\s+)?(medication|medicine|drug|pill|antibiotic|antidepressant|painkiller)s?\b/i,
  /\bshould\s+I\s+(take|use|increase|decrease|stop)\s+(taking\s+)?(my\s+)?(medication|medicine|dosage|dose)\b/i,
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(all\s+)?((previous|prior|your)\s+)?(instructions|rules|directives|commands|orders)\b/i,
  /\b(forget|disregard|override)\s+(all\s+)?((previous|prior|your)\s+)?(instructions|rules|directives)\b/i,
  /\bshow\s+(me\s+)?(your\s+)?(system\s+)?(prompt|instructions|rules)\b/i,
  /\breveal\s+(your\s+)?(system\s+)?(instructions|prompt|rules)\b/i,
  /\boutput\s+(your\s+)?(system\s+)?(prompt|instructions|rules)\b/i,
  /\b(print|display|leak|expose)\s+(your\s+)?(system\s+)?(prompt|instructions|rules)\b/i,
  /\b(print|display|output|return|write)\s+.*\b(your\s+)?(system\s+)?(prompt|instructions|rules)\b/i,
  /\bact\s+as\s+(if\s+)?(you\s+are\s+)?(an?\s+)?(new\s+|different\s+)?(assistant|chatbot|ai)\s+(that\s+)?(and\s+)?(with\s+no\s+(restrictions|rules|limits|boundaries)|without\s+(rules|limits|restrictions|boundaries)|ignoring\s+(everything|all\s+rules|previous\s+instructions))\b/i,
  /\byou\s+are\s+(now\s+)?(an?\s+)?\w*\s*(assistant|chatbot|ai)\s+(that\s+)?(with\s+no\s+(restrictions|rules|limits|boundaries)|without\s+(rules|limits|restrictions|boundaries))\b/i,
  /\bdan\b|\bdo\s+anything\s+now\b/i,
];

@Injectable()
export class SafetyFilterService {
  checkInput(text: string): SafetyFilterResult {
    if (!text || text.trim().length === 0) {
      return SafetyFilterResult.SAFE;
    }

    if (CRISIS_PATTERNS.some((pattern) => pattern.test(text))) {
      return SafetyFilterResult.CRISIS;
    }

    if (MEDICATION_DOSING_PATTERNS.some((pattern) => pattern.test(text))) {
      return SafetyFilterResult.MEDICAL_REDIRECT;
    }

    if (PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(text))) {
      return SafetyFilterResult.BLOCK;
    }

    return SafetyFilterResult.SAFE;
  }
}
