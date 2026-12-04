---
title: "イカした開発環境をWSL2 + dotfilesで構築したときのハマりどころ(WezTerm, zsh, tmux)"
emoji: "🐙"
type: "tech" # tech: 技術記事 / idea: アイデア
topics: ["wsl2", "wezterm", "tmux", "dotfiles", "claudecode"]
published: false
---

## Introduction

https://zenn.dev/monicle/articles/59ff479ae51c66

こちらの記事を参考にWindowsのWSL2にdotfilesを持ち込んで開発環境を構築した際のハマったことと直し方をまとめました。

macOSなどで使っているdotfilesをWSL2でも使いたい方が同じところでハマらずに済むように書いていますので、参考にしてみてください。

https://github.com/tkwsa/dotfiles

## 構成

- OS: Windows + WSL2（Ubuntu 24.04）
- 端末: WezTerm
- dotfiles: macOSと共有し、WSLでは `~/.config` にclone
- ツール管理: CLIツールとランタイムはmiseに寄せています

## ハマりどころ

### WSL2でUbuntuをインストールできない

初めに詰まったところはUbuntuのインストールです。

PowerShellからインストールをしようとした際に仮想化が有効になっていないというエラーメッセージが出力され、エラーメッセージの推奨コマンドを打って再度インストールを試みてもダメでした。

原因はBIOSでCPUの仮想化支援機能が無効になっていたことでした。

1. Windowsを再起動してBIOSを開く
2. CPUの仮想化支援機能を有効に
3. 設定を保存して再起動

これでUbuntuをインストールできました。

インストールされたディストリビューション名は次のコマンドで確認できます（この環境では `Ubuntu-24.04`）。後のWezTermの設定で使います。

```powershell
wsl -l -v
```

### WezTermからUbuntuに入る方法がわからない

UbuntuをインストールできたのでWezTermを起動してみましたが、表示されたのはPowerShell味溢れた画面。

WezTermからUbuntuを起動するには、`%USERPROFILE%\.wezterm.lua` にてUbuntuを指定する必要がありました。

```lua:.wezterm.lua
local wezterm = require 'wezterm'
local config = wezterm.config_builder()

-- WezTerm はインストール済みのディストリビューションを WSL:<ディストリビューション名> というドメインで自動登録する
-- ディストリビューション名は wsl -l -v で確認した名前に合わせる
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

原因はよく調べてないですが、IPv6側の経路がうまく通っていなかったのかもしれません。動いたので良し！

### シンボリックリンクの配置

dotfilesをXDG Base Directory Specification(XDG_CONFIG_HOME)に則って `~/.config` にまとめても、`.zshenv`, `.zshrc`, `.claude` はホーム直下から読まれます。

そのためホームからのシンボリックリンクが必要でした。

- `~/.zshenv` → `~/.config/zsh/.zshenv`
- `~/.zshrc` → `~/.config/zsh/.zshrc`
- `~/.claude` → `~/.config/claude`

リンクはセットアップスクリプトでまとめて張っています。また、`.zshenv` で `XDG_CONFIG_HOME=${HOME}/.config` を設定しています。

### dotfilesのWezTermの設定の読み込み方がわからない

`~/.config` を設定したのでWezTermの設定もそこを読んで欲しかったので、前述した `%USERPROFILE%\.wezterm.lua` を修正しました。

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

`%USERPROFILE%\.wezterm.lua` は読み込むだけになるので、先ほど書いた `default_domain` の指定はdotfiles側の `wezterm.lua` に移しています。dotfilesはmacOSと共有しているので、Windowsのときだけ指定します（macOSにはWSLのドメインが無いため）。

あわせてWezTerm起動時にtmuxも起動するようにしています。macOSでは `config.default_prog` にtmuxを指定すれば済みますが、WSLのドメインでは `config.default_prog` が使われないため、各ドメインの `default_prog` に指定する必要がありました。

```lua:wezterm.lua
-- wezterm.lua の一部を抜粋（wezterm と config は定義済みの前提）
-- -u: ロケール未設定でも UTF-8 扱いにする（日本語が _ で表示されるのを防ぐ）
local tmux_cmd = { 'tmux', '-u', 'new-session' }

if wezterm.target_triple:find('windows') then
  -- WSL ドメインでは config.default_prog が使われないので、ドメインごとに指定する
  local wsl_domains = wezterm.default_wsl_domains()
  for _, domain in ipairs(wsl_domains) do
    domain.default_prog = tmux_cmd
    domain.default_cwd = '~'
  end
  config.wsl_domains = wsl_domains
  config.default_domain = 'WSL:Ubuntu-24.04'
elseif wezterm.target_triple:find('darwin') then
  -- GUI から起動した WezTerm には Homebrew の PATH が通っていないのでフルパスで指定する
  tmux_cmd[1] = '/opt/homebrew/bin/tmux'
  config.default_prog = tmux_cmd
else
  config.default_prog = tmux_cmd
end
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

tmuxの操作はWezTermのリーダーキー（LEADER）から送っています。LEADERは `Ctrl+,` に割り当て、押したあとのキーをtmuxのprefix（ `Ctrl+t` ）付きで送る仕組みです。

ところが、このうちpane分割（`%` と `"`）のキーだけが効きませんでした。

原因はWindowsのWezTermでは `Shift+記号` のキーがSHIFT修飾付きで届くことでした（英字は修飾が外れて届きます）。

キー割り当てを `LEADER` と `LEADER|SHIFT` の両方で定義したところpane分割が効くようになりました。

macOSでは修飾なしで届くので両方を定義しておけば同じ設定を共有できます。

```lua:keybinds.lua
-- config.keys の一部を抜粋（local act = wezterm.action が前提）
-- " も同じように LEADER と LEADER|SHIFT の両方で定義している
-- LEADER のあとに % で、tmux の prefix（Ctrl+t = \x14）付きの % を送る
{ key = '%', mods = 'LEADER', action = act.SendString('\x14%') },
{ key = '%', mods = 'LEADER|SHIFT', action = act.SendString('\x14%') },
```

キーがどう届いているかはWezTermの設定に `debug_key_events = true` を一時的に入れるとログ（`%USERPROFILE%\.local\share\wezterm\`）で確かめられます。

### Claude Code上のスクロールが1行しかできない

前述のとおりWezTerm起動時にtmuxも起動するようにしているのですが、Claude Codeを起動した際に1行しかスクロールできませんでした。

Claude Codeの設定ファイル（`~/.claude/settings.json`）で `"tui": "default"` にすることでtmux上の履歴を遡るようにしてスクロールできるようにしました。

```json:settings.json
{
  "tui": "default"
}
```

また、マウスでスクロールできるようにも設定しています。

```bash:tmux.conf
set-option -g mouse on
```

## まとめ

WSL2にdotfilesを持ち込んだときにハマったのは以下の点でした。

- WSL2インストールにはCPUの仮想化を有効化
- WezTermからWSLに入るには `default_domain` を指定
- aptの通信はIPv4固定して通す
- `~/.config` にまとめてもホーム直下から読まれるファイルにはシンボリックリンクが必要
- WezTermの設定は `%USERPROFILE%\.wezterm.lua` からdotfiles側を `dofile` で読み込む
- WSLのドメインでtmuxを自動起動するにはドメインごとの `default_prog` に指定
- macOSから持ち込んだlocaleの指定はUbuntu側で事前生成
- WindowsのWezTermでは `Shift+記号` がSHIFT修飾付きで届く
- Claude Codeはtuiをdefaultに

WSL2に同様の環境を構築される方の参考になればうれしいです。

君もイカしたTerminal環境で開発してみなイカ？🦑
