---
title: "イカした開発環境をWSL2+dotfilesで構築したときのハマりどころ(wezterm, zsh, starship, neovim)"
emoji: "🐙"
type: "tech" # tech: 技術記事 / idea: アイデア
topics: ["wsl2", "neovim", "wezterm", "tmux", "zsh"]
published: false
---

## Introduction

https://zenn.dev/monicle/articles/59ff479ae51c66

こちらの記事を参考にWindowsのWSL2にdotfilesを持ち込んで開発環境を構築した際のハマったことと直し方をまとめました。

macOSなどで使っているdotfilesをWSL2でも使いたい方が同じところでハマらずに済むように書いていますので、参考にしてみてください。

https://github.com/tkwsa/dotfiles

## 構成

- OS: Windows+WSL2（Ubuntu 24.04）
- 端末: WezTerm
- dotfiles: macOSと共有し、WSLでは `~/.config` にclone
- ツール管理: CLIツールとランタイムはmiseに寄せています

## ハマりどころ

### WSL2でUbuntuをインストールできない

初めに詰まったところはUbuntuのインストールです。

powershellからインストールをしようとした際に仮想化が有効になっていないというエラーメッセージが出力され、エラーメッセージの推奨コマンドを打って再度インストールを試みてもダメでした。

原因はBIOSでCPUの仮想化支援機能が無効になっていたことでした。

1. Windowsを再起動してBIOSを開く
2. CPUの仮想化支援機能を有効に
3. 設定を保存して再起動

これでUbuntuをインストールできました。

```powershell
wsl -l -v
```

### weztermからUbuntuに入る方法がわからない

Ubuntuをインストールできたのでweztermを起動してみましたが、表示されたのはpowershell味溢れた画面。

WezTermからUbuntuを起動するには、`%USERPROFILE%\.wezterm.lua` にてUbuntuを指定する必要がありました。

```lua:.wezterm.lua
local wezterm = require 'wezterm'
local config = wezterm.config_builder()

config.wsl+domains = {
  {
    name = 'WSL:Ubuntu',
    distribution = 'Ubuntu',
    default_cwd = '~',
  }
}

config.default_domain = 'WSL:Ubuntu-24.04'

return config

```

### aptが通信できない

Ubuntuの初期セットアップで `sudo apt update` を実行したところ、応答待ちのまま止まって進まなくなりました。

いったん中断しIPv4に限定して実行し直したところすぐに進み始めました。

```bash
sudo apt -o Acquire::ForceIPv4=true update
```

毎回オプションを付けるのは面倒なので、APTの設定ファイルに書いて常にIPv4を使うようにしています。

```bash
echo 'Acquire::ForceIPv4 "true";' | sudo tee /etc/apt/apt.conf.d/99force-ipv4
```

この設定はAPTにだけ効くので、WSL2全体でIPv6を無効にする必要はありません。元に戻すときはこのファイルを削除します（`sudo rm /etc/apt/apt.conf.d/99force-ipv4`）。

原因はよく調べてないですが、動いたので良し！

### シンボリックリンクの配置

dotfilesをXDG Base Directory Specification(XDG_CONFIG_HOME)に則って `~/.config` にまとめても、`.zshenv`, `.zshrc`, `.claude` はホーム直下から読まれます。

そのためホームからのシンボリックリンクが必要でした。

- `~/.zshenv` → `~/.config/zsh/.zshenv`
- `~/.zshrc` → `~/.config/zsh/.zshrc`
- `~/.claude` → `~/.config/claude`

リンクはセットアップスクリプトでまとめて張っています。また、`.zshenv` で `XDG_CONFIG_HOME=${HOME}/.config` を設定しています。

### dotfilesのweztermの設定の読み込み方がわからない

`~/.config` を設定したのでweztermの設定もそこを読んで欲しかったので、前述した `%USERPROFILE%\.wezterm.lua` を修正しました。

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

### localeが生成されていない

dotfilesの `.zshenv` では `LANG` などに `en_US.UTF-8` を指定していますが、Ubuntu側でこのlocaleが生成されておらず、シェルの起動時にエラーが出ました。

生成することで解消しました。

```bash
sudo apt install -y locales
sudo locale-gen en_US.UTF-8
```

`locale -a` に `en_US.utf8` が出れば生成できています。

### tmuxのpane分割ができない

tmuxのpane分割（`%` と `"`）に割り当てたLEADERのキーが効きませんでした。

原因はWindowsのWezTermでは `Shift+記号` のキーがSHIFT修飾付きで届くことでした（英字は修飾が外れて届きます）。

LEADERはWezTermのリーダーキーで `Ctrl+,` に割り当て、押したあとのキーをtmuxのprefix（ `Ctrl+t` ）付きで送るようにしています。

LEADERのキー割り当てを `LEADER` と `LEADER|SHIFT` の両方で定義したところpane分割が効くようになりました。

macOSでは修飾なしで届くので両方を定義しておけば同じ設定を共有できます。

```lua:keybinds.lua
-- LEADER のあとに % で、tmux の prefix（Ctrl+t = \x14）付きの % を送る
{ key = '%', mods = 'LEADER', action = act.SendString('\x14%') },
{ key = '%', mods = 'LEADER|SHIFT', action = act.SendString('\x14%') },
```

キーがどう届いているかはWezTermの設定に `debug_key_events = true` を一時的に入れるとログ（`%USERPROFILE%\.local\share\wezterm\`）で確かめられます。

### ClaudeCode上のスクロールが1行しかできない

Wezterm起動時にtmuxも起動するようにしているのですが、ClaudeCodeを起動した際に画面スクロールができなくなっていました。

ClaudeCodeの設定で `"tui": "default"` にすることでtmux上の履歴を遡るようにしてスクロールできるようにしました。

また、マウスでスクロールできるようにも設定しています。

```bash:tmux.conf
set-option -g mouse on
```

## まとめ

WSL2にdotfilesを持ち込んだときにハマったのは以下の点でした。

- WSL2インストールにはCPUの仮想化を有効化
- aptの通信はIPv4固定して通す
- `~/.config` にまとめてもホーム直下から読まれるファイルにはシンボリックリンクが必要
- macOSから持ち込んだlocaleの指定はUbuntu側で事前生成
- WindowsのWezTermでは `Shift+記号` がSHIFT修飾付きで届く
- ClaudeCodeはtuiをdefaultに

WSL2に同様の環境を構築される方の参考になればうれしいです。

君もイカしたTerminal環境で開発してみたイカ？🦑
