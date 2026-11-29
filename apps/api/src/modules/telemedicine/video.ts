/**
 * The boundary to a video service. None ships with CareNest, so consultations are scheduled and
 * documented here and held by telephone or in person. A provider must satisfy the privacy,
 * consent and data-processing requirements of the installation, and must not record by itself.
 */
import { Injectable } from '@nestjs/common';

export interface VideoProvider {
  readonly name: string;
  /** A one-time joining address for one participant. */
  join(consultationId: string, participant: string): Promise<{ url: string }>;
}

@Injectable()
export class VideoProviders {
  private provider?: VideoProvider;

  register(provider: VideoProvider): void {
    this.provider = provider;
  }

  configured(): VideoProvider | undefined {
    return this.provider;
  }
}
