import { Outlet } from "react-router-dom";
import { AppLayout } from "./AppLayout";
export function AdminLayout() { return <AppLayout role="ADMIN"><Outlet /></AppLayout>; }
