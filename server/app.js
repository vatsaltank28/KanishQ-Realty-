"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const zlib = require("node:zlib");
const { DatabaseSync } = require("node:sqlite");
const { PRIVATE_DOCUMENT_ROOT, PROTECTED_PROPERTIES } = require("./document-registry");
const { createCmsService, getCmsFloorplanProperty, initializeCmsDatabase } = require("./cms");

const SESSION_COOKIE = "kq_floorplan_session";
const SESSION_LIFETIME_SECONDS = 24 * 60 * 60;
const MAX_BODY_BYTES = 16 * 1024;
const PHONE_PATTERN = /^[6-9]\d{9}$/;
const CONFIGURATIONS = new Set(["", "2 BHK", "3 BHK", "4 BHK"]);
const CONTENT_TYPES = new Map([
    [".css", "text/css; charset=utf-8"],
    [".html", "text/html; charset=utf-8"],
    [".ico", "image/x-icon"],
    [".jpeg", "image/jpeg"],
    [".jpg", "image/jpeg"],
    [".js", "text/javascript; charset=utf-8"],
    [".json", "application/json; charset=utf-8"],
    [".png", "image/png"],
    [".pdf", "application/pdf"],
    [".svg", "image/svg+xml"],
    [".webp", "image/webp"]
]);

function hashSessionId(sessionId) {
    return crypto.createHash("sha256").update(sessionId).digest("hex");
}

function readCookie(request, name) {
    const cookieHeader = request.headers.cookie || "";
    const entry = cookieHeader.split(";").map((value) => value.trim())
        .find((value) => value.startsWith(name + "="));
    if (!entry) { return ""; }

    const value = entry.slice(name.length + 1);
    return /^[A-Za-z0-9_-]{40,60}$/.test(value) ? value : "";
}

function cleanPhone(value) {
    const digits = value.replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) { return digits.slice(2); }
    if (digits.length === 11 && digits.startsWith("0")) { return digits.slice(1); }
    return digits;
}

function isLocalDevelopmentHostname(hostname) {
    const normalized = hostname.toLowerCase();
    if (normalized === "localhost" || normalized.endsWith(".localhost")) { return true; }
    if (!net.isIPv4(normalized)) { return false; }

    const [first, second] = normalized.split(".").map(Number);
    return first === 10 || first === 127 ||
        (first === 172 && second >= 16 && second <= 31) ||
        (first === 192 && second === 168);
}

function isAllowedOrigin(origin, request, allowedOrigins, allowLocalNetworkOrigins) {
    if (!origin) { return false; }
    if (allowedOrigins.has(origin)) { return true; }
    if (!allowLocalNetworkOrigins) { return false; }

    try {
        const originUrl = new URL(origin);
        const requestUrl = new URL("http://" + request.headers.host);
        // Same-origin requests (e.g. a phone opening http://192.168.x.x:5501/admin/) or the
        // Live Server dev port on the same private-network host are allowed in development.
        return originUrl.origin === origin &&
            originUrl.protocol === "http:" &&
            (originUrl.port === "5500" || originUrl.host === requestUrl.host) &&
            originUrl.hostname === requestUrl.hostname &&
            isLocalDevelopmentHostname(originUrl.hostname);
    } catch (error) {
        return false;
    }
}

