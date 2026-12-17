import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";
import { recommendLearningMaterials } from "../../services/ai/resourceRecommendation";
import {
  listMaterialsForStudentLibraryOfflineAware,
  listMaterialAssignmentsForStudentOfflineAware,
  updateMaterialProgress,
  studentMaterialMatchesScope,
} from "../../services/firestore/materialService";
import {
  listStudentByUidOfflineAware,
  listStudentSubjectsOfflineAware,
} from "../../services/firestore/organizationService";
import type { LearningMaterial, MaterialAssignment } from "../../types";
import { useI18n } from "../../i18n";

export function StudentMaterialsPage() {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [assignments, setAssignments] = useState<MaterialAssignment[]>([]);
  const [gaps, setGaps] = useState<
    Awaited<ReturnType<typeof listLearningGapsForStudent>>
  >([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  const [recommendationError, setRecommendationError] = useState("");
  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUidOfflineAware(profile.schoolId, profile.uid)
      .then(async (students) => {
        const current = students.find((item) => item.uid === profile.uid);
        if (!current) return;
        const [nextLinks, nextAssignments] = await Promise.all([
          listStudentSubjectsOfflineAware(current.studentId, profile.schoolId, profile.uid),
          listMaterialAssignmentsForStudentOfflineAware(profile.schoolId, profile.uid),
        ]);
        const nextMaterials = await Promise.all(
          [...new Set(nextLinks.map((link) => link.subjectId))].map(
            (subjectId) =>
              listMaterialsForStudentLibraryOfflineAware(
                profile.schoolId,
                profile.uid,
                current.classId,
                current.sectionId,
                subjectId,
              ),
          ),
        );
        setAssignments(nextAssignments);
        setMaterials(
          nextMaterials
            .flat()
            .filter((material) =>
              studentMaterialMatchesScope(material, {
                schoolId: profile.schoolId,
                classId: current.classId,
                sectionId: current.sectionId,
                subjectId: material.subjectId,
              }),
            ),
        );
        try {
          setGaps(await listLearningGapsForStudent(profile.schoolId, profile.uid));
        } catch (reason: unknown) {
          setRecommendationError(
            reason instanceof Error
              ? reason.message
              : "Verified recommendation evidence could not be loaded.",
          );
        }
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Learning materials could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [profile]);
  if (loading) return <LoadingPage />;
  const recommendations = gaps
    .flatMap((gap) => recommendLearningMaterials(gap, materials))
    .filter(
      (item, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.material.materialId === item.material.materialId,
        ) === index,
    )
    .slice(0, 6);
  const progress = async (
    assignment: MaterialAssignment,
    status: "STARTED" | "COMPLETED",
  ) => {
    if (!profile) return;
    try {
      await updateMaterialProgress(
        assignment.materialAssignmentId,
        status,
        profile.uid,
      );
      setAssignments((current) =>
        current.map((item) =>
          item.materialAssignmentId === assignment.materialAssignmentId
            ? { ...item, status }
            : item,
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Material progress could not be updated.",
      );
    }
  };
  return (
    <>
      <PageHeader
        eyebrow="Student workspace"
        title="Learning Materials"
        description={t("student.materials.description")}
      />
      {error && <ErrorState>{error}</ErrorState>}
      {recommendationError && (
        <ErrorState>
          Recommendations could not be loaded from verified assessment evidence: {recommendationError}
        </ErrorState>
      )}
      <section className="mt-8">
        <h2 className="text-lg font-semibold text-white">{t("common.availableMaterials")}</h2>
        <p className="mt-1 text-sm text-slate-400">
          {t("student.materials.scope")}
        </p>
        {!error && materials.length === 0 ? (
          <div className="mt-3">
            <EmptyState title={t("common.noMaterials")} />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {materials.map((material) => (
              <Card key={material.materialId}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{material.title}</h3>
                    <p className="mt-1 text-xs uppercase tracking-wide text-cyan-300">
                      {material.materialType ?? material.fileType}
                    </p>
                  </div>
                  {material.difficulty && (
                    <span className="text-xs text-slate-400">{material.difficulty}</span>
                  )}
                </div>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex gap-2"><dt className="text-slate-500">{t("common.subject")}</dt><dd className="text-slate-300">{material.subjectId}</dd></div>
                  {material.conceptName && <div className="flex gap-2"><dt className="text-slate-500">{t("common.concept")}</dt><dd className="text-slate-300">{material.conceptName}</dd></div>}
                  {material.description && <div><dt className="text-slate-500">{t("common.description")}</dt><dd className="mt-1 text-slate-300">{material.description}</dd></div>}
                  {material.estimatedMinutes && <div className="flex gap-2"><dt className="text-slate-500">{t("common.duration")}</dt><dd className="text-slate-300">{material.estimatedMinutes} min</dd></div>}
                </dl>
                {(material.fileUrl || material.resourceUrl) && (
                  <a href={material.fileUrl ?? material.resourceUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300">
                    {t("common.openMaterial")}
                  </a>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
      <section className="mt-8">
          <h2 className="text-lg font-semibold text-white">
          {t("common.recommended")}
        </h2>
        {recommendations.length === 0 ? (
          <div className="mt-3">
              <EmptyState title={t("student.materials.noRecommendation")}>
                {t("student.materials.recommendationHint")}
            </EmptyState>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {recommendations.map(({ material, reason }) => (
              <Card key={material.materialId}>
                <p className="text-xs uppercase tracking-wide text-cyan-300">
                  Recommended
                </p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  {material.title}
                </h3>
                <p className="mt-2 text-sm text-slate-300">{reason}</p>
                <p className="mt-3 text-xs text-slate-500">
                  {material.difficulty ?? "Difficulty not specified"} ·{" "}
                  {material.estimatedMinutes
                    ? `${material.estimatedMinutes} min`
                    : "Time not specified"}
                </p>
                {material.fileUrl && (
                  <a
                    href={material.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-block rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300"
                  >
                    Start learning
                  </a>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
      <section className="mt-8">
          <h2 className="text-lg font-semibold text-white">{t("common.assigned")}</h2>
        {assignments.length === 0 ? (
          <div className="mt-3">
            <EmptyState title={t("common.noAssigned")} />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {assignments.map((assignment) => {
              const material = materials.find(
                (item) => item.materialId === assignment.materialId,
              );
              return (
                <Card key={assignment.materialAssignmentId}>
                  <div className="flex flex-wrap justify-between gap-3">
                    <h3 className="font-semibold text-white">
                      {material?.title ?? assignment.materialId}
                    </h3>
                    <span className="text-sm text-cyan-300">
                      {assignment.status}
                    </span>
                  </div>
                  {assignment.status === "ASSIGNED" && (
                    <button
                      type="button"
                      onClick={() => void progress(assignment, "STARTED")}
                      className="mt-3 rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300"
                    >
                      Start
                    </button>
                  )}
                  {assignment.status === "STARTED" && (
                    <button
                      type="button"
                      onClick={() => void progress(assignment, "COMPLETED")}
                      className="mt-3 rounded border border-emerald-400/40 px-3 py-2 text-sm text-emerald-300"
                    >
                      Mark complete
                    </button>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
