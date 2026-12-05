import { describe, expect, it } from "vitest";
import { Queue } from "../queue";

const mk = (id: string) => ({ id });

describe("Queue (FIFO)", () => {
  it("is first-in first-out", () => {
    const q = new Queue<{ id: string }>();
    ["a", "b", "c"].forEach((x) => q.enqueue(mk(x)));
    expect(q.size).toBe(3);
    expect(q.peek()?.id).toBe("a");
    expect(q.dequeue()?.id).toBe("a");
    expect(q.dequeue()?.id).toBe("b");
    expect(q.dequeue()?.id).toBe("c");
    expect(q.dequeue()).toBeUndefined();
    expect(q.isEmpty).toBe(true);
  });

  it("peek does not mutate", () => {
    const q = new Queue<{ id: string }>();
    q.enqueue(mk("a"));
    q.peek();
    q.peek();
    expect(q.size).toBe(1);
    expect(q.dequeue()?.id).toBe("a");
  });

  it("remove deletes an item from the middle and keeps order", () => {
    const q = new Queue<{ id: string }>();
    ["a", "b", "c", "d"].forEach((x) => q.enqueue(mk(x)));
    expect(q.remove("b")).toBe(true);
    expect(q.remove("zz")).toBe(false);
    expect(q.toArray().map((x) => x.id)).toEqual(["a", "c", "d"]);
    expect(q.indexOf("d")).toBe(2);
    expect(q.indexOf("a")).toBe(0);
  });

  it("survives compaction after many dequeues", () => {
    const q = new Queue<{ id: string }>();
    for (let i = 0; i < 500; i++) q.enqueue(mk(`p${i}`));
    for (let i = 0; i < 480; i++) expect(q.dequeue()?.id).toBe(`p${i}`);
    for (let i = 500; i < 540; i++) q.enqueue(mk(`p${i}`));
    for (let i = 480; i < 540; i++) expect(q.dequeue()?.id).toBe(`p${i}`);
    expect(q.isEmpty).toBe(true);
  });

  it("fromArray / toArray round-trip", () => {
    const q = new Queue<{ id: string }>();
    q.fromArray([mk("x"), mk("y")]);
    expect(q.peek()?.id).toBe("x");
    q.clear();
    expect(q.isEmpty).toBe(true);
  });
});
