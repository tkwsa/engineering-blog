---
name: draft-article
description: 技術メモ（メモリポの notes/ の status: ready）から Zenn 記事の初稿を articles/ に作る。「メモから下書き作って」「記事の初稿作って」「/draft-article」と言われたときに使う
---

# /draft-article — メモから記事の初稿を作る

技術メモのリポ（Private）の整理済みメモを元に、このリポの `articles/` に Zenn 形式の初稿を作る。
初稿は `published: false` で作り、公開は人が仕上げてから行う。

引数: メモの指定（`notes/` のファイル名・パス・slug の一部）。空なら候補を出して選ばせる。

途中の手順で止まったときは、その時点で両リポに残っている変更・コミットを報告する。

## 1. 両リポの状態を確かめる

メモリポ（以下 `$NOTES`）は環境変数 `NOTES_REPO_DIR` のパスを使う。未設定・存在しないパスなら聞いて止まる（リポ名を推測して探さない）。

次をすべて満たさなければ止まる（勝手に stash・切り替えはしない）。

- `$NOTES` が `main` にいて、作業ツリーが clean。満たしたら `git -C "$NOTES" pull --ff-only`
- このリポの作業ツリーが clean。満たしたら `git fetch origin`

## 2. 対象メモを選ぶ

- 対象は `$NOTES/notes/*.md` で frontmatter が `status: ready` のものだけ。`inbox/` と `raw` / `drafted` は扱わない
  - 指定されたメモが `ready` でなければ、理由（status の値）を伝えて止まる
- 引数が空、または指定が複数のメモに当たるときは、`ready` の候補を `title` 付きで一覧にして選ばせる。1件も無ければそう伝えて止まる
- メモ PR が未マージのメモは除外する（マージされるまで main 上では `ready` のままなので、二重に下書きを作らないため）。判定: `$NOTES` のローカルまたは `origin` に `draft/*` ブランチがあり、そのブランチでメモが `drafted` になっているもの。指定されたメモが該当したら、そのメモ PR を伝えて止まる

## 3. slug と作り直しを判定する

メモの frontmatter に `article` があれば作り直し、無ければ新規。

- 作り直し: slug は `article` の値（Zenn の slug は公開後に変えられないため）
  - `origin/main` の `articles/{slug}.md` が `published: true` なら止まる。公開済みの記事は初稿で上書きせず、人が直接直す
  - このリポまたは `$NOTES` に `draft/{slug}` ブランチ（ローカル・`origin` とも）が残っていれば、消して作り直してよいか確認する。消すのは確認が取れてから
- 新規: 内容から英語の slug を提案して確認を取る。Zenn の制約: 12〜50 文字、`a-z0-9`・`-`・`_` のみ
  - `origin/main` に `articles/{slug}.md` がある、またはどちらかのリポに `draft/{slug}` ブランチ（ローカル・`origin`）がある slug は使わない
  - 例外: `origin/main` の `articles/{slug}.md` が `published: false` で、どのメモの `article` にもなっていない（`$NOTES/notes/` を grep して確認）、かつどちらのリポにも `draft/{slug}` ブランチ（ローカル・`origin`）が無いなら、その記事を埋める候補として示し、確認が取れたらその slug を使う。先に骨組みだけ作って Zenn に下書きとして同期した記事を、slug を変えずに活かすため

## 4. 初稿を書く

ブランチは、`draft/{slug}` があればそれに切り替え、無ければ `origin/main` から `draft/{slug}` を切る。`articles/{slug}.md` を書く。

手順3の例外で既存の記事を埋めるときは、`title` と `emoji` を引き継ぎ（変えるなら確認する）、見出しはメモに合わせて組み直してよい。

frontmatter:

```yaml
---
title: "記事タイトル"
emoji: "🐧"
type: "tech" # tech: 技術記事 / idea: アイデア
topics: ["wsl2", "dotfiles"]
published: false
---
```

- `title`: 読者向けのタイトル。メモの title をそのまま使わなくてよい。常にダブルクォートで囲む
- `emoji`: 内容に合う絵文字1つ（Zenn の必須項目）
- `topics`: メモの `tags` から最大5つ。ハイフンを取り除いて連結する（`github-actions` → `githubactions`）。5つを超えるときは記事の主題に近いものを選ぶ
- `published`: 必ず `false`。`published_at` は書かない（公開時に人が決める）

本文:

- タイトルは frontmatter に一本化し、本文に H1 は書かない。`## はじめに` から始め `## まとめ` で締める
- 構成は「背景・課題 → やったこと → ハマりどころ・判断 → まとめ」を基本に、メモの内容に合わせて変える
- 書くのはメモにある事実だけ。手順・数値・コマンド・バージョン・URL を補ったり推測で埋めたりしない
  - 足りない情報・確認が要る箇所は `<!-- TODO: 何を確認・追記するか -->` を残す。TODO にもメモの固有情報は書かない
  - 一般的な背景説明（ツールの概要など）を足すのはよいが、メモの主張を変えない
- コードやコマンドはメモにあるものを言語指定付きのコードブロックで載せる
- 文体は「です・ます」で統一する

## 5. 公開してよい内容か確認する

このリポは Public で、Zenn にも同期される。描画されない TODO コメントもソースとして公開されるので、frontmatter・本文・コメントをすべて読み直し、次を含んでいたら削るか一般化する:

- 職場の固有情報（組織名・内部 URL・社内リポジトリ名・社内ツール名・チャンネル名など）
- 認証情報・トークン・個人情報・自宅環境が特定できる情報（ホスト名、ユーザー名入りの絶対パスなど）
- メモのファイル名・パス・メモリポへの言及

判断に迷う箇所は削ったうえで完了報告に挙げる。

## 6. コミットしてメモを drafted にする

順番を守る（下書きが無いのにメモだけ drafted になるのを避ける）。

1. このリポで `articles/{slug}.md` だけを add してコミットする（push はしない。PR は人が仕上げてから作る）
2. `git -C "$NOTES" switch -c draft/{slug} origin/main` でメモリポにブランチを切る（`main` の作業ツリーは汚さない）
3. そのブランチでメモの frontmatter を更新する: `status: ready` → `drafted`、新規なら `article: "{slug}"` を追加。そのメモだけを add してコミットする。メッセージは `Mark note as drafted: {slug}`
4. メモリポ側で push して PR を作る。どちらもメモリポで実行し、このリポで実行しない（同名の `draft/{slug}` があり、下書きが Public に出るため）。リポ名は書かない（`-R` は使わない）
   ```bash
   git -C "$NOTES" push -u origin draft/{slug}
   (cd "$NOTES" && gh pr create --base main --head draft/{slug} --title "Mark note as drafted: {slug}" --body "Draft: {slug}")
   ```
5. `git -C "$NOTES" switch main` で戻す。`main` へ直接コミット・push はしない。マージは人が行う
   - push や PR 作成が失敗したら止まる。両リポのローカルコミットと、`$NOTES` が `draft/{slug}` にいることを報告する（再開は push と PR を手で行ってから `main` に戻す）

## 7. 報告

- 作成したファイルとブランチ。下書きはローカルの `draft/{slug}` にしか無い（push していない）ことを必ず添える
- メモ側の PR の URL
- 残した TODO の数と主な内容
- 手順5で削った・一般化した箇所
- 次の一手: `pnpm preview` で見た目を確認 → TODO をすべて消して仕上げ → PR。公開するときは `published: true` と `published_at`（`YYYY-MM-DD hh:mm`、JST）を書く
