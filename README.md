# engineering-blog

技術記事の原稿を管理するリポジトリ。公開先ごとに置き場所を分ける。

## 構成と公開先

| パス | 公開先 | 言語 | 備考 |
|---|---|---|---|
| `articles/` | [Zenn](https://zenn.dev/) | 日本語 | Zenn の GitHub 連携で同期 |
| `books/` | Zenn | 日本語 | 本（`books/{slug}/config.yaml` + チャプター） |
| `images/` | Zenn | - | 記事からは `/images/...` で参照 |
| `devto/articles/` | [DEV Community](https://dev.to/) | 英語 | 投稿方法は別途決める |

Zenn の GitHub 連携は `articles/` と `books/` がリポジトリのルートにある前提のため、Zenn 用はルートに置き、それ以外の公開先はサブディレクトリに分ける。

## 使い方

Node.js 22.12.0 以上（zenn-cli の要件）と pnpm が必要。

```bash
pnpm install
pnpm new:article   # Zenn の記事を作成
pnpm preview       # ローカルでプレビュー
```

記事の frontmatter で `published: true` にして Zenn に登録した同期ブランチ（`main`）に反映すると Zenn に公開される。

## ライセンス

- 記事・本の本文、画像などコード以外のコンテンツ: 著作権は著者に帰属する（All rights reserved）。転載・翻訳の希望はこのリポジトリの Issue で連絡してほしい
- 記事・本に含まれる、著者が書いたコード片: [MIT License](LICENSE)
- 出典を明記して引用した第三者のコード・文章・画像: それぞれの原ライセンス・権利者に従う
