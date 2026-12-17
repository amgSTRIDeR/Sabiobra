/**
 * The last result of each tab in this panel session. A tab forgets it when it navigates or closes,
 * and a run that finishes after that keeps its result to itself: it belongs to the page before.
 */
export class TabResults<T> {
  readonly #results = new Map<number, T>();
  readonly #visits = new Map<number, number>();

  /** The current visit of a tab: take it when a run starts, give it back with the result. */
  visit(tabId: number): number {
    return this.#visits.get(tabId) ?? 0;
  }

  set(tabId: number, visit: number, value: T): void {
    if (visit === this.visit(tabId)) this.#results.set(tabId, value);
  }

  get(tabId: number): T | undefined {
    return this.#results.get(tabId);
  }

  forget(tabId: number): void {
    this.#results.delete(tabId);
    this.#visits.set(tabId, this.visit(tabId) + 1);
  }
}
