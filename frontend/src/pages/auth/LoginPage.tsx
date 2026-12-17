import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { Card } from "../../components/ui/Card";
import { PageHeader } from "../../components/common/PageHeader";
import { Button } from "../../components/ui/Button";
import { ErrorState } from "../../components/feedback/ErrorState";
import { useAuth } from "../../hooks/AuthContext";
import { roleHome } from "../../routes/roleHome";

export function LoginPage() {
	const { user, profile, profileError, signIn } = useAuth();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	if (user && profile) {
		console.debug("[Auth] role detected", { uid: user.uid, role: profile.role });
		const target = roleHome(profile.role);
		console.debug("[Auth] navigation target calculated", { target });
		return <Navigate to={target} replace />;
	}
	const submit = async (event: FormEvent) => { event.preventDefault(); setError(""); try { await signIn(email, password); } catch (reason) { setError(reason instanceof Error ? reason.message : "Sign-in failed."); } };
	return <main className="mx-auto max-w-2xl px-6 py-16"><PageHeader eyebrow="Authentication" title="Sign in to GapSens AI" description="Firebase Authentication provides identity. Your school profile determines your role and authorized workspace." /><Card className="mt-8"><form onSubmit={submit} className="space-y-4"><label className="block text-sm text-slate-300">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></label><label className="block text-sm text-slate-300">Password<input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></label>{error && <ErrorState>{error}</ErrorState>}{user && profileError && <ErrorState>{profileError}</ErrorState>}<Button type="submit">Sign in</Button></form></Card></main>;
}
