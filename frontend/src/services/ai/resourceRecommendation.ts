import type { LearningMaterial } from "../../types";
import type { LearningGapRecord } from "./learningGapEngine";

export type ResourceRecommendation = {
  material: LearningMaterial;
  conceptId: string;
  reason: string;
  matchReasons: string[];
  rank: number;
};

export function recommendLearningMaterials(
  gap: LearningGapRecord | null,
  materials: LearningMaterial[],
): ResourceRecommendation[] {
  if (!gap) return [];
  return materials
    .filter(
      (material) =>
        material.schoolId === gap.schoolId &&
        material.subjectId === gap.subjectId &&
        material.status === "ACTIVE" &&
        (!material.classId || material.classId === gap.classId) &&
        (!material.sectionId || material.sectionId === gap.sectionId),
    )
    .flatMap((material) => {
      const reasons: string[] = [];
      let score = 0;
      if (material.conceptId === gap.conceptId) {
        score += 5;
        reasons.push(`Targets the ${gap.conceptName} learning gap.`);
      }
      if (
        material.prerequisiteConceptId &&
        gap.possibleContributingPrerequisites.some(
          (item) => item.conceptId === material.prerequisiteConceptId,
        )
      ) {
        score += 7;
        reasons.push(
          "Targets a possible prerequisite need identified in the learning analysis.",
        );
      }
      if (
        material.conceptName?.toLowerCase() === gap.conceptName.toLowerCase()
      ) {
        score += 3;
        reasons.push(`Focuses on ${gap.conceptName}.`);
      }
      if (material.difficulty === "FOUNDATION" && gap.severity === "CRITICAL") {
        score += 2;
        reasons.push(
          "Foundation difficulty matches the current learning need.",
        );
      }
      if (
        material.tags?.some(
          (tag) => tag.toLowerCase() === gap.conceptName.toLowerCase(),
        )
      ) {
        score += 2;
        reasons.push("Material tag matches the concept.");
      }
      if (score === 0) return [];
      return [
        {
          material,
          conceptId: gap.conceptId,
          reason: reasons.join(" "),
          matchReasons: reasons,
          rank: score,
        },
      ];
    })
    .sort(
      (left, right) =>
        right.rank - left.rank ||
        left.material.title.localeCompare(right.material.title),
    )
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export function searchLearningMaterials(
  materials: LearningMaterial[],
  query: string,
  filters: Partial<
    Pick<
      LearningMaterial,
      | "subjectId"
      | "classId"
      | "sectionId"
      | "conceptId"
      | "difficulty"
      | "materialType"
      | "status"
    >
  > = {},
): LearningMaterial[] {
  const text = query.trim().toLowerCase();
  return materials.filter(
    (material) =>
      (!text ||
        [
          material.title,
          material.description,
          material.conceptName,
          ...(material.tags ?? []),
          material.subjectId,
        ]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(text))) &&
      Object.entries(filters).every(
        ([key, value]) =>
          !value || material[key as keyof LearningMaterial] === value,
      ),
  );
}
