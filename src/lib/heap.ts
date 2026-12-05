/**
 * Binary min-heap implemented from scratch (no library).
 *
 *  - Stored as a level-order array: children of index i are 2i+1 and 2i+2, parent is (i-1)/2.
 *  - A position map (id → index) gives O(1) lookup, which makes decrease-key / remove O(log n).
 *  - Optional tracer records every compare/swap so the UI can replay bubble-up and heapify-down.
 *
 * Complexity: insert O(log n) · extractMin O(log n) · peek O(1) · updateKey O(log n) · remove O(log n) · build O(n)
 */
export interface HeapItem {
  id: string;
}

export type Comparator<T> = (a: T, b: T) => number;
export type StepKind = "start" | "compare" | "swap" | "stop" | "done";
export type CodeBlock = "bubbleUp" | "siftDown" | "root";

export interface HeapStep {
  kind: StepKind;
  code: CodeBlock;
  line: number;
  i: number;
  j: number;
  /** Heap array (level order) AFTER this step, as item ids. */
  order: string[];
  message: string;
}

export const HEAP_CODE: Record<CodeBlock, string[]> = {
  bubbleUp: [
    "bubbleUp(i):",
    "  while i > 0:",
    "    parent = (i − 1) / 2",
    "    if heap[i] ≥ heap[parent] → break",
    "    swap(i, parent)",
    "    i = parent",
  ],
  siftDown: [
    "siftDown(i):",
    "  l = 2i+1,  r = 2i+2,  smallest = i",
    "  if l < n and heap[l] < heap[smallest]: smallest = l",
    "  if r < n and heap[r] < heap[smallest]: smallest = r",
    "  if smallest == i → break",
    "  swap(i, smallest)",
    "  i = smallest",
  ],
  root: ["// index 0 = root = most urgent patient", "// left = 2i+1 · right = 2i+2 · parent = (i−1)/2"],
};

export class MinHeap<T extends HeapItem> {
  private items: T[] = [];
  private pos = new Map<string, number>();

  /** When set, every compare/swap is recorded here (used by the visualizer). */
  trace: HeapStep[] | null = null;
  /** Human label used in trace messages. */
  label: (item: T) => string = (item) => item.id;

  constructor(private readonly compare: Comparator<T>) {}

  get size(): number {
    return this.items.length;
  }

  get isEmpty(): boolean {
    return this.items.length === 0;
  }

  /** O(1) — the root is always the most urgent item. */
  peek(): T | undefined {
    return this.items[0];
  }

  /** Level-order snapshot of the internal array. */
  toArray(): T[] {
    return this.items.slice();
  }

  /** O(n log n) display helper; does not mutate the heap. */
  sorted(): T[] {
    return this.items.slice().sort(this.compare);
  }

  /** O(1) thanks to the position map. */
  indexOf(id: string): number {
    const i = this.pos.get(id);
    return i === undefined ? -1 : i;
  }

  has(id: string): boolean {
    return this.pos.has(id);
  }

  /** O(log n) — append at the next leaf, then bubble up. */
  insert(item: T): void {
    if (this.pos.has(item.id)) throw new Error(`MinHeap.insert: duplicate id "${item.id}"`);
    const n = this.items.push(item) - 1;
    this.pos.set(item.id, n);
    this.record("start", "root", 0, n, -1, `Place ${this.label(item)} in the first free leaf (index ${n}), then bubble up.`);
    this.bubbleUp(n);
    const final = this.pos.get(item.id) as number;
    this.record(
      "done",
      "root",
      0,
      final,
      -1,
      final === 0
        ? `${this.label(item)} reached the root — it is now the most urgent patient.`
        : `${this.label(item)} settled at index ${final}. Heap property holds everywhere.`,
    );
  }

  /** O(log n) — take the root, move the last leaf to the root, sift down. */
  extractMin(): T | undefined {
    if (this.items.length === 0) return undefined;
    const min = this.items[0];
    const last = this.items.pop() as T;
    this.pos.delete(min.id);
    this.record("start", "root", 0, 0, -1, `Extract root ${this.label(min)} (highest priority). Move the last leaf into the root, then sift down.`);
    if (this.items.length > 0) {
      this.items[0] = last;
      this.pos.set(last.id, 0);
      this.siftDown(0);
    }
    this.record("done", "root", 0, -1, -1, `${this.label(min)} extracted from the heap.`);
    return min;
  }

