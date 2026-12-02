// devto/articles/*.md を DEV Community の API で作成・更新する。
//
// 使い方: node scripts/publish-devto.mjs [file ...]
//   引数なしなら devto/articles/ の全ファイルを対象にする。
//   環境変数:
//     DEV_API_KEY  必須
//     DRY_RUN=1    作成・更新はせず、何をするかだけ出す（記事一覧の取得はする）
//     BEFORE_SHA   push 前のコミット。タイトルを変えたファイルを、変更前のタイトルでも照合する
//
// 記事の対応づけ:
//   - frontmatter に devto_id があればその記事を更新する
//   - 無ければ DEV 上の自分の記事（下書き含む）から同じタイトルを探す。
//     見つからず BEFORE_SHA 時点のタイトルと違えば、変更前のタイトルでも探す。あれば更新、無ければ作成する
//   - published: true のファイルだけ扱う。それ以外はスキップする
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const API_BASE = "https://dev.to/api";
const ARTICLES_DIR = "devto/articles";
const PER_PAGE = 1000;
const REQUEST_INTERVAL_MS = 3000;
const MAX_RETRIES = 3;

const apiKey = process.env.DEV_API_KEY ?? "";
const isDryRun = process.env.DRY_RUN === "1";
const beforeSha = process.env.BEFORE_SHA ?? "";

if (apiKey === "") {
  throw new Error("DEV_API_KEY が未設定");
}
if (beforeSha !== "") {
  // コミット自体が無いとファイルごとの存在確認がすべて「無い」になり、照合されずに新規作成に進む
  execFileSync("git", ["cat-file", "-e", `${beforeSha}^{commit}`], { stdio: "inherit" });
}

/**
 * 先頭の frontmatter から、トップレベルの1行スカラー値だけを読む。
 * DEV に渡す本文は書き換えないので、ここで読むのは照合と判定に使うキーだけでよい。
 * @param {string} source
 * @returns {{ data: Record<string, string>, frontmatterLines: string[], body: string } | null}
 */
function parseFrontmatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (match === null) {
    return null;
  }
  const frontmatterLines = match[1].split(/\r?\n/);
  /** @type {Record<string, string>} */
  const data = {};
  for (const line of frontmatterLines) {
    const pair = line.match(/^([A-Za-z_][\w-]*):\s*(.*?)\s*$/);
    if (pair === null) {
      continue;
    }
    data[pair[1]] = unquote(pair[2]);
  }
  return { data, frontmatterLines, body: source.slice(match[0].length) };
}

/**
 * 照合キーを DEV（本物の YAML パーサ）と違う値に読むと二重投稿になるので、
 * この簡易パーサで確実に読めない書き方は通さずにエラーにする。
 * @param {string} value
 */
