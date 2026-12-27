import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import { ENV, type Env } from '../../config/env.js';
import { scanWithClamd } from './scanner.js';

/** Private object storage. Objects are only ever read through the API. */
@Injectable()
export class StorageService implements OnModuleDestroy {
  readonly client: S3Client;
  readonly bucket: string;

  private readonly scanner: { host: string; port: number } | null;

  constructor(@Inject(ENV) env: Env) {
    this.scanner = env.CLAMAV_HOST ? { host: env.CLAMAV_HOST, port: env.CLAMAV_PORT } : null;
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
      maxAttempts: 2,
    });
  }

  async ping(signal?: AbortSignal): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), { abortSignal: signal });
  }

  /**
   * Called on every upload before it is stored. Without a configured scanner nothing is checked;
   * with one, a file that cannot be scanned is refused.
   */
  async assertClean(body: Buffer): Promise<void> {
    if (!this.scanner) return;
    const result = await scanWithClamd(this.scanner.host, this.scanner.port, body).catch(() => {
      throw new ServiceUnavailableException({
        code: 'SCAN_UNAVAILABLE',
        message: 'The file could not be checked for malware. Try again shortly.',
      });
    });
    if (!result.clean) {
      const message = 'The file was refused by the malware scanner.';
      throw new BadRequestException({
        code: 'FILE_REFUSED',
        message,
        details: [{ path: 'file', message }],
      });
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async get(key: string): Promise<Readable> {
    const { Body } = await this.client
      .send(new GetObjectCommand({ Bucket: this.bucket, Key: key }))
      .catch((error: unknown) => {
        // Removed since its record was read: it is gone, which is not a server fault.
        if (error instanceof Error && error.name === 'NoSuchKey') {
          throw new NotFoundException('The file is no longer available.');
        }
        throw error;
      });
    if (!Body) throw new Error('Empty object');
    return Body as Readable;
  }

  /** Only for an upload that never got a database record. */
  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
