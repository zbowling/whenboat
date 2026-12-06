declare namespace Cloudflare {
  interface Env {
    DATA: R2Bucket;
    ENVIRONMENT: string;
    REGIONS: string;
    TELEMETRY_GEO_PRECISION: string;
  }
  interface GlobalProps {
    mainModule: typeof import("../../src/api/index.ts");
  }
}
