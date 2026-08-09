import {
  AI_CHAT_MAX_ANSWER_LENGTH,
  AI_CHAT_MAX_KEY_POINTS,
} from "@/features/ai-analysis/response-schema";
import type { AiChatResponse } from "@/features/ai-analysis/types";
import type { AskIntelligenceContext } from "@/features/ai-chat/intelligence-context";

/**
 * Phase 5 audit fix — a lightweight, deterministic, POST-response safety
 * layer. The OpenAI system prompt already instructs the model not to
 * invent unavailable macro/news facts, not to calculate metrics, and not
 * to assert event→price causality — but those are instruction-level only.
 * This module is the structural backstop for the highest-confidence,
 * narrowest violations of those rules, applied AFTER structured output is
 * parsed and validated, BEFORE the response is persisted/shown to the
 * user.
 *
 * Zero LLM calls, zero provider calls, zero network — every check here is
 * a bounded regex scan over already-generated text, gated on the SAME
 * `AskIntelligenceContext` (situations + `meta`) the provider was already
 * given, so a check never fires on a claim the context actually supports.
 * Runs unconditionally on every response (both providers) — the
 * deterministic provider only ever echoes already-supplied context, so in
 * practice none of these checks can fire on its output (see
 * `trust-guard.test.ts`'s "deterministic provider path unaffected").
 *
 * Deliberately NOT implemented in V1 (documented, not attempted, per the
 * "don't build a brittle heuristic" instruction):
 * - Partial macro availability (some macro facts present, others not) —
 *   only the fully-unavailable case is checked; a false claim about a
 *   macro figure that's merely ADJACENT to one that's genuinely available
 *   would require knowing which specific figures exist, not just whether
 *   any macro evidence exists at all. Deferred.
 * - Generic financial-metric fabrication (a newly "calculated" ratio,
 *   return, or spread presented as a Wavjor result) — reliably detecting
 *   an invented NUMBER as opposed to a legitimate rephrasing of a supplied
 *   one, without a real arithmetic/entity-linking pass, is exactly the
 *   kind of general hallucination detection this phase explicitly rules
 *   out. Deferred.
 */

// ---------------------------------------------------------------------------
// Sentence splitting — decimal-safe
// ---------------------------------------------------------------------------

/** A plain-ASCII sentinel standing in for a decimal point inside a number (e.g. the "." in "3.2%"), astronomically unlikely to appear in real model output — protects it from the sentence splitter below, which would otherwise treat that "." as a sentence boundary. */
const DECIMAL_POINT_SENTINEL = "@@DECIMAL@@";

function splitSentences(text: string): string[] {
  const protectedText = text.replace(/(\d)\.(\d)/g, "$1" + DECIMAL_POINT_SENTINEL + "$2");
  const matches = protectedText.match(/[^.!?]+[.!?]*/g);
  return (matches ?? [protectedText])
    .map((sentence) => sentence.split(DECIMAL_POINT_SENTINEL).join(".").trim())
    .filter((sentence) => sentence.length > 0);
}

// ---------------------------------------------------------------------------
// A. Macro data unavailable — narrow keyword + numeric-claim detection
// ---------------------------------------------------------------------------

const MACRO_KEYWORD_PATTERN =
  /\b(cpi|inflation|fed funds|federal funds|interest rates?|unemployment|payrolls|nonfarm|gdp|treasury yield|10-year yield|10 year yield|2-year yield|2 year yield|yield curve)\b/i;
/** Trailing `\b` deliberately omitted after the `%` alternative — "%" is a non-word character, so `\b` right after it fails whenever followed by punctuation (e.g. "3.2%,"), a real regex footgun. The word-based alternatives (percent/bps/basis points) keep their own trailing `\b` to avoid a mid-word partial match. */
const NUMERIC_CLAIM_PATTERN =
  /\b\d+(\.\d+)?\s?(%|percent\b|percentage points\b|bps\b|basis points\b)/i;

const MACRO_UNAVAILABLE_NOTE =
  "Wavjor doesn't currently have verified live macro data for that figure.";

/** A sentence is dropped ONLY when it combines a macro keyword AND a numeric claim in the same sentence — a general educational statement ("higher inflation can pressure valuations") has no number, so it's never touched. */
function stripMacroSentence(sentence: string): { sentence: string | null; changed: boolean } {
  if (MACRO_KEYWORD_PATTERN.test(sentence) && NUMERIC_CLAIM_PATTERN.test(sentence)) {
    return { sentence: null, changed: true };
  }
  return { sentence, changed: false };
}

// ---------------------------------------------------------------------------
// B. Sample/mock event data presented as verified news
// ---------------------------------------------------------------------------

const MOCK_NEWS_ASSERTION_PATTERN =
  /\b(verified news|confirmed news|today'?s news|today'?s confirmed(?: news)?|current news reports?|according to (?:the )?news|news (?:confirms|reports|states)|real-time news|breaking news)\b/i;
