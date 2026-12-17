import { classifyLearningGap, type ConceptPrerequisite, type LearningGapRecord, type LearningGapSeverity } from "./learningGapEngine";

export type KnowledgeGraphNodeStatus = LearningGapSeverity | "NO_DATA";

export type KnowledgeGraphNode = {
  conceptId: string;
  subjectId: string;
  name: string;
  performanceScore: number | null;
  severity: KnowledgeGraphNodeStatus;
  assessmentCount: number;
  evidence: string[];
};

export type KnowledgeGraphEdge = {
  prerequisiteConceptId: string;
  conceptId: string;
};

export type KnowledgeGraph = {
  subjectId: string;
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
};

export type KnowledgeGraphObservation = {
  conceptId: string;
  performanceScore: number;
  assessmentCount: number;
  evidence: string[];
};

export function conceptsFromAssessmentEvidence(
  subjectId: string,
  assessments: Array<{ subjectId: string; conceptId?: string; conceptName?: string; questions?: Array<{ conceptId: string; conceptName: string }> }>,
  questionResults: Array<{ conceptId: string | null; conceptName: string | null }>,
  conceptScores: Record<string, { conceptId?: string; conceptName?: string }> | undefined,
  materials: Array<{ subjectId: string; conceptId?: string; conceptName?: string }>,
  prerequisiteModel: ConceptPrerequisite[],
): ConceptPrerequisite[] {
  const names = new Map<string, string>();
  for (const assessment of assessments) {
    if (assessment.subjectId !== subjectId) continue;
    if (assessment.conceptId && assessment.conceptName) names.set(assessment.conceptId, assessment.conceptName);
    for (const question of assessment.questions ?? []) {
      if (question.conceptId && question.conceptName) names.set(question.conceptId, question.conceptName);
    }
  }
  for (const result of questionResults) {
    if (result.conceptId && result.conceptName) names.set(result.conceptId, result.conceptName);
  }
  for (const [conceptId, score] of Object.entries(conceptScores ?? {})) {
    const validConceptId = score.conceptId || conceptId;
    if (validConceptId && score.conceptName) names.set(validConceptId, score.conceptName);
  }
  for (const material of materials) {
    if (material.subjectId === subjectId && material.conceptId && material.conceptName) names.set(material.conceptId, material.conceptName);
  }
  return [...names.entries()].map(([id, name]) => ({
    id,
    subjectId,
    name,
    prerequisiteConceptIds: prerequisiteModel.find((concept) => concept.id === id)?.prerequisiteConceptIds ?? [],
  }));
}

export function createKnowledgeGraph(
  subjectId: string,
  concepts: ConceptPrerequisite[],
  gaps: LearningGapRecord[],
  observations: KnowledgeGraphObservation[] = [],
): KnowledgeGraph {
  const subjectConcepts = concepts.filter((concept) => concept.subjectId === subjectId);
  const subjectGaps = gaps.filter((gap) => gap.subjectId === subjectId);
  const gapByConcept = new Map(subjectGaps.map((gap) => [gap.conceptId, gap]));
  const observationByConcept = new Map(observations.map((observation) => [observation.conceptId, observation]));
  const nodes = subjectConcepts.map((concept): KnowledgeGraphNode => {
    const gap = gapByConcept.get(concept.id);
    const observation = observationByConcept.get(concept.id);
    return {
      conceptId: concept.id,
      subjectId,
      name: concept.name,
      performanceScore: gap?.performanceScore ?? observation?.performanceScore ?? null,
      severity: gap?.severity ?? (observation ? classifyLearningGap(observation.performanceScore) : "NO_DATA"),
      assessmentCount: gap?.assessmentCount ?? observation?.assessmentCount ?? 0,
      evidence: gap?.evidence ?? observation?.evidence ?? [],
    };
  });
  const known = new Set(nodes.map((node) => node.conceptId));
  const edges = subjectConcepts.flatMap((concept) => concept.prerequisiteConceptIds
    .filter((prerequisiteConceptId) => known.has(prerequisiteConceptId))
    .map((prerequisiteConceptId) => ({ prerequisiteConceptId, conceptId: concept.id })));
  return { subjectId, nodes, edges };
}