import { useEffect, useState, type FormEvent } from "react";

import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingSpinner } from "../../components/feedback/LoadingSpinner";
import { PageHeader } from "../../components/common/PageHeader";
import { isFirebaseConfigured } from "../../config/firebase";
import { useAuth } from "../../hooks/AuthContext";
import { createSchool, getSchool, setUserProfile, upsertAdmin, upsertSchool } from "../../services/firestore/organizationService";
import type { Admin, School } from "../../types";

const emptySchool: Omit<School, "schoolId" | "createdAt" | "updatedAt"> = { schoolName: "", organizationName: "", address: "", city: "", state: "", country: "", academicYear: "", status: "ACTIVE" };

export function SchoolProfilePage() {
  const { profile, user } = useAuth();
  const [school, setSchool] = useState<School | null>(null);
  const [form, setForm] = useState(emptySchool);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { if (!profile || !isFirebaseConfigured) return; void getSchool(profile.schoolId).then((value) => { setSchool(value); if (value) setForm(value); }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "School could not be loaded.")).finally(() => setLoading(false)); }, [profile]);
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!profile || !user) return; setError(""); try { if (school) { await upsertSchool({ ...school, ...form }, user.uid); setMessage("School profile saved."); } else { const created = await createSchool(form, user.uid); await setUserProfile({ ...profile, schoolId: created.schoolId }); setSchool(created); setForm(created); setMessage(`School created with ID ${created.schoolId}.`); } } catch (reason) { setError(reason instanceof Error ? reason.message : "School profile could not be saved."); } };
  const provision = async () => { if (!profile || !user) return; try { const admin: Admin = { adminId: user.uid, uid: user.uid, schoolId: school?.schoolId ?? profile.schoolId, name: profile.name, email: profile.email, role: "ADMIN", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; await upsertAdmin(admin, user.uid); setMessage("Admin identity provisioned."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Admin provisioning failed."); } };
  return <><PageHeader eyebrow="Administration" title="School profile" description="Create or maintain the school identity and current administrator association." />{loading ? <LoadingSpinner /> : <div className="mt-8 grid gap-6 lg:grid-cols-2"><Card><h2 className="text-lg font-semibold text-white">{school ? "School details" : "Create school"}</h2>{!isFirebaseConfigured && <div className="mt-4"><ErrorState>Firebase is not configured.</ErrorState></div>}<form onSubmit={submit} className="mt-4 space-y-3">{Object.keys(emptySchool).map((field) => <input key={field} required={field !== "address"} value={String(form[field as keyof typeof form])} onChange={(event) => setForm({ ...form, [field]: event.target.value } as typeof form)} placeholder={field} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />)}<Button disabled={!isFirebaseConfigured}>{school ? "Save school" : "Create school"}</Button></form></Card><Card><h2 className="text-lg font-semibold text-white">Admin identity</h2><dl className="mt-4 space-y-3 text-sm"><div><dt className="text-slate-500">UID</dt><dd className="text-white">{user?.uid ?? "Not signed in"}</dd></div><div><dt className="text-slate-500">School ID</dt><dd className="text-white">{school?.schoolId ?? profile?.schoolId ?? "Created after school setup"}</dd></div><div><dt className="text-slate-500">Role</dt><dd className="text-white">{profile?.role ?? "Not assigned"}</dd></div></dl><Button type="button" className="mt-6" disabled={!isFirebaseConfigured || !school} onClick={() => void provision()}>Provision admin record</Button>{message && <p className="mt-4 text-sm text-emerald-300">{message}</p>}{error && <div className="mt-4"><ErrorState>{error}</ErrorState></div>}</Card></div>}</>;
}
