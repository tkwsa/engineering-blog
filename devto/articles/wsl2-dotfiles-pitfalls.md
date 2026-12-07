---
title: "Pitfalls I Hit Building a Slick Dev Environment with WSL2 + dotfiles (WezTerm, zsh, tmux)"
published: true
description: "What tripped me up bringing my macOS dotfiles to WSL2 with WezTerm, zsh and tmux, and how I fixed each one."
tags: wsl, wezterm, tmux, dotfiles
---

*This article was originally written in Japanese on [Zenn](https://zenn.dev/tkwsa/articles/wsl2-dotfiles-pitfalls).*

## Introduction

This is a write-up of the problems I ran into, and how I fixed them, when I brought my dotfiles over to WSL2 on Windows and set up a development environment there.

If you want to reuse the dotfiles you already use on macOS (or elsewhere) on WSL2, I hope this saves you from getting stuck in the same places.

https://github.com/tkwsa/dotfiles

## Setup

- OS: Windows + WSL2 (Ubuntu 24.04)
- Terminal: WezTerm
- dotfiles: Shared with macOS; on WSL they are cloned into `~/.config`
- Tool management: CLI tools and runtimes are managed with mise

## Pitfalls

### Ubuntu would not install on WSL2

The first thing I got stuck on was installing Ubuntu.

When I tried to install it from PowerShell, I got an error saying virtualization was not enabled. Running the command suggested in the error message and retrying the install did not help either.

The cause was that the CPU's virtualization support was disabled in the BIOS.

1. Restart Windows and enter the BIOS/UEFI setup
2. Enable the CPU's virtualization support
3. Save the settings and restart

After that, Ubuntu installed fine.

You can check the name of the installed distribution with the following command (in my environment it is `Ubuntu-24.04`). You will need it later in the WezTerm configuration.

```powershell
wsl -l -v
```

### I could not figure out how to get into Ubuntu from WezTerm

With Ubuntu installed, I launched WezTerm, only to be greeted by a screen full of PowerShell vibes.

To start Ubuntu from WezTerm, you need to specify it in `%USERPROFILE%\.wezterm.lua`.

```lua
-- %USERPROFILE%\.wezterm.lua
local wezterm = require 'wezterm'
local config = wezterm.config_builder()

-- WezTerm automatically registers each installed distribution as a domain named WSL:<distribution name>
-- Use the distribution name you saw in wsl -l -v
config.default_domain = 'WSL:Ubuntu-24.04'

return config
```

### apt could not reach the network

During the initial Ubuntu setup, I ran `sudo apt update` and it just hung waiting for a response.

I interrupted it and reran it restricted to IPv4, and it went through right away.

```bash
sudo apt -o Acquire::ForceIPv4=true update
```

Adding the option every time is a hassle, so I put it in an APT config file to always use IPv4.

```bash
echo 'Acquire::ForceIPv4 "true";' | sudo tee /etc/apt/apt.conf.d/99force-ipv4
```

This setting only affects APT, so there is no need to disable IPv6 for all of WSL2. To revert it, delete the file (`sudo rm /etc/apt/apt.conf.d/99force-ipv4`).

I did not dig into the root cause, but the IPv6 route was probably not working properly. It works, so good enough!

### Placing symbolic links

Even if you gather your dotfiles under `~/.config` following the XDG Base Directory Specification (`XDG_CONFIG_HOME`), `.zshenv`, `.zshrc` and `.claude` are still read from your home directory.

So I needed symbolic links from the home directory:

- `~/.zshenv` → `~/.config/zsh/.zshenv`
- `~/.zshrc` → `~/.config/zsh/.zshrc`
- `~/.claude` → `~/.config/claude`

A setup script creates all the links at once. I also set `XDG_CONFIG_HOME=${HOME}/.config` in `.zshenv`.

### I could not figure out how to load the WezTerm config from my dotfiles

Since my config now lives in `~/.config`, I wanted WezTerm to read its config from there too, so I changed the `%USERPROFILE%\.wezterm.lua` mentioned above.

```lua
-- %USERPROFILE%\.wezterm.lua
local wezterm = require 'wezterm'

-- Replace <distro> and ... with your own environment (distribution name and home path)
local config_dir = [[\\wsl.localhost\<distro>\...\.config\wezterm]]

package.path = config_dir .. '/?.lua;'
  .. config_dir .. '/?/init.lua;'
  .. package.path

local config = dofile(config_dir .. '/wezterm.lua')

return config
```

Since `%USERPROFILE%\.wezterm.lua` now only loads the real config, I moved the `default_domain` setting from earlier into `wezterm.lua` in my dotfiles. My dotfiles are shared with macOS, so it is only set on Windows (macOS has no WSL domain).

I also made WezTerm start tmux on launch. On macOS, setting tmux in `config.default_prog` is enough, but WSL domains do not use `config.default_prog`, so I had to set it in each domain's `default_prog`.

```lua
-- Excerpt from wezterm.lua in my dotfiles (assumes wezterm and config are already defined)
-- -u: treat the locale as UTF-8 even if it is not set (prevents Japanese text from showing up as _)
local tmux_cmd = { 'tmux', '-u', 'new-session' }

if wezterm.target_triple:find('windows') then
  -- WSL domains do not use config.default_prog, so set it per domain
  local wsl_domains = wezterm.default_wsl_domains()
  for _, domain in ipairs(wsl_domains) do
    domain.default_prog = tmux_cmd
    domain.default_cwd = '~'
  end
  config.wsl_domains = wsl_domains
  config.default_domain = 'WSL:Ubuntu-24.04'
elseif wezterm.target_triple:find('darwin') then
  -- WezTerm launched from the GUI does not have Homebrew on its PATH, so use the full path
  tmux_cmd[1] = '/opt/homebrew/bin/tmux'
  config.default_prog = tmux_cmd
else
  config.default_prog = tmux_cmd
end
```

### The locale was not generated

The `.zshenv` in my dotfiles sets `LANG` and friends to `en_US.UTF-8`, but that locale had not been generated on Ubuntu, so I got an error every time the shell started.

Generating it fixed the problem.

```bash
sudo apt install -y locales
sudo locale-gen en_US.UTF-8
```

If `locale -a` lists `en_US.utf8`, the locale has been generated.

### tmux pane splitting did not work

I send tmux commands through WezTerm's leader key (LEADER). LEADER is mapped to `Ctrl+,`, and the key pressed after it is sent to tmux with the tmux prefix (`Ctrl+t`) in front.

However, only the pane-split keys (`%` and `"`) did not work.

The cause was that WezTerm on Windows delivers `Shift+symbol` keys with the SHIFT modifier attached (letters arrive with the modifier stripped).

Defining the key bindings for both `LEADER` and `LEADER|SHIFT` made pane splitting work.

On macOS these keys arrive without the modifier, so defining both lets me share the same config.

```lua
-- Excerpt from config.keys in keybinds.lua (assumes local act = wezterm.action)
-- " is also defined for both LEADER and LEADER|SHIFT in the same way
-- LEADER then % sends % with the tmux prefix (Ctrl+t = \x14)
{ key = '%', mods = 'LEADER', action = act.SendString('\x14%') },
{ key = '%', mods = 'LEADER|SHIFT', action = act.SendString('\x14%') },
```

To see how keys actually arrive, temporarily add `debug_key_events = true` to your WezTerm config and check the logs (in `%USERPROFILE%\.local\share\wezterm\`).

### Claude Code could only scroll one line

As mentioned above, WezTerm starts tmux on launch, and when I ran Claude Code inside it, I could only scroll one line.

Setting `"tui": "default"` in the Claude Code settings file (`~/.claude/settings.json`) made it use tmux's scrollback history, so scrolling works.

```json
{
  "tui": "default"
}
```

I also enabled mouse scrolling in `tmux.conf`:

```bash
set-option -g mouse on
```

## Summary

Here is what tripped me up when bringing my dotfiles to WSL2:

- Enable CPU virtualization to install WSL2
- Set `default_domain` to get into WSL from WezTerm
- Force apt to use IPv4 to get it talking to the network
- Files read from the home directory need symbolic links even if everything lives in `~/.config`
- Load the WezTerm config from your dotfiles with `dofile` in `%USERPROFILE%\.wezterm.lua`
- To auto-start tmux in a WSL domain, set it in each domain's `default_prog`
- Pre-generate on Ubuntu the locale your macOS dotfiles expect
- WezTerm on Windows delivers `Shift+symbol` with the SHIFT modifier
- Set Claude Code's `tui` setting to `default`

I hope this helps anyone setting up a similar environment on WSL2.

Why not give a slick terminal setup a try yourself? 🦑
