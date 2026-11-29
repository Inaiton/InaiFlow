import { describe, expect, it } from "vitest";
import type { WorkflowGraph } from "./graph";
import { stepLayout } from "./step-numbers";

const n = (id: string, x = 0) => ({ id, shape: "RECTANGLE" as const, label: id, position: { x: String(x), y: "0" }, config: {} });
const e = (source: string, target: string, branch: "PASS" | "REWORK" = "PASS") => ({ id: `${source}-${target}`, source, target, branch, label: null });

describe("stepLayout", () => {
  it("numbers levels and parallel lanes like the reference sketch", () => {
    // start → a → (b → c) ‖ (d → e) → f → end, with a rework loop that must not change levels
    const g: WorkflowGraph = {
      nodes: [n("start"), n("a"), n("b", 0), n("d", 300), n("c", 0), n("e", 300), n("f"), n("end")],
      edges: [e("start", "a"), e("a", "b"), e("a", "d"), e("b", "c"), e("d", "e"), e("c", "f"), e("e", "f"), e("f", "end"), e("f", "a", "REWORK")],
    };
    const { numbers, rows } = stepLayout(g);
    expect(Object.fromEntries(numbers)).toEqual({ start: "1", a: "2", b: "3.1", d: "3.2", c: "4.1", e: "4.2", f: "5", end: "6" });
    expect(rows).toEqual([["start"], ["a"], ["b", "d"], ["c", "e"], ["f"], ["end"]]);
  });

  it("puts a merge below the longer branch", () => {
    const g: WorkflowGraph = { nodes: [n("s"), n("x", 0), n("y", 200), n("z"), n("m")], edges: [e("s", "x"), e("s", "y"), e("y", "z"), e("x", "m"), e("z", "m")] };
    expect(stepLayout(g).numbers.get("m")).toBe("4");
    expect(stepLayout(g).numbers.get("x")).toBe("2.1");
  });
});
