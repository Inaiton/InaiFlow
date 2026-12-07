import { newBlockId, type ReportBlock } from "./blocks";

/**
 * "Run details": one compact details grid (two label/value pairs per row) of item and process data as {{tokens}}
 * the server fills from the run (and step) when the report is created — small, so the page stays free for writing.
 */
export function runDetailBlocks(withStep: boolean): ReportBlock[] {
  const rows: [string, string][] = [
    ["Run", "{{run.title}}"], ["Item", "{{item.name}} · {{item.sku_code}}"],
    ["Process", "{{run.workflow_name}} (v{{run.workflow_version}})"], ["Period", "{{run.period}}"],
    ["Qty planned", "{{run.planned_qty}} {{item.uom}}"], ["OK / rej. / rework", "{{run.accepted_qty}} / {{run.rejected_qty}} / {{run.rework_qty}}"],
  ];
  if (withStep) rows.push(["Step", "{{step.name}} · {{step.result}}"], ["Done by", "{{step.executed_by}}, {{step.executed_at}}"]);
  return [{ id: newBlockId(), type: "kv", data: { columns: 2, rows: rows.map(([label, value]) => ({ label, value })) } }];
}
