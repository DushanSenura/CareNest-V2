export declare function testEnvironment(kind?: 'test' | 'e2e'): {
  DATABASE_URL: string;
  REDIS_URL: string;
  QUEUE_PREFIX: string;
};
