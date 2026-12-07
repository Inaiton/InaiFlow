"""System report templates (DOC_REPORT_TEMPLATES). ``content_schema`` = ``{"blocks": [ReportBlock...]}``.

Block types understood by ``app.adapters.export`` (and the web renderer):
``heading {text, level}``, ``paragraph {text}``, ``kv {rows: [{label, value}]}``,
``table {columns: [str], rows: [[str]]}``, ``qc_table {source: "step"}`` (expands ``{{step.qc_readings}}``),
``checklist {items: [{label, checked}]}``, ``signature {roles: [str]}``, ``divider {}``, ``page_break {}``. Text may contain ``{{tokens}}``.
"""

from __future__ import annotations


def _b(i: int, type_: str, **data: object) -> dict:
    return {"id": f"b{i}", "type": type_, "data": data}


# Every report page is framed by the exporter/web page (border, company strip top-left, date top-right),
# and a prepared / reviewed / approved signature footer, so templates carry neither letterhead nor sign-off blocks.
_HEADER: list[dict] = []

INCOMING_INSPECTION_REPORT = {
    "key": "incoming-inspection-report",
    "name": "Incoming Inspection Report",
    "description": "Receiving inspection of raw material / bought-out parts (ISO 9001 8.4).",
    "blocks": [*_HEADER,
               _b(4, "heading", text="Incoming Inspection Report", level=2),
               _b(5, "kv", rows=[{"label": "Item", "value": "{{item.name}} ({{item.sku_code}})"},
                                 {"label": "Supplier invoice", "value": "{{voucher.supplier_invoice_no}}"},
                                 {"label": "GRN / Voucher", "value": "{{voucher.number}}"},
                                 {"label": "Batch / Heat No.", "value": "{{step.qc.heat_no}}"},
                                 {"label": "Date", "value": "{{today}}"}]),
               _b(6, "qc_table", source="step", text="{{step.qc_readings}}"),
               _b(7, "paragraph", text="Result: {{step.result}}. Accepted {{step.accepted_qty}}, rejected {{step.rejected_qty}}.")],
}  # fmt: skip

FIRST_ARTICLE_INSPECTION = {
    "key": "first-article-inspection",
    "name": "First Article Inspection",
    "description": "FAI of the first piece of a period run against drawing characteristics.",
    "blocks": [*_HEADER,
               _b(4, "heading", text="First Article Inspection (FAI)", level=2),
               _b(5, "kv", rows=[{"label": "Part", "value": "{{item.name}}"},
                                 {"label": "Drawing rev.", "value": "{{item.custom.drawing_rev}}"},
                                 {"label": "Material grade", "value": "{{item.custom.material_grade}}"},
                                 {"label": "Run", "value": "{{run.title}} ({{run.period}})"},
                                 {"label": "Step", "value": "{{step.name}}"}]),
               _b(6, "qc_table", source="step", text="{{step.qc_readings}}"),
               _b(7, "paragraph", text="Instrument: {{step.instrument}}. Operator: {{step.executed_by}}.")],
}  # fmt: skip

NCR_CAPA_FORM = {
    "key": "ncr-capa-form",
    "name": "NCR / CAPA Form",
    "description": "Non-conformance report with root cause and corrective/preventive actions (ISO 9001 10.2).",
    "blocks": [*_HEADER,
               _b(4, "heading", text="Non-Conformance Report & CAPA", level=2),
               _b(5, "kv", rows=[{"label": "NCR No.", "value": "{{ncr.number}}"},
                                 {"label": "Run / Step", "value": "{{run.title}} / {{step.name}}"},
                                 {"label": "Rejected qty", "value": "{{ncr.rejected_qty}}"},
                                 {"label": "Raised on", "value": "{{today}}"}]),
               _b(6, "heading", text="Defect description", level=3),
               _b(7, "paragraph", text="{{ncr.defect_description}}"),
               _b(8, "heading", text="Root cause analysis", level=3),
               _b(9, "paragraph", text="{{ncr.root_cause_analysis}}"),
               _b(10, "table", columns=["Action", "Description", "Owner", "Target date"],
                  rows=[["Corrective", "{{ncr.corrective_action}}", "", ""],
                        ["Preventive", "{{ncr.preventive_action}}", "", ""]])],
}  # fmt: skip

BATCH_SUMMARY = {
    "key": "batch-summary",
    "name": "Batch Summary",
    "description": "Period run summary: quantities, yield, unit cost and sign-offs.",
    "blocks": [*_HEADER,
               _b(4, "heading", text="Batch Summary — {{run.title}}", level=2),
               _b(5, "kv", rows=[{"label": "Item", "value": "{{item.name}}"},
                                 {"label": "Period", "value": "{{run.period}}"},
                                 {"label": "Planned qty", "value": "{{run.planned_qty}}"},
                                 {"label": "Accepted / Rejected / Rework",
                                  "value": "{{run.accepted_qty}} / {{run.rejected_qty}} / {{run.rework_qty}}"},
                                 {"label": "Yield", "value": "{{run.yield_pct}}%"},
                                 {"label": "Total cost", "value": "{{accounts.total_cost}}"},
                                 {"label": "Unit manufacturing cost", "value": "{{accounts.unit_cost}}"}]),
               _b(6, "paragraph", text="Workflow: {{run.workflow_name}} v{{run.workflow_version}}.")],
}  # fmt: skip


