"use strict";

const path = require("node:path");
const os = require("node:os");
const { openDatabase } = require("./app");

const databasePath = process.env.FLOORPLAN_DB_PATH ||
    path.join(os.homedir(), ".kanishq-realty", "data", "floorplan-leads.sqlite");
const database = openDatabase(databasePath);

try {
    const leads = database.prepare(`
        SELECT id, full_name, mobile_number,
               preferred_configuration, property_name, property_location,
               submitted_at, lead_source
        FROM floorplan_leads
        ORDER BY submitted_at DESC
    `).all();
    process.stdout.write(JSON.stringify(leads, null, 2) + "\n");
} finally {
    database.close();
}
