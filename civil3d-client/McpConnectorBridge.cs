using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.ExceptionServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Autodesk.AutoCAD.ApplicationServices;
using Autodesk.AutoCAD.DatabaseServices;
using Autodesk.AutoCAD.Geometry;
using Google.Apis.Auth.OAuth2;
using Transaction = Autodesk.AutoCAD.DatabaseServices.Transaction;
using Google.Cloud.Firestore;
using Google.Cloud.Storage.V1;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace LandsurvConnector
{
    internal sealed class McpToolException : Exception
    {
        public string Kind { get; }
        public string Hint { get; }

        public McpToolException(string kind, string error, string hint = null)
            : base(error)
        {
            Kind = kind;
            Hint = hint;
        }
    }

    internal sealed class FirebaseTokenProvider
    {
        private readonly string _apiKey;
        private readonly string _customToken;
        private readonly HttpClient _http = new HttpClient();
        private string _idToken;
        private string _refreshToken;
        private DateTimeOffset _expiresAt = DateTimeOffset.MinValue;

        public FirebaseTokenProvider(string apiKey, string customToken)
        {
            _apiKey = apiKey ?? "";
            _customToken = customToken ?? "";
        }

        public async Task<string> GetIdTokenAsync()
        {
            if (!string.IsNullOrEmpty(_idToken) &&
                DateTimeOffset.UtcNow < _expiresAt - TimeSpan.FromMinutes(5))
            {
                return _idToken;
            }
            if (!string.IsNullOrEmpty(_refreshToken))
            {
                return await RefreshAsync();
            }
            return await SignInAsync();
        }

        private async Task<string> SignInAsync()
        {
            if (string.IsNullOrEmpty(_apiKey) || string.IsNullOrEmpty(_customToken))
                throw new InvalidOperationException("ConnectorCustomToken and FirebaseApiKey are required.");
            string url = $"https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key={Uri.EscapeDataString(_apiKey)}";
            var body = JsonConvert.SerializeObject(new { token = _customToken, returnSecureToken = true });
            var resp = await _http.PostAsync(url, new StringContent(body, Encoding.UTF8, "application/json"));
            return ParseTokenResponse(await resp.Content.ReadAsStringAsync(), resp.IsSuccessStatusCode);
        }

        private async Task<string> RefreshAsync()
        {
            string url = $"https://securetoken.googleapis.com/v1/token?key={Uri.EscapeDataString(_apiKey)}";
            var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "refresh_token",
                ["refresh_token"] = _refreshToken,
            });
            var resp = await _http.PostAsync(url, form);
            return ParseTokenResponse(await resp.Content.ReadAsStringAsync(), resp.IsSuccessStatusCode);
        }

        private string ParseTokenResponse(string text, bool ok)
        {
            if (!ok)
                throw new InvalidOperationException($"Firebase token exchange failed: {text}");
            var json = JObject.Parse(text);
            _idToken = json["idToken"]?.ToString();
            _refreshToken = json["refreshToken"]?.ToString() ?? _refreshToken;
            int expires = json["expiresIn"]?.ToObject<int?>() ?? 3600;
            _expiresAt = DateTimeOffset.UtcNow.AddSeconds(expires);
            if (string.IsNullOrEmpty(_idToken))
                throw new InvalidOperationException("Firebase returned no idToken.");
            return _idToken;
        }
    }

    public partial class CivilAgent
    {
        private const string McpInboxCollection = "mcpConnectorInbox";
        private const string McpOutboxCollection = "mcpConnectorOutbox";
        private const string McpPresenceCollection = "connectorPresence";
        private const string McpContractVersion = "1";

        private static CancellationTokenSource _mcpBridgeCts;
        private static Task _mcpBridgeTask;
        private static FirebaseTokenProvider _mcpTokens;
        private static FirestoreDb _mcpDb;
        private static string _mcpDbToken;
        private static string _mcpSessionId;
        private static string _mcpUserId;
        private static string _mcpProjectId;
        private static string _mcpDatabaseId;
        private static bool _mcpUseAdc;
        private static string _mcpEmulatorHost;
        private static string _mcpPayloadDir;
        private static string _mcpPayloadBucket;
        private static string _mcpPayloadPrefix;
        private static readonly Dictionary<string, string> McpAliases = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["c3d_get_drawing_info"] = "drawing_info",
            ["get_drawing_info"] = "drawing_info",
            ["c3d_count_entities"] = "entity_list",
            ["count_entities"] = "entity_list",
            ["list_entities"] = "entity_list",
            ["c3d_list_layers"] = "layer_list",
            ["list_layers"] = "layer_list",
            ["get_layers_from_drawing"] = "layer_list",
            ["create_layer"] = "layer_create",
            ["create_layers_batch"] = "layer_create_many",
            ["create_layers_agent"] = "layer_create_many",
            ["c3d_create_layers"] = "layer_create_many",
            ["delete_layers_agent"] = "layer_delete_many",
            ["c3d_delete_layers"] = "layer_delete_many",
            ["c3d_draw_polyline"] = "entity_create",
            ["draw_polyline"] = "entity_create",
            ["create_line_segment"] = "entity_create",
            ["create_polyline_batch"] = "entity_create_many",
        };

        [Autodesk.AutoCAD.Runtime.CommandMethod("LandsurvMcp")]
        public void ToggleLandsurvMcpBridge()
        {
            try
            {
                if (_mcpBridgeTask != null && !_mcpBridgeTask.IsCompleted)
                {
                    StopMcpBridge();
                    McpLog("MCP connector bridge stopped.");
                }
                else
                {
                    StartMcpBridge();
                    McpLog("MCP connector bridge start requested.");
                }
            }
            catch (Exception ex)
            {
                McpLog("MCP bridge toggle error: " + ex.Message);
            }
        }

        private static void McpLog(string message)
        {
            try
            {
                var doc = Application.DocumentManager?.MdiActiveDocument;
                doc?.Editor?.WriteMessage($"\n[Landsurv MCP] {message}");
            }
            catch
            {
                System.Diagnostics.Debug.WriteLine("[Landsurv MCP] " + message);
            }
        }

        private static void StartMcpBridge()
        {
            if (_mcpBridgeTask != null && !_mcpBridgeTask.IsCompleted) return;
            var cfg = ConfigurationManager.Instance;
            _mcpProjectId = cfg.Get("FirestoreProjectId", "").Trim();
            _mcpDatabaseId = cfg.Get("FirestoreDatabaseId", "").Trim();
            _mcpUseAdc = cfg.Get("UseApplicationDefaultCredentials", false);
            _mcpUserId = cfg.Get("ConnectorUserId", "").Trim();
            _mcpEmulatorHost = cfg.Get("FirestoreEmulatorHost", "").Trim();
            _mcpPayloadDir = cfg.Get("PayloadDir", "").Trim();
            _mcpPayloadBucket = cfg.Get("PayloadBucket", "").Trim();
            _mcpPayloadPrefix = cfg.Get("PayloadPrefix", "").Trim().Trim('/');
            _mcpSessionId = cfg.Get("ConnectorSessionId", "").Trim();
            if (string.IsNullOrEmpty(_mcpSessionId))
            {
                _mcpSessionId = "cn_" + Guid.NewGuid().ToString("N");
                cfg.Set("ConnectorSessionId", _mcpSessionId);
            }
            if (string.IsNullOrEmpty(_mcpProjectId))
            {
                McpLog("FirestoreProjectId is not set in config. MCP bridge not started.");
                return;
            }
            if (string.IsNullOrEmpty(_mcpUserId))
            {
                McpLog("ConnectorUserId is not set in config. MCP bridge not started.");
                return;
            }
            string apiKey = cfg.Get("FirebaseApiKey", "").Trim();
            string customToken = cfg.Get("ConnectorCustomToken", "").Trim();
            if (!_mcpUseAdc && (string.IsNullOrEmpty(apiKey) || string.IsNullOrEmpty(customToken)))
            {
                McpLog("Set ConnectorCustomToken and FirebaseApiKey, or set useApplicationDefaultCredentials=true for a local test. MCP bridge not started.");
                return;
            }
            _mcpTokens = new FirebaseTokenProvider(apiKey, customToken);
            _mcpDb = null;
            _mcpDbToken = null;
            _mcpBridgeCts = new CancellationTokenSource();
            _mcpBridgeTask = Task.Run(() => McpBridgeLoopAsync(_mcpBridgeCts.Token));
            McpLog($"Started bridge session {_mcpSessionId} for user {_mcpUserId}.");
        }

        private static void StopMcpBridge()
        {
            try
            {
                _mcpBridgeCts?.Cancel();
            }
            catch { }
            _mcpBridgeCts = null;
            _mcpBridgeTask = null;
        }

        /// <summary>
        /// Called from ConnectorExtension.Initialize() after the bundle/DLL loads.
        /// Starts the MCP bridge only when autoStartMcpBridge is true (the default)
        /// and the config has everything StartMcpBridge needs. Missing config is
        /// silent so a plain install still loads without errors.
        /// </summary>
        internal static void TryAutoStartMcpBridge()
        {
            try
            {
                var cfg = ConfigurationManager.Instance;
                if (!cfg.Get("AutoStartMcpBridge", true)) return;
                if (_mcpBridgeTask != null && !_mcpBridgeTask.IsCompleted) return;
                string projectId = (cfg.Get("FirestoreProjectId", "") ?? "").Trim();
                string userId = (cfg.Get("ConnectorUserId", "") ?? "").Trim();
                if (string.IsNullOrEmpty(projectId) || string.IsNullOrEmpty(userId)) return;
                bool useAdc = cfg.Get("UseApplicationDefaultCredentials", false);
                string apiKey = (cfg.Get("FirebaseApiKey", "") ?? "").Trim();
                string customToken = (cfg.Get("ConnectorCustomToken", "") ?? "").Trim();
                if (!useAdc && (string.IsNullOrEmpty(apiKey) || string.IsNullOrEmpty(customToken))) return;
                StartMcpBridge();
            }
            catch (Exception ex)
            {
                McpLog("MCP auto-start error: " + ex.Message);
            }
        }

        internal static void ShutdownMcpBridge()
        {
            try
            {
                StopMcpBridge();
            }
            catch { }
        }

        private static bool McpUseEmulator()
        {
            if (!string.IsNullOrEmpty(_mcpEmulatorHost)) return true;
            return !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST"));
        }

        private static FirestoreDbBuilder McpDbBuilder(GoogleCredential credential)
        {
            var builder = new FirestoreDbBuilder
            {
                ProjectId = _mcpProjectId,
                Credential = credential,
            };
            if (!string.IsNullOrEmpty(_mcpDatabaseId))
                builder.DatabaseId = _mcpDatabaseId;
            return builder;
        }

        private static async Task<FirestoreDb> GetMcpDbAsync()
        {
            if (McpUseEmulator())
            {
                if (!string.IsNullOrEmpty(_mcpEmulatorHost))
                    Environment.SetEnvironmentVariable("FIRESTORE_EMULATOR_HOST", _mcpEmulatorHost);
                if (_mcpDb == null)
                {
                    var builder = new FirestoreDbBuilder
                    {
                        ProjectId = _mcpProjectId,
                        EmulatorDetection = Google.Api.Gax.EmulatorDetection.EmulatorOrProduction,
                    };
                    if (!string.IsNullOrEmpty(_mcpDatabaseId))
                        builder.DatabaseId = _mcpDatabaseId;
                    _mcpDb = builder.Build();
                }
                return _mcpDb;
            }
            if (_mcpUseAdc)
            {
                if (_mcpDb == null)
                {
                    _mcpDb = McpDbBuilder(GoogleCredential.GetApplicationDefault()).Build();
                    _mcpDbToken = "adc";
                }
                return _mcpDb;
            }
            string token = await _mcpTokens.GetIdTokenAsync();
            if (_mcpDb == null || _mcpDbToken != token)
            {
                _mcpDb = McpDbBuilder(GoogleCredential.FromAccessToken(token)).Build();
                _mcpDbToken = token;
            }
            return _mcpDb;
        }

        private static double McpEpochNow()
        {
            return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000.0;
        }

        private static object McpFirestoreValue(JToken token)
        {
            if (token == null) return null;
            switch (token.Type)
            {
                case JTokenType.Object:
                    var map = new Dictionary<string, object>();
                    foreach (var prop in ((JObject)token).Properties())
                        map[prop.Name] = McpFirestoreValue(prop.Value);
                    return map;
                case JTokenType.Array:
                    return ((JArray)token).Select(McpFirestoreValue).ToList();
                case JTokenType.Integer:
                    return token.Value<long>();
                case JTokenType.Float:
                    return token.Value<double>();
                case JTokenType.Boolean:
                    return token.Value<bool>();
                case JTokenType.String:
                    return token.Value<string>();
                case JTokenType.Null:
                case JTokenType.Undefined:
                    return null;
                default:
                    return token.ToString();
            }
        }

        private static Dictionary<string, object> McpFirestoreMap(JObject obj)
        {
            return (Dictionary<string, object>)McpFirestoreValue(obj);
        }

        private static async Task McpBridgeLoopAsync(CancellationToken ct)
        {
            try
            {
                var db = await GetMcpDbAsync();
                await McpExpireStaleRequestsAsync(db, ct);
                double nextHeartbeat = 0;
                while (!ct.IsCancellationRequested)
                {
                    try
                    {
                        if (McpEpochNow() >= nextHeartbeat)
                        {
                            await McpWritePresenceAsync(db);
                            nextHeartbeat = McpEpochNow() + 10.0;
                        }
                        db = await GetMcpDbAsync();
                        var query = db.Collection(McpInboxCollection)
                            .WhereEqualTo("connectorSessionId", _mcpSessionId);
                        var snap = await query.GetSnapshotAsync(ct);
                        foreach (var doc in snap.Documents.OrderBy(d => McpDocCreatedAt(d)))
                        {
                            ct.ThrowIfCancellationRequested();
                            if (doc.GetValue<string>("status") != "queued") continue;
                            if (doc.TryGetValue<bool>("cancelRequested", out bool cancelled) && cancelled)
                            {
                                await McpMarkInboxDoneAsync(db, doc.Reference, "cancelled_by_user");
                                continue;
                            }
                            await McpProcessRequestAsync(db, doc, ct);
                        }
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                    catch (Exception ex)
                    {
                        McpLog("Poll error: " + ex.Message);
                        await Task.Delay(2000, ct);
                    }
                    await Task.Delay(250, ct);
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception ex)
            {
                McpLog("Bridge stopped: " + ex.Message);
            }
            finally
            {
                try
                {
                    if (_mcpDb != null)
                    {
                        await _mcpDb.Collection(McpPresenceCollection)
                            .Document(_mcpSessionId).DeleteAsync();
                    }
                }
                catch { }
            }
        }

        private static double McpDocCreatedAt(DocumentSnapshot doc)
        {
            if (doc.TryGetValue<object>("createdAt", out var v) && v != null)
            {
                try { return Convert.ToDouble(v); } catch { }
            }
            return 0;
        }

        private static JArray McpOpenDrawings()
        {
            return RunOnMainThread(() =>
            {
                var arr = new JArray();
                var mgr = Application.DocumentManager;
                Document active = mgr.MdiActiveDocument;
                foreach (Document doc in mgr)
                {
                    if (doc == null) continue;
                    string path = "";
                    try { path = doc.Database?.Filename ?? ""; } catch { }
                    string drawingId = !string.IsNullOrWhiteSpace(path) ? path : doc.Name;
                    arr.Add(new JObject
                    {
                        ["drawingId"] = drawingId,
                        ["title"] = Path.GetFileName(doc.Name ?? drawingId),
                        ["active"] = object.ReferenceEquals(doc, active),
                    });
                }
                return arr;
            });
        }

        private static async Task McpWritePresenceAsync(FirestoreDb db)
        {
            JArray drawings;
            try { drawings = McpOpenDrawings(); }
            catch { drawings = new JArray(); }
            double now = McpEpochNow();
            var doc = new JObject
            {
                ["connectorSessionId"] = _mcpSessionId,
                ["userId"] = _mcpUserId,
                ["connectorType"] = "civil3d",
                ["pluginVersion"] = typeof(CivilAgent).Assembly.GetName().Version?.ToString() ?? "unknown",
                ["contractVersion"] = McpContractVersion,
                ["transport"] = "cloud",
                ["drawings"] = drawings,
                ["capabilities"] = McpCapabilities(),
                ["lastHeartbeat"] = now,
                ["expiresAt"] = now + 30.0,
            };
            await db.Collection(McpPresenceCollection).Document(_mcpSessionId)
                .SetAsync(McpFirestoreMap(doc));
        }

        private static JObject McpCapabilities()
        {
            return new JObject
            {
                ["drawing_info"] = true,
                ["entity_list"] = true,
                ["entity_get"] = true,
                ["entity_create"] = true,
                ["entity_create_many"] = true,
                ["entity_update"] = true,
                ["entity_delete"] = true,
                ["entity_delete_many"] = true,
                ["layer_list"] = true,
                ["layer_create"] = true,
                ["layer_create_many"] = true,
                ["layer_update"] = true,
                ["layer_delete"] = true,
                ["layer_delete_many"] = true,
                ["cad_batch"] = true,
                ["view_screenshot"] = true,
                ["tin_generate"] = false,
                ["drawing_save"] = false,
                ["drawing_convert"] = false,
            };
        }

        private static async Task McpExpireStaleRequestsAsync(FirestoreDb db, CancellationToken ct)
        {
            var snap = await db.Collection(McpInboxCollection)
                .WhereEqualTo("connectorSessionId", _mcpSessionId)
                .GetSnapshotAsync(ct);
            double now = McpEpochNow();
            foreach (var doc in snap.Documents)
            {
                string status = doc.TryGetValue<string>("status", out var s) ? s : "";
                if (status != "queued" && status != "claimed") continue;
                double deadline = doc.TryGetValue<double>("deadlineAt", out var d) ? d : 0;
                if (deadline == 0 && doc.TryGetValue<long>("deadlineAt", out var dl)) deadline = dl;
                if (deadline > now) continue;
                await McpWriteOutboxAsync(db, doc, McpFail("connector_restarted", "The connector restarted before this request ran."), null, null, 0);
                await McpMarkInboxDoneAsync(db, doc.Reference, "failed");
            }
        }

        private static async Task<bool> McpClaimAsync(FirestoreDb db, DocumentReference docRef)
        {
            return await db.RunTransactionAsync(async transaction =>
            {
                var snap = await transaction.GetSnapshotAsync(docRef);
                if (!snap.Exists) return false;
                var data = snap.ToDictionary();
                string status = data.TryGetValue("status", out var sv) ? sv?.ToString() : "";
                if (status != "queued") return false;
                string session = data.TryGetValue("connectorSessionId", out var cv) ? cv?.ToString() : "";
                if (!string.Equals(session, _mcpSessionId, StringComparison.Ordinal)) return false;
                if (data.TryGetValue("cancelRequested", out var cr) && cr is bool b && b) return false;
                transaction.Update(docRef, new Dictionary<string, object>
                {
                    ["status"] = "claimed",
                    ["claimedBy"] = _mcpSessionId,
                });
                return true;
            });
        }

        private static async Task McpProcessRequestAsync(FirestoreDb db, DocumentSnapshot doc, CancellationToken ct)
        {
            string requestId = doc.Id;
            double deadline = doc.TryGetValue<double>("deadlineAt", out var dl) ? dl : 0;
            if (deadline == 0 && doc.TryGetValue<long>("deadlineAt", out var dlInt)) deadline = dlInt;
            if (deadline > 0 && McpEpochNow() > deadline)
            {
                await McpWriteOutboxAsync(db, doc, McpFail("connector_timeout", "The request deadline passed before the connector started it."), null, null, 0);
                await McpMarkInboxDoneAsync(db, doc.Reference, "failed");
                return;
            }
            if (!await McpClaimAsync(db, doc.Reference))
            {
                var fresh = await doc.Reference.GetSnapshotAsync(ct);
                if (fresh.Exists && fresh.TryGetValue<string>("status", out var st) && st == "queued" &&
                    fresh.TryGetValue<bool>("cancelRequested", out var cancelled) && cancelled)
                {
                    await McpMarkInboxDoneAsync(db, fresh.Reference, "cancelled_by_user");
                }
                return;
            }
            string startedAt = "";
            var sw = System.Diagnostics.Stopwatch.StartNew();
            string tool = doc.TryGetValue<string>("tool", out var t) ? t : "";
            string drawingId = doc.TryGetValue<string>("drawingId", out var did) ? did : "";
            JObject args = new JObject();
            try
            {
                string payloadRef = doc.TryGetValue<string>("payloadRef", out var pr) ? pr : null;
                if (!string.IsNullOrEmpty(payloadRef))
                {
                    string body = await McpLoadPayloadAsync(payloadRef);
                    if (string.IsNullOrEmpty(body))
                        throw new McpToolException("backend_error", "The request payload was not found in the payload store.");
                    args = JObject.Parse(body);
                }
                else if (doc.TryGetValue<object>("args", out var argObj) && argObj != null)
                {
                    args = JObject.FromObject(argObj);
                }
                var result = await McpExecuteRequestAsync(tool, args, drawingId);
                await McpWriteOutboxAsync(db, doc, result.Outcome, result.FingerprintBefore, result.FingerprintAfter, sw.ElapsedMilliseconds);
                await McpMarkInboxDoneAsync(db, doc.Reference, result.Outcome.Value<bool?>("ok") == true ? "done" : "failed");
            }
            catch (McpToolException mex)
            {
                var outcome = McpFail(mex.Kind, mex.Message, mex.Hint);
                await McpWriteOutboxAsync(db, doc, outcome, null, null, sw.ElapsedMilliseconds);
                await McpMarkInboxDoneAsync(db, doc.Reference, "failed");
            }
            catch (Exception ex)
            {
                var outcome = McpFail("backend_error", ex.Message);
                await McpWriteOutboxAsync(db, doc, outcome, null, null, sw.ElapsedMilliseconds);
                await McpMarkInboxDoneAsync(db, doc.Reference, "failed");
            }
        }

        private static async Task McpMarkInboxDoneAsync(FirestoreDb db, DocumentReference docRef, string resultStatus)
        {
            try
            {
                await docRef.UpdateAsync(new Dictionary<string, object>
                {
                    ["status"] = "done",
                    ["resultStatus"] = resultStatus,
                    ["completedAt"] = McpEpochNow(),
                });
            }
            catch { }
        }

        private static async Task McpWriteOutboxAsync(
            FirestoreDb db,
            DocumentSnapshot inboxDoc,
            JObject outcome,
            string fingerprintBefore,
            string fingerprintAfter,
            long durationMs)
        {
            string requestId = inboxDoc.Id;
            string payloadRef = null;
            object outcomeValue = McpFirestoreMap(outcome);
            string raw = outcome.ToString(Formatting.None);
            byte[] bytes = Encoding.UTF8.GetBytes(raw);
            if (bytes.Length > 200 * 1024)
            {
                try
                {
                    payloadRef = await McpSavePayloadAsync(requestId, "outcome.json", bytes);
                    outcomeValue = null;
                }
                catch
                {
                    payloadRef = null;
                }
            }
            bool ok = outcome.Value<bool?>("ok") == true;
            var outbox = new Dictionary<string, object>
            {
                ["requestId"] = requestId,
                ["connectorUid"] = "connector:" + _mcpSessionId,
                ["status"] = ok ? "completed" : "failed",
                ["outcome"] = outcomeValue,
                ["payloadRef"] = payloadRef,
                ["durationMs"] = durationMs,
                ["fingerprintBefore"] = fingerprintBefore,
                ["fingerprintAfter"] = fingerprintAfter,
                ["completedAt"] = McpEpochNow(),
                ["expiresAt"] = McpEpochNow() + 600.0,
            };
            await db.Collection(McpOutboxCollection).Document(requestId).SetAsync(outbox);
        }

        private static string McpPayloadFullPath(string payloadRef)
        {
            string rel = payloadRef.Replace('/', Path.DirectorySeparatorChar);
            return Path.Combine(_mcpPayloadDir, rel);
        }

        private static async Task<string> McpLoadPayloadAsync(string payloadRef)
        {
            if (!string.IsNullOrEmpty(_mcpPayloadDir))
            {
                string path = McpPayloadFullPath(payloadRef);
                if (File.Exists(path)) return await File.ReadAllTextAsync(path, Encoding.UTF8);
            }
            if (!string.IsNullOrEmpty(_mcpPayloadBucket))
            {
                string key = string.IsNullOrEmpty(_mcpPayloadPrefix)
                    ? payloadRef
                    : _mcpPayloadPrefix + "/" + payloadRef;
                var client = await McpStorageClientAsync();
                using var ms = new MemoryStream();
                await client.DownloadObjectAsync(_mcpPayloadBucket, key, ms);
                return Encoding.UTF8.GetString(ms.ToArray());
            }
            return null;
        }

        private static async Task<string> McpSavePayloadAsync(string requestId, string name, byte[] bytes)
        {
            string key = "mcp/connector-temp/" + requestId + "/" + name;
            if (!string.IsNullOrEmpty(_mcpPayloadDir))
            {
                string path = McpPayloadFullPath(key);
                Directory.CreateDirectory(Path.GetDirectoryName(path) ?? _mcpPayloadDir);
                await File.WriteAllBytesAsync(path, bytes);
                return key;
            }
            if (!string.IsNullOrEmpty(_mcpPayloadBucket))
            {
                string fullKey = string.IsNullOrEmpty(_mcpPayloadPrefix)
                    ? key
                    : _mcpPayloadPrefix + "/" + key;
                var client = await McpStorageClientAsync();
                using var ms = new MemoryStream(bytes);
                await client.UploadObjectAsync(_mcpPayloadBucket, fullKey, "application/json", ms);
                return key;
            }
            throw new InvalidOperationException("No payload store configured on the connector.");
        }

        private static async Task<StorageClient> McpStorageClientAsync()
        {
            if (McpUseEmulator())
            {
                if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("STORAGE_EMULATOR_HOST")))
                    return await StorageClient.CreateAsync();
            }
            string token = await _mcpTokens.GetIdTokenAsync();
            return await StorageClient.CreateAsync(GoogleCredential.FromAccessToken(token));
        }

        // ---- request execution on the CAD main thread ------------------------

        private sealed class McpExecutionResult
        {
            public JObject Outcome;
            public string FingerprintBefore;
            public string FingerprintAfter;
        }

        private static T RunOnMainThread<T>(Func<T> fn, int timeoutMs = 5000)
        {
            T result = default(T);
            Exception error = null;
            using (var done = new ManualResetEventSlim(false))
            {
                ThreadMarshaler.Execute(() =>
                {
                    try { result = fn(); }
                    catch (Exception ex) { error = ex; }
                    finally { done.Set(); }
                });
                if (!done.Wait(timeoutMs))
                    throw new TimeoutException("Civil 3D main thread did not answer in time.");
            }
            if (error != null)
                ExceptionDispatchInfo.Capture(error).Throw();
            return result;
        }

        private static Document McpFindDocument(string drawingId)
        {
            var mgr = Application.DocumentManager;
            if (string.IsNullOrWhiteSpace(drawingId)) return mgr.MdiActiveDocument;
            foreach (Document doc in mgr)
            {
                if (doc == null) continue;
                string full = doc.Name ?? "";
                string dbPath = "";
                try { dbPath = doc.Database?.Filename ?? ""; } catch { }
                if (string.Equals(full, drawingId, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(dbPath, drawingId, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(Path.GetFileName(full), Path.GetFileName(drawingId), StringComparison.OrdinalIgnoreCase))
                    return doc;
            }
            return null;
        }

        private static async Task<McpExecutionResult> McpExecuteRequestAsync(string tool, JObject args, string drawingId)
        {
            double deadline = McpEpochNow() + 30.0;
            var task = Task.Run(() => RunOnMainThread(() =>
            {
                var doc = McpFindDocument(drawingId);
                if (doc == null)
                    return new McpExecutionResult
                    {
                        Outcome = McpFail("conflict", "The drawing is not open in Civil 3D.", "Re-attach the drawing with drawing_attach."),
                    };
                try { Application.DocumentManager.MdiActiveDocument = doc; } catch { }
                string before = McpFingerprint(doc);
                JObject outcome = McpExecuteToolCore(doc, tool, args ?? new JObject());
                string after = McpFingerprint(doc);
                return new McpExecutionResult { Outcome = outcome, FingerprintBefore = before, FingerprintAfter = after };
            }, 30000));
            var finished = await Task.WhenAny(task, Task.Delay(30000));
            if (finished != task)
                throw new McpToolException("connector_timeout", "The Civil 3D operation timed out.");
            return await task;
        }

        private static string McpResolveToolName(string tool)
        {
            if (string.IsNullOrWhiteSpace(tool)) return tool;
            return McpAliases.TryGetValue(tool, out var canonical) ? canonical : tool;
        }

        private static JObject McpExecuteToolCore(Document doc, string rawTool, JObject args)
        {
            string tool = McpResolveToolName(rawTool);
            try
            {
                switch (tool)
                {
                    case "drawing_info": return McpDrawingInfo(doc);
                    case "entity_list": return McpEntityList(doc, args);
                    case "entity_get": return McpEntityGet(doc, args);
                    case "entity_create": return McpEntityCreate(doc, args);
                    case "entity_create_many": return McpEntityCreateMany(doc, args);
                    case "entity_update": return McpEntityUpdate(doc, args);
                    case "entity_delete": return McpEntityDelete(doc, args);
                    case "entity_delete_many": return McpEntityDeleteMany(doc, args);
                    case "layer_list": return McpLayerList(doc, args);
                    case "layer_create": return McpLayerCreate(doc, args);
                    case "layer_create_many": return McpLayerCreateMany(doc, args);
                    case "layer_update": return McpLayerUpdate(doc, args);
                    case "layer_delete": return McpLayerDelete(doc, args);
                    case "layer_delete_many": return McpLayerDeleteMany(doc, args);
                    case "cad_batch": return McpCadBatch(doc, args);
                    case "view_screenshot": return McpViewScreenshot(doc, args);
                    case "tin_generate":
                        return McpFail("unsupported_capability", "This connector build does not create a native TIN surface.", "Use a headless drawing handle for TIN generation.");
                    case "drawing_save":
                        return McpFail("unsupported_capability", "Live saving is not enabled in this connector build.");
                    default:
                        return McpFail("unknown_tool", $"Tool '{rawTool}' is not supported by the connector.");
                }
            }
            catch (McpToolException ex)
            {
                return McpFail(ex.Kind, ex.Message, ex.Hint);
            }
            catch (Exception ex)
            {
                return McpFail("backend_error", ex.Message);
            }
        }

        private static JObject McpOk(string summary, JObject data = null, JObject receipt = null)
        {
            var o = new JObject { ["ok"] = true, ["summary"] = summary };
            if (data != null) o["data"] = data;
            if (receipt != null) o["receipt"] = receipt;
            return o;
        }

        private static JObject McpFail(string kind, string error, string hint = null, JObject data = null)
        {
            var o = new JObject
            {
                ["ok"] = false,
                ["kind"] = kind,
                ["error"] = error,
                ["summary"] = error,
            };
            if (!string.IsNullOrEmpty(hint))
                o["hints"] = new JArray(hint);
            if (data != null) o["data"] = data;
            return o;
        }

        private static JObject McpReceipt(int added, int modified, int deleted, JArray entities = null, JArray layers = null, JArray warnings = null)
        {
            return new JObject
            {
                ["changes"] = new JObject
                {
                    ["added"] = added,
                    ["modified"] = modified,
                    ["deleted"] = deleted,
                },
                ["entities"] = entities ?? new JArray(),
                ["layers"] = layers ?? new JArray(),
                ["warnings"] = warnings ?? new JArray(),
            };
        }

        // ---- fingerprint -----------------------------------------------------

        private static string McpFingerprint(Document doc)
        {
            try
            {
                var db = doc.Database;
                var lines = new List<string>();
                using (Transaction tr = db.TransactionManager.StartTransaction())
                {
                    var bt = (BlockTable)tr.GetObject(db.BlockTableId, OpenMode.ForRead);
                    var lt = (LayerTable)tr.GetObject(db.LayerTableId, OpenMode.ForRead);
                    foreach (ObjectId layerId in lt)
                    {
                        var layer = tr.GetObject(layerId, OpenMode.ForRead) as LayerTableRecord;
                        if (layer == null) continue;
                        lines.Add($"L|{layer.Name}|{layer.Color.ColorIndex}|{(int)layer.LineWeight}|{layer.IsFrozen}|{layer.IsLocked}");
                    }
                    var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForRead);
                    int count = 0;
                    foreach (ObjectId id in ms)
                    {
                        var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                        if (ent == null) continue;
                        count++;
                        lines.Add($"E|{ent.Handle}|{McpEntityType(ent)}|{ent.Layer}");
                    }
                    lines.Add($"C|{count}");
                    tr.Commit();
                }
                lines.Sort(StringComparer.Ordinal);
                using var sha = SHA256.Create();
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(string.Join("\n", lines)));
                return Convert.ToHexString(hash).ToLowerInvariant();
            }
            catch
            {
                return null;
            }
        }

        // ---- entity helpers --------------------------------------------------

        private static string McpEntityType(Entity ent)
        {
            if (ent is Line) return "line";
            if (ent is Polyline) return "polyline";
            if (ent is Circle) return "circle";
            if (ent is Arc) return "arc";
            if (ent is DBText) return "text";
            if (ent is MText) return "mtext";
            if (ent is DBPoint) return "point";
            if (ent is BlockReference) return "block_reference";
            if (ent is Hatch) return "hatch";
            return ent.GetType().Name.ToLowerInvariant();
        }

        private static JArray McpPointArray(Point3d p)
        {
            return new JArray(p.X, p.Y, p.Z);
        }

        private static Point3d McpParsePoint(JToken token, string name)
        {
            if (token is JArray arr && arr.Count >= 2)
                return new Point3d(arr[0].Value<double>(), arr[1].Value<double>(), arr.Count > 2 ? arr[2].Value<double>() : 0);
            if (token is JObject obj)
            {
                double x = obj["x"]?.Value<double?>() ?? obj["easting"]?.Value<double?>() ?? double.NaN;
                double y = obj["y"]?.Value<double?>() ?? obj["northing"]?.Value<double?>() ?? double.NaN;
                double z = obj["z"]?.Value<double?>() ?? obj["elevation"]?.Value<double?>() ?? 0;
                if (!double.IsNaN(x) && !double.IsNaN(y)) return new Point3d(x, y, z);
                // [0,1] style or {0,1}
            }
            throw new McpToolException("schema_invalid", $"'{name}' must be [x, y] or {{x, y}}.");
        }

        private static JObject McpEntityInfo(Entity ent, Transaction tr)
        {
            var info = new JObject
            {
                ["handle"] = ent.Handle.ToString(),
                ["type"] = McpEntityType(ent),
                ["layer"] = ent.Layer,
            };
            var geom = new JObject();
            if (ent is Line line)
            {
                geom["start"] = McpPointArray(line.StartPoint);
                geom["end"] = McpPointArray(line.EndPoint);
                info["geometry"] = geom;
            }
            else if (ent is Polyline pl)
            {
                var verts = new JArray();
                for (int i = 0; i < pl.NumberOfVertices; i++)
                {
                    var p = pl.GetPoint2dAt(i);
                    verts.Add(new JArray(p.X, p.Y));
                }
                geom["vertices"] = verts;
                geom["closed"] = pl.Closed;
                info["geometry"] = geom;
            }
            else if (ent is Circle circle)
            {
                geom["center"] = McpPointArray(circle.Center);
                geom["radius"] = circle.Radius;
                info["geometry"] = geom;
            }
            else if (ent is Arc arc)
            {
                geom["center"] = McpPointArray(arc.Center);
                geom["radius"] = arc.Radius;
                geom["startAngle"] = arc.StartAngle * 180.0 / Math.PI;
                geom["endAngle"] = arc.EndAngle * 180.0 / Math.PI;
                info["geometry"] = geom;
            }
            else if (ent is DBText text)
            {
                geom["location"] = McpPointArray(text.Position);
                geom["height"] = text.Height;
                geom["rotation"] = text.Rotation * 180.0 / Math.PI;
                info["geometry"] = geom;
                info["text"] = text.TextString;
            }
            else if (ent is MText mtext)
            {
                geom["location"] = McpPointArray(mtext.Location);
                geom["height"] = mtext.TextHeight;
                geom["rotation"] = mtext.Rotation * 180.0 / Math.PI;
                info["geometry"] = geom;
                info["text"] = mtext.Contents;
            }
            else if (ent is DBPoint pt)
            {
                geom["location"] = McpPointArray(pt.Position);
                info["geometry"] = geom;
            }
            else if (ent is BlockReference bref)
            {
                geom["location"] = McpPointArray(bref.Position);
                info["geometry"] = geom;
                try { info["blockName"] = bref.Name; } catch { }
            }
            return info;
        }

        private static Entity McpFindEntity(Transaction tr, Database db, string handle)
        {
            if (string.IsNullOrWhiteSpace(handle))
                throw new McpToolException("schema_invalid", "'entityHandle' is required.");
            var bt = (BlockTable)tr.GetObject(db.BlockTableId, OpenMode.ForRead);
            var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForRead);
            foreach (ObjectId id in ms)
            {
                var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                if (ent != null && string.Equals(ent.Handle.ToString(), handle.Trim(), StringComparison.OrdinalIgnoreCase))
                    return ent;
            }
            throw new McpToolException("unknown_handle", $"No entity with handle {handle}.");
        }

        private static LayerTableRecord McpEnsureLayer(Transaction tr, LayerTable lt, string name)
        {
            if (string.IsNullOrWhiteSpace(name)) name = "0";
            if (lt.Has(name))
                return (LayerTableRecord)tr.GetObject(lt[name], OpenMode.ForRead);
            lt.UpgradeOpen();
            var layer = new LayerTableRecord { Name = name };
            lt.Add(layer);
            tr.AddNewlyCreatedDBObject(layer, true);
            return layer;
        }

        private static Entity McpBuildEntity(Transaction tr, Database db, BlockTableRecord ms, LayerTable lt, JObject args)
        {
            string type = (args["type"]?.ToString() ?? "").Trim().ToLowerInvariant();
            var geometry = args["geometry"] as JObject ?? new JObject();
            string layer = args["layer"]?.ToString() ?? "0";
            McpEnsureLayer(tr, lt, layer);
            Entity ent;
            switch (type)
            {
                case "line":
                    {
                        var p1 = McpParsePoint(geometry["start"], "geometry.start");
                        var p2 = McpParsePoint(geometry["end"], "geometry.end");
                        ent = new Line(p1, p2);
                        break;
                    }
                case "polyline":
                    {
                        var verts = geometry["vertices"] as JArray;
                        if (verts == null || verts.Count < 2)
                            throw new McpToolException("schema_invalid", "'geometry.vertices' must have at least 2 vertices.");
                        var pl = new Polyline();
                        for (int i = 0; i < verts.Count; i++)
                        {
                            var p = McpParsePoint(verts[i], "geometry.vertices");
                            pl.AddVertexAt(i, new Point2d(p.X, p.Y), 0, 0, 0);
                        }
                        pl.Closed = geometry["closed"]?.ToObject<bool?>() ?? false;
                        ent = pl;
                        break;
                    }
                case "circle":
                    {
                        var center = McpParsePoint(geometry["center"], "geometry.center");
                        double radius = geometry["radius"]?.ToObject<double?>() ?? 0;
                        if (radius <= 0) throw new McpToolException("schema_invalid", "'geometry.radius' must be greater than zero.");
                        ent = new Circle(center, new Vector3d(0, 0, 1), radius);
                        break;
                    }
                case "arc":
                    {
                        var center = McpParsePoint(geometry["center"], "geometry.center");
                        double radius = geometry["radius"]?.ToObject<double?>() ?? 0;
                        if (radius <= 0) throw new McpToolException("schema_invalid", "'geometry.radius' must be greater than zero.");
                        double start = (geometry["startAngle"]?.ToObject<double?>() ?? 0) * Math.PI / 180.0;
                        double end = (geometry["endAngle"]?.ToObject<double?>() ?? 90) * Math.PI / 180.0;
                        ent = new Arc(center, radius, start, end);
                        break;
                    }
                case "text":
                case "mtext":
                    {
                        var location = McpParsePoint(geometry["location"], "geometry.location");
                        double height = geometry["height"]?.ToObject<double?>() ?? 2.5;
                        double rotation = (geometry["rotation"]?.ToObject<double?>() ?? 0) * Math.PI / 180.0;
                        string text = args["text"]?.ToString() ?? geometry["text"]?.ToString() ?? "";
                        if (type == "text")
                            ent = new DBText { Position = location, Height = height, Rotation = rotation, TextString = text };
                        else
                            ent = new MText { Location = location, TextHeight = height, Rotation = rotation, Contents = text };
                        break;
                    }
                case "point":
                    {
                        var location = McpParsePoint(geometry["location"], "geometry.location");
                        ent = new DBPoint(location);
                        break;
                    }
                default:
                    throw new McpToolException("schema_invalid", $"Unsupported entity type '{type}'.");
            }
            ent.Layer = layer;
            ms.AppendEntity(ent);
            tr.AddNewlyCreatedDBObject(ent, true);
            return ent;
        }

        private static JObject McpEntityInfoFor(Entity ent, JObject args = null)
        {
            return new JObject
            {
                ["handle"] = ent.Handle.ToString(),
                ["type"] = McpEntityType(ent),
                ["layer"] = ent.Layer,
            };
        }

        // ---- drawing / entity tools -----------------------------------------

        private static JObject McpDrawingInfo(Document doc)
        {
            var db = doc.Database;
            using (Transaction tr = db.TransactionManager.StartTransaction())
            {
                var bt = (BlockTable)tr.GetObject(db.BlockTableId, OpenMode.ForRead);
                var lt = (LayerTable)tr.GetObject(db.LayerTableId, OpenMode.ForRead);
                int layerCount = 0;
                foreach (ObjectId id in lt) layerCount++;
                var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForRead);
                int entityCount = 0;
                foreach (ObjectId id in ms)
                    if (tr.GetObject(id, OpenMode.ForRead) is Entity) entityCount++;
                tr.Commit();
                var data = new JObject
                {
                    ["title"] = doc.Name,
                    ["entityCount"] = entityCount,
                    ["layerCount"] = layerCount,
                    ["units"] = doc.Database.Insunits.ToString(),
                    ["extents"] = new JObject
                    {
                        ["min"] = McpPointArray(db.Extmin),
                        ["max"] = McpPointArray(db.Extmax),
                    },
                };
                return McpOk($"Drawing {doc.Name}: {entityCount} entities.", data);
            }
        }

        private static JObject McpEntityList(Document doc, JObject args)
        {
            string typeFilter = args["type"]?.ToString();
            string layerFilter = args["layer"]?.ToString();
            int limit = args["limit"]?.ToObject<int?>() ?? 200;
            int cursor = 0;
            if (args["cursor"] != null && !int.TryParse(args["cursor"].ToString(), out cursor)) cursor = 0;
            bool compact = args["compact"]?.ToObject<bool?>() ?? false;
            var matches = new JArray();
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                var bt = (BlockTable)tr.GetObject(doc.Database.BlockTableId, OpenMode.ForRead);
                var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForRead);
                foreach (ObjectId id in ms)
                {
                    var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                    if (ent == null) continue;
                    string type = McpEntityType(ent);
                    if (!string.IsNullOrEmpty(typeFilter) &&
                        !(string.Equals(typeFilter, type, StringComparison.OrdinalIgnoreCase) ||
                          (typeFilter.Equals("dbpoint", StringComparison.OrdinalIgnoreCase) && type == "point")))
                        continue;
                    if (!string.IsNullOrEmpty(layerFilter) &&
                        !string.Equals(ent.Layer, layerFilter, StringComparison.OrdinalIgnoreCase)) continue;
                    if (!compact || matches.Count < 1000)
                    {
                        var info = compact ? McpEntityInfoFor(ent) : McpEntityInfo(ent, tr);
                        matches.Add(info);
                    }
                }
                tr.Commit();
            }
            var slice = new JArray();
            for (int i = cursor; i < matches.Count && slice.Count < Math.Max(1, Math.Min(limit, 2000)); i++)
                slice.Add(matches[i]);
            int next = cursor + slice.Count;
            var data = new JObject
            {
                ["total"] = matches.Count,
                ["entities"] = slice,
                ["nextCursor"] = next < matches.Count ? next.ToString() : null,
            };
            return McpOk($"{matches.Count} entities match; {slice.Count} returned.", data);
        }

        private static JObject McpEntityGet(Document doc, JObject args)
        {
            string handle = args["entityHandle"]?.ToString();
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                var ent = McpFindEntity(tr, doc.Database, handle);
                var info = McpEntityInfo(ent, tr);
                tr.Commit();
                return McpOk($"Entity {info["handle"]} ({info["type"]}).", info);
            }
        }

        private static JObject McpEntityCreate(Document doc, JObject args)
        {
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var bt = (BlockTable)tr.GetObject(doc.Database.BlockTableId, OpenMode.ForRead);
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForWrite);
                    var ent = McpBuildEntity(tr, doc.Database, ms, lt, args);
                    var info = McpEntityInfo(ent, tr);
                    tr.Commit();
                    var receipt = McpReceipt(1, 0, 0, new JArray(info), null, null);
                    return McpOk($"Created {info["type"]} {info["handle"]} on layer {info["layer"]}.", new JObject { ["entity"] = info }, receipt);
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpEntityCreateMany(Document doc, JObject args)
        {
            var items = args["items"] as JArray;
            if (items == null || items.Count == 0)
                throw new McpToolException("schema_invalid", "'items' must be a non-empty list.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var bt = (BlockTable)tr.GetObject(doc.Database.BlockTableId, OpenMode.ForRead);
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    var ms = (BlockTableRecord)tr.GetObject(bt[BlockTableRecord.ModelSpace], OpenMode.ForWrite);
                    var infos = new JArray();
                    foreach (var token in items)
                    {
                        var item = token as JObject;
                        if (item == null) throw new McpToolException("schema_invalid", "Each item must be an object.");
                        var ent = McpBuildEntity(tr, doc.Database, ms, lt, item);
                        infos.Add(McpEntityInfo(ent, tr));
                    }
                    tr.Commit();
                    return McpOk($"Created {infos.Count} entities.", new JObject { ["entities"] = infos }, McpReceipt(infos.Count, 0, 0, infos));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpEntityUpdate(Document doc, JObject args)
        {
            string handle = args["entityHandle"]?.ToString();
            string layer = args["layer"]?.ToString();
            var geometry = args["geometry"] as JObject;
            if (layer == null && geometry == null)
                throw new McpToolException("schema_invalid", "Pass 'layer' or 'geometry' to update.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var ent = McpFindEntity(tr, doc.Database, handle);
                    ent.UpgradeOpen();
                    if (!string.IsNullOrEmpty(layer))
                    {
                        var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                        McpEnsureLayer(tr, lt, layer);
                        ent.Layer = layer;
                    }
                    if (geometry != null && ent is Polyline pl && geometry["closed"] != null)
                        pl.Closed = geometry["closed"].ToObject<bool>();
                    var info = McpEntityInfo(ent, tr);
                    tr.Commit();
                    return McpOk($"Updated {info["type"]} {info["handle"]}.", new JObject { ["entity"] = info }, McpReceipt(0, 1, 0, new JArray(info)));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpEntityDelete(Document doc, JObject args)
        {
            string handle = args["entityHandle"]?.ToString();
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var ent = McpFindEntity(tr, doc.Database, handle);
                    var info = McpEntityInfoFor(ent);
                    ent.UpgradeOpen();
                    ent.Erase();
                    tr.Commit();
                    return McpOk($"Deleted {info["type"]} {info["handle"]}.", new JObject { ["deleted"] = info }, McpReceipt(0, 0, 1, new JArray(info)));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpEntityDeleteMany(Document doc, JObject args)
        {
            var handles = args["entityHandles"] as JArray;
            if (handles == null || handles.Count == 0)
                throw new McpToolException("schema_invalid", "'entityHandles' must be a non-empty list.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var ents = new List<Entity>();
                    foreach (var h in handles)
                        ents.Add(McpFindEntity(tr, doc.Database, h?.ToString()));
                    var infos = new JArray();
                    foreach (var ent in ents)
                    {
                        infos.Add(McpEntityInfoFor(ent));
                        ent.UpgradeOpen();
                        ent.Erase();
                    }
                    tr.Commit();
                    return McpOk($"Deleted {infos.Count} entities.", new JObject { ["deleted"] = infos }, McpReceipt(0, 0, infos.Count, infos));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        // ---- layer tools -----------------------------------------------------

        private static JObject McpLayerInfo(LayerTableRecord layer, Transaction tr, int? entityCount = null)
        {
            string linetype = "CONTINUOUS";
            try
            {
                var ltt = tr.GetObject(layer.LinetypeObjectId, OpenMode.ForRead) as LinetypeTableRecord;
                if (ltt != null) linetype = ltt.Name;
            }
            catch { }
            var info = new JObject
            {
                ["name"] = layer.Name,
                ["color"] = layer.Color.ColorIndex,
                ["linetype"] = linetype,
                ["lineweight"] = (int)layer.LineWeight / 100.0,
                ["frozen"] = layer.IsFrozen,
                ["locked"] = layer.IsLocked,
            };
            if (entityCount.HasValue) info["entityCount"] = entityCount.Value;
            return info;
        }

        private static JObject McpLayerList(Document doc, JObject args)
        {
            var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            var layers = new JArray();
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                var bt = (BlockTable)tr.GetObject(doc.Database.BlockTableId, OpenMode.ForRead);
                foreach (ObjectId btrId in bt)
                {
                    var btr = tr.GetObject(btrId, OpenMode.ForRead) as BlockTableRecord;
                    if (btr == null) continue;
                    foreach (ObjectId id in btr)
                    {
                        var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                        if (ent == null) continue;
                        counts[ent.Layer] = counts.TryGetValue(ent.Layer, out var n) ? n + 1 : 1;
                    }
                }
                var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                foreach (ObjectId id in lt)
                {
                    var layer = tr.GetObject(id, OpenMode.ForRead) as LayerTableRecord;
                    if (layer == null) continue;
                    counts.TryGetValue(layer.Name, out var n);
                    layers.Add(McpLayerInfo(layer, tr, n));
                }
                tr.Commit();
            }
            return McpOk($"{layers.Count} layers.", new JObject { ["layers"] = layers, ["total"] = layers.Count });
        }

        private static LayerTableRecord McpCreateOrUpdateLayer(Transaction tr, Database db, LayerTable lt, LayerTableRecord existing, JObject spec)
        {
            string name = spec["name"]?.ToString();
            if (string.IsNullOrWhiteSpace(name))
                throw new McpToolException("schema_invalid", "Layer 'name' is required.");
            LayerTableRecord layer = existing;
            bool isNew = layer == null;
            if (isNew)
            {
                lt.UpgradeOpen();
                layer = new LayerTableRecord { Name = name };
                lt.Add(layer);
                tr.AddNewlyCreatedDBObject(layer, true);
            }
            else
            {
                layer.UpgradeOpen();
            }
            if (spec["color"] != null)
            {
                int color = spec["color"].ToObject<int>();
                layer.Color = Autodesk.AutoCAD.Colors.Color.FromColorIndex(Autodesk.AutoCAD.Colors.ColorMethod.ByAci, (short)color);
            }
            string linetype = spec["linetype"]?.ToString();
            if (!string.IsNullOrEmpty(linetype))
            {
                var ltt = (LinetypeTable)tr.GetObject(db.LinetypeTableId, OpenMode.ForRead);
                if (ltt.Has(linetype))
                    layer.LinetypeObjectId = ltt[linetype];
            }
            if (spec["lineweight"] != null)
                layer.LineWeight = MmToLineWeight(spec["lineweight"].ToObject<double>());
            if (spec["frozen"] != null) layer.IsFrozen = spec["frozen"].ToObject<bool>();
            if (spec["locked"] != null) layer.IsLocked = spec["locked"].ToObject<bool>();
            return layer;
        }

        private static JObject McpLayerCreate(Document doc, JObject args)
        {
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    string name = args["name"]?.ToString();
                    if (string.IsNullOrWhiteSpace(name))
                        throw new McpToolException("schema_invalid", "'name' is required.");
                    if (lt.Has(name))
                        throw new McpToolException("conflict", $"Layer '{name}' already exists.");
                    var layer = McpCreateOrUpdateLayer(tr, doc.Database, lt, null, args);
                    var info = McpLayerInfo(layer, tr);
                    tr.Commit();
                    return McpOk($"Created layer {info["name"]}.", info, McpReceipt(1, 0, 0, null, new JArray(info)));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpLayerCreateMany(Document doc, JObject args)
        {
            var specs = args["layers"] as JArray;
            if (specs == null || specs.Count == 0)
                throw new McpToolException("schema_invalid", "'layers' must be a non-empty list.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    var infos = new JArray();
                    foreach (var token in specs)
                    {
                        var spec = token as JObject;
                        if (spec == null) throw new McpToolException("schema_invalid", "Each layer item must be an object.");
                        string name = spec["name"]?.ToString();
                        if (string.IsNullOrWhiteSpace(name)) throw new McpToolException("schema_invalid", "Layer 'name' is required.");
                        LayerTableRecord existing = lt.Has(name)
                            ? (LayerTableRecord)tr.GetObject(lt[name], OpenMode.ForRead)
                            : null;
                        var layer = McpCreateOrUpdateLayer(tr, doc.Database, lt, existing, spec);
                        infos.Add(McpLayerInfo(layer, tr));
                    }
                    tr.Commit();
                    return McpOk($"Created {infos.Count} layers.", new JObject { ["layers"] = infos }, McpReceipt(infos.Count, 0, 0, null, infos));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpLayerUpdate(Document doc, JObject args)
        {
            string name = args["name"]?.ToString();
            if (string.IsNullOrWhiteSpace(name))
                throw new McpToolException("schema_invalid", "'name' is required.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    if (!lt.Has(name))
                        throw new McpToolException("unknown_handle", $"Layer '{name}' does not exist.");
                    var existing = (LayerTableRecord)tr.GetObject(lt[name], OpenMode.ForRead);
                    var layer = McpCreateOrUpdateLayer(tr, doc.Database, lt, existing, args);
                    var info = McpLayerInfo(layer, tr);
                    tr.Commit();
                    return McpOk($"Updated layer {info["name"]}.", info, McpReceipt(0, 1, 0, null, new JArray(info)));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static void McpCheckLayerCanDelete(Transaction tr, Database db, LayerTable lt, string name)
        {
            if (string.IsNullOrWhiteSpace(name))
                throw new McpToolException("schema_invalid", "Layer 'name' is required.");
            if (string.Equals(name, "0", StringComparison.OrdinalIgnoreCase))
                throw new McpToolException("conflict", "Layer '0' cannot be deleted.");
            if (!lt.Has(name))
                throw new McpToolException("unknown_handle", $"Layer '{name}' does not exist.");
            var clayer = (LayerTableRecord)tr.GetObject(db.Clayer, OpenMode.ForRead);
            if (string.Equals(name, clayer.Name, StringComparison.OrdinalIgnoreCase))
                throw new McpToolException("conflict", $"Layer '{name}' is the current layer.");
            var bt = (BlockTable)tr.GetObject(db.BlockTableId, OpenMode.ForRead);
            foreach (ObjectId btrId in bt)
            {
                var btr = tr.GetObject(btrId, OpenMode.ForRead) as BlockTableRecord;
                if (btr == null) continue;
                foreach (ObjectId id in btr)
                {
                    var ent = tr.GetObject(id, OpenMode.ForRead) as Entity;
                    if (ent != null && string.Equals(ent.Layer, name, StringComparison.OrdinalIgnoreCase))
                        throw new McpToolException("conflict", $"Layer '{name}' has entities.");
                }
            }
        }

        private static JObject McpLayerDelete(Document doc, JObject args)
        {
            string name = args["name"]?.ToString();
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    McpCheckLayerCanDelete(tr, doc.Database, lt, name);
                    var layer = (LayerTableRecord)tr.GetObject(lt[name], OpenMode.ForWrite);
                    var info = McpLayerInfo(layer, tr);
                    layer.Erase();
                    tr.Commit();
                    return McpOk($"Deleted layer {name}.", new JObject { ["deleted"] = info }, McpReceipt(0, 0, 1, null, new JArray(info)));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        private static JObject McpLayerDeleteMany(Document doc, JObject args)
        {
            var names = args["names"] as JArray;
            if (names == null || names.Count == 0)
                throw new McpToolException("schema_invalid", "'names' must be a non-empty list.");
            using (doc.LockDocument())
            using (Transaction tr = doc.Database.TransactionManager.StartTransaction())
            {
                try
                {
                    var lt = (LayerTable)tr.GetObject(doc.Database.LayerTableId, OpenMode.ForRead);
                    var clean = new List<string>();
                    foreach (var token in names)
                    {
                        string name = token?.ToString();
                        McpCheckLayerCanDelete(tr, doc.Database, lt, name);
                        clean.Add(name);
                    }
                    var infos = new JArray();
                    foreach (var name in clean)
                    {
                        var layer = (LayerTableRecord)tr.GetObject(lt[name], OpenMode.ForWrite);
                        infos.Add(McpLayerInfo(layer, tr));
                        layer.Erase();
                    }
                    tr.Commit();
                    return McpOk($"Deleted {infos.Count} layers.", new JObject { ["deleted"] = infos }, McpReceipt(0, 0, infos.Count, null, infos));
                }
                catch
                {
                    tr.Abort();
                    throw;
                }
            }
        }

        // ---- cad_batch -------------------------------------------------------

        private static JToken McpResolveRefs(JToken token, Dictionary<string, JObject> bound)
        {
            if (token is JValue val && val.Type == JTokenType.String)
            {
                string s = val.Value<string>() ?? "";
                if (!s.StartsWith("$")) return token.DeepClone();
                string[] parts = s.Substring(1).Split('.');
                if (!bound.TryGetValue(parts[0], out var current))
                    throw new McpToolException("schema_invalid", $"Reference '{s}' has no earlier bound step.");
                JToken cursor = current;
                for (int i = 1; i < parts.Length; i++)
                {
                    if (cursor is JObject o && o[parts[i]] != null) cursor = o[parts[i]];
                    else if (cursor is JArray a && int.TryParse(parts[i], out int idx) && idx >= 0 && idx < a.Count) cursor = a[idx];
                    else throw new McpToolException("schema_invalid", $"Reference '{s}' does not resolve.");
                }
                return cursor.DeepClone();
            }
            if (token is JObject obj)
            {
                var clone = new JObject();
                foreach (var prop in obj.Properties())
                    clone[prop.Name] = McpResolveRefs(prop.Value, bound);
                return clone;
            }
            if (token is JArray arr)
            {
                var clone = new JArray();
                foreach (var item in arr)
                    clone.Add(McpResolveRefs(item, bound));
                return clone;
            }
            return token.DeepClone();
        }

        private static void McpMergeReceipt(JObject target, JObject receipt)
        {
            if (receipt == null) return;
            var changes = receipt["changes"] as JObject;
            if (changes != null)
            {
                foreach (var key in new[] { "added", "modified", "deleted" })
                {
                    int cur = target[key]?.ToObject<int>() ?? 0;
                    int add = changes[key]?.ToObject<int>() ?? 0;
                    target[key] = cur + add;
                }
            }
            if (receipt["entities"] is JArray adds)
            {
                var ents = target["entities"] as JArray ?? new JArray();
                foreach (var e in adds) ents.Add(e.DeepClone());
                target["entities"] = ents;
            }
            if (receipt["layers"] is JArray ladds)
            {
                var layers = target["layers"] as JArray ?? new JArray();
                foreach (var l in ladds) layers.Add(l.DeepClone());
                target["layers"] = layers;
            }
        }

        private static JObject McpCadBatch(Document doc, JObject args)
        {
            var steps = args["steps"] as JArray;
            if (steps == null || steps.Count == 0)
                throw new McpToolException("schema_invalid", "'steps' must be a non-empty list.");
            string onError = args["onError"]?.ToString() ?? "auto";
            if (onError != "auto" && onError != "stop")
                throw new McpToolException("schema_invalid", "'onError' must be 'auto' or 'stop'.");
            string label = args["label"]?.ToString();
            var results = new JArray();
            var bound = new Dictionary<string, JObject>();
            var receipt = new JObject
            {
                ["changes"] = new JObject { ["added"] = 0, ["modified"] = 0, ["deleted"] = 0 },
                ["entities"] = new JArray(),
                ["layers"] = new JArray(),
                ["warnings"] = new JArray(),
            };
            bool wrote = false;
            int executed = 0;
            bool useUndo = onError == "auto";
            if (useUndo)
                doc.SendStringToExecute("_.UNDO _BE\n", true, false, false);
            try
            {
                for (int index = 0; index < steps.Count; index++)
                {
                    var step = steps[index] as JObject;
                    if (step == null)
                        throw new McpToolException("schema_invalid", $"Step {index} must be an object.");
                    string stepTool = step["tool"]?.ToString() ?? "";
                    string canonical = McpResolveToolName(stepTool);
                    if (canonical == "cad_batch" || canonical == "search_tools" || canonical == "describe_tool" || canonical == "call_tool")
                    {
                        var refused = new JObject
                        {
                            ["refused"] = true,
                            ["step"] = index,
                            ["reason"] = "unknown_tool",
                        };
                        if (useUndo) { doc.SendStringToExecute("_.UNDO _B\n", true, false, false); }
                        return McpFail("unknown_tool", $"Step {index}: '{stepTool}' cannot run inside cad_batch.", null, refused);
                    }
                    JObject stepArgs;
                    try
                    {
                        var rawArgs = step["arguments"] as JObject ?? new JObject();
                        stepArgs = (JObject)McpResolveRefs(rawArgs, bound);
                    }
                    catch (McpToolException mex)
                    {
                        if (useUndo) { doc.SendStringToExecute("_.UNDO _B\n", true, false, false); }
                        return McpFail(mex.Kind, $"Step {index}: {mex.Message}", null, new JObject { ["refused"] = true, ["step"] = index, ["reason"] = "unresolved_reference" });
                    }
                    var stepOutcome = McpExecuteToolCore(doc, canonical, stepArgs);
                    if (stepOutcome.Value<bool?>("ok") == true)
                    {
                        string bind = step["bind"]?.ToString();
                        results.Add(new JObject
                        {
                            ["index"] = index,
                            ["tool"] = canonical,
                            ["ok"] = true,
                            ["bound"] = string.IsNullOrEmpty(bind) ? null : "$" + bind,
                        });
                        if (!string.IsNullOrEmpty(bind))
                        {
                            var bindData = stepOutcome["data"] as JObject ?? new JObject();
                            if (bindData.Count == 1 && bindData["entity"] is JObject entityObj)
                                bindData = entityObj;
                            bound[bind] = bindData;
                        }
                        var stepReceipt = stepOutcome["receipt"] as JObject;
                        if (stepReceipt != null)
                        {
                            McpMergeReceipt(receipt, stepReceipt);
                            var changes = receipt["changes"];
                            if ((changes["added"]?.ToObject<int>() ?? 0) +
                                (changes["modified"]?.ToObject<int>() ?? 0) +
                                (changes["deleted"]?.ToObject<int>() ?? 0) > 0)
                                wrote = true;
                        }
                        executed++;
                        continue;
                    }
                    string kind = stepOutcome["kind"]?.ToString() ?? "backend_error";
                    string err = stepOutcome["error"]?.ToString() ?? stepOutcome["summary"]?.ToString() ?? "Step failed.";
                    results.Add(new JObject
                    {
                        ["index"] = index,
                        ["tool"] = canonical,
                        ["ok"] = false,
                        ["kind"] = kind,
                        ["error"] = err,
                    });
                    string reason = $"step {index} failed: {kind}";
                    if (useUndo)
                    {
                        doc.SendStringToExecute("_.UNDO _B\n", true, false, false);
                    }
                    var atomicity = new JObject
                    {
                        ["default_applied"] = true,
                        ["rolled_back"] = useUndo ? "unverified" : false,
                        ["verified"] = !useUndo,
                        ["reason"] = reason,
                    };
                    var data = new JObject
                    {
                        ["steps"] = results,
                        ["atomicity"] = atomicity,
                    };
                    return McpFail(kind, err, null, data);
                }
                if (useUndo)
                    doc.SendStringToExecute("_.UNDO _E\n", true, false, false);
                if (receipt["entities"] is JArray && ((JArray)receipt["entities"]).Count == 0)
                    receipt.Remove("entities");
                if (receipt["layers"] is JArray && ((JArray)receipt["layers"]).Count == 0)
                    receipt.Remove("layers");
                receipt.Remove("warnings");
                var okData = new JObject
                {
                    ["steps"] = results,
                    ["receipt"] = receipt,
                    ["atomicity"] = new JObject
                    {
                        ["default_applied"] = true,
                        ["rolled_back"] = false,
                        ["verified"] = true,
                    },
                };
                if (!string.IsNullOrEmpty(label)) okData["label"] = label;
                return McpOk($"Batch of {steps.Count} steps succeeded.", okData, (JObject)receipt.DeepClone());
            }
            catch
            {
                if (useUndo) doc.SendStringToExecute("_.UNDO _B\n", true, false, false);
                throw;
            }
        }

        // ---- view_screenshot -------------------------------------------------

        [StructLayout(LayoutKind.Sequential)]
        private struct McpRect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out McpRect rect);

        private static JObject McpViewScreenshot(Document doc, JObject args)
        {
            int maxEdge = args["size"]?.ToObject<int?>() ?? 1600;
            maxEdge = Math.Max(64, Math.Min(maxEdge, 1600));
            bool overlay = args["overlay_handles"]?.ToObject<bool?>() ?? false;
            IntPtr hwnd = IntPtr.Zero;
            try { hwnd = Application.MainWindow.Handle; } catch { }
            if (hwnd == IntPtr.Zero)
                return McpFail("backend_error", "Could not find the Civil 3D window for capture.");
            if (!GetWindowRect(hwnd, out var rect))
                return McpFail("backend_error", "Could not read the Civil 3D window bounds.");
            int width = Math.Max(1, rect.Right - rect.Left);
            int height = Math.Max(1, rect.Bottom - rect.Top);
            using var full = new Bitmap(width, height);
            using (var g = Graphics.FromImage(full))
            {
                g.CopyFromScreen(rect.Left, rect.Top, 0, 0, new Size(width, height));
            }
            double scale = Math.Min(1.0, (double)maxEdge / Math.Max(width, height));
            int outW = Math.Max(1, (int)Math.Round(width * scale));
            int outH = Math.Max(1, (int)Math.Round(height * scale));
            using var resized = new Bitmap(outW, outH);
            using (var g2 = Graphics.FromImage(resized))
            {
                g2.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g2.DrawImage(full, 0, 0, outW, outH);
            }
            using var ms = new MemoryStream();
            resized.Save(ms, ImageFormat.Png);
            string b64 = Convert.ToBase64String(ms.ToArray());
            var render = new JObject
            {
                ["source"] = "live_window",
                ["framing"] = "current_view",
                ["applied"] = !overlay,
                ["handleLabels"] = false,
                ["width"] = outW,
                ["height"] = outH,
            };
            if (overlay)
                render["error"] = "Window capture does not label handles; use live_export_snapshot or entity_list.";
            var data = new JObject
            {
                ["render"] = render,
                ["pngBase64"] = b64,
            };
            return McpOk("Captured the Civil 3D viewport.", data);
        }
    }
}