  /** O(log n) — swap with the last leaf, pop, then restore. */
  remove(id: string): boolean {
    const i = this.pos.get(id);
    if (i === undefined) return false;
    const victim = this.items[i];
    const last = this.items.pop() as T;
    this.pos.delete(id);
    this.record("start", "root", 0, i, -1, `Remove ${this.label(victim)} at index ${i}. Move the last leaf into its slot, then restore.`);
    if (i < this.items.length) {
      this.items[i] = last;
      this.pos.set(last.id, i);
      this.restore(i);
    }
    this.record("done", "root", 0, -1, -1, `${this.label(victim)} removed from the heap.`);
    return true;
  }

  /** O(log n) — decrease-key / increase-key: replace the item (same id) and restore the heap property. */
  updateKey(item: T): boolean {
    const i = this.pos.get(item.id);
    if (i === undefined) return false;
    this.items[i] = item;
    this.record("start", "root", 0, i, -1, `Change the priority of ${this.label(item)} at index ${i}, then restore the heap property.`);
    this.restore(i);
    const final = this.pos.get(item.id) as number;
    this.record("done", "root", 0, final, -1, `${this.label(item)} now rests at index ${final}.`);
    return true;
  }

  /** O(n) Floyd build-heap from arbitrary order (used after rehydration). */
  build(items: T[]): void {
    this.items = [];
    this.pos.clear();
    for (const item of items) {
      if (this.pos.has(item.id)) continue;
      this.pos.set(item.id, this.items.length);
      this.items.push(item);
    }
    for (let i = Math.floor(this.items.length / 2) - 1; i >= 0; i--) this.siftDown(i);
  }

  clear(): void {
    this.items = [];
    this.pos.clear();
  }

  private restore(i: number): void {
    if (this.bubbleUp(i) === i) this.siftDown(i);
  }

  private bubbleUp(start: number): number {
    let i = start;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const child = this.items[i];
      const p = this.items[parent];
      if (this.compare(child, p) >= 0) {
        this.record("stop", "bubbleUp", 3, i, parent, `${this.label(child)} is not more urgent than its parent ${this.label(p)} → heap property holds, stop.`);
        break;
      }
      this.record("compare", "bubbleUp", 3, i, parent, `Compare ${this.label(child)} with parent ${this.label(p)}: child is more urgent → swap.`);
      this.swap(i, parent);
      this.record("swap", "bubbleUp", 4, parent, i, `${this.label(this.items[parent])} bubbled up to index ${parent}.`);
      i = parent;
    }
    return i;
  }

  private siftDown(start: number): number {
    const n = this.items.length;
    let i = start;
    for (;;) {
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      let smallest = i;
      if (l < n && this.compare(this.items[l], this.items[smallest]) < 0) smallest = l;
      if (r < n && this.compare(this.items[r], this.items[smallest]) < 0) smallest = r;
      if (smallest === i) {
        if (l < n) this.record("stop", "siftDown", 4, i, l, `${this.label(this.items[i])} is at least as urgent as its children → stop.`);
        break;
      }
      this.record("compare", "siftDown", 2, i, smallest, `Child ${this.label(this.items[smallest])} is more urgent than ${this.label(this.items[i])} → swap down.`);
      this.swap(i, smallest);
      this.record("swap", "siftDown", 5, smallest, i, `${this.label(this.items[smallest])} sifted down to index ${smallest}.`);
      i = smallest;
    }
    return i;
  }

  private swap(i: number, j: number): void {
    const a = this.items[i];
    this.items[i] = this.items[j];
    this.items[j] = a;
    this.pos.set(this.items[i].id, i);
    this.pos.set(this.items[j].id, j);
  }

  private record(kind: StepKind, code: CodeBlock, line: number, i: number, j: number, message: string): void {
    if (!this.trace || this.trace.length >= 200) return;
    this.trace.push({ kind, code, line, i, j, order: this.items.map((x) => x.id), message });
  }
}