def _kv(*labels: str, **filled: str) -> dict:
    return {"rows": [{"label": lb, "value": filled.get(lb, "")} for lb in labels]}


def _checks(*labels: str) -> list[dict]:
    return [{"label": lb, "checked": False} for lb in labels]


OBSERVATION_REPORT = {
    "key": "observation-report",
    "name": "Observation Report",
    "description": "Record a shop-floor / site observation with evidence, risk and the action agreed.",
    "blocks": [_b(1, "heading", text="Observation Report", level=1),
               _b(2, "kv", **_kv("Observation no.", "Area / line", "Observed by", "Date & time", "Item",
                                 **{"Item": "{{item.name}}", "Date & time": "{{today}}"})),
               _b(3, "heading", text="What was observed", level=3),
               _b(4, "paragraph", text=""),
               _b(10, "table", columns=["Parameter", "Specification", "1", "2", "3", "4", "5", "Result"],
                  groups=["", "", *["Observations"] * 5, ""], widths=[20, 16, 9, 9, 9, 9, 9, 19],
                  rows=[[""] * 8, [""] * 8, [""] * 8]),
               _b(5, "table", columns=["Category", "Severity (Low / Med / High)", "Repeat?"], rows=[["", "", ""]]),
               _b(6, "image", document_id=None, caption="Photo evidence"),
               _b(7, "heading", text="Immediate action / recommendation", level=3),
               _b(8, "paragraph", text="")],
}  # fmt: skip

CHECKLIST_REPORT = {
    "key": "checklist-report",
    "name": "Inspection Checklist",
    "description": "Tick-box inspection checklist with remarks and sign-off.",
    "blocks": [_b(1, "heading", text="Inspection Checklist", level=1),
               _b(2, "kv", **_kv("Item / equipment", "Location", "Inspected by", "Date",
                                 **{"Item / equipment": "{{item.name}}", "Date": "{{today}}"})),
               _b(3, "checklist", items=_checks("Visual condition acceptable", "Identification / tag present",
                                                "Dimensions within drawing", "No damage or contamination",
                                                "Packing / labelling correct")),
               _b(4, "table", columns=["Point", "Remark"], rows=[["", ""]]),
               _b(5, "paragraph", text="Overall result: Accepted / Rejected / Hold")],
}  # fmt: skip

DAILY_PRODUCTION_REPORT = {
    "key": "daily-production-report",
    "name": "Daily Production Report",
    "description": "Shift-wise output, rejections and downtime for one line.",
    "blocks": [_b(1, "heading", text="Daily Production Report", level=1),
               _b(2, "kv", **_kv("Date", "Shift", "Line / machine", "Run", "Supervisor",
                                 **{"Date": "{{today}}", "Run": "{{run.title}}"})),
               _b(3, "table", columns=["Item", "Planned", "Produced", "Rejected", "Rework"],
                  rows=[["{{item.name}}", "{{run.planned_qty}}", "{{run.accepted_qty}}", "{{run.rejected_qty}}",
                         "{{run.rework_qty}}"]]),
               _b(4, "heading", text="Downtime", level=3),
               _b(5, "table", columns=["From", "To", "Minutes", "Reason"], rows=[["", "", "", ""]]),
               _b(6, "paragraph", text="Remarks:")],
}  # fmt: skip

MAINTENANCE_LOG = {
    "key": "machine-maintenance-log",
    "name": "Machine Maintenance Log",
    "description": "Preventive / breakdown maintenance record for a machine.",
    "blocks": [_b(1, "heading", text="Machine Maintenance Log", level=1),
               _b(2, "kv", **_kv("Machine", "Machine ID", "Type (Preventive / Breakdown)", "Date", "Technician",
                                 **{"Date": "{{today}}"})),
               _b(3, "checklist", items=_checks("Lubrication done", "Belts / chains checked", "Electrical connections tight",
                                                "Safety guards in place", "Trial run OK")),
               _b(4, "table", columns=["Spare part replaced", "Qty", "Remarks"], rows=[["", "", ""]]),
               _b(5, "kv", **_kv("Downtime (hrs)", "Next due date"))],
}  # fmt: skip

