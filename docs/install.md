[Cellfolio](../README.md) · [User guide](guide.md) · [What changed](https://github.com/Jetzu/Cellfolio/releases/latest) · [Licenses](credits.md)

# Install Cellfolio

Choose one installer from either repository. Both columns offer the same files. You do not need a terminal, a separate language model or a scientific computing environment. The full editor runs on your computer. The files are large because the installers include the artwork, local assistant and analysis engine.

| System | [Jetzu](https://github.com/Jetzu/Cellfolio/releases/latest) | [AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases/latest) | Install |
| --- | --- | --- | --- |
| macOS 14+ | [Apple silicon](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Apple-silicon.dmg) · [Intel](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Intel.dmg) | [Apple silicon](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-macOS-Apple-silicon.dmg) · [Intel](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-macOS-Intel.dmg) | Open the disk image and drag Cellfolio to Applications. |
| Windows | [x64 installer](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Windows-x64.exe) | [x64 installer](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Windows-x64.exe) | Run the installer and open Cellfolio from Start. |
| Linux · DEB | [x64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-amd64.deb) · [ARM64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-arm64.deb) | [x64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-amd64.deb) · [ARM64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-arm64.deb) | Open the package and choose **Install**. |
| Linux · RPM | [x64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-x86_64.rpm) · [ARM64](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-aarch64.rpm) | [x64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-x86_64.rpm) · [ARM64](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/Cellfolio-Linux-aarch64.rpm) | Open the package and choose **Install**. |

The source archives on each release page are for developers. For a specific version, open the release history on [Jetzu](https://github.com/Jetzu/Cellfolio/releases) or [AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases). The checksum lists from [Jetzu](https://github.com/Jetzu/Cellfolio/releases/latest/download/SHA256SUMS.txt) and [AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases/latest/download/SHA256SUMS.txt) contain the SHA-256 digest of each installer.

**Looking for 3.6.0?** Get the [3.6.0 installers on AI-PD-Lab](https://github.com/AI-PD-Lab/Cellfolio/releases/tag/v3.6.0) or [on Jetzu](https://github.com/Jetzu/Cellfolio/releases/tag/v3.6.0). For all included 3.6 tools, use macOS 14 or later on Apple silicon and macOS 15 or later on Intel.

## Choose a download

### Mac

Use macOS 14 or later on Apple silicon or Intel. The editor, science tools and built-in assistant are included in both downloads.

In the Apple menu, open **About This Mac**. If the **Chip** name begins with Apple M, get [Apple silicon](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Apple-silicon.dmg). If **Processor** says Intel, get [Intel](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-macOS-Intel.dmg).

1. Open the downloaded `.dmg`.
2. Drag **Cellfolio** onto **Applications** in the window. Wait until copying finishes.
3. Eject **Install Cellfolio**. Open **Applications** and double-click **Cellfolio**.

### Windows

Use the [Windows installer](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Windows-x64.exe) on a PC with an x64 processor. The installer requires Windows 10 build 19041 or later. Look under **Settings → System → About → System type** to check. This release has no native Windows ARM build.

1. Open `Cellfolio-Windows-x64.exe` from Downloads.
2. Follow the prompts. You can add a desktop shortcut. The default installation is for your account.
3. Open **Cellfolio** from the Start menu.

### Linux

Pick your distribution’s package format. Use the x64 column for most Intel and AMD computers. ARM64 is also called AArch64. The packages use the system desktop libraries and need glibc 2.35 or later.

| Package family | x64 | ARM64 |
| --- | --- | --- |
| Debian or Ubuntu | [amd64.deb](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-amd64.deb) | [arm64.deb](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-arm64.deb) |
| Fedora | [x86_64.rpm](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-x86_64.rpm) | [aarch64.rpm](https://github.com/Jetzu/Cellfolio/releases/latest/download/Cellfolio-Linux-aarch64.rpm) |

1. Double-click the file in Downloads. If an archive viewer opens, use **Open With** and select the desktop’s software installer.
2. Review the package and choose **Install**. The system may ask you to authenticate or download desktop libraries.
3. Find **Cellfolio** in the applications menu.

A desktop package installer with support for local files is required for these steps. Some managed computers only accept packages from approved repositories.

## First open

Use the installer from this repository and check its filename. If a security alert reports malware, file damage or tampering, stop. Keep the system’s protections enabled.

- **Mac.** The app has an ad hoc signature and has not been notarized. If the only issue is an unidentified developer, review the [macOS guidance](https://support.apple.com/en-us/102445). If you trust the download, look for Cellfolio under **System Settings → Privacy & Security** after the first launch attempt. macOS may offer **Open Anyway** for this app.
- **Windows.** The installer has no publisher certificate. Windows may show an [unknown publisher or reputation warning](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation). If device policy blocks installation, ask the device administrator.
- **Linux.** These packages have no distribution signature. The installer may identify a local or untrusted package. Check that the source and version match the release.

## Try a figure

Open **Home → Templates**. The gallery works offline and each project opens in a new draft. You can also [download a separate copy](gallery.md) and open the `.cfpack` directly in Cellfolio.

Search for **Motion along a path** in Templates and open its preview. Double-click the three-frame strip, open **Plots** in Image Lab and choose **Edit scan**. The [walkthrough](guide.md#line-profiles-and-motion) explains the simulated measurements.

For a new diagram, type **Build a figure showing Input → Encoder → Classifier** into chat. Follow up with **Make it a cycle**. Review the preview before inserting it. You can ask a question in the same conversation.

To connect a separate client to saved projects, use **Help → Copy MCP Settings**. See [setup and permissions](mcp.md#desktop). The in-app assistant needs no setup.

## Update or remove

In version 3.7 and later, choose **Help → Check for Updates**. Both editions check the [Jetzu release page](https://github.com/Jetzu/Cellfolio/releases/latest) only when you choose this command. No project content is sent. If a new version is available, choose the installer for this computer. The download opens in your browser. You can also read the release notes or close the window and keep working offline.

Save your work, keep a separate copy of important `.cellfolio` files and quit Cellfolio before updating. Install the new version in the same place. On a Mac choose **Replace** when prompted. On Windows and Linux use the same package family as before.

To remove the application, move Cellfolio out of Applications to the Trash on macOS, use **Settings → Apps → Installed apps** on Windows or choose **Remove** in the Linux software installer. Your saved files and local project collection are stored separately. See [storage and sharing](guide.md#storage-and-sharing).
