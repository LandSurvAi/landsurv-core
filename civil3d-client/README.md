# Civil 3D Cloud Connector (LandsurvConnector)

## Overview
A .NET 8 Civil 3D connector that connects to the Landsurv AI cloud server via WebSocket and executes AI-driven commands in Civil 3D. The MSI installs it as an Autodesk Autoloader bundle, so Civil 3D loads it automatically at startup.

## Architecture

### Thread Safety (CRITICAL)
- The WebSocket client runs on a background thread
- All Civil 3D API calls **MUST** run on the main UI thread
- `ThreadMarshaler` ensures thread-safe execution
- Without this, Civil 3D will crash with cryptic errors

### Communication Flow
```
Civil 3D starts
    ↓
[Autoloader loads LandsurvConnector.bundle; ConnectorExtension.Initialize() runs]
    ↓
[CivilAgent.ActivateLandsurvAI command executes]
    ↓
[Connects to wss://c3dmcp.landsurv.ai/ws]
    ↓
[Receives: {"type": "command", "tool": "create_cogo_point", "args": {...}}]
    ↓
[ThreadMarshaler.Execute(() => { CreateCogoPoint(...) })]
    ↓
[Sends back: {"type": "result", "data": "Point created successfully"}]
```

## Prerequisites

1. **.NET 8 SDK** (Visual Studio 2022 or the `dotnet` CLI)

2. **Civil 3D 2025-2026**
   - The connector targets `net8.0-windows` and references the R25 host assemblies.
   - Access to:
     - `AcMgd.dll`
     - `AcDbMgd.dll`
     - `AcCoreMgd.dll`

3. **NuGet Packages** (auto-installed via .csproj)
   - `WebSocketSharp` - WebSocket client
   - `Newtonsoft.Json` - JSON parsing
   - `Google.Cloud.Firestore` / `Google.Cloud.Storage.V1` - MCP bridge

## Building

### Manual Build (Visual Studio)
1. Open `LandsurvConnector.sln`
2. Build → Build Solution (Ctrl+Shift+B)
3. Output: `civil3d-client\bin\Debug\LandsurvConnector.dll`

### Command Line Build
```bash
msbuild LandsurvConnector.sln /p:Configuration=Release
```

## Installation

### Option 1: MSI installer (recommended, auto-load)
1. Run `LandsurvConnector-v<version>.msi` (needs administrator rights).
2. Open Civil 3D 2025 or 2026.
3. The installer puts the connector in the Autodesk Autoloader folder:
   ```
   C:\Program Files\Autodesk\ApplicationPlugins\LandsurvConnector.bundle\
   ├── PackageContents.xml
   └── Contents\
       ├── LandsurvConnector.dll
       ├── LandsurvConnector.dll.config
       ├── LandsurvConnector.deps.json
       └── <runtime dependency DLLs>
   ```
4. Civil 3D loads the bundle at startup. You should see:
   `✓ LandSurv.ai Connector v<version> loaded.`
5. No `NETLOAD` is needed. Type `LandsurvAI` to connect, or `LandsurvMcp` to toggle the MCP bridge.

If the commands are missing, run `APPAUTOLOADER` in Civil 3D to reload bundles, or use the manual fallback below.

### Option 2: Manual DLL zip (fallback)
1. Download `LandsurvConnector-v<version>-dll.zip` and unblock it.
2. Extract all files to a folder.
3. In Civil 3D, type `NETLOAD` and select `LandsurvConnector.dll`.
4. Type `LandsurvAI` to activate.

### Uninstall
The MSI can be removed from Windows Settings → Apps. This removes the whole `LandsurvConnector.bundle` folder. The manual zip needs no uninstall: delete the extracted folder.

## Configuration

### Local Testing
In `CivilAgent.cs`, uncomment:
```csharp
// private const string SERVER_URL = "ws://localhost:8080/ws";
```

### Cloud Production
Keep default:
```csharp
private const string SERVER_URL = "wss://c3dmcp.landsurv.ai/ws";
```

## MCP Firestore bridge

The Phase 1 MCP service (`landsurv-mcp/`) reaches the plugin through Firestore
inbox/outbox documents. Set these keys in `%APPDATA%\LandsurvConnector\config.json`:

