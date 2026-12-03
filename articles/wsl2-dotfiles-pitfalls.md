---
title: "WSL2 + dotfiles で開発環境を作ったときのハマりどころ"
emoji: "🐧"
type: "tech" # tech: 技術記事 / idea: アイデア
topics: ["wsl2", "dotfiles", "wezterm", "tmux", "zsh"]
published: false
---

## はじめに

Windows の WSL2 に、macOS と共有している dotfiles を持ち込んで開発環境を作りました。WSL2 のインストールから端末のキー入力まで、いくつかの箇所でつまずいたので、ハマったことと直し方をまとめます。

macOS などで使っている dotfiles を WSL2 でも使いたい方が、同じところでハマらずに済むように書いています。

## 構成

- OS: Windows + WSL2（Ubuntu 24.04）
- 端末: Windows ネイティブの WezTerm。その中で WSL の tmux を動かします
- dotfiles: macOS と共有し、WSL では `~/.config` に clone しています
- ツール管理: CLI ツールとランタイムは mise に寄せています。Python も pyenv をやめて mise で管理しています

Windows 側の WezTerm は、`%USERPROFILE%\.wezterm.lua` にローダーを置き、そこから WSL 上の設定（`\\wsl.localhost\<distro>\...\.config\wezterm`）を読み込む形にしています。

ローダーは、WSL 上の設定ディレクトリを Lua のモジュール検索パスに足してから、本体の `wezterm.lua` を読み込むだけのファイルです。手元ではセットアップスクリプトが WSL 側から生成しています。

```lua:.wezterm.lua
local wezterm = require 'wezterm'

-- <distro> と ... は自分の環境（ディストリビューション名とホームのパス）に置き換える
local config_dir = [[\\wsl.localhost\<distro>\...\.config\wezterm]]

package.path = config_dir .. '/?.lua;'
  .. config_dir .. '/?/init.lua;'
  .. package.path

local config = dofile(config_dir .. '/wezterm.lua')

return config
```

## ハマりどころ

### WSL2 で Ubuntu をインストールできない

最初は WSL2 で Ubuntu をインストールできませんでした。Windows 側で必要な機能を有効にするコマンドを実行しても変わりませんでした。

原因は、UEFI BIOS で CPU の仮想化支援機能が無効になっていたことでした。

1. Windows を再起動して UEFI BIOS を開きます
2. CPU の仮想化支援機能を有効にします（Intel は Intel Virtualization Technology（VT-x）、AMD は SVM Mode）
3. 設定を保存して再起動します

これで Ubuntu をインストールできました。インストールできたかは PowerShell で確かめられます。

```powershell
wsl -l -v
```

Windows の機能を有効にするだけでは足りず、ハードウェア側（BIOS）の設定も必要でした。

### apt が通信できない

Ubuntu の初期セットアップで `sudo apt update` を実行したところ、応答待ちのまま止まって進まなくなりました。

いったん中断し、IPv4 に限定して実行し直すと、すぐに進み始めました。

```bash
sudo apt -o Acquire::ForceIPv4=true update
```

毎回オプションを付けるのは面倒なので、APT の設定ファイルに書いて常に IPv4 を使うようにしました。

```bash
echo 'Acquire::ForceIPv4 "true";' | sudo tee /etc/apt/apt.conf.d/99force-ipv4
```

この設定は APT にだけ効くので、WSL2 全体で IPv6 を無効にする必要はありません。元に戻すときは、このファイルを削除します（`sudo rm /etc/apt/apt.conf.d/99force-ipv4`）。

IPv6 経由の接続がタイムアウトしていたのだと思いますが、原因までは調べていません。根本的な解決ではなく回避策です。

ちなみに、あとで手元のファイルを見たら `FOrceIPv4` と大文字小文字が崩れていました。それでも `apt-config dump` で設定が読み込まれていることを確認できました。apt の設定名は大文字小文字を区別しません。

### シンボリックリンクが必要なもの

dotfiles を `~/.config` にまとめても、`.zshenv`・`.zshrc`・`.claude` はホーム直下から読まれます。そのため、ホームからのシンボリックリンクが必要でした。

- `~/.zshenv` → `~/.config/zsh/.zshenv`
- `~/.zshrc` → `~/.config/zsh/.zshrc`
- `~/.claude` → `~/.config/claude`

