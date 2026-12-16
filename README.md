# engineering-blog

[![Publish to DEV Community](https://github.com/tkwsa/engineering-blog/actions/workflows/publish-devto.yml/badge.svg)](https://github.com/tkwsa/engineering-blog/actions/workflows/publish-devto.yml)
[![Zenn](https://img.shields.io/badge/Zenn-tkwsa-3EA8FF?logo=zenn&logoColor=white)](https://zenn.dev/tkwsa)
[![DEV](https://img.shields.io/badge/DEV-tkwsa-0A0A0A?logo=devdotto&logoColor=white)](https://dev.to/tkwsa)
[![tkwsa.dev](https://img.shields.io/website?url=https%3A%2F%2Ftkwsa.dev&label=tkwsa.dev)](https://tkwsa.dev)

技術記事の原稿を管理するリポジトリ。公開先ごとに置き場所を分ける。

## 構成と公開先

| パス | 公開先 | 言語 | 備考 |
|---|---|---|---|
| `articles/` | [Zenn](https://zenn.dev/) | 日本語 | Zenn の GitHub 連携で同期。[tkwsa.dev](https://tkwsa.dev) の Blog 欄にも一覧が出る（下記） |
| `books/` | Zenn | 日本語 | 本（`books/{slug}/config.yaml` + チャプター） |
| `images/` | Zenn | - | 記事からは `/images/...` で参照 |
| `notes/` | なし | - | 未使用。tkwsa.dev での表示は廃止した |
| `devto/articles/` | [DEV Community](https://dev.to/) | 英語 | GitHub Actions が DEV の API で投稿（下記） |

Zenn の GitHub 連携は `articles/` と `books/` がリポジトリのルートにある前提のため、Zenn 用はルートに置き、それ以外の公開先はサブディレクトリに分ける。

## 使い方

Node.js 22.12.0 以上（zenn-cli の要件）と pnpm が必要。

```bash
pnpm install
pnpm new:article   # Zenn の記事を作成
pnpm preview       # ローカルでプレビュー
```

記事の frontmatter で `published: true` にして Zenn に登録した同期ブランチ（`main`）に反映すると Zenn に公開される。

## 技術メモから初稿を作る

技術メモ（別の Private リポジトリ）のうち `status: ready` のものから、Claude Code の skill（`.claude/skills/draft-article/`）で `articles/` に初稿を作れる。

```text
/draft-article <メモのファイル名>
```

- 初稿は `published: false` で `draft/{slug}` ブランチにコミットされる（push はしない）。メモに無い情報は補わず `<!-- TODO -->` で残すので、仕上げてから PR にする。メモの status 更新はメモリポ側に PR として出る
- メモリポの場所は環境変数 `NOTES_REPO_DIR` で渡す

## tkwsa.dev への反映

tkwsa.dev はビルド時にこのリポジトリの `articles/` を取得し、frontmatter から記事の一覧を作って Zenn の記事（`https://zenn.dev/tkwsa/articles/{slug}`。slug はファイル名から `.md` を除いたもの）へリンクする。本文と画像は tkwsa.dev では表示しない。`main` で `articles/` `notes/` `images/` を変更すると、GitHub Actions が Cloudflare Pages の Deploy Hook を叩いて tkwsa.dev を再ビルドする（secret `CLOUDFLARE_PAGES_DEPLOY_HOOK_URL` が必要）。`notes/` と `images/` はトリガーに残っているだけで、サイトの表示には影響しない。

- `published: true` の記事は `published_at` を必ず書く（Zenn は省略できるが、tkwsa.dev では日付を決められずビルドエラーになる）
- `published_at` が未来の記事（Zenn の予約投稿）は、その時刻を過ぎてから再ビルドされるまで tkwsa.dev に出ない。定期ビルドは無いので、公開時刻を過ぎたら Actions の画面から `trigger-site-build.yml` を手動実行する

`devto/articles/` の記事も tkwsa.dev の Blog 欄と RSS に出る。こちらはサイトがビルド時に DEV の API から一覧を読むので、`main` への push で動いた `publish-devto.yml` が終わったあと（途中で失敗しても、それまでに投稿した記事があるので）同じ Deploy Hook を叩いて再ビルドする。手動実行の投稿では再ビルドしないので、必要なら `trigger-site-build.yml` を手動実行する。

## DEV Community への投稿

`devto/articles/*.md` を `main` で追加・変更すると、GitHub Actions（`publish-devto.yml`）が DEV の API で記事を作成・更新する（production environment の secret `DEV_API_KEY` が必要。キーは DEV の Settings → Extensions で発行する）。

```markdown
---
title: "Article title"
published: true
description: "One-line summary"
tags: wsl, dotfiles
---

Body
```

- frontmatter は DEV の書式で書く（`tags` はカンマ区切りで 4 つまで）。本文はそのまま DEV に送る
- `published: true` のファイルだけ投稿する。`published: false` のファイルは何もしない（DEV 上の記事を下書きに戻したいときは DEV の画面で操作する）
- 既存記事との対応は、DEV 上の自分の記事（下書き含む）を同じタイトルで探して決める。見つかれば更新、無ければ作成
- `main` への push でタイトルを変えた場合は、変更前のタイトルでも照合するので同じ記事が更新される。手動実行で反映するときや、照合できないときは frontmatter に `devto_id: <記事 ID>` を書く（書かないと別記事として作成される）。`devto_id` は DEV には送らない
- `title` は1行で書く。` #` を含む値や `&` `!` `[` などで始まる値など、簡易な読み取りで確実に扱えない値はエラーにする（クォートすれば通る）
- ファイルを消しても DEV の記事は消えない
- push で反映されるのは、その push で変わったファイルだけ。Actions の run が失敗・キャンセルされたら、その run を再実行する（後続の push では拾われない）。それができないときは `devto_id` を書いて手動実行する
- ファイル名を変えた記事は、変更前のタイトルで照合できない。タイトルも変えるなら `devto_id` を書く
- Actions の画面から手動実行すると全ファイルが対象になる。`dry_run`（既定で ON）なら作成・更新はせず、作成か更新かだけ出す

## ライセンス

- 記事・本の本文、画像などコード以外のコンテンツ: 著作権は著者に帰属する（All rights reserved）。転載・翻訳の希望はこのリポジトリの Issue で連絡してほしい
- 記事・本に含まれる、著者が書いたコード片: [MIT License](LICENSE)
- 出典を明記して引用した第三者のコード・文章・画像: それぞれの原ライセンス・権利者に従う
