import type {
  ConsolaReporter,
  ConsolaReporterEntry,
  ConsolaReporterInput,
  ConsolaReporterOptions,
  ConsolaReporterTag,
} from "./types";

/**
 * Symbol used to pass an existing reporter table between instances created by
 * `create`, `withDefaults` and `withTag`.
 */
export const REPORTER_REGISTRY = Symbol("consola.reporterRegistry");

export interface ReporterRegistryEntry {
  reporter: ConsolaReporter;
  tags: readonly string[];
  version: number;
}

export interface ReporterRegistrySnapshot {
  version: number;
  entries: readonly ReporterRegistryEntry[];
}

/**
 * The shared reporter table.
 *
 * Entries are append-only for a single dispatch: callers take a snapshot and
 * iterate that snapshot, so adding or removing a reporter while a message is
 * being delivered only affects the next message.
 */
export class ReporterRegistry {
  /**
   * Backwards-compatible list of reporters. This array is shared by every
   * instance derived from the same table.
   */
  readonly reporters: ConsolaReporter[] = [];

  private _entries: ReporterRegistryEntry[] = [];

  version = 0;

  constructor(reporters: ConsolaReporterInput[] = []) {
    this.replace(reporters, false);
  }

  get entries(): readonly ReporterRegistryEntry[] {
    return this._entries;
  }

  snapshot(): ReporterRegistrySnapshot {
    return {
      version: this.version,
      entries: [...this._entries],
    };
  }

  add(
    input: ConsolaReporterInput,
    options?: ConsolaReporterOptions | ConsolaReporterTag,
  ): ReporterRegistryEntry {
    const entry = _normalizeEntry(input, options);
    this.version++;
    entry.version = this.version;
    this._entries.push(entry);
    this.reporters.push(entry.reporter);
    return entry;
  }

  remove(
    reporter: ConsolaReporter,
    options?: ConsolaReporterOptions | ConsolaReporterTag,
  ): ReporterRegistryEntry[] {
    const tags =
      options === undefined ? undefined : normalizeReporterTag(options);
    const removed: ReporterRegistryEntry[] = [];

    for (let index = this._entries.length - 1; index >= 0; index--) {
      const entry = this._entries[index];
      if (entry.reporter !== reporter) {
        continue;
      }
      if (tags === undefined || _sameTags(entry.tags, tags)) {
        removed.unshift(entry);
        this._entries.splice(index, 1);
        this._syncReporters();
      }
    }

    if (removed.length > 0) {
      this.version++;
    }
    return removed;
  }

  clear(): void {
    if (this._entries.length === 0) {
      return;
    }
    this._entries = [];
    this.reporters.splice(0);
    this.version++;
  }

  replace(
    reporters: ConsolaReporterInput[],
    bumpVersion = true,
  ): ReporterRegistryEntry[] {
    if (bumpVersion) {
      this.version++;
    }
    this._entries = reporters.map((input) => {
      const entry = _normalizeEntry(input);
      entry.version = this.version;
      return entry;
    });
    this._syncReporters();
    return this._entries;
  }

  private _syncReporters() {
    this.reporters.splice(
      0,
      this.reporters.length,
      ...this._entries.map((entry) => entry.reporter),
    );
  }
}

/**
 * Checks whether `tag` is covered by one of the registered tag scopes.
 *
 * Matching is segment-aware: `audit` covers `audit` and `audit:finance`, but it
 * never covers `auditor`.
 */
export function matchesTagScope(
  tag: string,
  scopes: readonly string[],
): boolean {
  if (scopes.length === 0) {
    return true;
  }

  const normalizedTag = tag || "";
  for (const scope of scopes) {
    if (!scope || scope === "*") {
      return true;
    }
    if (normalizedTag === scope || normalizedTag.startsWith(`${scope}:`)) {
      return true;
    }
  }
  return false;
}

export function resolveReporterTags(
  reporter: ConsolaReporter,
  options?: ConsolaReporterOptions | ConsolaReporterTag,
): readonly string[] {
  if (options !== undefined) {
    return normalizeReporterTag(options);
  }
  return _firstNonEmptyScope(reporter.tags, reporter.tag, reporter.scope);
}

export function normalizeReporterTag(
  value?:
    | ConsolaReporterTag
    | ConsolaReporterOptions
    | {
        tag?: ConsolaReporterTag;
        tags?: ConsolaReporterTag;
        scope?: ConsolaReporterTag;
      },
): readonly string[] {
  if (typeof value === "string") {
    return value ? [value] : [];
  }
  if (Array.isArray(value)) {
    return value.filter(
      (tag): tag is string => typeof tag === "string" && !!tag,
    );
  }
  if (value && typeof value === "object") {
    return _firstNonEmptyScope(
      (value as ConsolaReporterOptions).tags,
      (value as ConsolaReporterOptions).tag,
      (value as ConsolaReporterOptions).scope,
    );
  }
  return [];
}

function _normalizeEntry(
  input: ConsolaReporterInput,
  options?: ConsolaReporterOptions | ConsolaReporterTag,
): ReporterRegistryEntry {
  if (Array.isArray(input)) {
    return {
      reporter: input[0],
      tags: normalizeReporterTag(options ?? input[1]),
      version: 0,
    };
  }

  if (!_isReporter(input)) {
    const entry = input as ConsolaReporterEntry;
    return {
      reporter: entry.reporter,
      tags: normalizeReporterTag(options ?? entry),
      version: 0,
    };
  }

  return {
    reporter: input,
    tags: resolveReporterTags(input, options),
    version: 0,
  };
}

function _firstNonEmptyScope(
  ...values: (ConsolaReporterTag | undefined)[]
): readonly string[] {
  for (const value of values) {
    const scopes = normalizeReporterTag(value);
    if (scopes.length > 0) {
      return scopes;
    }
  }
  return [];
}

function _sameTags(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((tag) => b.includes(tag));
}

function _isReporter(input: ConsolaReporterInput): input is ConsolaReporter {
  return (
    typeof input === "object" &&
    input !== null &&
    typeof (input as ConsolaReporter).log === "function"
  );
}
