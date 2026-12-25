import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { compileString } from "sass";
import { z } from "zod";
import { definition } from "@/lib/builder/catalog";
import {
  authorizeWrite,
  errorResponse,
  readJson,
  StoreError,
} from "@/lib/builder/server";

export const runtime = "nodejs";

const sharedFiles = [
  "styles/template/_foundation.scss",
  "styles/template/_typography.scss",
  "styles/template/_refresh.scss",
  "styles/template/_ui.scss",
  "styles/template/_section.scss",
  "styles/template/_form.scss",
];
const revision = (source: string) =>
  createHash("sha256").update(source).digest("hex");

async function access(request: Request) {
  const host = request.headers.get("host") || "";
  if (
    process.env.NODE_ENV !== "development" ||
    !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) ||
    ["cf-ray", "cf-connecting-ip", "x-forwarded-host"].some((key) => {
      const value = request.headers.get(key);
      return value && (key !== "x-forwarded-host" || value !== host);
    })
  ) {
    throw new StoreError(
      "Style source editing is available in local development only.",
      404,
    );
  }
  if (
    request.method !== "GET" &&
    request.headers.get("origin") !== `http://${host}`
  ) {
    throw new StoreError("Open the editor from the local admin.", 403);
  }
  await authorizeWrite(request, true);
}

async function sources(variant: string) {
  const root = await realpath(path.resolve(process.cwd(), "../frontend/src"));
  if (variant === "shared") return { root, files: sharedFiles };
  const family = definition(variant)?.family;
  if (!family || !/^[a-z-]+$/.test(family))
    throw new StoreError("Unknown block.", 404);
  const directory = `components/${["header", "footer"].includes(family) ? "layout" : "sections"}/${family}`;
  const files = [
    `${directory}/${family}.scss`,
    `${directory}/${family}-explorations.scss`,
    ...sharedFiles,
  ];
  const available = await Promise.all(
    files.map(async (file) => {
      const expected = path.join(root, file);
      try {
        if ((await realpath(expected)) === expected) return file;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }),
  );
  return { root, files: available.filter((file): file is string => !!file) };
}

async function load(variant: string, requested?: string) {
  const { root, files } = await sources(variant);
  const file = requested || files[0];
  if (!files.includes(file)) throw new StoreError("Unknown stylesheet.", 404);
  const filename = path.join(root, file);
  const source = await readFile(filename, "utf8");
  return { filename, file, files, source, revision: revision(source) };
}

export async function GET(request: Request) {
  try {
    await access(request);
    const query = new URL(request.url).searchParams;
    const { file, files, source, revision } = await load(
      query.get("variant") || "",
      query.get("file") || undefined,
    );
    return Response.json(
      { file, files, source, revision },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

const input = z.object({
  variant: z.string().max(80),
  file: z.string().max(160),
  source: z.string().max(500_000),
  revision: z.string().length(64),
});
// Compile the actual library entry with one in-memory source replacement.
function compilePreview(filename: string, source: string) {
  const builder = path.resolve(process.cwd(), "src/components/builder");
  const frontend = path.resolve(process.cwd(), "../frontend/src");
  const entry = path.join(builder, "site.scss");
  const virtual = (file: string) => new URL(`harbstone:${file}`);
  const importer = {
    canonicalize(url: string, context: { containingUrl: URL | null }) {
      if (url.startsWith("sass:")) return null;
      const base = context.containingUrl?.pathname ?? entry;
      const requested = url.startsWith("harbstone:")
        ? new URL(url).pathname
        : path.resolve(path.dirname(base), url);
      const ext = path.extname(requested);
      const direct = ext === ".scss" ? requested : requested + ".scss";
      const partial = path.join(
        path.dirname(direct),
        "_" + path.basename(direct),
      );
      const match = [direct, partial].find(
        (candidate) =>
          (candidate.startsWith(frontend + path.sep) ||
            candidate.startsWith(builder + path.sep)) &&
          existsSync(candidate),
      );
      return match ? virtual(match) : null;
    },
    load(url: URL) {
      return {
        contents:
          url.pathname === filename
            ? source
            : readFileSync(url.pathname, "utf8"),
        syntax: "scss" as const,
      };
    },
  };
  return compileString(readFileSync(entry, "utf8"), {
    url: virtual(entry),
    importer,
    logger: { warn() {}, debug() {} },
  }).css;
}

export async function POST(request: Request) {
  try {
    await access(request);
    const parsed = input.safeParse(await readJson(request, 2_500_000));
    if (!parsed.success) throw new StoreError("Invalid stylesheet edit.");
    const edit = parsed.data;
    const { filename, revision: current } = await load(edit.variant, edit.file);
    if (edit.revision !== current)
      throw new StoreError(
        "This file changed on disk. Reload its source.",
        409,
      );
    try {
      compileString(edit.source, { logger: { warn() {}, debug() {} } });
      return Response.json({ css: compilePreview(filename, edit.source) });
    } catch (error) {
      throw new StoreError(
        error instanceof Error ? error.message : "Invalid SCSS.",
      );
    }
  } catch (error) {
    return errorResponse(error);
  }
}

const saving = new Set<string>();

export async function PUT(request: Request) {
  try {
    await access(request);
    const parsed = input.safeParse(await readJson(request, 2_500_000));
    if (!parsed.success) throw new StoreError("Invalid stylesheet edit.");
    const edit = parsed.data;
    const { filename } = await load(edit.variant, edit.file);
    if (saving.has(filename))
      throw new StoreError("A save is already in progress. Try again.", 409);
    saving.add(filename);
    try {
      const current = await readFile(filename, "utf8");
      if (revision(current) !== edit.revision) {
        throw new StoreError(
          "This file changed on disk. Copy your edits before reloading the source.",
          409,
        );
      }
      let css: string;
      try {
        compileString(edit.source, { logger: { warn() {}, debug() {} } });
        css = compilePreview(filename, edit.source);
      } catch (error) {
        throw new StoreError(
          error instanceof Error ? error.message : "Invalid SCSS.",
        );
      }
      if (edit.source !== current) {
        const temporary = `${filename}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary, edit.source, { flag: "wx" });
          await rename(temporary, filename);
        } finally {
          await rm(temporary, { force: true });
        }
      }
      return Response.json({ revision: revision(edit.source), css });
    } finally {
      saving.delete(filename);
    }
  } catch (error) {
    return errorResponse(error);
  }
}
