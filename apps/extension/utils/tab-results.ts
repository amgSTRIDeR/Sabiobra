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

  /** Changes the result a tab keeps, such as the user's edits of its CV; a tab without one stays without. */
  update(tabId: number, change: (value: T) => T): void {
    const value = this.#results.get(tabId);
    if (value !== undefined) this.#results.set(tabId, change(value));
  }

  forget(tabId: number): void {
    this.#results.delete(tabId);
    this.#visits.set(tabId, this.visit(tabId) + 1);
  }

  /** Forgets every tab, as a switch of profile does (ADR 0011): a run still under way keeps its result to itself. */
  forgetAll(): void {
    for (const tabId of new Set([...this.#results.keys(), ...this.#visits.keys()])) this.forget(tabId);
  }
}
