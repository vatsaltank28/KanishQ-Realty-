"use strict";

const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");
const { openDatabase } = require("./app");
const { derivePassword, initializeCmsDatabase } = require("./cms");

function promptSecret(label) {
    if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
        return Promise.reject(new Error("Run this setup command in an interactive terminal."));
    }
    return new Promise((resolve, reject) => {
        let value = "";
        stdout.write(label);
        stdin.setRawMode(true);
        stdin.resume();
        const onData = (chunk) => {
            for (const character of chunk.toString("utf8")) {
                if (character === "\u0003") {
                    cleanup();
                    reject(new Error("Admin setup cancelled."));
                    return;
                }
                if (character === "\r" || character === "\n") {
                    cleanup();
                    stdout.write("\n");
                    resolve(value);
                    return;
                }
                if (character === "\u007f" || character === "\b") {
                    value = value.slice(0, -1);
                } else if (character >= " " && character <= "~" && value.length < 256) {
                    value += character;
                }
            }
        };
        function cleanup() {
            stdin.removeListener("data", onData);
            stdin.setRawMode(false);
            stdin.pause();
        }
        stdin.on("data", onData);
    });
}

async function main() {
    const databasePath = process.env.FLOORPLAN_DB_PATH ||
        path.join(os.homedir(), ".kanishq-realty", "data", "floorplan-leads.sqlite");
    const database = openDatabase(databasePath);
    try {
        initializeCmsDatabase(database);
        const prompts = readline.createInterface({ input: stdin, output: stdout });
        const username = (await prompts.question("Admin username [admin]: ")).trim() || "admin";
        prompts.close();
        if (!/^[A-Za-z0-9._-]{3,100}$/.test(username)) {
            throw new Error("Use a username with 3-100 letters, numbers, dots, underscores or hyphens.");
        }
        const password = await promptSecret("Admin password (hidden, 12+ characters): ");
        const confirmation = await promptSecret("Confirm password: ");
        if (password.length < 12 || password.length > 256) {
            throw new Error("Choose an admin password between 12 and 256 characters.");
        }
        if (password !== confirmation) { throw new Error("The passwords did not match."); }
        const salt = crypto.randomBytes(16);
        const passwordHash = await derivePassword(password, salt);
        database.prepare(`
            INSERT INTO cms_admins (id, username, password_salt, password_hash, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            crypto.randomUUID(),
            username,
            salt.toString("hex"),
            passwordHash.toString("hex"),
            new Date().toISOString(),
            new Date().toISOString()
        );
        stdout.write("Admin account created. Sign in at http://127.0.0.1:5501/admin/.\n");
    } finally {
        database.close();
    }
}

main().catch((error) => {
    console.error("Could not create admin account:", error.message);
    process.exitCode = 1;
});
