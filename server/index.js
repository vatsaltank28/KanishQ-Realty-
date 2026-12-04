"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createApplication } = require("./app");

const port = Number(process.env.PORT) || 5501;
const host = process.env.HOST || "0.0.0.0";
let allowedOrigins = process.env.FLOORPLAN_ALLOWED_ORIGINS
    ? process.env.FLOORPLAN_ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
    : undefined;
// On Render, also trust the service's own address (e.g. https://name.onrender.com/admin/).
if (allowedOrigins && process.env.RENDER_EXTERNAL_URL) {
    allowedOrigins.push(process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, ""));
}

// Keep admin-uploaded media on persistent storage (e.g. a Render disk) so it survives redeploys.
// assets/uploads inside the site folder becomes a link to CMS_UPLOAD_DIR.
if (process.env.CMS_UPLOAD_DIR) {
    const uploadDir = path.resolve(process.env.CMS_UPLOAD_DIR);
    const publicUploads = path.join(__dirname, "..", "assets", "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    let existing = null;
    try { existing = fs.lstatSync(publicUploads); } catch (error) { /* not present */ }
    if (existing && !existing.isSymbolicLink()) {
        // Move anything already there onto persistent storage, then replace the folder with the link.
        fs.cpSync(publicUploads, uploadDir, { recursive: true, force: false, errorOnExist: false });
        fs.rmSync(publicUploads, { recursive: true, force: true });
        existing = null;
    }
    if (!existing) {
        fs.symlinkSync(uploadDir, publicUploads, process.platform === "win32" ? "junction" : "dir");
    }
}
const databasePath = process.env.FLOORPLAN_DB_PATH ||
    path.join(os.homedir(), ".kanishq-realty", "data", "floorplan-leads.sqlite");

const application = createApplication({
    port,
    host,
    allowedOrigins,
    databasePath,
    secureCookies: process.env.NODE_ENV === "production"
});

application.server.listen(port, host, () => {
    console.log("KanishQ Realty with floor-plan access is available at http://" + host + ":" + port);
});

application.server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
        console.error(`Port ${port} is already in use. The KanishQ server may already be running.`);
        console.error(`Check: http://127.0.0.1:${port}/api/health`);
        console.error("No duplicate server was started.");
        process.exitCode = 1;
        return;
    }
    throw error;
});

function shutdown() {
    application.close().then(() => process.exit(0), (error) => {
        console.error("Shutdown failed:", error.message);
        process.exit(1);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
