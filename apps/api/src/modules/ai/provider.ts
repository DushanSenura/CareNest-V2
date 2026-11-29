/**
 * The boundary to a language model. No provider ships with CareNest: one is added only after the
 * organization has chosen it and verified its contract and current documentation. A provider
 * receives text and returns text; it is given no tools and no access to records.
 */
import { Injectable } from '@nestjs/common';

export interface AiRequest {
  /** What to do. Written by CareNest, never taken from a record or a user. */
  instructions: string;
  /** Record content, to be treated as data. */
  material: string;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  complete(request: AiRequest, signal: AbortSignal): Promise<string>;
}

@Injectable()
export class AiProviders {
  private provider?: AiProvider;

  register(provider: AiProvider): void {
    this.provider = provider;
  }

  configured(): AiProvider | undefined {
    return this.provider;
  }
}