| Key | Meaning |
| --- | --- |
| `autoStartMcpBridge` | Start the bridge automatically when the connector loads and the config is complete (default `true`; set `false` to keep it manual) |
| `firestoreProjectId` | Firebase/GCP project id |
| `firestoreDatabaseId` | Firestore database id (empty = `(default)`; staging uses `billing-rehearsal`) |
| `firebaseApiKey` | Firebase Web API key for the custom-token exchange |
| `useApplicationDefaultCredentials` | Local test only: use gcloud Application Default Credentials instead of a Firebase custom token. Fastest way to test against the staging Firestore database. Do not ship this mode. |
| `connectorSessionId` | Session id (`cn_...`); generated and saved when empty |
| `connectorUserId` | Google subject of the paired user (presence `userId`) |
| `connectorCustomToken` | Firebase custom token for `connector:<sessionId>` |
| `firestoreEmulatorHost` | Optional, for the Firestore emulator |
| `payloadDir` / `payloadBucket` / `payloadPrefix` | Large payload store, matching the server |

When `autoStartMcpBridge` is true and the MCP settings are complete, the bridge
starts during `ConnectorExtension.Initialize()` at Civil 3D startup. Run
`LandsurvMcp` to start or stop it manually. `LandsurvAI` also starts it when
`firestoreProjectId` is set. The bridge polls `mcpConnectorInbox`, writes
`connectorPresence` every 10 s, writes `mcpConnectorOutbox`, and returns
before/after fingerprints for live rollback checks. `tin_generate` and
`drawing_save` return `unsupported_capability` from this connector build.

## Usage

### Activate the Agent
```
Command: LandsurvAI
```

Expected output:
```
[Landsurv] Initializing Landsurv AI Agent...
[Landsurv] Connecting to: wss://c3dmcp.landsurv.ai/ws
[Landsurv] WebSocket connection opened
[Landsurv] ✓ Connected to Landsurv AI Server
[Landsurv] Session ID: <uuid>
[Landsurv] Waiting for commands from AI...
```

### Example: Create a Point
When the cloud AI sends:
```json
{
  "type": "command",
  "tool": "create_cogo_point",
  "args": {
    "easting": 1000.0,
    "northing": 2000.0,
    "elevation": 100.0,
    "rawDescription": "Test Point"
  },
  "requestId": "req-123"
}
```

The plugin will:
1. Create a COGO point at (1000, 2000, 100)
2. Send result back: `{"type": "result", "requestId": "req-123", "data": {...}}`

## Implemented Commands

### ✅ create_cogo_point
Creates a COGO (Coordinate Geometry) point
```json
{
  "tool": "create_cogo_point",
  "args": {
    "easting": number,
    "northing": number,
    "elevation": number (optional),
    "rawDescription": string (optional)
  }
}
```

### ✅ create_line_segment
Creates a 2D line segment
```json
{
  "tool": "create_line_segment",
  "args": {
    "startX": number,
    "startY": number,
    "endX": number,
    "endY": number
  }
}
```

### ✅ get_drawing_info
Gets current drawing information
```json
{
  "tool": "get_drawing_info",
  "args": {}
}
```

### ⏳ Coming Soon
- `list_civil_object_types`
- `get_selected_civil_objects_info`
- `create_alignment`
- `create_surface`

## Troubleshooting

### Issue: "AcMgd.dll not found"
**Solution:** Add Civil 3D references manually:
1. Right-click References → Add Reference
2. Browse to Civil 3D installation folder
3. Select `AcMgd.dll`, `AcDbMgd.dll`, `AcCoreMgd.dll`
4. Set Copy Local = **False** for each

### Issue: "Connection refused"
**Solution:** 
- Check server URL in code
- For local testing: ensure Node.js server running on port 8080
- For cloud: check that `c3dmcp.landsurv.ai` is reachable

### Issue: "WebSocket error: 1000"
**Solution:** This is normal on disconnect. Check editor messages for details.

### Issue: Civil 3D crashes when command executes
**Solution:** Ensure ThreadMarshaler is being called:
```csharp
ThreadMarshaler.Execute(() => {
    // All Civil 3D API calls here
});
```

## File Structure
```
civil3d-client/
├── CivilAgent.cs           # Main plugin class + command handlers
├── ThreadMarshaler.cs      # Thread-safe execution wrapper
├── Properties/
│   └── AssemblyInfo.cs     # Assembly metadata
├── LandsurvConnector.csproj # Project configuration
├── bin/
│   └── [compiled DLL files]
└── obj/
    └── [build artifacts]
```

## References
- [Civil 3D API Documentation](https://help.autodesk.com/view/civil3d/)
- [WebSocketSharp GitHub](https://github.com/sta/websocket-sharp)
- [Newtonsoft.Json Documentation](https://www.newtonsoft.com/json)

## License
MIT

## Support
For issues or feature requests, contact: support@landsurv.ai

---

**Version:** 26.12.24.02  
**Last Updated:** 2026-12-24  
**Status:** Autoloader bundle (Phase 1)
