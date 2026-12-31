// The problems an import finds: errors, which reject it, and warnings, which
// are published with the version (docs/data-pipeline.md "Static import", step 3).

export interface Issue {
  code: string;
  file: string;
  /** 1-based data row (header excluded), when the issue is about one row. */
  row?: number;
  message: string;
  /** The source the issue is about, when the import knows (lib/pipeline/static-import.ts falls back per source). */
  source?: string;
}

const CAP = 100;

/** Collects validation errors; caps stored detail so a broken feed can't blow up memory or logs. */
export class Issues {
  readonly errors: Issue[] = [];
  readonly warnings: string[] = [];
  errorCount = 0;
  readonly prefix: string;
  /** Stamped on every error collected here. */
  readonly source: string | undefined;

  constructor(prefix = "", source?: string) {
    this.prefix = prefix;
    this.source = source;
  }

  error(code: string, file: string, message: string, row?: number, source = this.source): void {
    this.errorCount++;
    if (this.errors.length < CAP)
      this.errors.push({
        code,
        file,
        message: this.prefix + message,
        ...(row === undefined ? {} : { row }),
        ...(source === undefined ? {} : { source }),
      });
  }

  warn(message: string): void {
    if (this.warnings.length < CAP) this.warnings.push(this.prefix + message);
  }
}

/** Thrown when an import must be rejected as a whole. Nothing is published. */
export class ImportError extends Error {
  readonly issues: Issue[];
  readonly total: number;

  constructor(issues: Issue[], total = issues.length) {
    const head = issues.slice(0, 5).map((i) => `${i.file}${i.row ? `:${i.row}` : ""} ${i.code}: ${i.message}`);
    super(
      `GTFS import rejected (${total} error${total === 1 ? "" : "s"}): ${head.join("; ")}${total > 5 ? "; …" : ""}`,
    );
    this.name = "ImportError";
    this.issues = issues;
    this.total = total;
  }
}
