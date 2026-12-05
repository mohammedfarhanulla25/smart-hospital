/**
 * FIFO queue implemented from scratch with a head pointer (no library).
 * enqueue O(1) amortized · dequeue O(1) · peek O(1) · remove O(n)
 */
export interface QueueItem {
  id: string;
}

export class Queue<T extends QueueItem> {
  private items: T[] = [];
  private head = 0;

  get size(): number {
    return this.items.length - this.head;
  }

  get isEmpty(): boolean {
    return this.size === 0;
  }

  /** O(1) — front of the line, no mutation. */
  peek(): T | undefined {
    return this.isEmpty ? undefined : this.items[this.head];
  }

  /** O(1) amortized — join at the tail. */
  enqueue(item: T): void {
    this.items.push(item);
  }

  /** O(1) — leave from the head; compacts occasionally to reclaim memory. */
  dequeue(): T | undefined {
    if (this.isEmpty) return undefined;
    const item = this.items[this.head];
    this.head += 1;
    if (this.head >= 32 && this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return item;
  }

  /** O(n) — remove an arbitrary item (e.g. a patient who leaves before triage). */
  remove(id: string): boolean {
    const idx = this.items.findIndex((x, k) => k >= this.head && x.id === id);
    if (idx < 0) return false;
    this.items.splice(idx, 1);
    return true;
  }

  /** Position relative to the head (0 = next), or -1. */
  indexOf(id: string): number {
    for (let k = this.head; k < this.items.length; k++) if (this.items[k].id === id) return k - this.head;
    return -1;
  }

  toArray(): T[] {
    return this.items.slice(this.head);
  }

  fromArray(items: T[]): void {
    this.items = items.slice();
    this.head = 0;
  }

  clear(): void {
    this.items = [];
    this.head = 0;
  }
}
