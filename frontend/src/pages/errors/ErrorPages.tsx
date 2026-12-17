import { Link } from "react-router-dom";
import { Card } from "../../components/ui/Card";

export function NotFoundPage() { return <ErrorPage code="404" title="Page not found" />; }
export function ForbiddenPage() { return <ErrorPage code="403" title="Access not available" />; }
function ErrorPage({ code, title }: { code: string; title: string }) { return <main className="mx-auto grid min-h-[70vh] max-w-2xl place-items-center px-6"><Card className="w-full text-center"><p className="text-6xl font-bold text-cyan-300">{code}</p><h1 className="mt-3 text-2xl font-semibold text-white">{title}</h1><Link to="/" className="mt-6 inline-block text-sm text-cyan-300 hover:text-cyan-200">Return home</Link></Card></main>; }
