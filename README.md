<div align="center">

<a href="https://jauzin23.github.io/MassDesk/">
  <img src="apps/desktop/public/massdesk-app-icon.svg" alt="MassDesk logo" width="112" />
</a>

<h1 align="center">MassDesk</h1>

<p align="center">
  <strong>A portable Windows app for downloading and activating Microsoft products using Massgrave's tools.</strong>
</p>

<p align="center">
  <a href="https://github.com/jauzin23/MassDesk/releases"><img src="https://img.shields.io/github/package-json/v/jauzin23/MassDesk?filename=apps/desktop/package.json&style=for-the-badge&logo=github&logoColor=white&label=Version&labelColor=111113&color=2563EB" alt="Version v0.1.0" height="30" /></a>
  <a href="https://github.com/jauzin23/MassDesk/commits/main"><img src="https://img.shields.io/github/last-commit/jauzin23/MassDesk?style=for-the-badge&logo=git&logoColor=white&label=Updated&labelColor=111113&color=2563EB" alt="Last Commit" height="30" /></a>
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-v2-1E293B?style=for-the-badge&logo=tauri&logoColor=24C8D8&labelColor=111113" alt="Built with Tauri v2" height="30" /></a>
  <a href="rust-toolchain.toml"><img src="https://img.shields.io/badge/Rust-1.92-1E293B?style=for-the-badge&logo=rust&logoColor=F97316&labelColor=111113" alt="Rust 1.92" height="30" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-2563EB?style=for-the-badge&logo=gnu&logoColor=white&labelColor=111113" alt="License GPL-3.0" height="30" /></a>
</p>

<br />

<img src="apps/website/public/showcase/massdesk-catalog-dark-en.png" alt="MassDesk catalog screen showing Office 365 and Office suites" width="860" />

</div>

If you're already comfortable grabbing links from [massgrave.dev](https://massgrave.dev) and running PowerShell commands yourself, stick to Massgrave. I built MassDesk to make these tools more accessible to people who aren't comfortable using the command line.

## Features

MassDesk pulls its Office catalog from Massgrave, allowing you to browse the available Office versions, choose your language and edition, and download the installers directly from the app.

- Pause and resume downloads, even after closing the app.
- Automatically mount `.img` files, launch Microsoft's own setup and remove temporary files once installation finishes.
- Detect existing Office installations, even those installed outside MassDesk.
- Manage Office (`Ohook`) and Windows (`HWID`) activation and check activation status without opening a terminal window.

The app is currently available in English and European Portuguese (pt-PT).

<div align="center">

<p align="center">
  <img src=".github/screenshots/massdesk-product-dark-en.png" alt="MassDesk product detail screen showing Office 2024 download options and included apps" width="860" />
  <br />
</p>

<p align="center">
  <img src=".github/screenshots/massdesk-downloads-dark-en.png" alt="MassDesk downloads queue showing an active download and a completed installer ready to run" width="860" />
  <br />
</p>

<p align="center">
  <img src=".github/screenshots/massdesk-activation-dark-en.png" alt="MassDesk activation screen showing detected Office and Windows status with Ohook and HWID controls" width="860" />
  <br />
</p>

</div>

## Download & Usage

Grab the portable executable from the [latest release](https://github.com/jauzin23/MassDesk/releases/latest).

Windows (10 or 11) is required.

> [!IMPORTANT]
> MassDesk is currently unsigned, so Windows SmartScreen may display a warning when you first open it. Make sure you've downloaded the executable from the official repository and verified its integrity before running it.

## Sources

MassDesk is essentially a frontend for Massgrave's tools. It doesn't host any Microsoft installers or modify the original activation scripts.

The Office catalog comes from [Massgrave's public download links](https://massgrave.dev/office_c2r_links), which point to official Microsoft `.exe` and `.img` files. The activation functionality relies on [Microsoft Activation Scripts](https://github.com/massgravel/Microsoft-Activation-Scripts) and [Check Activation Status](https://github.com/gravesoft/CAS).

Before running `MAS_AIO.cmd` or `CAS`, MassDesk checks the file size and SHA-256 hash against the pinned commit in [upstream-manifest.json](apps/desktop/src-tauri/resources/upstream-manifest.json), then runs it elevated with the standard unattended switch (`/Ohook /S` or `/HWID-NoEditionChange /S`). Tagged releases are built directly in GitHub Actions from this repo with `SHA256SUMS.txt` and a VirusTotal link attached.

## Build from Source

You'll need Windows 10 or 11, Node.js and Rust `1.92.0` (defined in [rust-toolchain.toml](rust-toolchain.toml)).

From the root of the repository, run:

```powershell
cd apps/desktop
npm ci
npm run tauri build
```

You'll find the standalone executable at `apps/desktop/src-tauri/target/release/MassDesk.exe`.

If you want to run the app locally for development:

```powershell
npm run tauri dev
```

You can also run the frontend and Rust tests with:

```powershell
npm test
npm run test:rust
```

## Contributing

If you run into any bugs or have something you'd like to see added, feel free to [open an issue](https://github.com/jauzin23/MassDesk/issues). Pull requests are welcome too.

<a href="https://github.com/jauzin23/MassDesk/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=jauzin23/MassDesk" alt="MassDesk contributors" />
</a>

## License

MassDesk is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE), the same license used by [Microsoft Activation Scripts](https://github.com/massgravel/Microsoft-Activation-Scripts).
