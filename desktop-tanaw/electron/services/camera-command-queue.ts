/** Camera lanes share a barrier for commands that change the entire service scope. */
export class CameraCommandQueue {
  private readonly lanes = new Map<string, Promise<unknown>>();
  private readonly revisions = new Map<string, number>();
  private barrier: Promise<unknown> | null = null;
  private barrierRevision = 0;

  run<T>(cameraId: string, operation: () => Promise<T>): Promise<T> {
    const pending = this.lanes.get(cameraId) ?? this.barrier;
    this.revisions.set(cameraId, (this.revisions.get(cameraId) ?? 0) + 1);
    const result = Promise.allSettled(pending ? [pending] : []).then(operation);
    this.lanes.set(cameraId, result);
    const release = () => {
      if (this.lanes.get(cameraId) === result) this.lanes.delete(cameraId);
    };
    void result.then(release, release);
    return result;
  }

  runForAll<T>(operation: () => Promise<T>): Promise<T> {
    const pending = this.barrier ? [this.barrier, ...this.lanes.values()] : [...this.lanes.values()];
    this.barrierRevision += 1;
    const result = Promise.allSettled(pending).then(operation);
    this.barrier = result;
    // Subsequent commands wait on the barrier, which already waits for these lanes.
    this.lanes.clear();
    const release = () => {
      if (this.barrier === result) this.barrier = null;
    };
    void result.then(release, release);
    return result;
  }

  cameraIds() {
    return this.revisions.keys();
  }

  /** Check that observations made outside the queue are still safe to act on. */
  observeIdleCamera(cameraId: string) {
    if (this.barrier || this.lanes.has(cameraId)) return null;
    const barrierRevision = this.barrierRevision;
    const revision = this.revisions.get(cameraId);
    return () => barrierRevision === this.barrierRevision && revision === this.revisions.get(cameraId);
  }
}
