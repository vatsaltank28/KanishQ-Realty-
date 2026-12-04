"use strict";

const path = require("node:path");
const os = require("node:os");
const { createApplication } = require("./app");

const port = Number(process.env.PORT) || 5501;
const host = process.env.HOST || "0.0.0.0";
const allowedOrigins = process.env.FLOORPLAN_ALLOWED_ORIGINS
    ? process.env.FLOORPLAN_ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
    : undefined;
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
