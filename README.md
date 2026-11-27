<p align="center">
  <img src="https://block-suite.net/assets/logo/icon-128.png" width="84" height="84" alt="Block Suite logo">
</p>

<h1 align="center">Block Suite</h1>

<h3 align="center">Moderation.&nbsp; <em>All of it.</em></h3>

<p align="center">
  <a href="https://block-suite.net/download">Download</a> &nbsp;·&nbsp;
  <a href="https://block-suite.net/wiki/">Wiki</a> &nbsp;·&nbsp;
  <a href="#modules">Modules</a> &nbsp;·&nbsp;
  <a href="https://discord.gg/8PtwWXnT5w">Discord</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/available%20now-Windows%20%7C%20Linux-22c55e" alt="Available now on Windows and Linux">
  <img src="https://img.shields.io/badge/license-AGPL--3.0-3b82f6" alt="License: AGPL-3.0">
  <img src="https://img.shields.io/badge/free-to%20use-eab308" alt="Free to use">
</p>

<p align="center">
  Block Suite is a desktop suite for moderating Minecraft servers in every aspect:<br>
  who connects, what they say, and what runs inside the game, including the hard parts<br>
  other tools leave out. Everything runs on your own machine. Your world, your data, your rules.
</p>

<p align="center">
  <img src="https://block-suite.net/assets/img/hero.png" width="880" alt="Block Suite app overview">
</p>

<hr>

<h2 align="center" id="modules">One suite. Every side of moderation.</h2>

<p align="center">Each module covers one side of running a server. Two modules are live today.</p>

<table>
<tr>
<td width="50%" valign="top">

### 01 &nbsp;Reverse Proxy

<img src="https://block-suite.net/assets/img/module-reverse-proxy.png" width="100%" alt="Reverse Proxy module">

Reach your server at `yourname.mineroute.net`. No port forwarding, no exposed home IP: the proxy is managed for you.

<a href="https://block-suite.net/wiki/reverse-proxy">Read the guide</a>

</td>
<td width="50%" valign="top">

### 02 &nbsp;Mod Injector

<img src="https://block-suite.net/assets/img/module-fabric-injector.png" width="100%" alt="Mod Injector module">

Add Block Suite moderation code to a mod, so moderation runs inside the game.

<a href="https://block-suite.net/wiki/mod-injector">Read the guide</a>

</td>
</tr>
</table>

<p align="center"><sub>More modules (Network Scanner, Fake Server, Plugin Injector) ship as app updates, no reinstall needed.</sub></p>

<hr>

<h2 align="center">Live Capture, in every module</h2>

<p align="center">
  Whatever module you run, Block Suite streams what happens on your server into one live feed:<br>
  the record you moderate from. Joins, disconnects, chat, commands (per your capture policy),<br>
  and anything you mark as of interest.
</p>

<p align="center">
  <img src="https://block-suite.net/assets/img/live-capture.png" width="820" alt="Live Capture feed and player profile">
</p>

<p align="center"><a href="https://block-suite.net/wiki/live-capture">How Live Capture works</a></p>

<hr>

<h2 align="center">Up and running in minutes</h2>

<table>
<tr>
<td width="33%" valign="top" align="center">

**Install and sign in**

Download the app and sign in with Discord. One click, no password to remember.

</td>
<td width="33%" valign="top" align="center">

**Pick your modules**

Turn on what your server needs. Each module is self-contained and works on its own.

</td>
<td width="33%" valign="top" align="center">

**Moderate from one place**

Players, chat, commands and actions, all in one window, as it happens.

</td>
</tr>
</table>

<hr>

## Install from the website

The easiest way to run Block Suite is the prebuilt app. It is free, for Windows and Linux.

- Windows 10 or 11, 64-bit: [Download the installer (.exe)](https://api.mineroute.net/updates/BlockSuite-Setup-latest.exe)
- Linux x86-64: [Download the AppImage](https://api.mineroute.net/updates/BlockSuite-latest.AppImage), then run `chmod +x` on it first

Or open the download page: https://block-suite.net/download

After install, sign in with Discord (one click, no password), turn on the modules your server needs, and moderate from one window.

> The builds are currently unsigned. On Windows, SmartScreen may warn on first run; choose "More info" then "Run anyway".

## Build from source

Requirements:

- Node `>=24`
- pnpm (provided via corepack)

```sh
corepack enable
pnpm install
pnpm build        # build every package (turbo)
pnpm test         # run the test suites
pnpm typecheck    # type-check every package
```

Run the desktop app in development:

```sh
pnpm --filter @blocksuite2/desktop dev
```

> Block Suite is a client for a hosted service. A source build talks to `https://api.mineroute.net` and is not a standalone product; it will not function without the hosted service.

## What is in this repository

This repository holds the client side only:

- `apps/desktop`: the Electron, React, and TypeScript desktop app.
- `packages/protocol`: the tunnel wire protocol (shared types and opcodes).
- `packages/contracts`: the API types shared between the app and the hosted control plane.

The following are **not** part of this repository and remain proprietary: the control plane (authentication, domain ownership, token issuance, persistence), the hosted relay on `mineroute.net`, the Velocity plugin, and the Mod Injector payload. The app fetches the prebuilt plugin and payload at runtime; their source is not distributed.

## License

The client code in this repository is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See [`LICENSE`](./LICENSE). The proprietary components listed above are not covered by this license and are not redistributable.

## Community

<p align="center">
  <a href="https://discord.gg/8PtwWXnT5w"><img src="https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white" alt="Join the Discord"></a>
</p>

<p align="center"><sub>Not affiliated with Mojang or Microsoft.</sub></p>
