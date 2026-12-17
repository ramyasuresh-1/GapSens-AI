import { useEffect, useState, type FormEvent } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import {
  createLearningMaterial,
  deleteLearningMaterialFile,
  assignLearningMaterial,
  deleteLearningMaterial,
  listMaterialsForTeacherManaged,
  uploadLearningMaterialFile,
  updateLearningMaterial,
  materialIdFor,
} from "../../services/firestore/materialService";
import { searchLearningMaterials } from "../../services/ai/resourceRecommendation";
import {
  listTeacherAuthorizedSections,
  listTeacherClasses,
  listTeacherSubjects,
  listTeacherScopes,
  listStudentsForSection,
} from "../../services/firestore/organizationService";
import type {
  ClassEntity,
  LearningMaterial,
  Section,
  Subject,
  Student,
} from "../../types";
import { translateDisplay, useI18n } from "../../i18n";

export function TeacherMaterialsPage() {
  const { profile } = useAuth();
  const { language } = useI18n();
  const text = (value: string) => translateDisplay(value, language);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    classId: "",
    sectionId: "",
    subjectId: "",
    conceptId: "",
    conceptName: "",
    prerequisiteConceptId: "",
    difficulty: "FOUNDATION" as LearningMaterial["difficulty"],
    materialType: "WORKSHEET" as LearningMaterial["materialType"],
    fileUrl: "",
    learningObjective: "",
    estimatedMinutes: "",
  });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([
      listMaterialsForTeacherManaged(profile.schoolId, profile.uid),
      listTeacherClasses(profile.schoolId, profile.uid),
      listTeacherAuthorizedSections(profile.schoolId, profile.uid),
      listTeacherSubjects(profile.schoolId, profile.uid),
      listTeacherScopes(profile.schoolId, profile.uid),
    ])
      .then(async ([nextMaterials, nextClasses, nextSections, nextSubjects, scopes]) => {
        setMaterials(nextMaterials);
        setClasses(nextClasses);
        setSections(nextSections);
        setSubjects(nextSubjects);
        const roster = await Promise.all([...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
        setForm((current) => ({
          ...current,
          classId: current.classId || nextClasses[0]?.classId || "",
          sectionId: current.sectionId || nextSections[0]?.sectionId || "",
          subjectId: current.subjectId || nextSubjects[0]?.subjectId || "",
        }));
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
  const filtered = searchLearningMaterials(materials, query);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    if (!navigator.onLine && file) {
      setError(translateDisplay("When offline, new material uploads require an internet connection.", language));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const materialId = materialIdFor(profile.schoolId, profile.uid, form.title);
      const { estimatedMinutes: estimatedMinutesInput, ...formValues } = form;
      const uploaded = file
        ? await uploadLearningMaterialFile(file, profile.schoolId, profile.uid, materialId)
        : null;
      let created: LearningMaterial;
      try {
        created = await createLearningMaterial(
          {
          ...formValues,
          schoolId: profile.schoolId,
          teacherUid: profile.uid,
          fileType: uploaded?.fileType ?? form.materialType ?? "LINK",
          fileUrl: uploaded?.downloadUrl ?? form.fileUrl,
          ...(uploaded ? { resourceUrl: uploaded.downloadUrl, fileName: uploaded.fileName, fileSize: uploaded.fileSize, storagePath: uploaded.storagePath, uploadedAt: uploaded.uploadedAt, uploadedBy: uploaded.uploadedBy } : {}),
          status: "ACTIVE",
          ...(estimatedMinutesInput.trim() ? { estimatedMinutes: Number(estimatedMinutesInput) } : {}),
          },
          profile.uid,
        );
      } catch (reason) {
        if (uploaded) await deleteLearningMaterialFile(uploaded.storagePath).catch(() => undefined);
        throw reason;
      }
      setMaterials((current) => [created, ...current]);
      setFile(null);
      setForm((current) => ({
        ...current,
        title: "",
        description: "",
        fileUrl: "",
        conceptId: "",
        conceptName: "",
        prerequisiteConceptId: "",
        learningObjective: "",
        estimatedMinutes: "",
      }));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Material could not be created.",
      );
    } finally {
      setSaving(false);
    }
  };
  const changeStatus = async (material: LearningMaterial) => { if (!profile) return; try { await updateLearningMaterial(material, { status: material.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }, profile.uid); setMaterials((current) => current.map((item) => item.materialId === material.materialId ? { ...item, status: item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } : item)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Material status could not be changed."); } };
  const remove = async (material: LearningMaterial) => { if (!profile) return; try { await deleteLearningMaterial(material, profile.uid); setMaterials((current) => current.filter((item) => item.materialId !== material.materialId)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Material could not be deleted."); } };
  const assign = async (material: LearningMaterial, studentUid: string) => { if (!profile || !studentUid) return; try { await assignLearningMaterial(material, studentUid, profile.uid); setError(""); } catch (reason) { setError(reason instanceof Error ? reason.message : "Material could not be assigned."); } };
  return (
    <>
      <PageHeader
        eyebrow="Teacher workspace"
        title="Learning Materials"
        description={text("Create and manage resources for targeted student learning.")}
      />
      {error && <ErrorState>{error}</ErrorState>}
      <div className="mt-8 grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Card>
          <h2 className="text-lg font-semibold text-white">{text("Create resource")}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {text("Upload a PDF or add an existing resource link.")}
          </p>
          <form onSubmit={submit} className="mt-5 space-y-3">
            <input
              required
              placeholder={text("Title")}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <textarea
              placeholder={text("Description")}
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <select
              required
              value={form.classId}
              onChange={(event) =>
                setForm({ ...form, classId: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">{text("Class")}</option>
              {classes.map((item) => (
                <option key={item.classId} value={item.classId}>
                  {item.className}
                </option>
              ))}
            </select>
            <select
              required
              value={form.sectionId}
              onChange={(event) =>
                setForm({ ...form, sectionId: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">{text("Section")}</option>
              {sections
                .filter(
                  (item) => !form.classId || item.classId === form.classId,
                )
                .map((item) => (
                  <option key={item.sectionId} value={item.sectionId}>
                    {item.sectionName}
                  </option>
                ))}
            </select>
            <select
              required
              value={form.subjectId}
              onChange={(event) =>
                setForm({ ...form, subjectId: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">{text("Subject")}</option>
              {subjects
                .filter(
                  (item) => !form.classId || item.classId === form.classId,
                )
                .map((item) => (
                  <option key={item.subjectId} value={item.subjectId}>
                    {item.subjectName}
                  </option>
                ))}
            </select>
            <input
              placeholder={text("Concept ID")}
              value={form.conceptId}
              onChange={(event) =>
                setForm({ ...form, conceptId: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder={text("Concept name")}
              value={form.conceptName}
              onChange={(event) =>
                setForm({ ...form, conceptName: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder={text("Prerequisite concept ID")}
              value={form.prerequisiteConceptId}
              onChange={(event) =>
                setForm({ ...form, prerequisiteConceptId: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={form.difficulty}
                onChange={(event) =>
                  setForm({
                    ...form,
                    difficulty: event.target
                      .value as LearningMaterial["difficulty"],
                  })
                }
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="FOUNDATION">Foundation</option>
                <option value="CORE">Core</option>
                <option value="ADVANCED">Advanced</option>
              </select>
              <select
                value={form.materialType}
                onChange={(event) =>
                  setForm({
                    ...form,
                    materialType: event.target
                      .value as LearningMaterial["materialType"],
                  })
                }
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="WORKSHEET">Worksheet</option>
                <option value="NOTES">Notes</option>
                <option value="VIDEO">Video</option>
                <option value="LINK">Link</option>
                <option value="PRACTICE_SET">Practice set</option>
                <option value="STUDY_GUIDE">Study guide</option>
              </select>
            </div>
            <input
              placeholder={text("Existing resource URL")}
              type="url"
              value={form.fileUrl}
              onChange={(event) =>
                setForm({ ...form, fileUrl: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="file"
              accept=".pdf,.mp4,.txt,.png,.jpg,.jpeg"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300"
            />
            <input
              placeholder={text("Learning objective")}
              value={form.learningObjective}
              onChange={(event) =>
                setForm({ ...form, learningObjective: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder={text("Estimated minutes")}
              type="number"
              min="1"
              value={form.estimatedMinutes}
              onChange={(event) =>
                setForm({ ...form, estimatedMinutes: event.target.value })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <button
              disabled={saving || !isFirebaseConfigured}
              className="w-full rounded bg-cyan-300 px-3 py-2 text-sm font-semibold text-slate-950"
            >
              {saving ? "Creating..." : "Create resource"}
            </button>
          </form>
        </Card>
        <div>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">
                Managed resources
              </h2>
              <input
                aria-label="Search materials"
                placeholder={text("Search materials...")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </Card>
          <div className="mt-4 space-y-3">
            {filtered.length === 0 ? (
              <EmptyState title="No matching materials." />
            ) : (
              filtered.map((material) => (
                <Card key={material.materialId}>
                  <div className="flex flex-wrap justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-white">
                        {material.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-400">
                        {material.subjectId} ·{" "}
                        {material.fileName ? `PDF · ${material.fileName}` : material.materialType ?? material.fileType} ·{" "}
                        {material.difficulty ?? "Unspecified"}
                      </p>
                    </div>
                    <span className="text-sm text-emerald-300">
                      {material.status}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-slate-300">
                    {material.description || "No description provided."}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Concept:{" "}
                    {material.conceptName ??
                      material.conceptId ??
                      "Not specified"}{" "}
                    ·{" "}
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
                      {material.fileName ? "Preview PDF" : "Preview"}
                    </a>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <select aria-label={`${text("Assign to student")} ${material.title}`} defaultValue="" onChange={(event) => void assign(material, event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">{text("Assign to student")}</option>{students.filter((student) => student.classId === material.classId && student.sectionId === material.sectionId && student.uid).map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select>
                    <button type="button" onClick={() => void changeStatus(material)} className="rounded border border-amber-400/40 px-3 py-2 text-sm text-amber-200">{text(material.status === "ACTIVE" ? "Unpublish" : "Publish")}</button>
                    <button type="button" onClick={() => void remove(material)} className="rounded border border-rose-400/40 px-3 py-2 text-sm text-rose-200">{text("Delete")}</button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
