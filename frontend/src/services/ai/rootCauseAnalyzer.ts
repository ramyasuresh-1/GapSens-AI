import type { ConceptPrerequisite, LearningGapRecord, LearningGapThresholds } from "./learningGapEngine";
import { DEFAULT_LEARNING_GAP_THRESHOLDS } from "./learningGapEngine";

export type RootCauseCandidate = {
  conceptId: string;
  conceptName: string;
  performanceScore: number;
  assessmentCount: number;
  relationshipDepth: number;
  contributionLevel: "HIGH" | "MEDIUM";
  evidence: string[];
};

export type RootCauseAnalysis = {
  primaryGap: LearningGapRecord;
  candidates: RootCauseCandidate[];
  strongPrerequisites: RootCauseCandidate[];
};

function levelFor(score: number, dependentScore: number): "HIGH" | "MEDIUM" {
  return score <= dependentScore ? "HIGH" : "MEDIUM";
}

export function analyzeRootCauseCandidates(
  primaryGap: LearningGapRecord,
  allGaps: LearningGapRecord[],
  concepts: ConceptPrerequisite[],
  thresholds: LearningGapThresholds = DEFAULT_LEARNING_GAP_THRESHOLDS,
): RootCauseAnalysis {
  const conceptById = new Map(concepts.filter((concept) => concept.subjectId === primaryGap.subjectId).map((concept) => [concept.id, concept]));
  const gapById = new Map(allGaps.filter((gap) => gap.studentUid === primaryGap.studentUid && gap.subjectId === primaryGap.subjectId).map((gap) => [gap.conceptId, gap]));
  const candidates: RootCauseCandidate[] = [];
  const strongPrerequisites: RootCauseCandidate[] = [];
  const visited = new Set<string>([primaryGap.conceptId]);
  let frontier = [primaryGap.conceptId];
  let depth = 0;
  while (frontier.length > 0) {
    const prerequisiteIds = frontier.flatMap((conceptId) => conceptById.get(conceptId)?.prerequisiteConceptIds ?? []);
    depth += 1;
    const next = prerequisiteIds.filter((conceptId) => !visited.has(conceptId));
    for (const conceptId of next) {
      visited.add(conceptId);
      const concept = conceptById.get(conceptId);
      const gap = gapById.get(conceptId);
      if (!concept || !gap || gap.assessmentCount === 0) continue;
      const candidate: RootCauseCandidate = {
        conceptId,
        conceptName: concept.name,
        performanceScore: gap.performanceScore,
        assessmentCount: gap.assessmentCount,
        relationshipDepth: depth,
        contributionLevel: levelFor(gap.performanceScore, primaryGap.performanceScore),
        evidence: [
          `${concept.name} performance: ${gap.performanceScore}%`,
          `${concept.name} is connected to ${primaryGap.conceptName} through a prerequisite relationship at depth ${depth}`,
        ],
      };
      if (gap.performanceScore < thresholds.developing) candidates.push(candidate);
      else strongPrerequisites.push(candidate);
    }
    frontier = next;
  }
  return {
    primaryGap,
    candidates: candidates.sort((left, right) => left.performanceScore - right.performanceScore || left.relationshipDepth - right.relationshipDepth),
    strongPrerequisites: strongPrerequisites.sort((left, right) => right.performanceScore - left.performanceScore),
  };
}