import { Outlet } from "react-router-dom";
import { AppLayout } from "./AppLayout";
export function TeacherLayout() { return <AppLayout role="TEACHER"><Outlet /></AppLayout>; }
