---
name: draft-article
description: engineering-notes のメモ（notes/ の status: ready）から Zenn 記事の初稿を articles/ に作る。「メモから下書き作って」「記事の初稿作って」「/draft-article」と言われたときに使う
---

# /draft-article — メモから記事の初稿を作る

engineering-notes（Private）の整理済みメモを元に、このリポの `articles/` に Zenn 形式の初稿を作る。
初稿は `published: false` で作り、公開は人が仕上げてから行う。

引数: メモの指定（`notes/` のファイル名・パス・slug の一部）。空なら候補を出して選ばせる。

## 1. メモリポの場所を決める

次の順で engineering-notes のローカルの clone を探す。見つからなければ聞いて止まる。

1. 環境変数 `ENGINEERING_NOTES_DIR`
2. `ghq list --full-path --exact tkwsa/engineering-notes`

見つけたら `git -C "$NOTES" pull --ff-only` で最新にする（失敗したら止まって報告）。

## 2. 対象メモを選ぶ

- 対象は `notes/*.md` で frontmatter が `status: ready` のものだけ。`inbox/` と `raw` / `drafted` は扱わない
  - 指定されたメモが `ready` でなければ、理由（status の値）を伝えて止まる
- 引数が空なら `ready` のメモを `title` 付きで一覧にし、どれにするか聞く。1件も無ければそう伝えて止まる
- メモの frontmatter に `article` があれば作り直し。既存の `articles/{article}.md` を上書きしてよいか確認してから進む

## 3. slug を決める

- メモの frontmatter に `article` があればその値を使う（Zenn の slug は公開後に変えられないため）
- 無ければ内容から英語の slug を提案して確認を取る。Zenn の制約: 12〜50 文字、`a-z0-9`・`-`・`_` のみ
- `articles/{slug}.md` がすでにあり、作り直しでもない場合は別の slug にする

## 4. 初稿を書く

`origin/main` から `draft/{slug}` ブランチを切り、`articles/{slug}.md` を作る。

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
- `topics`: メモの `tags` を元に最大5つ。英小文字・数字のみ（ハイフンは除く）
- `published`: 必ず `false`。`published_at` は書かない（公開時に人が決める）

本文:

- タイトルは frontmatter に一本化し、本文に H1 は書かない。`## はじめに` から始め `## まとめ` で締める
- 構成は「背景・課題 → やったこと → ハマりどころ・判断 → まとめ」を基本に、メモの内容に合わせて変える
- 書くのはメモにある事実だけ。手順・数値・コマンド・バージョン・URL を補ったり推測で埋めたりしない
  - 足りない情報・確認が要る箇所は `<!-- TODO: 何を確認・追記するか -->` を残す
  - 一般的な背景説明（ツールの概要など）を足すのはよいが、メモの主張を変えない
- コードやコマンドはメモにあるものを言語指定付きのコードブロックで載せる
- 文体は「です・ます」で統一する

## 5. 公開してよい内容か確認する

このリポは Public で、Zenn にも同期される。書いた本文を読み直し、次を含んでいたら削るか一般化する:

- 職場の固有情報（組織名・内部 URL・社内リポジトリ名・社内ツール名・チャンネル名など）
- 認証情報・トークン・個人情報・自宅環境が特定できる情報（ホスト名、ユーザー名入りの絶対パスなど）
- engineering-notes のファイル名やパス（Private リポの存在を出さない）

判断に迷う箇所は削ったうえで完了報告に挙げる。

## 6. コミットしてメモを drafted にする

順番を守る（下書きが無いのにメモだけ drafted になるのを避ける）。

1. このリポで `articles/{slug}.md` をコミットする（push はしない。PR は人が仕上げてから作る）
2. メモの frontmatter を更新する: `status: ready` → `drafted`、`article: "{slug}"` を追加（既にあれば値を保つ）
3. engineering-notes の `main` にコミットして push する（メモ台帳なので main 直コミットを許容している）。メッセージは `Mark note as drafted: {slug}`

## 7. 報告

- 作成したファイルとブランチ
- 残した TODO の数と主な内容
- 手順5で削った・一般化した箇所
- 次の一手: `pnpm preview` で見た目を確認 → 仕上げて PR。公開するときは `published: true` と `published_at` を書く
