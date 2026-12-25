declare namespace Cloudflare {
  interface Env {
    DATA: R2Bucket;
    SHARING: D1Database;
    API_LIMIT: RateLimit;
    ENVIRONMENT: string;
    REGIONS: string;
    TELEMETRY_GEO_PRECISION: string;
  }
  interface GlobalProps {
    mainModule: typeof import("../../src/api/index.ts");
  }
}

declare module "*.sql?raw" {
  const text: string;
  export default text;
}
