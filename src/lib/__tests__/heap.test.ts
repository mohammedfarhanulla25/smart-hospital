import { describe, expect, it } from "vitest";
import { MinHeap, type HeapStep } from "../heap";

interface Item {
  id: string;
  key: number;
  at: number;
}

const cmp = (a: Item, b: Item) => a.key - b.key || a.at - b.at;
const mk = (id: string, key: number, at = 0): Item => ({ id, key, at });

function assertValid(heap: MinHeap<Item>) {
  const items = heap.toArray();
  for (let i = 0; i < items.length; i++) {
    for (const c of [2 * i + 1, 2 * i + 2]) {
      if (c < items.length) expect(cmp(items[i], items[c])).toBeLessThanOrEqual(0);
    }
  }
}

describe("MinHeap (binary min-heap)", () => {
  it("extracts in priority order regardless of insertion order", () => {
    const h = new MinHeap<Item>(cmp);
    [5, 1, 4, 3, 2].forEach((k) => h.insert(mk(`p${k}`, k)));
    const out: number[] = [];
    while (!h.isEmpty) out.push((h.extractMin() as Item).key);
    expect(out).toEqual([1, 2, 3, 4, 5]);
  });

  it("breaks ties FIFO (secondary key) — same level keeps arrival order", () => {
    const h = new MinHeap<Item>(cmp);
    h.insert(mk("late", 3, 30));
    h.insert(mk("early", 3, 10));
    h.insert(mk("mid", 3, 20));
    h.insert(mk("urgent", 1, 40));
    expect(h.peek()?.id).toBe("urgent");
    expect((h.extractMin() as Item).id).toBe("urgent");
    expect((h.extractMin() as Item).id).toBe("early");
    expect((h.extractMin() as Item).id).toBe("mid");
    expect((h.extractMin() as Item).id).toBe("late");
    expect(h.extractMin()).toBeUndefined();
  });

  it("peek returns the minimum without mutating", () => {
    const h = new MinHeap<Item>(cmp);
    h.insert(mk("b", 2));
    h.insert(mk("a", 1));
    expect(h.peek()?.id).toBe("a");
    expect(h.peek()?.id).toBe("a");
    expect(h.size).toBe(2);
  });

  it("updateKey implements decrease-key and increase-key in O(log n)", () => {
    const h = new MinHeap<Item>(cmp);
    const items = [mk("a", 5), mk("b", 4), mk("c", 3), mk("d", 2), mk("e", 1)];
    items.forEach((i) => h.insert(i));
    expect(h.peek()?.id).toBe("e");
    h.updateKey({ ...items[0], key: 0 }); // a: 5 → 0, must bubble to the root
    assertValid(h);
    expect(h.peek()?.id).toBe("a");
    expect(h.indexOf("a")).toBe(0);
    h.updateKey({ ...items[4], key: 9 }); // e: 1 → 9, must sift down
    assertValid(h);
    expect(h.indexOf("e")).toBeGreaterThan(0); // e sifted down below a and d
    const ids: string[] = [];
    while (!h.isEmpty) ids.push((h.extractMin() as Item).id);
    expect(ids).toEqual(["a", "d", "c", "b", "e"]);
  });

  it("remove deletes an arbitrary item and restores the heap", () => {
    const h = new MinHeap<Item>(cmp);
    const items = [mk("a", 5), mk("b", 2), mk("c", 8), mk("d", 1), mk("e", 6), mk("f", 3)];
    items.forEach((i) => h.insert(i));
    expect(h.remove("c")).toBe(true);
    assertValid(h);
    expect(h.has("c")).toBe(false);
    expect(h.remove("nope")).toBe(false);
    const ids: string[] = [];
    while (!h.isEmpty) ids.push((h.extractMin() as Item).id);
    expect(ids).toEqual(["d", "b", "f", "a", "e"]);
  });

  it("build() produces a valid heap identical to repeated insertion", () => {
    const src = [7, 2, 9, 1, 5, 3, 8, 0, 4, 6].map((k, i) => mk(`n${i}`, k, i));
    const a = new MinHeap<Item>(cmp);
    src.forEach((i) => a.insert(i));
    const b = new MinHeap<Item>(cmp);
    b.build(src);
    assertValid(b);
    expect(b.peek()?.id).toBe(a.peek()?.id);
    const oa: string[] = [];
    const ob: string[] = [];
    while (!a.isEmpty) {
      oa.push((a.extractMin() as Item).id);
      ob.push((b.extractMin() as Item).id);
    }
    expect(ob).toEqual(oa);
  });

  it("rejects duplicate ids", () => {
    const h = new MinHeap<Item>(cmp);
    h.insert(mk("x", 1));
    expect(() => h.insert(mk("x", 2))).toThrow(/duplicate/);
  });

  it("records compare/swap steps for insert and extract", () => {
    const h = new MinHeap<Item>(cmp);
    h.label = (i) => i.id;
    const steps: HeapStep[] = [];
    h.insert(mk("e", 1));
    h.insert(mk("d", 2));
    h.trace = steps;
    h.insert(mk("z", 0)); // bubbles to the root
    h.trace = null;
    expect(steps[0].kind).toBe("start");
    expect(steps.some((s) => s.kind === "compare")).toBe(true);
    expect(steps.some((s) => s.kind === "swap")).toBe(true);
    expect(steps[steps.length - 1].kind).toBe("done");
    expect(steps[steps.length - 1].order[0]).toBe("z");
    const extract: HeapStep[] = [];
    h.trace = extract;
    h.extractMin();
    h.trace = null;
    expect(extract.some((s) => s.code === "siftDown")).toBe(true);
    expect(extract[extract.length - 1].order).not.toContain("z");
  });

  it("matches a sorted-list oracle over 2000 random operations", () => {
    const h = new MinHeap<Item>(cmp);
    let oracle: Item[] = [];
    let seq = 0;
    for (let op = 0; op < 2000; op++) {
      const r = Math.random();
      if (r < 0.5) {
        const item = mk(`i${seq}`, 1 + Math.floor(Math.random() * 5), seq++);
        h.insert(item);
        oracle = [...oracle, item].sort(cmp);
      } else if (r < 0.6 && oracle.length) {
        const victim = oracle[Math.floor(Math.random() * oracle.length)];
        h.remove(victim.id);
        oracle = oracle.filter((x) => x.id !== victim.id);
      } else if (r < 0.75 && oracle.length) {
        const target = oracle[Math.floor(Math.random() * oracle.length)];
        const updated = { ...target, key: 1 + Math.floor(Math.random() * 5) };
        h.updateKey(updated);
        oracle = oracle.filter((x) => x.id !== target.id).concat(updated).sort(cmp);
      } else if (oracle.length) {
        const min = h.extractMin();
        expect(min?.id).toBe(oracle[0].id);
        oracle = oracle.slice(1);
      }
      if (op % 97 === 0) assertValid(h);
      expect(h.size).toBe(oracle.length);
    }
  });
});
