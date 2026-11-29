"use client";

import { AlertTriangle, FileCheck2, ListChecks, ShieldCheck, UserPlus, Workflow, Wrench } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { formatQty } from "@/core/money";
import { Can } from "@/core/permissions/Can";
import { useOpsPath } from "../../paths";
import { useChecklist, useReadiness } from "../../api/iso";
import { useWorkflows } from "../../api/workflows";
import { OpsKpi, OpsPage, OpsPanel } from "../shared/OpsLayout";
import { AuditorInviteDialog } from "./AuditorInviteDialog";
import { ChecklistTab } from "./ChecklistTab";
import { NcrTab } from "./NcrTab";
import { ProcessEvidenceTab } from "./ProcessEvidenceTab";
import { ReadinessOverview } from "./ReadinessOverview";

const TABS = ["overview", "ncr", "processes", "checklist"] as const;
type Tab = (typeof TABS)[number];
const PANE = "min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5";

/** /operations/iso-compliance — readiness, NCR/CAPA, process (workflow) evidence and the clause checklist. */
export function IsoPage() {
  const p = useOpsPath();
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("tab");
  const [tab, setTab] = useState<Tab>(TABS.includes(initial as Tab) ? (initial as Tab) : "overview");
  const [invite, setInvite] = useState(false);
  const readiness = useReadiness();
  const checklist = useChecklist();
  const workflows = useWorkflows();
  const change = (t: string) => {
    if (t === "calibration") return router.push(p("/tools"));
    setTab(t as Tab);
    router.replace(p(`/iso-compliance?tab=${t}`), { scroll: false });
  };

  const r = readiness.data;
  const cl = checklist.data ?? [];
  const applicable = cl.filter((c) => c.status !== "NOT_APPLICABLE");
  const compliant = applicable.filter((c) => c.status === "COMPLIANT").length;
  const withEvidence = cl.filter((c) => c.evidence_document_ids.length > 0).length;
  const wf = workflows.data ?? [];
  const published = wf.filter((w) => w.status === "PUBLISHED");
  const mapped = published.filter((w) => w.iso_clause_ref).length;

  return (
    <OpsPage
      header={
        <PageHeader
          crumbs={[{ label: "Operations", href: p() }, { label: "ISO compliance" }]}
          title="ISO 9001 compliance"
          description="Runs, workflows and tools feed the evidence an auditor asks for"
          actions={<Can permission="operations.iso_compliance" level="FULL"><Button variant="primary" onClick={() => setInvite(true)}><UserPlus /> Invite auditor</Button></Can>}
        />
      }
      kpis={
        <>
          <OpsKpi label="Audit readiness" value={r ? `${formatQty(r.score_pct, 0)}%` : "…"} icon={ShieldCheck} tone="indigo" hint="Compliant ÷ applicable clauses" />
          <OpsKpi label="Clauses compliant" value={checklist.data ? `${compliant}/${applicable.length}` : "…"} icon={ListChecks} tone="success" hint={`${cl.length - applicable.length} not applicable`} />
          <OpsKpi label="Evidence attached" value={checklist.data ? withEvidence : "…"} icon={FileCheck2} tone="teal" hint="Clauses with documents" />
          <OpsKpi label="Open NCRs" value={r ? r.open_ncrs : "…"} icon={AlertTriangle} tone={r?.open_ncrs ? "danger" : "success"} hint="Need root cause & CAPA" />
          <OpsKpi label="Controlled processes" value={workflows.data ? `${published.length}/${wf.length}` : "…"} icon={Workflow} tone="violet" hint={`${mapped} mapped to a clause`} />
          <OpsKpi label="Expired tools" value={r ? r.expired_instruments : "…"} icon={Wrench} tone={r?.expired_instruments ? "danger" : "success"} hint="Clause 7.1.5 · manage tools" href={p("/tools")} />
        </>
      }
    >
      <OpsPanel icon={ShieldCheck} title="Compliance workspace" className="max-lg:min-h-[520px] lg:min-h-0 lg:flex-1">
        <Tabs value={tab} onValueChange={change} className="flex min-h-0 flex-1 flex-col">
          <div className="-mx-1 overflow-x-auto px-1">
            <TabsList>
              <TabsTrigger value="overview">Readiness</TabsTrigger>
              <TabsTrigger value="ncr">NCR & CAPA {r?.open_ncrs ? <Badge tone="danger">{r.open_ncrs}</Badge> : null}</TabsTrigger>
              <TabsTrigger value="processes">Processes</TabsTrigger>
              <TabsTrigger value="checklist">Clause checklist</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="overview" className={PANE}><ReadinessOverview onGo={change} /></TabsContent>
          <TabsContent value="ncr" className={PANE}><NcrTab /></TabsContent>
          <TabsContent value="processes" className={PANE}><ProcessEvidenceTab /></TabsContent>
          <TabsContent value="checklist" className={PANE}><ChecklistTab /></TabsContent>
        </Tabs>
      </OpsPanel>
      <AuditorInviteDialog open={invite} onOpenChange={setInvite} />
    </OpsPage>
  );
}
