import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const MAX_PNG_BYTES = 24 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const PREVIEW_EDGE = 1400;

export const CAPTURE_PROPERTIES = {
  device: { type: "string" },
  save: {
    type: "boolean",
    description:
      "Keep the original PNG and its metadata in the host's shared /projects/.openhands-captures directory.",
  },
};

export const PIXEL_COMPARE_TOOL = {
  name: "pixel_compare",
  description:
    "Compare two aligned PNGs under shared folders at native resolution. Saves a heatmap and JSON metrics on the Mac host. Use the same viewport, scale, screen state and system-bar treatment.",
  inputSchema: {
    type: "object",
    properties: {
      reference: {
        type: "string",
        description: "Shared path to the reference PNG.",
      },
      actual: { type: "string", description: "Shared path to the actual PNG." },
      threshold: {
        type: "integer",
        minimum: 0,
        maximum: 255,
        default: 0,
        description:
          "Ignore a pixel when every premultiplied sRGB or alpha channel differs by at most this amount.",
      },
    },
    required: ["reference", "actual"],
  },
};

function pngSize(png) {
  if (
    png.length < 33 ||
    png.length > MAX_PNG_BYTES ||
    !png.subarray(0, 8).equals(PNG_SIGNATURE) ||
    png.toString("ascii", 12, 16) !== "IHDR"
  )
    throw new Error("se esperaba un PNG válido de hasta 24 MiB");

  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (!width || !height || width * height > MAX_PIXELS)
    throw new Error(
      "la imagen supera el límite de 20 megapíxeles o tiene dimensiones inválidas",
    );
  return { width, height };
}

export async function imagePreview(png, run, resize = true) {
  const { width, height } = pngSize(png);
  let preview = png;
  if (resize && Math.max(width, height) > PREVIEW_EDGE) {
    const dir = mkdtempSync(join(tmpdir(), "mobile-preview-"));
    try {
      const file = join(dir, "preview.png");
      writeFileSync(file, png, { mode: 0o600 });
      await run("/usr/bin/sips", ["-Z", String(PREVIEW_EDGE), file], {
        timeout: 15_000,
      });
      preview = readFileSync(file);
      pngSize(preview);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return {
    type: "image",
    mimeType: "image/png",
    data: preview.toString("base64"),
  };
}

function within(path, root) {
  const location = relative(root, path);
  return (
    location !== ".." &&
    !location.startsWith(`..${sep}`) &&
    !isAbsolute(location)
  );
}

function sharedPng(path, map, hostPath) {
  if (typeof path !== "string" || !isAbsolute(path))
    throw new Error(
      "indica una ruta PNG absoluta dentro de una carpeta compartida",
    );
  const real = realpathSync(hostPath(path));
  if (
    !map.some(({ to }) => {
      try {
        return within(real, realpathSync(to));
      } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
      }
    })
  )
    throw new Error("el PNG resuelve fuera de las carpetas compartidas");

  const info = statSync(real);
  if (!info.isFile() || info.size > MAX_PNG_BYTES)
    throw new Error("se esperaba un archivo PNG de hasta 24 MiB");
  return real;
}

export function createMobileCaptures({ map, hostPath, run, pixelDiffBin }) {
  function publish(kind, png, metadata) {
    const projects = map.find(({ from }) => from === "/projects");
    if (!projects)
      throw new Error(
        "configura la carpeta compartida /projects en el gateway de simuladores",
      );

    const root = join(realpathSync(projects.to), ".openhands-captures");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!lstatSync(root).isDirectory())
      throw new Error("la carpeta de capturas debe ser un directorio real");

    const dir = mkdtempSync(join(root, `${kind}-`));
    const stem = `/projects/.openhands-captures/${basename(dir)}`;
    const report = {
      ...metadata,
      ...pngSize(png),
      path: `${stem}/${kind}.png`,
      metadataPath: `${stem}/${kind}.json`,
      createdAt: new Date().toISOString(),
    };
    try {
      writeFileSync(join(dir, `${kind}.png`), png, { flag: "wx", mode: 0o600 });
      writeFileSync(
        join(dir, `${kind}.json`),
        JSON.stringify(report, null, 2) + "\n",
        {
          flag: "wx",
          mode: 0o600,
        },
      );
    } catch (error) {
      rmSync(dir, { recursive: true, force: true });
      throw error;
    }
    return report;
  }

  return {
    async screenshot(png, { save, deviceLabel, ...device }) {
      const image = await imagePreview(
        png,
        run,
        save === true || device.platform === "ios",
      );
      const details =
        save === true
          ? JSON.stringify(publish("capture", png, { deviceLabel, ...device }))
          : deviceLabel;
      return { content: [image, { type: "text", text: details }] };
    },
    async pixelCompare({ reference, actual, threshold = 0 }) {
      if (!pixelDiffBin)
        throw new Error(
          "reinstala el gateway en el Mac para habilitar pixel_compare",
        );
      if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255)
        throw new Error("threshold debe ser un entero entre 0 y 255");
      const referenceFile = sharedPng(reference, map, hostPath);
      const actualFile = sharedPng(actual, map, hostPath);
      const dir = mkdtempSync(join(tmpdir(), "mobile-diff-"));
      try {
        const resultFile = join(dir, "diff.png");
        const { stdout } = await run(
          pixelDiffBin,
          [referenceFile, actualFile, resultFile, String(threshold)],
          { timeout: 30_000 },
        );
        const png = readFileSync(resultFile);
        const image = await imagePreview(png, run);
        const report = publish("diff", png, {
          reference,
          actual,
          threshold,
          ...JSON.parse(stdout),
        });
        return {
          content: [image, { type: "text", text: JSON.stringify(report) }],
        };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
