/** Official release indexes used to replay publications between checks. */

const stable = /^\d+\.\d+(?:\.\d+){0,3}$/;
const flutterFeed =
  "https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json";
const llvmReleases = "https://github.com/llvm/llvm-project/releases";
const goHistory = "https://go.dev/doc/devel/release";
const rustHistory =
  "https://raw.githubusercontent.com/rust-lang/rust/stable/RELEASES.md";
const dartArchive =
  "https://storage.googleapis.com/dart-archive/channels/stable/release";

const json = async (get, url) => JSON.parse(await get(url));

function release(version, url, released) {
  return { version, docs: [url], released };
}

function versionOrder(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

async function npmHistory(get, name, docsFor) {
  const data = await json(get, `https://registry.npmjs.org/${name}`);
  return Object.keys(data.versions ?? {})
    .filter((version) => stable.test(version))
    .map((version) =>
      release(version, docsFor(version), data.time?.[version]?.slice(0, 10)),
    );
}

export const RELEASE_HISTORY = {
  async flutter(get) {
    const data = await json(get, flutterFeed);
    return data.releases
      .filter((item) => item.channel === "stable")
      .map((item) =>
        release(
          item.version,
          `https://github.com/flutter/flutter/releases/tag/${item.version}`,
          item.release_date?.slice(0, 10),
        ),
      );
  },
  async dart(get) {
    const base = "https://storage.googleapis.com/storage/v1/b/dart-archive/o";
    const query = new URLSearchParams({
      prefix: "channels/stable/release/",
      delimiter: "/",
      fields: "prefixes,nextPageToken",
    });
    const releases = [];
    do {
      const data = await json(get, `${base}?${query}`);
      for (const path of data.prefixes ?? []) {
        const version = path.split("/").at(-2);
        if (stable.test(version))
          releases.push(
            release(
              version,
              `https://raw.githubusercontent.com/dart-lang/sdk/${version}/CHANGELOG.md`,
            ),
          );
      }
      if (!data.nextPageToken) break;
      query.set("pageToken", data.nextPageToken);
    } while (true);
    return releases;
  },
  async go(get) {
    const html = await get(goHistory);
    return [...html.matchAll(/id="go(\d+\.\d+(?:\.\d+)?)"/g)].map(
      ([, version]) => release(version, `${goHistory}#go${version}`),
    );
  },
  async python(get) {
    const html = await get("https://www.python.org/downloads/");
    return [
      ...html.matchAll(
        /href="(\/downloads\/release\/python-\d+\/)"[^>]*>Python (\d+\.\d+\.\d+)<\/a>/g,
      ),
    ].map(([, path, version]) =>
      release(version, `https://www.python.org${path}`),
    );
  },
  async rust(get) {
    const text = await get(rustHistory);
    return [
      ...text.matchAll(
        /^Version (\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\s*$/gm,
      ),
    ].map(([, version, date]) =>
      release(
        version,
        `https://raw.githubusercontent.com/rust-lang/rust/${version}/RELEASES.md`,
        date,
      ),
    );
  },
  async cpp(get, previous) {
    const output = [];
    // The Atom feed is only one page. Page the publisher's release listing
    // until it overlaps the last check when the feed has already rolled over.
    const atom = await get(`${llvmReleases}.atom`);
    for (const [, entry] of atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const version = /<id>[^<]*\/llvmorg-(\d+\.\d+\.\d+)<\/id>/.exec(
        entry,
      )?.[1];
      if (version)
        output.push(
          release(
            version,
            `${llvmReleases}/tag/llvmorg-${version}`,
            /<updated>(\d{4}-\d{2}-\d{2})/.exec(entry)?.[1],
          ),
        );
    }
    if (!previous || output.some((item) => item.version === previous))
      return output;
    for (let page = 1; ; page++) {
      const html = await get(`${llvmReleases}?page=${page}`);
      const tags = [
        ...new Set(
          [
            ...html.matchAll(
              /href="\/llvm\/llvm-project\/releases\/tag\/llvmorg-(\d+\.\d+\.\d+)"/g,
            ),
          ].map((match) => match[1]),
        ),
      ];
      if (!tags.length && !html.includes(`?page=${page + 1}`)) break;
      for (const version of tags)
        output.push(release(version, `${llvmReleases}/tag/llvmorg-${version}`));
      if (tags.some((version) => versionOrder(version, previous) <= 0)) break;
    }
    return output;
  },
  async node(get) {
    const data = await json(get, "https://nodejs.org/dist/index.json");
    return data
      .map((item) => ({ ...item, version: item.version.slice(1) }))
      .filter((item) => stable.test(item.version))
      .map((item) =>
        release(
          item.version,
          `https://nodejs.org/en/blog/release/v${item.version}`,
          item.date,
        ),
      );
  },
  nextjs: (get) =>
    npmHistory(
      get,
      "next",
      (v) => `https://github.com/vercel/next.js/releases/tag/v${v}`,
    ),
  nestjs: (get) =>
    npmHistory(
      get,
      "@nestjs/core",
      (v) => `https://github.com/nestjs/nest/releases/tag/v${v}`,
    ),
  javascript: (get) =>
    npmHistory(
      get,
      "typescript",
      (v) => `https://github.com/microsoft/TypeScript/releases/tag/v${v}`,
    ),
  async csharp(get) {
    const index = await json(
      get,
      "https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/releases-index.json",
    );
    const feeds = await Promise.all(
      index["releases-index"]
        .filter((channel) =>
          ["active", "maintenance"].includes(channel["support-phase"]),
        )
        .map((channel) => json(get, channel["releases.json"])),
    );
    return feeds.flatMap(({ releases }) =>
      releases
        .filter((item) => stable.test(item["release-version"]))
        .map((item) =>
          release(
            item["release-version"],
            item["release-notes"],
            item["release-date"],
          ),
        ),
    );
  },
  async java(get) {
    const base = "https://api.adoptium.net/v3";
    const available = await json(get, `${base}/info/available_releases`);
    const channels = new Set([
      available.most_recent_feature_release,
      ...available.available_lts_releases,
    ]);
    const feeds = await Promise.all(
      [...channels].map((channel) =>
        json(
          get,
          `${base}/assets/feature_releases/${channel}/ga?os=linux&architecture=x64&image_type=jdk&page_size=20`,
        ),
      ),
    );
    return feeds.flatMap((items) =>
      items.map((item) => {
        const version = item.release_name.replace(/^jdk-?/, "");
        return release(
          version,
          item.release_link,
          item.timestamp?.slice(0, 10),
        );
      }),
    );
  },
  async solidity(get) {
    const releases = await json(
      get,
      "https://api.github.com/repos/argotorg/solidity/releases?per_page=100",
    );
    return releases
      .map((item) => ({
        ...item,
        version: String(item.tag_name ?? "").replace(/^v/, ""),
      }))
      .filter((item) => stable.test(item.version))
      .map((item) =>
        release(item.version, item.html_url, item.published_at?.slice(0, 10)),
      );
  },
  yul(get) {
    return RELEASE_HISTORY.solidity(get);
  },
  async unity(get) {
    const data = await json(
      get,
      "https://services.api.unity.com/unity/editor/release/v1/releases?limit=25&order=RELEASE_DATE_DESC&stream=LTS",
    );
    return (data.results ?? []).map((item) =>
      release(
        item.version,
        item.releaseNotes?.url ??
          `https://unity.com/releases/editor/whats-new/${item.version}`,
        item.releaseDate?.slice(0, 10),
      ),
    );
  },
};

/** Baseline a new feed once, then queue every unseen publication durably. */
export function queueReleases(state, key, latest, history, indexes = []) {
  state.releaseFeeds ??= {};
  const current = state.releaseFeeds[key];
  const previous = state.versions?.[key]?.version;
  const baseline = state.releaseBaselineAt ?? state.checkedAt;
  const seen = new Set(current?.seen);
  const pending = [...(current?.pending ?? [])];
  const releases = new Map(history.map((entry) => [entry.version, entry]));
  if (!releases.has(latest.version) && (key !== "java" || releases.size === 0))
    releases.set(latest.version, latest);

  for (const item of releases.values()) {
    if (seen.has(item.version)) continue;
    seen.add(item.version);
    const sinceLastCheck =
      item.released && baseline && item.released >= baseline.slice(0, 10);
    const afterPrevious =
      previous &&
      stable.test(item.version) &&
      versionOrder(item.version, previous) > 0;
    if (
      current ||
      item.version === latest.version ||
      sinceLastCheck ||
      afterPrevious
    ) {
      pending.push(
        item.version === latest.version
          ? { ...item, docs: [...item.docs, ...indexes] }
          : item,
      );
    }
  }
  if (!current && !pending.length) {
    const newest = releases.values().next().value;
    if (newest) pending.push(newest);
  }
  state.releaseFeeds[key] = { seen: [...seen], pending };
}
