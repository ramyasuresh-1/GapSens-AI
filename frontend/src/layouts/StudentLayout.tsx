import { Outlet } from "react-router-dom";
import { AppLayout } from "./AppLayout";
export function StudentLayout() { return <AppLayout role="STUDENT"><Outlet /></AppLayout>; }
