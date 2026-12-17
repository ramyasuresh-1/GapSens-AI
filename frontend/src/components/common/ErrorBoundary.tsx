import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorState } from "../feedback/ErrorState";

interface State { hasError: boolean }
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };
  static getDerivedStateFromError(): State { return { hasError: true }; }
  componentDidCatch(error: Error, info: ErrorInfo): void { console.error("GapSens UI error", error, info); }
  render() { return this.state.hasError ? <main className="grid min-h-screen place-items-center bg-slate-950 p-6"><ErrorState>The application could not render this view. Refresh to try again.</ErrorState></main> : this.props.children; }
}
