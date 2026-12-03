---
title: "WSL2 + dotfiles で開発環境を作ったときのハマりどころ"
emoji: "🐧"
type: "tech" # tech: 技術記事 / idea: アイデア
topics: ["wsl2", "dotfiles", "wezterm", "tmux", "zsh"]
published: false
---

## はじめに

Windows の WSL2 に、macOS と共有している dotfiles を持ち込んで開発環境を作りました。apt の通信から端末のキー入力まで、いくつかの箇所でつまずいたので、ハマったことと直し方をまとめます。

<!-- TODO: 読者に伝えたいこと（誰向けの記事か、この記事で得られること）を1〜2文で足す -->

## 構成

- OS: Windows + WSL2（Ubuntu 24.04）
- 端末: Windows ネイティブの WezTerm。その中で WSL の tmux を動かします
- dotfiles: macOS と共有し、WSL では `~/.config` に clone しています
- ツール管理: CLI ツールとランタイムは mise に寄せています。Python も pyenv をやめて mise で管理しています

Windows 側の WezTerm は、`%USERPROFILE%\.wezterm.lua` にローダーを置き、そこから WSL 上の設定（`\\wsl.localhost\<distro>\...\.config\wezterm`）を読み込む形にしています。

<!-- TODO: ローダー（.wezterm.lua）の中身をコードブロックで載せるか決める -->

## ハマりどころ

### apt が通信できない

WSL の apt が通信できませんでした。apt を IPv4 で通信させる設定を入れたところ、通るようになりました。

```conf:/etc/apt/apt.conf.d/99force-ipv4
Acquire::ForceIPv4 "true";
```

手元のファイルでは `FOrceIPv4` と大文字小文字が崩れていましたが、`apt-config dump` で設定が読み込まれていることを確認できました。apt の設定名は大文字小文字を区別しません。

<!-- TODO: 通信できなかったときの症状（エラーメッセージ・どのコマンドで止まったか）を追記する -->

### シンボリックリンクが必要なもの

dotfiles を `~/.config` にまとめても、`.zshenv`・`.zshrc`・`.claude` はホーム直下から読まれます。そのため、ホームからのシンボリックリンクが必要でした。

- `~/.zshenv` → `~/.config/zsh/.zshenv`
- `~/.zshrc` → `~/.config/zsh/.zshrc`
- `~/.claude` → `~/.config/claude`

リンクはセットアップスクリプトでまとめて張っています。また、`.zshenv` で `XDG_CONFIG_HOME=${HOME}/.config` を設定しています。

### WezTerm のキー

Windows の WezTerm では、Shift+記号のキーが SHIFT 修飾付きで届きます（英字は修飾が外れて届きます）。そのため、tmux の pane 分割（`%` と `"`）に割り当てた LEADER のキーが効きませんでした。

そこで、LEADER のキー割り当ては `LEADER` と `LEADER|SHIFT` の両方で定義するようにしました。

<!-- TODO: 両方定義して pane 分割が効くようになったか確認して書く -->

<!-- TODO: WezTerm のキー割り当て設定の該当部分をコードブロックで載せる -->

キーがどう届いているかは、WezTerm の設定に `debug_key_events = true` を一時的に入れると、ログ（`%USERPROFILE%\.local\share\wezterm\`）で確かめられます。

### tmux まわり

- tmux は `mouse on` にしています。WezTerm 標準の選択やリンクを開く操作は、Shift+クリック / Shift+ドラッグで行います
- OSC 8 のリンクを端末まで通すには、tmux の `terminal-features` に `hyperlinks` が必要です
- 代替スクリーンで描画するアプリは tmux の履歴に残らず、copy-mode でさかのぼれません。Claude Code は `"tui": "default"` にして、tmux の履歴でスクロールしています

<!-- TODO: tmux.conf の該当行をコードブロックで載せる -->

### Windows と WSL の行き来

- Windows 側で作ったファイル（`.wezterm.lua`）は改行コードが CRLF になります。WSL から内容を比べるときは改行コードを無視します
- `cmd.exe` の出力は、ユーザー名に ASCII 以外の文字があると文字化けします。`powershell.exe` で UTF-8 を指定して取ります

<!-- TODO: powershell.exe で UTF-8 を指定するコマンド例を載せる -->

### mise への移行

- `~/.gitconfig` の `credential.helper` に、apt で入れた gh のパス（`/usr/bin/gh`）が直書きされていました。apt の gh を消す前に `!gh auth git-credential` に書き換えます
- 既存の環境では、`mise install` を済ませてから apt / brew の旧版を消します
- tmux のポップアップなど非対話のプロセスは `.zshenv` しか読みません。PATH の設定を `.zshrc` だけに書かないようにします

## まとめ

WSL2 に dotfiles を持ち込んだときにハマったのは、次の点でした。

- apt の通信は IPv4 に固定して通るようになりました
- `~/.config` にまとめても、ホーム直下から読まれるファイルにはシンボリックリンクが必要です
- Windows の WezTerm では Shift+記号が SHIFT 修飾付きで届くので、キー割り当てを両方で定義します
- tmux・Windows との行き来・mise への移行にも、それぞれ小さな落とし穴があります

<!-- TODO: 締めの一文（今後やりたいこと・読者への一言）を足す -->
