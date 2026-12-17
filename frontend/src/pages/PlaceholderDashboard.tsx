import { PageHeader } from "../components/common/PageHeader";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { SyncStatusIndicator } from "../components/feedback/SyncStatusIndicator";
import type { UserRole } from "../types";

export function PlaceholderDashboard({ role }: { role: UserRole }) { return <><PageHeader eyebrow={`${role} workspace`} title={`${role[0]}${role.slice(1).toLowerCase()} dashboard`} description="This role-aware route is ready for future product features. Phase 1 provides infrastructure only." actions={<Badge tone="success">Architecture initialized</Badge>} /><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Card><p className="text-sm text-slate-400">Role</p><p className="mt-2 text-xl font-semibold text-white">{role}</p></Card><Card><p className="text-sm text-slate-400">Phase status</p><p className="mt-2 text-xl font-semibold text-white">Phase 1</p></Card><Card><p className="text-sm text-slate-400">Offline sync</p><div className="mt-3"><SyncStatusIndicator /></div></Card></div></>; }