function openDatabase(databasePath) {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true, mode: 0o700 });
    try { fs.chmodSync(path.dirname(databasePath), 0o700); } catch (error) {
        if (process.platform !== "win32") { throw error; }
    }

    const database = new DatabaseSync(databasePath);
    database.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
    database.exec(`
        CREATE TABLE IF NOT EXISTS floorplan_leads (
            id TEXT PRIMARY KEY,
            submitted_at TEXT NOT NULL,
            full_name TEXT NOT NULL,
            mobile_number TEXT NOT NULL,
            email_address TEXT,
            preferred_configuration TEXT NOT NULL,
            property_id TEXT NOT NULL,
            property_name TEXT NOT NULL,
            property_location TEXT NOT NULL,
            page_url TEXT NOT NULL,
            consent INTEGER NOT NULL CHECK (consent = 1),
            lead_source TEXT NOT NULL CHECK (lead_source = 'Floor Plan Unlock'),
            idempotency_key TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS floorplan_sessions (
            session_hash TEXT PRIMARY KEY,
            unlocked_property_ids TEXT NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS floorplan_leads_submitted_at
            ON floorplan_leads (submitted_at);
    `);
    // Keep historical email data, but make the legacy column optional for all new leads.
    const emailColumn = database.prepare("PRAGMA table_info(floorplan_leads)")
        .all().find((column) => column.name === "email_address");
    if (emailColumn && emailColumn.notnull) {
        database.exec("BEGIN IMMEDIATE");
        try {
            database.exec(`
                CREATE TABLE floorplan_leads_email_migration (
                    id TEXT PRIMARY KEY,
                    submitted_at TEXT NOT NULL,
                    full_name TEXT NOT NULL,
                    mobile_number TEXT NOT NULL,
                    email_address TEXT,
                    preferred_configuration TEXT NOT NULL,
                    property_id TEXT NOT NULL,
                    property_name TEXT NOT NULL,
                    property_location TEXT NOT NULL,
                    page_url TEXT NOT NULL,
                    consent INTEGER NOT NULL CHECK (consent = 1),
                    lead_source TEXT NOT NULL CHECK (lead_source = 'Floor Plan Unlock'),
                    idempotency_key TEXT NOT NULL UNIQUE
                );
                INSERT INTO floorplan_leads_email_migration (
                    id, submitted_at, full_name, mobile_number, email_address,
                    preferred_configuration, property_id, property_name,
                    property_location, page_url, consent, lead_source, idempotency_key
                )
                SELECT id, submitted_at, full_name, mobile_number, email_address,
                    preferred_configuration, property_id, property_name,
                    property_location, page_url, consent, lead_source, idempotency_key
                FROM floorplan_leads;
                DROP TABLE floorplan_leads;
                ALTER TABLE floorplan_leads_email_migration RENAME TO floorplan_leads;
                CREATE INDEX floorplan_leads_submitted_at
                    ON floorplan_leads (submitted_at);
            `);
            database.exec("COMMIT");
        } catch (error) {
            database.exec("ROLLBACK");
            throw error;
        }
    }
    try { fs.chmodSync(databasePath, 0o600); } catch (error) {
        if (process.platform !== "win32") { throw error; }
    }
    return database;
}

function sendJson(response, statusCode, payload, extraHeaders) {
    const body = JSON.stringify(payload);
    response.writeHead(statusCode, Object.assign({
        "Cache-Control": "no-store",
        "Content-Length": Buffer.byteLength(body),
        "Content-Type": "application/json; charset=utf-8",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff"
    }, extraHeaders || {}));
    response.end(body);
}

async function readJsonBody(request, maximumBytes = MAX_BODY_BYTES) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] || "")) {
        const error = new Error("Send the lead as JSON.");
        error.statusCode = 415;
        throw error;
    }

    const chunks = [];
    let length = 0;
    for await (const chunk of request) {
        length += chunk.length;
        if (length > maximumBytes) {
            const error = new Error("The submitted form is too large.");
            error.statusCode = 413;
            throw error;
        }
        chunks.push(chunk);
    }

    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch (error) {
        const invalidJson = new Error("The submitted form is not valid JSON.");
        invalidJson.statusCode = 400;
        throw invalidJson;
    }
}

function getProperty(propertyId, registry, database) {
    if (!/^[a-z0-9-]{1,80}$/.test(propertyId || "")) { return null; }
    return registry[propertyId] || getCmsFloorplanProperty(database, propertyId);
}

function normalizeLead(body, requestOrigin, registry, database) {
    const errors = {};
    const propertyId = typeof body.propertyId === "string" ? body.propertyId : "";
    const property = getProperty(propertyId, registry, database);
    if (!property) {
        errors.propertyId = "This property's floor-plan documents are not available.";
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    if (fullName.length < 2 || fullName.length > 100) {
        errors.fullName = "Enter a name between 2 and 100 characters.";
    }

    const rawPhone = typeof body.mobileNumber === "string" ? body.mobileNumber.trim() : "";
    const mobileNumber = cleanPhone(rawPhone);
    if (!PHONE_PATTERN.test(mobileNumber)) {
        errors.mobileNumber = "Enter a valid 10-digit Indian mobile number.";
    }

    const preferredConfiguration = typeof body.preferredConfiguration === "string"
        ? body.preferredConfiguration
        : "";
    const configurations = property && Array.isArray(property.configurations)
        ? new Set([""].concat(property.configurations))
        : CONFIGURATIONS;
    if (!configurations.has(preferredConfiguration)) {
        errors.preferredConfiguration = "Choose a listed configuration.";
    }

    if (body.consent !== true) {
        errors.consent = "Consent is required before unlocking the documents.";
    }

    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(requestId)) {
        errors.requestId = "Refresh the page and submit the form again.";
    }

    let pageUrl = "";
    try {
        const parsedPageUrl = new URL(body.pageUrl);
        if (parsedPageUrl.origin !== requestOrigin || parsedPageUrl.href.length > 2048) {
            throw new Error("Unexpected page origin.");
        }
        pageUrl = parsedPageUrl.origin + parsedPageUrl.pathname + parsedPageUrl.search;
    } catch (error) {
        errors.pageUrl = "The property page could not be verified.";
    }

    return {
        errors,
        lead: property && {
            fullName,
            mobileNumber,
            preferredConfiguration,
            propertyId,
            propertyName: property.name,
            propertyLocation: property.location,
            pageUrl,
            consent: true,
            leadSource: "Floor Plan Unlock",
            requestId
        }
    };
}