リンクはセットアップスクリプトでまとめて張っています。また、`.zshenv` で `XDG_CONFIG_HOME=${HOME}/.config` を設定しています。

### locale が生成されていない

dotfiles の `.zshenv` では `LANG` などに `en_US.UTF-8` を指定していますが、Ubuntu 側でこの locale が生成されておらず、シェルの起動時にエラーが出ました。生成すれば解消します。

```bash
sudo apt install -y locales
sudo locale-gen en_US.UTF-8
```

`locale -a` に `en_US.utf8` が出れば生成できています。

### WezTerm のキー

Windows の WezTerm では、Shift+記号のキーが SHIFT 修飾付きで届きます（英字は修飾が外れて届きます）。そのため、tmux の pane 分割（`%` と `"`）に割り当てた LEADER のキーが効きませんでした。LEADER は WezTerm のリーダーキーで、筆者は Ctrl+, に割り当て、押したあとのキーを tmux の prefix（Ctrl+t）付きで送るようにしています。

LEADER のキー割り当てを `LEADER` と `LEADER|SHIFT` の両方で定義したところ、pane 分割が効くようになりました。macOS では修飾なしで届くので、両方を定義しておけば同じ設定を共有できます。

```lua:keybinds.lua
-- LEADER のあとに % で、tmux の prefix（Ctrl+t = \x14）付きの % を送る
{ key = '%', mods = 'LEADER', action = act.SendString('\x14%') },
{ key = '%', mods = 'LEADER|SHIFT', action = act.SendString('\x14%') },
```

キーがどう届いているかは、WezTerm の設定に `debug_key_events = true` を一時的に入れると、ログ（`%USERPROFILE%\.local\share\wezterm\`）で確かめられます。

### tmux まわり

- tmux は `mouse on` にしています。WezTerm 標準の選択やリンクを開く操作は、Shift+クリック / Shift+ドラッグで行います
- OSC 8 のリンクを端末まで通すには、tmux の `terminal-features` に `hyperlinks` が必要です
- 代替スクリーンで描画するアプリは tmux の履歴に残らず、copy-mode でさかのぼれません。Claude Code は `"tui": "default"` にして、tmux の履歴でスクロールしています

```bash:tmux.conf
set -as terminal-features ",xterm-256color:hyperlinks"
set-option -g mouse on
```

### Windows と WSL の行き来

- Windows 側で編集したファイル（`.wezterm.lua` など）は、改行コードが CRLF になることがあります。WSL から内容を比べるときは改行コードを無視します
- `cmd.exe` の出力は、ユーザー名に ASCII 以外の文字があると文字化けします。`powershell.exe` で UTF-8 を指定して取ります

```bash
powershell.exe -NoProfile -Command \
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:USERPROFILE' | tr -d '\r'
```

### mise への移行

- `~/.gitconfig` の `credential.helper` に、apt で入れた gh のパス（`/usr/bin/gh`）が直書きされていました。apt の gh を消す前に `!gh auth git-credential` に書き換えます
- 既存の環境では、`mise install` を済ませてから apt / brew の旧版を消します
- tmux のポップアップなど非対話のプロセスは `.zshenv` しか読みません。PATH の設定を `.zshrc` だけに書かないようにします
- apt で入れる `fd` は、Ubuntu では `fdfind` という名前になります。apt のまま `fd` として使うならリンクが必要です（`mkdir -p ~/.local/bin && ln -s "$(command -v fdfind)" ~/.local/bin/fd`。`~/.local/bin` が PATH に入っている前提です）。mise で入れれば `fd` の名前で使えるので、今は mise に寄せています

## まとめ

WSL2 に dotfiles を持ち込んだときにハマったのは、次の点でした。

- WSL2 のインストールは、UEFI BIOS で CPU の仮想化を有効にして通りました
- apt の通信は IPv4 に固定して通るようになりました
- `~/.config` にまとめても、ホーム直下から読まれるファイルにはシンボリックリンクが必要です
- macOS から持ち込んだ locale の指定は、Ubuntu 側で生成しておく必要があります
- Windows の WezTerm では Shift+記号が SHIFT 修飾付きで届くので、キー割り当てを両方で定義します
- tmux・Windows との行き来・mise への移行にも、それぞれ小さな落とし穴があります

同じように WSL2 に dotfiles を持ち込む方の参考になればうれしいです。
