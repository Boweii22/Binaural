import type { Api, WorkerEvent, WorkerReply } from '../ml/types';

/** Typed request/response wrapper around one analysis worker. */
export class MlClient {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private readonly listeners = new Set<(e: WorkerEvent) => void>();

  constructor() {
    this.worker = new Worker(new URL('./ml.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerReply | WorkerEvent>) => {
      const m = e.data;
      if ('event' in m) {
        this.listeners.forEach((l) => l(m));
        return;
      }
      const w = this.waiting.get(m.id);
      this.waiting.delete(m.id);
      if (m.ok) w?.resolve(m.result as never);
      else w?.reject(new Error(m.error));
    };
    this.worker.onerror = (e) => {
      this.waiting.forEach((w) => w.reject(new Error(e.message || 'The analysis worker failed to start')));
      this.waiting.clear();
    };
  }

  /** Call a worker handler. */
  call<K extends keyof Api>(name: K, payload: Api[K][0], transfer: Transferable[] = []): Promise<Api[K][1]> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, name, payload }, transfer);
    });
  }

  /** Subscribe to pushed events. Returns the unsubscribe function. */
  on(listener: (e: WorkerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.worker.terminate();
    this.waiting.forEach((w) => w.reject(new Error('Cancelled')));
    this.waiting.clear();
  }
}
