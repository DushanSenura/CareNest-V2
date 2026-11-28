import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomToken } from '../../common/security/crypto.js';

/** Argon2id (the library default) with OWASP's recommended cost. */
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

@Injectable()
export class PasswordService {
  /** Verified when no account exists, so response time does not reveal which emails exist. */
  private readonly decoy = hash(randomToken(), OPTIONS);

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(passwordHash: string | null | undefined, password: string): Promise<boolean> {
    if (!passwordHash) {
      await verify(await this.decoy, password);
      return false;
    }
    return verify(passwordHash, password);
  }

  /** A strong random password for new accounts, replaced at first sign-in. */
  temporary(): string {
    return randomToken(15);
  }
}