function unquote(value) {
  if (value.startsWith('"')) {
    return JSON.parse(value);
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  // ブロック記法・アンカー・タグ・フロー記法・コメントは YAML として別の値になりうる
  if (/^[|>&!*[{%@`]/.test(value) || /\s#/.test(value)) {
    throw new Error(`frontmatter の値を読めない (${value})。1行で書き、必要ならクォートする`);
  }
  return value;
}

/**
 * @param {string} file
 * @param {string} source
 */
function readFrontmatter(file, source) {
  try {
    return parseFrontmatter(source);
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * BEFORE_SHA 時点のタイトル。その時点にファイルが無ければ null。
 * 読めないだけのとき（取得失敗など）に null を返すと新規作成に進んで二重投稿になるので、そこは例外にする。
 * @param {string} file
 * @returns {string | null}
 */
function readTitleBefore(file) {
  if (beforeSha === "") {
    return null;
  }
  const object = `${beforeSha}:${file}`;
  try {
    execFileSync("git", ["cat-file", "-e", object], { stdio: "ignore" });
  } catch {
    return null;
  }
  const source = execFileSync("git", ["show", object], { encoding: "utf8" });
  return readFrontmatter(file, source)?.data.title ?? null;
}

/**
 * devto_id はこのリポジトリだけの目印なので、DEV に送る本文からは外す。
 * @param {string[]} frontmatterLines
 * @param {string} body
 */
function buildBodyMarkdown(frontmatterLines, body) {
  const lines = frontmatterLines.filter((line) => !/^devto_id:/.test(line));
  return `---\n${lines.join("\n")}\n---\n${body}`;
}

/**
 * @param {string} pathname
 * @param {RequestInit} [init]
 */
async function request(pathname, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${API_BASE}${pathname}`, {
      ...init,
      headers: {
        "api-key": apiKey,
        accept: "application/vnd.forem.api-v1+json",
        "content-type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429 && attempt < MAX_RETRIES) {
      const retryAfterSec = Number(response.headers.get("retry-after")) || 30;
      console.warn(`429 を受けたので ${retryAfterSec} 秒待って再試行する`);
      await sleep(retryAfterSec * 1000);
      continue;
    }
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `${init.method ?? "GET"} ${pathname} が ${response.status}: ${detail.slice(0, 500)}`,
      );
    }
    return response.json();
  }
}

/**
 * 自分の記事を下書き込みで全件取り、タイトル → 記事 ID の対応を作る。
 * @returns {Promise<Map<string, number[]>>}
 */
async function fetchOwnArticleIdsByTitle() {
  /** @type {Map<string, number[]>} */
  const idsByTitle = new Map();
  for (let page = 1; ; page++) {
    /** @type {{ id: number, title: string }[]} */
    const articles = await request(`/articles/me/all?page=${page}&per_page=${PER_PAGE}`);
    for (const article of articles) {
      idsByTitle.set(article.title, [...(idsByTitle.get(article.title) ?? []), article.id]);
    }
    if (articles.length < PER_PAGE) {
      return idsByTitle;
    }
  }
}

/**
 * @param {Map<string, number[]>} idsByTitle
 * @param {string} file
 * @param {string} title
 * @returns {number | null}
 */
function findIdByTitle(idsByTitle, file, title) {
  const ids = idsByTitle.get(title) ?? [];
  if (ids.length > 1) {
    throw new Error(
      `${file}: DEV に同じタイトルの記事が複数ある (${ids.join(", ")})。frontmatter に devto_id を書いて対象を決める`,
    );
  }
  return ids[0] ?? null;
}

async function listTargetFiles() {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    return args;
  }
  const names = await readdir(ARTICLES_DIR);
  return names.filter((name) => name.endsWith(".md")).map((name) => path.join(ARTICLES_DIR, name));
}

async function main() {
  const files = await listTargetFiles();
  /** @type {{ file: string, title: string, devtoId: number | null, bodyMarkdown: string }[]} */
  const targets = [];

  for (const file of files) {
    const parsed = readFrontmatter(file, await readFile(file, "utf8"));
    if (parsed === null) {
      throw new Error(`${file}: frontmatter が無い`);
    }
    const { data, frontmatterLines, body } = parsed;
    if (data.published !== "true") {
      console.log(`skip ${file}: published: true ではない`);
      continue;
    }
    if (!data.title) {
      throw new Error(`${file}: title が無い`);
    }
    const devtoId = data.devto_id ? Number(data.devto_id) : null;
    if (devtoId !== null && !(Number.isInteger(devtoId) && devtoId > 0)) {
      throw new Error(`${file}: devto_id が正の整数ではない (${data.devto_id})`);
    }
    targets.push({
      file,
      title: data.title,
      devtoId,
      bodyMarkdown: buildBodyMarkdown(frontmatterLines, body),
    });
  }

  if (targets.length === 0) {
    console.log("投稿対象なし");
    return;
  }

  const idsByTitle = targets.some((target) => target.devtoId === null)
    ? await fetchOwnArticleIdsByTitle()
    : new Map();

  for (const [index, target] of targets.entries()) {
    let articleId = target.devtoId ?? findIdByTitle(idsByTitle, target.file, target.title);
    if (articleId === null) {
      const titleBefore = readTitleBefore(target.file);
      if (titleBefore !== null && titleBefore !== target.title) {
        articleId = findIdByTitle(idsByTitle, target.file, titleBefore);
      }
    }

    const [method, pathname, verb] =
      articleId === null
        ? ["POST", "/articles", "create"]
        : ["PUT", `/articles/${articleId}`, `update ${articleId}`];
    if (isDryRun) {
      console.log(`[dry-run] ${verb}: ${target.file}`);
      continue;
    }
    if (index > 0) {
      await sleep(REQUEST_INTERVAL_MS);
    }

    /** @type {{ id: number, url: string }} */
    const result = await request(pathname, {
      method,
      body: JSON.stringify({ article: { body_markdown: target.bodyMarkdown } }),
    });
    console.log(`${verb === "create" ? "created" : "updated"} ${result.id} ${result.url} <- ${target.file}`);
    if (articleId === null) {
      idsByTitle.set(target.title, [result.id]);
    }
  }
}

await main();
