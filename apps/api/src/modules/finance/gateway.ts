/**
 * The boundary to a payment gateway. No provider ships with CareNest: one is added only after the
 * organization's merchant account and the provider's current documentation have been verified.
 * Card details are entered on the provider's own page and never reach CareNest.
 */
import { Injectable } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';

export interface CheckoutRequest {
  /** Our own identifier, to be echoed by the provider. */
  reference: string;
  amount: string;
  currency: string;
  invoiceNumber: string;
}

export interface Checkout {
  providerReference: string;
  /** The provider's hosted payment page. */
  url: string;
}

export interface GatewayNotification {
  eventId: string;
  providerReference: string;
  outcome: 'SUCCEEDED' | 'FAILED';
  amount: string;
  currency: string;
  reason?: string;
}

export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<Checkout>;
  /** The notification when its signature proves it came from the provider, otherwise null. */
  verify(rawBody: Buffer, headers: IncomingHttpHeaders): GatewayNotification | null;
}

@Injectable()
export class PaymentProviders {
  private readonly providers = new Map<string, PaymentProvider>();

  register(provider: PaymentProvider): void {
    this.providers.set(provider.name, provider);
  }

  find(name: string): PaymentProvider | undefined {
    return this.providers.get(name);
  }

  configured(): PaymentProvider | undefined {
    return this.providers.values().next().value;
  }
}
