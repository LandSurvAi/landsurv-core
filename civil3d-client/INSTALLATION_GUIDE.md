# LandSurv Connector for Civil 3D - Installation Guide

## System Requirements

- **Civil 3D 2025 or 2026** (R25.0-R25.1; the connector targets .NET 8)
- **Windows 10 or later** (x64)
- **.NET 8 Runtime** (included with Civil 3D 2025/2026)
- **Internet connection** for cloud connectivity

## Installation (recommended: MSI, auto-load)

1. Download `LandsurvConnector-v<version>.msi`.
2. Run the installer and approve the administrator prompt. The MSI installs per machine into:
   ```
   C:\Program Files\Autodesk\ApplicationPlugins\LandsurvConnector.bundle\
   ```
   The bundle contains `PackageContents.xml` in its root and the connector plus its runtime DLLs in `Contents\`.
3. Open **Civil 3D 2025 or 2026**.
4. No `NETLOAD` is needed. Civil 3D finds the bundle through the Autodesk Autoloader and loads it at startup.
5. You should see in the command line:
   ```
   ✓ LandSurv.ai Connector v<version> loaded. Type LANDSURVAI to connect.
   ```
6. Type `LANDSURVAI` to connect. Type `LandsurvMcp` to start or stop the MCP bridge manually.

Installed commands: `LandsurvAI`, `LandsurvConfig`, `LandsurvStatus`, `LandsurvMcp`, `LandsurvDisconnect`.

## Manual install (fallback: DLL zip)

Use this only if you cannot run the MSI or need to test a specific DLL build.

1. Download `LandsurvConnector-v<version>-dll.zip`.
2. Right-click the zip and choose **Unblock**, or run `Unblock-File` on it.
3. Extract all files to one folder.
4. In Civil 3D, type `NETLOAD` and select `LandsurvConnector.dll`.
5. Type `LandsurvAI` to activate.

## Uninstall

- MSI: open Windows Settings → Apps → Installed apps, select **LandsurvConnector for Civil 3D**, and choose Uninstall. This removes the whole `LandsurvConnector.bundle` folder.
- Manual zip: delete the extracted folder. No registry entries are created.

## Configuration

Configuration is stored at `%APPDATA%\LandsurvConnector\config.json`.

- `LandsurvConfig` sets the session token (`LSC-XXXXX-XXXXX`) from landsurv.ai → Connect Civil 3D.
- For the MCP bridge, set `firestoreProjectId`, `connectorUserId`, and either the Firebase token fields or (local test only) `useApplicationDefaultCredentials`.
- `autoStartMcpBridge` (default `true`) starts the bridge at Civil 3D startup only when those MCP fields are complete. Set it to `false` to keep the bridge manual.

## Troubleshooting

### Commands are missing after installing the MSI
- Confirm the folder `C:\Program Files\Autodesk\ApplicationPlugins\LandsurvConnector.bundle\` exists and contains `PackageContents.xml` and `Contents\LandsurvConnector.dll`.
- In Civil 3D, run `APPAUTOLOADER` to reload bundles, then check for the load banner.
- Restart Civil 3D fully after installing or upgrading. A loaded DLL cannot be hot-swapped in the same session.
- Confirm your Civil 3D release is 2025 or 2026. Other releases are outside the bundle's `RuntimeRequirements` bounds and will not auto-load.

### "Could not load file or assembly" error
- Ensure all DLL files from `Contents\` (MSI) or the extracted zip (manual) are in the same folder.
- For the manual zip, unblock the zip before extracting.

### Commands are missing after NETLOAD (manual zip)
- Check the command line for load errors.
- Ensure you selected `LandsurvConnector.dll` from the folder that holds all dependency DLLs.

### Connection failures
Check that:
1. Internet connectivity is available.
2. Firewall allows outbound connections to the LandSurv backend on port 443.
3. Your session token is current.