CALIBRATION_RECORD = {
    "key": "calibration-record",
    "name": "Calibration Record",
    "description": "Instrument calibration against a reference standard (ISO 9001 7.1.5).",
    "blocks": [_b(1, "heading", text="Calibration Record", level=1),
               _b(2, "kv", **_kv("Instrument", "ID / serial no.", "Range / least count", "Reference standard",
                                 "Calibrated on", "Next due", **{"Calibrated on": "{{today}}"})),
               _b(3, "table", columns=["Nominal", "Observed", "Error", "Permissible error", "Result"],
                  rows=[["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]]),
               _b(4, "paragraph", text="Conclusion: Fit for use / Not fit for use")],
}  # fmt: skip

INTERNAL_AUDIT_REPORT = {
    "key": "internal-audit-report",
    "name": "Internal Audit Report",
    "description": "Internal QMS audit: scope, findings by clause and follow-up (ISO 9001 9.2).",
    "blocks": [_b(1, "heading", text="Internal Audit Report", level=1),
               _b(2, "kv", **_kv("Audit no.", "Department / process", "Audit date", "Lead auditor", "Auditee",
                                 **{"Audit date": "{{today}}"})),
               _b(3, "heading", text="Scope & criteria", level=3),
               _b(4, "paragraph", text=""),
               _b(5, "table", columns=["Clause", "Finding", "Type (NC / OBS / OFI)", "Evidence"], rows=[["", "", "", ""]]),
               _b(6, "heading", text="Summary", level=3),
               _b(7, "paragraph", text="")],
}  # fmt: skip

INCIDENT_REPORT = {
    "key": "incident-near-miss-report",
    "name": "Incident / Near-miss Report",
    "description": "Safety incident or near-miss with people involved, cause and actions.",
    "blocks": [_b(1, "heading", text="Incident / Near-miss Report", level=1),
               _b(2, "kv", **_kv("Type (Incident / Near-miss)", "Date & time", "Location", "Reported by", "Injury?",
                                 **{"Date & time": "{{today}}"})),
               _b(3, "heading", text="Description of the event", level=3),
               _b(4, "paragraph", text=""),
               _b(5, "table", columns=["Person involved", "Role", "Injury / damage"], rows=[["", "", ""]]),
               _b(6, "image", document_id=None, caption="Site photo"),
               _b(7, "heading", text="Root cause & actions", level=3),
               _b(8, "table", columns=["Action", "Owner", "Target date", "Status"], rows=[["", "", "", ""]])],
}  # fmt: skip

EIGHT_D_REPORT = {
    "key": "8d-corrective-action",
    "name": "8D Corrective Action Report",
    "description": "Eight-disciplines problem solving for customer or internal complaints.",
    "blocks": [_b(1, "heading", text="8D Corrective Action Report", level=1),
               _b(2, "kv", **_kv("8D no.", "Customer / source", "Part", "Opened on",
                                 **{"Part": "{{item.name}}", "Opened on": "{{today}}"})),
               _b(3, "table", columns=["Discipline", "Details"],
                  rows=[["D1 Team", ""], ["D2 Problem description", ""], ["D3 Containment", ""],
                        ["D4 Root cause", ""], ["D5 Corrective actions chosen", ""], ["D6 Implementation & validation", ""],
                        ["D7 Prevent recurrence", ""], ["D8 Team recognition & closure", ""]])],
}  # fmt: skip

GOODS_RECEIPT_NOTE = {
    "key": "goods-receipt-note",
    "name": "Goods Receipt Note",
    "description": "Material received at stores against a supplier invoice.",
    "blocks": [_b(1, "heading", text="Goods Receipt Note", level=1),
               _b(2, "kv", **_kv("GRN no.", "Supplier", "Supplier invoice", "Vehicle no.", "Received on",
                                 **{"GRN no.": "{{voucher.number}}", "Supplier": "{{voucher.party}}",
                                    "Supplier invoice": "{{voucher.supplier_invoice_no}}", "Received on": "{{today}}"})),
               _b(3, "table", columns=["Item", "Ordered", "Received", "Accepted", "UOM"],
                  rows=[["{{item.name}}", "", "", "", "{{item.uom}}"]]),
               _b(4, "checklist", items=_checks("Packing intact", "Quantity verified", "Test certificate received"))],
}  # fmt: skip

DISPATCH_CHECKLIST = {
    "key": "dispatch-checklist",
    "name": "Dispatch Checklist",
    "description": "Pre-dispatch checks before goods leave the plant.",
    "blocks": [_b(1, "heading", text="Dispatch Checklist", level=1),
               _b(2, "kv", **_kv("Customer", "Invoice / DC no.", "Vehicle no.", "Transporter", "Dispatch date",
                                 **{"Customer": "{{voucher.party}}", "Invoice / DC no.": "{{voucher.number}}",
                                    "Dispatch date": "{{today}}"})),
               _b(3, "table", columns=["Item", "Qty", "Packages", "Remarks"], rows=[["{{item.name}}", "", "", ""]]),
               _b(4, "checklist", items=_checks("Final inspection report attached", "Packing as per customer standard",
                                                "Labels & part numbers correct", "Invoice and e-way bill ready",
                                                "Vehicle condition checked"))],
}  # fmt: skip

DOC_REPORT_TEMPLATES: list[dict] = [
    INCOMING_INSPECTION_REPORT,
    FIRST_ARTICLE_INSPECTION,
    NCR_CAPA_FORM,
    BATCH_SUMMARY,
    OBSERVATION_REPORT,
    CHECKLIST_REPORT,
    DAILY_PRODUCTION_REPORT,
    MAINTENANCE_LOG,
    CALIBRATION_RECORD,
    INTERNAL_AUDIT_REPORT,
    INCIDENT_REPORT,
    EIGHT_D_REPORT,
    GOODS_RECEIPT_NOTE,
    DISPATCH_CHECKLIST,
]
