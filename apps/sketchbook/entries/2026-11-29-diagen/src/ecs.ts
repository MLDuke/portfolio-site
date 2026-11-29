// A minimal entity-component store. An entity is a number; a component is a
// typed token made by defineComponent (or defineTag for presence-only flags);
// the world holds one Map<Entity, value> per component.
//
// Values are stored by reference. Systems may mutate them in place (the force
// layout moves Position that way) or replace them with add().
//
// query() returns a fresh array in ascending entity order, so it's safe to
// spawn, despawn or change components while looping over the result, and the
// order is the same on every run.

export type Entity = number;

declare const valueType: unique symbol;

/** A component token. T is phantom: it types add/get, nothing is stored on it. */
export interface Component<T> {
  readonly name: string;
  readonly [valueType]?: T;
}

/** A component with no data: an entity either has it or doesn't. */
export type Tag = Component<true>;

export function defineComponent<T>(name: string): Component<T> {
  return { name };
}

export function defineTag(name: string): Tag {
  return { name };
}

type AnyComponent = Component<unknown>;

export class World {
  #next: Entity = 1;
  #alive = new Set<Entity>();
  #stores = new Map<AnyComponent, Map<Entity, unknown>>();

  spawn(): Entity {
    const e = this.#next++;
    this.#alive.add(e);
    return e;
  }

  /** Removes the entity and every component it has. A no-op if it's gone. */
  despawn(e: Entity): void {
    if (!this.#alive.delete(e)) return;
    for (const store of this.#stores.values()) store.delete(e);
  }

  isAlive(e: Entity): boolean {
    return this.#alive.has(e);
  }

  /** How many entities are alive. */
  get size(): number {
    return this.#alive.size;
  }

  add(e: Entity, c: Tag): void;
  add<T>(e: Entity, c: Component<T>, value: T): void;
  add<T>(e: Entity, c: Component<T>, value?: T): void {
    if (!this.#alive.has(e)) {
      throw new Error(`add ${c.name}: entity ${e} is not alive`);
    }
    this.#store(c).set(e, value === undefined ? true : value);
  }

  get<T>(e: Entity, c: Component<T>): T | undefined {
    return this.#stores.get(c)?.get(e) as T | undefined;
  }

  has(e: Entity, c: AnyComponent): boolean {
    return this.#stores.get(c)?.has(e) ?? false;
  }

  remove(e: Entity, c: AnyComponent): void {
    this.#stores.get(c)?.delete(e);
  }

  /**
   * Entities that have every component in `cs`, in ascending order. With no
   * components, every live entity.
   */
  query(...cs: AnyComponent[]): Entity[] {
    if (cs.length === 0) return [...this.#alive].sort(ascending);

    const stores: Map<Entity, unknown>[] = [];
    for (const c of cs) {
      const store = this.#stores.get(c);
      if (!store || store.size === 0) return [];
      stores.push(store);
    }
    // Walk the smallest store and check the rest.
    stores.sort((a, b) => a.size - b.size);
    const [smallest, ...rest] = stores;
    const out: Entity[] = [];
    for (const e of smallest.keys()) {
      if (rest.every((s) => s.has(e))) out.push(e);
    }
    return out.sort(ascending);
  }

  #store(c: AnyComponent): Map<Entity, unknown> {
    let store = this.#stores.get(c);
    if (!store) {
      store = new Map();
      this.#stores.set(c, store);
    }
    return store;
  }
}

function ascending(a: number, b: number): number {
  return a - b;
}
