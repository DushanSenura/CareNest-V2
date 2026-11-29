import { Injectable } from '@nestjs/common';

/** Request totals since the process started. */
@Injectable()
export class RequestCounters {
  readonly requests = new Map<string, number>();
  seconds = 0;

  record(status: number, milliseconds: number): void {
    const bucket = `${Math.floor(status / 100)}xx`;
    this.requests.set(bucket, (this.requests.get(bucket) ?? 0) + 1);
    this.seconds += milliseconds / 1000;
  }
}