function getSession(database, sessionId, nowSeconds) {
    if (!sessionId) { return null; }
    const result = database.prepare(
        "SELECT unlocked_property_ids, expires_at FROM floorplan_sessions WHERE session_hash = ?"
    ).get(hashSessionId(sessionId));
    if (!result || result.expires_at <= nowSeconds) { return null; }

    try {
        const unlockedPropertyIds = JSON.parse(result.unlocked_property_ids);
        return Array.isArray(unlockedPropertyIds) ? unlockedPropertyIds : [];
    } catch (error) {
        return [];
    }
}

function sendDocument(request, response, document, privateDocumentRoot) {
    const safeRoot = path.resolve(privateDocumentRoot);
    const documentPath = path.resolve(safeRoot, document.filename);
    if (!documentPath.startsWith(safeRoot + path.sep)) {
        sendJson(response, 404, { error: "Document not found." });
        return;
    }

    let stat;
    try {
        stat = fs.statSync(documentPath);
    } catch (error) {
        if (error.code === "ENOENT") {
            sendJson(response, 404, { error: "Document not found." });
            return;
        }
        throw error;
    }
    if (!stat.isFile()) {
        sendJson(response, 404, { error: "Document not found." });
        return;
    }

    const url = new URL(request.url, "http://localhost");
    const dispositionType = url.searchParams.get("download") === "1" ? "attachment" : "inline";
    const headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Content-Disposition": dispositionType + '; filename="' + document.downloadName + '"',
        "Content-Type": document.contentType,
        "Cross-Origin-Resource-Policy": "same-site",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff"
    };
    const rangeHeader = request.headers.range;
    let start = 0;
    let end = stat.size - 1;
    let statusCode = 200;

    if (rangeHeader) {
        const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (!rangeMatch || (!rangeMatch[1] && !rangeMatch[2])) {
            response.writeHead(416, Object.assign(headers, { "Content-Range": "bytes */" + stat.size }));
            response.end();
            return;
        }

        if (!rangeMatch[1]) {
            const suffixLength = Number(rangeMatch[2]);
            start = Math.max(0, stat.size - suffixLength);
        } else {
            start = Number(rangeMatch[1]);
            if (rangeMatch[2]) { end = Math.min(end, Number(rangeMatch[2])); }
        }
        if (start >= stat.size || start > end) {
            response.writeHead(416, Object.assign(headers, { "Content-Range": "bytes */" + stat.size }));
            response.end();
            return;
        }
        statusCode = 206;
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + stat.size;
    }

    headers["Content-Length"] = end - start + 1;
    response.writeHead(statusCode, headers);
    if (request.method === "HEAD") {
        response.end();
        return;
    }
    const stream = fs.createReadStream(documentPath, { start, end });
    stream.on("error", (error) => {
        console.error("Protected document stream failed:", error.message);
        if (!response.headersSent) { sendJson(response, 500, { error: "Document delivery failed." }); }
        else { response.destroy(error); }
    });
    stream.pipe(response);
}