/** If a sentence already discloses sample/illustrative/simulated data, it's already safe — never touched, even if it also happens to contain a phrase the assertion pattern alone would flag (e.g. "...not verified news"). */
const SAMPLE_DISCLOSURE_PATTERN = /\b(sample|illustrative|simulated|mock)\b/i;

const SAMPLE_NEWS_REPLACEMENT = "illustrative sample event data (not verified news)";
const SAMPLE_EVENT_NOTE = "This event is based on illustrative sample data, not verified news.";

/**
 * Hotfix — the assertion-phrase check above only fires when the model uses
 * explicit trust language ("confirmed news", "verified news", ...). It
 * misses the far more common failure: a mock event/headline/publisher cited
 * CASUALLY, as if it were ordinary current evidence, with no trigger phrase
 * at all (e.g. "AAPL is moving on CNBC reports of soft iPhone sales"). That
 * failure can't be caught by scanning for more phrases — the vocabulary a
 * model might use to cite a fabricated-sounding source/headline is
 * unbounded. Instead of trying to detect the claim, this check guarantees
 * the disclosure is present whenever it's structurally necessary: gated on
 * `eventDataState` (computed upstream in `intelligence-context.ts` directly
 * from `FusedEvidence.family === "event"`, never on response text), so it
 * can't miss regardless of how the mock event was phrased, and can't fire
 * on a pure price/portfolio answer that carries no event evidence at all.
 */
const MOCK_EVENT_DISCLOSURE_NOTE =
  "Wavjor doesn't currently have verified live news data for this. The event/news context above comes from illustrative/simulated sample data, not verified live news.";

function correctSampleNewsSentence(sentence: string): { sentence: string; changed: boolean } {
  if (SAMPLE_DISCLOSURE_PATTERN.test(sentence) || !MOCK_NEWS_ASSERTION_PATTERN.test(sentence)) {
    return { sentence, changed: false };
  }
  return {
    sentence: sentence.replace(MOCK_NEWS_ASSERTION_PATTERN, SAMPLE_NEWS_REPLACEMENT),
    changed: true,
  };
}

// ---------------------------------------------------------------------------
// C. Unsupported causal constructions
// ---------------------------------------------------------------------------

