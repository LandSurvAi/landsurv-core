# LandsurvConnector Quick Install Guide

## Installation (MSI, auto-load)

1. Download `LandsurvConnector-v<version>.msi`.
2. Run the MSI and approve the administrator prompt.
3. Open Civil 3D 2025 or 2026.
4. The connector loads automatically at startup (no `NETLOAD`). Look for:
   `✓ LandSurv.ai Connector v<version> loaded.`
5. Type `LANDSURVAI` at the Civil 3D command line to connect.

The MSI installs to:
`C:\Program Files\Autodesk\ApplicationPlugins\LandsurvConnector.bundle\`

## Manual fallback (DLL zip)

1. Download `LandsurvConnector-v<version>-dll.zip`, unblock it, and extract it.
2. In Civil 3D, type `NETLOAD` and select `LandsurvConnector.dll`.
3. Type `LANDSURVAI`.

## Troubleshooting

**Commands are missing after MSI install**
- Confirm the `.bundle` folder exists under `C:\Program Files\Autodesk\ApplicationPlugins\`.
- Run `APPAUTOLOADER` in Civil 3D, or restart Civil 3D.
- Confirm you use Civil 3D 2025 or 2026.

**"LANDSURVAI command not found" (manual zip)**
- `NETLOAD` did not succeed. Try `NETLOAD` again and read the command line errors.
- Make sure all files from the zip are in the same folder.

## Uninstall

Windows Settings → Apps → Installed apps → **LandsurvConnector for Civil 3D** → Uninstall.
For the manual zip, delete the extracted folder.

## System Requirements

- Civil 3D 2025 or 2026
- Windows 10 or Windows 11 (x64)
- .NET 8.0 Runtime (included with Civil 3D)

## Support

For help, visit: https://landsurv.ai/support
