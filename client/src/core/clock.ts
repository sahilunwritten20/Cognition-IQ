/**
 * The exam timer is DISPLAY ONLY: the server decides when time is up. This clock follows the server's time (taken from every response)
 * and moves forward by the larger of the monotonic and wall-clock elapsed time, so a laptop that slept still shows the right time
 * and a changed system clock cannot give extra time. Before submitting at "zero" the app re-checks with the server.
 */
export class ServerClock {
  private anchorServer: number;
  private anchorPerf: number;
  private anchorWall: number;
  constructor(
    private readonly perf: () => number = () => performance.now(),
    private readonly wall: () => number = () => Date.now(),
  ) {
    this.anchorServer = wall();
    this.anchorPerf = perf();
    this.anchorWall = wall();
  }

  /** Align to the server's clock (ISO string from a response). */
  sync(serverNowIso: string): void {
    const t = Date.parse(serverNowIso);
    if (Number.isNaN(t)) return;
    this.anchorServer = t;
    this.anchorPerf = this.perf();
    this.anchorWall = this.wall();
  }

  now(): number {
    const elapsed = Math.max(this.perf() - this.anchorPerf, this.wall() - this.anchorWall, 0);
    return this.anchorServer + elapsed;
  }

  remainingMs(endsAtIso: string): number {
    return Date.parse(endsAtIso) - this.now();
  }
}
