import { describe, expect, it } from "vitest";
import { conceptsFromAssessmentEvidence, createKnowledgeGraph } from "./knowledgeGraph";
import { analyzeRootCauseCandidates } from "./rootCauseAnalyzer";
import type { ConceptPrerequisite, LearningGapRecord } from "./learningGapEngine";

const concepts: ConceptPrerequisite[] = [
  { id: "multiplication", subjectId: "math", name: "Multiplication", prerequisiteConceptIds: [] },
  { id: "division", subjectId: "math", name: "Division", prerequisiteConceptIds: ["multiplication"] },
  { id: "fractions", subjectId: "math", name: "Fractions", prerequisiteConceptIds: ["division"] },
  { id: "algebraic-fractions", subjectId: "math", name: "Algebraic Fractions", prerequisiteConceptIds: ["fractions"] },
];

const gap = (conceptId: string, performanceScore: number, studentUid = "studentA"): LearningGapRecord => ({ studentUid, schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId, conceptName: concepts.find((concept) => concept.id === conceptId)?.name ?? conceptId, performanceScore, severity: performanceScore >= 75 ? "STRONG" : performanceScore >= 60 ? "DEVELOPING" : performanceScore >= 40 ? "AT_RISK" : "CRITICAL", evidence: [`Latest assessment: ${performanceScore}%`], assessmentCount: 1, recentPerformance: performanceScore, historicalPerformance: null, attendancePercentage: null, possibleContributingPrerequisites: [], strongPrerequisites: [], generatedAt: "2026-08-23T00:00:00.000Z" });

describe("knowledge graph and root-cause analysis", () => {
  it("builds subject concepts from assessment mappings and saved question evidence", () => {
    const subjectConcepts = conceptsFromAssessmentEvidence("demo-subj-math", [{
      subjectId: "demo-subj-math",
      questions: [
        { conceptId: "multiplication", conceptName: "Multiplication" },
        { conceptId: "division", conceptName: "Division" },
        { conceptId: "fractions", conceptName: "Fractions" },
      ],
    }], [{ conceptId: "fractions", conceptName: "Fractions" }], undefined, [], concepts.map((concept) => ({ ...concept, subjectId: "math" })));
    const graph = createKnowledgeGraph("demo-subj-math", subjectConcepts, []);
    expect(graph.nodes.map((node) => node.conceptId)).toEqual(["multiplication", "division", "fractions"]);
    expect(graph.edges).toEqual([
      { prerequisiteConceptId: "multiplication", conceptId: "division" },
      { prerequisiteConceptId: "division", conceptId: "fractions" },
    ]);
  });

  it("resolves concepts from legacy assessment metadata and concept scores", () => {
    const resolved = conceptsFromAssessmentEvidence("demo-subj-math", [{ subjectId: "demo-subj-math", conceptId: "fractions", conceptName: "Fractions" }], [], { division: { conceptName: "Division" } }, [{ subjectId: "demo-subj-math", conceptId: "multiplication", conceptName: "Multiplication" }], []);
    expect(resolved.map((concept) => concept.id)).toEqual(["fractions", "division", "multiplication"]);
  });

  it("creates nodes, directed prerequisite edges, and NO_DATA nodes", () => {
    const graph = createKnowledgeGraph("math", concepts, [gap("fractions", 42)]);
    expect(graph.nodes).toHaveLength(4);
    expect(graph.nodes).toContainEqual(expect.objectContaining({ conceptId: "multiplication", severity: "NO_DATA" }));
    expect(graph.nodes).toContainEqual(expect.objectContaining({ conceptId: "fractions", performanceScore: 42, severity: "AT_RISK" }));
    expect(graph.edges).toEqual([{ prerequisiteConceptId: "multiplication", conceptId: "division" }, { prerequisiteConceptId: "division", conceptId: "fractions" }, { prerequisiteConceptId: "fractions", conceptId: "algebraic-fractions" }]);
  });

  it("uses a saved result observation when no derived gap record exists", () => {
    const graph = createKnowledgeGraph("math", concepts, [], [{ conceptId: "fractions", performanceScore: 33, assessmentCount: 1, evidence: ["Q5: 0/5"] }]);
    expect(graph.nodes).toContainEqual(expect.objectContaining({ conceptId: "fractions", performanceScore: 33, severity: "CRITICAL", evidence: ["Q5: 0/5"] }));
  });

  it("finds weak immediate and upstream prerequisites, excluding strong prerequisites", () => {
    const gaps = [gap("fractions", 42), gap("division", 43), gap("multiplication", 85), gap("algebraic-fractions", 41)];
    const analysis = analyzeRootCauseCandidates(gaps[0], gaps, concepts);
    expect(analysis.candidates).toMatchObject([{ conceptId: "division", relationshipDepth: 1 }]);
    expect(analysis.strongPrerequisites).toMatchObject([{ conceptId: "multiplication" }]);
  });

  it("traverses upstream prerequisites and keeps student records isolated", () => {
    const gaps = [gap("fractions", 42), gap("division", 43), gap("multiplication", 35), gap("division", 90, "studentB")];
    const analysis = analyzeRootCauseCandidates(gaps[0], gaps, concepts);
    expect(analysis.candidates.map((candidate) => candidate.conceptId)).toEqual(["multiplication", "division"]);
    expect(analyzeRootCauseCandidates(gaps[3], gaps, concepts).candidates).toEqual([]);
  });

  it("does not invent candidates when prerequisite performance is missing", () => {
    const analysis = analyzeRootCauseCandidates(gap("fractions", 42), [gap("fractions", 42)], concepts);
    expect(analysis.candidates).toEqual([]);
    expect(analysis.primaryGap.evidence).toEqual(["Latest assessment: 42%"]);
  });
});