function createApplication(options = {}) {
    const port = options.port || 5501;
    const publicRoot = path.resolve(options.publicRoot || path.join(__dirname, ".."));
    const privateDocumentRoot = path.resolve(options.privateDocumentRoot || PRIVATE_DOCUMENT_ROOT);
    const registry = options.registry || PROTECTED_PROPERTIES;
    const allowedOrigins = new Set(options.allowedOrigins || [
        "http://127.0.0.1:" + port,
        "http://localhost:" + port,
        "http://127.0.0.1:5500",
        "http://localhost:5500"
    ]);
    const allowLocalNetworkOrigins = options.allowLocalNetworkOrigins ??
        process.env.NODE_ENV !== "production";
    const databasePath = options.databasePath || path.join(__dirname, "data", "floorplan-leads.sqlite");
    const database = openDatabase(databasePath);
    initializeCmsDatabase(database);
    const cms = createCmsService({
        database,
        publicRoot,
        privateDocumentRoot,
        secureCookies: options.secureCookies,
        sendJson,
        readJsonBody,
        isAllowedOrigin(origin, request) {
            return isAllowedOrigin(origin, request, allowedOrigins, allowLocalNetworkOrigins);
        }
    });
    const rateLimit = new Map();
    const rateWindowMs = options.rateWindowMs || 10 * 60 * 1000;
    const rateLimitCount = options.rateLimitCount || 10;

    function checkRateLimit(request) {
        const ip = request.socket.remoteAddress || "unknown";
        const now = Date.now();
        for (const [knownIp, entry] of rateLimit) {
            if (now - entry.startedAt >= rateWindowMs) { rateLimit.delete(knownIp); }
        }
        const entry = rateLimit.get(ip);
        if (!entry || now - entry.startedAt >= rateWindowMs) {
            rateLimit.set(ip, { startedAt: now, count: 1 });
            return true;
        }
        entry.count += 1;
        return entry.count <= rateLimitCount;
    }

    async function handleApi(request, response, url) {
        if (url.pathname === "/api/health" && request.method === "GET") {
            sendJson(response, 200, { ok: true });
            return;
        }

        if (url.pathname === "/api/floorplan/session" && request.method === "GET") {
            const propertyId = url.searchParams.get("propertyId") || "";
            if (!getProperty(propertyId, registry, database)) {
                sendJson(response, 404, { error: "Property not found." });
                return;
            }
            const session = getSession(database, readCookie(request, SESSION_COOKIE), Math.floor(Date.now() / 1000));
            sendJson(response, 200, {
                unlocked: Boolean(session && session.includes(propertyId))
            });
            return;
        }

        if (url.pathname === "/api/floorplan/leads" && request.method === "POST") {
            const origin = request.headers.origin;
            if (!isAllowedOrigin(origin, request, allowedOrigins, allowLocalNetworkOrigins)) {
                sendJson(response, 403, { error: "This form request is not allowed." });
                return;
            }
            if (!checkRateLimit(request)) {
                sendJson(response, 429, { error: "Too many attempts. Please wait before trying again." });
                return;
            }

            const body = await readJsonBody(request);
            if (!body || typeof body !== "object" || Array.isArray(body)) {
                sendJson(response, 400, { error: "The submitted form is invalid." });
                return;
            }
            if (body.website) {
                sendJson(response, 400, { errors: { website: "The submission could not be accepted." } });
                return;
            }

            const normalized = normalizeLead(body, origin, registry, database);
            if (Object.keys(normalized.errors).length) {
                sendJson(response, 400, { errors: normalized.errors });
                return;
            }

            const property = getProperty(normalized.lead.propertyId, registry, database);
            const sessionId = readCookie(request, SESSION_COOKIE) || crypto.randomBytes(32).toString("base64url");
            const sessionHash = hashSessionId(sessionId);
            const nowSeconds = Math.floor(Date.now() / 1000);
            const leadId = crypto.randomUUID();

            database.exec("BEGIN IMMEDIATE");
            try {
                const currentSession = getSession(database, sessionId, nowSeconds) || [];
                const unlockedPropertyIds = Array.from(new Set(currentSession.concat(normalized.lead.propertyId)));
                database.prepare(`
                    INSERT INTO floorplan_leads (
                        id, submitted_at, full_name, mobile_number,
                        preferred_configuration, property_id, property_name,
                        property_location, page_url, consent, lead_source, idempotency_key
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Floor Plan Unlock', ?)
                    ON CONFLICT(idempotency_key) DO NOTHING
                `).run(
                    leadId,
                    new Date().toISOString(),
                    normalized.lead.fullName,
                    normalized.lead.mobileNumber,
                    normalized.lead.preferredConfiguration,
                    normalized.lead.propertyId,
                    normalized.lead.propertyName,
                    normalized.lead.propertyLocation,
                    normalized.lead.pageUrl,
                    normalized.lead.requestId
                );

                const savedLead = database.prepare(
                    "SELECT id, property_id FROM floorplan_leads WHERE idempotency_key = ?"
                ).get(normalized.lead.requestId);
                if (!savedLead || savedLead.property_id !== normalized.lead.propertyId) {
                    database.exec("ROLLBACK");
                    sendJson(response, 409, { error: "This submission key has already been used." });
                    return;
                }

                database.prepare(`
                    INSERT INTO floorplan_sessions (session_hash, unlocked_property_ids, expires_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(session_hash) DO UPDATE SET
                        unlocked_property_ids = excluded.unlocked_property_ids,
                        expires_at = excluded.expires_at
                `).run(
                    sessionHash,
                    JSON.stringify(unlockedPropertyIds),
                    nowSeconds + SESSION_LIFETIME_SECONDS
                );
                database.exec("COMMIT");

                const cookie = SESSION_COOKIE + "=" + sessionId +
                    "; Path=/; HttpOnly; SameSite=Lax" +
                    (process.env.NODE_ENV === "production" || options.secureCookies ? "; Secure" : "");
                sendJson(response, 201, {
                    success: true,
                    leadId: savedLead.id,
                    propertyId: property.name,
                    message: "Your floor plans are now unlocked!"
                }, { "Set-Cookie": cookie });
            } catch (error) {
                try { database.exec("ROLLBACK"); } catch (rollbackError) {}
                throw error;
            }
            return;
        }

        const documentMatch = /^\/api\/floorplan\/documents\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(url.pathname);
        if (documentMatch && (request.method === "GET" || request.method === "HEAD")) {
            const propertyId = documentMatch[1];
            const documentId = documentMatch[2];
            const property = getProperty(propertyId, registry, database);
            const document = property && property.documents[documentId];
            if (!document) {
                sendJson(response, 404, { error: "Document not found." });
                return;
            }

            const session = getSession(database, readCookie(request, SESSION_COOKIE), Math.floor(Date.now() / 1000));
            if (!session || !session.includes(propertyId)) {
                sendJson(response, 403, { error: "Submit the property enquiry to unlock this document." });
                return;
            }
            sendDocument(request, response, document, privateDocumentRoot);
            return;
        }

        if (await cms.handleApi(request, response, url)) { return; }
        sendJson(response, 404, { error: "API route not found." });
    }

    function serveStatic(request, response, url) {
        let pathname;
        try {
            pathname = decodeURIComponent(url.pathname);
        } catch (error) {
            sendJson(response, 400, { error: "Invalid URL." });
            return;
        }
        if (pathname.includes("\0")) {
            sendJson(response, 400, { error: "Invalid URL." });
            return;
        }

        const segments = pathname.split("/").filter(Boolean);
        const blockedSegments = new Set([".data", ".git", ".vscode", "private-documents", "server"]);
        if (segments.some((segment) => segment.startsWith(".") || blockedSegments.has(segment))) {
            sendJson(response, 404, { error: "Not found." });
            return;
        }

        const requestedPath = pathname === "/" ? "index.html"
            : pathname === "/favicon.ico" ? "assets/logo/kanishq-mark.svg"
            : pathname.slice(1);
        const filePath = path.resolve(publicRoot, requestedPath);
        if (!filePath.startsWith(publicRoot + path.sep)) {
            sendJson(response, 404, { error: "Not found." });
            return;
        }

        let stat;
        try {
            stat = fs.statSync(filePath);
            if (stat.isDirectory()) {
                const indexPath = path.join(filePath, "index.html");
                stat = fs.statSync(indexPath);
                return streamStaticFile(request, response, indexPath, stat);
            }
        } catch (error) {
            sendJson(response, 404, { error: "Not found." });
            return;
        }
        if (!stat.isFile()) {
            sendJson(response, 404, { error: "Not found." });
            return;
        }
        // Serve a pre-generated, much smaller .webp sibling of a photo when the browser supports it.
        const rasterExtension = path.extname(filePath).toLowerCase();
        if ([".png", ".jpg", ".jpeg"].includes(rasterExtension)) {
            response.setHeader("Vary", "Accept");
            if (/image\/webp/.test(request.headers.accept || "")) {
                const webpPath = filePath.slice(0, -rasterExtension.length) + ".webp";
                try {
                    const webpStat = fs.statSync(webpPath);
                    if (webpStat.isFile()) {
                        streamStaticFile(request, response, webpPath, webpStat);
                        return;
                    }
                } catch (error) { /* no optimized copy; serve the original */ }
            }
        }
        streamStaticFile(request, response, filePath, stat);
    }

    const COMPRESSIBLE = new Set([".css", ".html", ".js", ".json", ".svg"]);
    const LONG_CACHE = new Set([".jpeg", ".jpg", ".png", ".webp", ".svg", ".ico", ".pdf"]);

    function streamStaticFile(request, response, filePath, stat) {
        const extension = path.extname(filePath).toLowerCase();
        const contentType = CONTENT_TYPES.get(extension) || "application/octet-stream";
        const etag = '"' + stat.size.toString(16) + "-" + Math.floor(stat.mtimeMs).toString(16) + '"';
        // HTML/CSS/JS revalidate on every visit (cheap 304s) so edits show immediately;
        // images are cached for a day, then revalidated.
        const cacheControl = LONG_CACHE.has(extension)
            ? "public, max-age=86400, must-revalidate"
            : "no-cache";
        const headers = {
            "Cache-Control": cacheControl,
            "Content-Type": contentType,
            "ETag": etag,
            "Last-Modified": new Date(stat.mtimeMs).toUTCString(),
            "X-Content-Type-Options": "nosniff"
        };
        if (request.headers["if-none-match"] === etag) {
            response.writeHead(304, headers);
            response.end();
            return;
        }
        const acceptsGzip = /\bgzip\b/.test(request.headers["accept-encoding"] || "");
        const compress = COMPRESSIBLE.has(extension) && acceptsGzip && stat.size > 1024;
        if (COMPRESSIBLE.has(extension)) { headers["Vary"] = "Accept-Encoding"; }
        if (compress) {
            headers["Content-Encoding"] = "gzip";
        } else {
            headers["Content-Length"] = stat.size;
        }
        response.writeHead(200, headers);
        if (request.method === "HEAD") {
            response.end();
            return;
        }
        const stream = fs.createReadStream(filePath);
        stream.on("error", (error) => {
            console.error("Static file stream failed:", error.message);
            if (!response.headersSent) { sendJson(response, 500, { error: "Unable to serve this page." }); }
            else { response.destroy(error); }
        });
        if (compress) {
            const gzip = zlib.createGzip({ level: 6 });
            gzip.on("error", (error) => response.destroy(error));
            stream.pipe(gzip).pipe(response);
        } else {
            stream.pipe(response);
        }
    }

    const server = http.createServer((request, response) => {
        Promise.resolve().then(() => {
            const origin = request.headers.origin;
            if (origin && isAllowedOrigin(origin, request, allowedOrigins, allowLocalNetworkOrigins)) {
                response.setHeader("Access-Control-Allow-Origin", origin);
                response.setHeader("Access-Control-Allow-Credentials", "true");
                response.setHeader("Access-Control-Expose-Headers", "Accept-Ranges, Content-Disposition, Content-Range");
                response.setHeader("Vary", "Origin");
            }
            if (request.method === "OPTIONS") {
                if (!isAllowedOrigin(origin, request, allowedOrigins, allowLocalNetworkOrigins)) {
                    sendJson(response, 403, { error: "This form request is not allowed." });
                    return;
                }
                response.writeHead(204, {
                    "Access-Control-Allow-Headers": "Content-Type",
                    "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
                    "Access-Control-Max-Age": "600",
                    "Cache-Control": "no-store",
                    "Vary": "Origin"
                });
                response.end();
                return;
            }
            if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
                sendJson(response, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS" });
                return;
            }
            const url = new URL(request.url, "http://localhost");
            if (url.pathname.startsWith("/api/")) {
                return handleApi(request, response, url);
            }
            if (request.method === "POST") {
                sendJson(response, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD" });
                return;
            }
            serveStatic(request, response, url);
        }).catch((error) => {
            console.error("Request failed:", error.message);
            if (!response.headersSent) {
                sendJson(response, error.statusCode || 500, {
                    error: error.statusCode ? error.message : "The request could not be completed."
                });
            } else {
                response.destroy(error);
            }
        });
    });

    return {
        database,
        server,
        close() {
            if (server.listening) {
                const closing = new Promise((resolve, reject) => {
                    server.close((error) => {
                        if (error) {
                            reject(error);
                            return;
                        }
                        database.close();
                        resolve();
                    });
                });
                server.closeAllConnections();
                return closing;
            }
            database.close();
            return Promise.resolve();
        }
    };
}

module.exports = { createApplication, openDatabase };