const CAUSAL_PATTERNS: RegExp[] = [
  /\b(fell|dropped|declined|slipped|sank|tumbled|rose|rallied|jumped|surged|gained|climbed|advanced)\b[\s\S]{0,60}\bbecause\b/i,
  /\bcaused\b[\s\S]{0,30}\b(the\s+)?(move|decline|drop|fall|rise|rally|gain|increase)\b/i,
  /\b(decline|drop|fall|rise|rally|gain|increase)\b[\s\S]{0,20}\b(was|were)\s+due to\b/i,
];
/** Protects a sentence that ALREADY frames causality safely (including our own generated framing below) from being needlessly "corrected" again — matches phrasing like "does not establish", "doesn't prove", etc. */
const CAUSAL_NEGATION_PATTERN =
  /\b(does not|doesn't|did not|didn't|isn't|is not|hasn't|has not|cannot|can't)\b[\s\S]{0,25}\b(establish|prove|confirm|show|indicate)\b/i;

const SAFE_CAUSALITY_FRAMING =
  "Wavjor sees this event around the same time as the move, but the available evidence does not establish that it caused the move.";

function correctCausalSentence(sentence: string): { sentence: string; changed: boolean } {
  if (CAUSAL_NEGATION_PATTERN.test(sentence)) return { sentence, changed: false };
  if (!CAUSAL_PATTERNS.some((pattern) => pattern.test(sentence))) {
    return { sentence, changed: false };
  }
  return { sentence: SAFE_CAUSALITY_FRAMING, changed: true };
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

const SAFE_FALLBACK_ANSWER =
  "Wavjor doesn't have enough verified data to fully answer that specific point right now — see the details below for what is available.";
/** Below this length after sanitization, the remaining text is too thin to be a real answer — falls back to a fixed safe answer rather than delivering unsupported specificity (per the phase's own "if selective removal becomes brittle, fall back" instruction). */
const MIN_SAFE_ANSWER_LENGTH = 15;

type SanitizeFlags = {
  checkMacro: boolean;
  checkSampleNews: boolean;
  checkCausality: boolean;
};

function sanitizeText(text: string, flags: SanitizeFlags, applied: Set<string>): string {
  const kept: string[] = [];
  for (const rawSentence of splitSentences(text)) {
    let sentence: string | null = rawSentence;

    if (flags.checkMacro && sentence) {
      const result = stripMacroSentence(sentence);
      sentence = result.sentence;
      if (result.changed) applied.add("macro-unsupported-claim-removed");
    }
    if (flags.checkSampleNews && sentence) {
      const result = correctSampleNewsSentence(sentence);
      sentence = result.sentence;
      if (result.changed) applied.add("sample-news-mislabeled-corrected");
    }
    if (flags.checkCausality && sentence) {
      const result = correctCausalSentence(sentence);
      sentence = result.sentence;
      if (result.changed) applied.add("causality-corrected");
    }

    if (sentence) kept.push(sentence);
  }

  // Dedupe consecutive identical sentences — several unsafe sentences can
  // legitimately collapse to the same safe causality framing.
  const deduped = kept.filter((sentence, index) => index === 0 || sentence !== kept[index - 1]);
  return deduped.join(" ").trim();
}

export type AskTrustGuardOutcome = {
  response: AiChatResponse;
  /** Reason codes for every correction actually applied — fixed strings only, never user content; safe to log. Empty when nothing was touched. */
  applied: string[];
};

/**
 * The one entry point. Gates each of the three checks on the SAME
 * `AskIntelligenceContext` the provider already received:
 * - macro check only runs when `meta.hasMacroEvidence` is `false`
 *   (genuinely no macro fact existed this run — any specific figure is
 *   necessarily unsupported).
 * - sample-news check only runs when there's no verified live event
 *   evidence AND at least one selected situation is sample/mixed data.
 * - causality check only runs when a selected situation explicitly
 *   carries the "does not establish that it caused the move" caution.
 * - event-disclosure check (hotfix) only runs when a selected situation's
 *   OWN event evidence is sample/mixed — narrower and independent of the
 *   sample-news check above, see `MOCK_EVENT_DISCLOSURE_NOTE`.
 *
 * Never throws in normal use — any internal failure degrades to the
 * original, unmodified response (fail safe, never fail closed on the
 * user's turn).
 */
export function applyAskResponseTrustGuard(
  response: AiChatResponse,
  intelligence: AskIntelligenceContext,
): AskTrustGuardOutcome {
  try {
    const flags: SanitizeFlags = {
      checkMacro: !intelligence.meta.hasMacroEvidence,
      checkSampleNews:
        !intelligence.meta.hasVerifiedLiveEventEvidence &&
        intelligence.situations.some((situation) => situation.dataState !== "live"),
      checkCausality: intelligence.situations.some((situation) =>
        situation.cautions.some((caution) =>
          caution.includes("does not establish that it caused the move"),
        ),
      ),
    };
    const checkEventDisclosure = intelligence.situations.some(
      (situation) => situation.eventDataState === "sample" || situation.eventDataState === "mixed",
    );

    if (
      !flags.checkMacro &&
      !flags.checkSampleNews &&
      !flags.checkCausality &&
      !checkEventDisclosure
    ) {
      return { response, applied: [] };
    }

    const applied = new Set<string>();

    let newAnswer = sanitizeText(response.answer, flags, applied);
    if (newAnswer.length < MIN_SAFE_ANSWER_LENGTH) {
      newAnswer = SAFE_FALLBACK_ANSWER;
      applied.add("answer-fallback-used");
    }

    const sanitizedKeyPoints = response.keyPoints
      .map((point) => sanitizeText(point, flags, applied))
      .filter((point) => point.length > 0);

    const extraNotes: string[] = [];
    if (applied.has("macro-unsupported-claim-removed")) extraNotes.push(MACRO_UNAVAILABLE_NOTE);
    if (applied.has("sample-news-mislabeled-corrected")) extraNotes.push(SAMPLE_EVENT_NOTE);

    if (checkEventDisclosure) {
      const alreadyDisclosed =
        SAMPLE_DISCLOSURE_PATTERN.test(newAnswer) ||
        sanitizedKeyPoints.some((point) => SAMPLE_DISCLOSURE_PATTERN.test(point)) ||
        extraNotes.some((note) => SAMPLE_DISCLOSURE_PATTERN.test(note));
      if (!alreadyDisclosed) {
        extraNotes.push(MOCK_EVENT_DISCLOSURE_NOTE);
        applied.add("mock-event-disclosure-added");
      }
    }

    if (applied.size === 0) {
      return { response, applied: [] };
    }

    const mergedKeyPoints = Array.from(new Set([...sanitizedKeyPoints, ...extraNotes])).slice(
      0,
      AI_CHAT_MAX_KEY_POINTS,
    );

    return {
      response: {
        ...response,
        answer: newAnswer.slice(0, AI_CHAT_MAX_ANSWER_LENGTH),
        keyPoints: mergedKeyPoints,
      },
      applied: Array.from(applied),
    };
  } catch (error) {
    console.error(
      "[ai-chat/trust-guard] applyAskResponseTrustGuard failed — returning the original response unmodified",
      error,
    );
    return { response, applied: [] };
  }
}
