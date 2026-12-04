"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const { createApplication, openDatabase } = require("./app");
const { derivePassword } = require("./cms");
const { PRIVATE_DOCUMENT_ROOT, PROTECTED_PROPERTIES } = require("./document-registry");

function sendHttpRequest(url, method, headers, body) {
    const target = new URL(url);
    return new Promise((resolve, reject) => {
        const request = http.request({
            hostname: target.hostname,
            port: target.port,
            path: target.pathname + target.search,
            method,
            headers
        }, (response) => {
            const chunks = [];
            response.on("data", (chunk) => chunks.push(chunk));
            response.on("end", () => resolve({
                status: response.statusCode,
                headers: response.headers,
                body: Buffer.concat(chunks).toString("utf8")
            }));
        });
        request.on("error", reject);
        request.end(body);
    });
}

test("makes the legacy email column optional without losing existing leads", (t) => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "kanishq-email-migration-"));
    const databasePath = path.join(temporaryDirectory, "leads.sqlite");
    const legacyDatabase = new DatabaseSync(databasePath);
    legacyDatabase.exec(`
        CREATE TABLE floorplan_leads (
            id TEXT PRIMARY KEY,
            submitted_at TEXT NOT NULL,
            full_name TEXT NOT NULL,
            mobile_number TEXT NOT NULL,
            email_address TEXT NOT NULL,
            preferred_configuration TEXT NOT NULL,
            property_id TEXT NOT NULL,
            property_name TEXT NOT NULL,
            property_location TEXT NOT NULL,
            page_url TEXT NOT NULL,
            consent INTEGER NOT NULL CHECK (consent = 1),
            lead_source TEXT NOT NULL CHECK (lead_source = 'Floor Plan Unlock'),
            idempotency_key TEXT NOT NULL UNIQUE
        );
        CREATE INDEX floorplan_leads_submitted_at ON floorplan_leads (submitted_at);
    `);
    legacyDatabase.prepare(`
        INSERT INTO floorplan_leads (
            id, submitted_at, full_name, mobile_number, email_address,
            preferred_configuration, property_id, property_name,
            property_location, page_url, consent, lead_source, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Floor Plan Unlock', ?)
    `).run(
        "legacy-lead", "2026-01-01T00:00:00.000Z", "Existing Visitor",
        "9876543210", "existing@example.com", "2 BHK", "pearl-providence",
        "Pearl Providence", "Mumbai", "http://localhost:5500/pearl-providence.html",
        "legacy-request"
    );
    legacyDatabase.close();

    const database = openDatabase(databasePath);
    const emailColumn = database.prepare("PRAGMA table_info(floorplan_leads)")
        .all().find((column) => column.name === "email_address");
    assert.equal(emailColumn.notnull, 0);
    assert.equal(database.prepare("SELECT full_name FROM floorplan_leads WHERE id = ?")
        .get("legacy-lead").full_name, "Existing Visitor");
    assert.equal(database.prepare(`
        INSERT INTO floorplan_leads (
            id, submitted_at, full_name, mobile_number, preferred_configuration,
            property_id, property_name, property_location, page_url, consent,
            lead_source, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Floor Plan Unlock', ?)
    `).run(
        "new-lead", "2026-01-02T00:00:00.000Z", "New Visitor",
        "9123456789", "", "pearl-providence", "Pearl Providence",
        "Mumbai", "http://localhost:5500/pearl-providence.html", "new-request"
    ).changes, 1);
    database.close();
    t.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));
});

test("floor-plan leads are validated, saved privately, and unlock only their property documents", async (t) => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "kanishq-floorplan-test-"));
    const allowedOrigin = "http://127.0.0.1:5501";
    const liveServerOrigin = "http://127.0.0.1:5500";
    const otherPropertyId = "test-property";
    const registry = Object.assign({}, PROTECTED_PROPERTIES, {
        [otherPropertyId]: {
            name: "Test Property",
            location: "Test Location",
            documents: {
                plans: {
                    title: "Test property plans",
                    filename: "pearl-providence/floor-plans.pdf",
                    downloadName: "test-property-plans.pdf",
                    contentType: "application/pdf"
                }
            }
        }
    });
    const application = createApplication({
        allowedOrigins: [allowedOrigin, liveServerOrigin],
        databasePath: path.join(temporaryDirectory, "leads.sqlite"),
        privateDocumentRoot: PRIVATE_DOCUMENT_ROOT,
        publicRoot: path.resolve(__dirname, ".."),
        rateLimitCount: 30,
        registry
    });

    await new Promise((resolve) => application.server.listen(0, "127.0.0.1", resolve));
    const address = application.server.address();
    const baseUrl = "http://127.0.0.1:" + address.port;
    const lead = {
        propertyId: "pearl-providence",
        fullName: "Test Visitor",
        mobileNumber: "9123456789",
        preferredConfiguration: "2 BHK",
        consent: true,
        pageUrl: allowedOrigin + "/pearl-providence.html",
        requestId: crypto.randomUUID(),
        website: ""
    };

    t.after(async () => {
        await application.close();
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    });

    await t.test("allows only configured Live Server origins to call the API", async () => {
        const preflight = await fetch(baseUrl + "/api/floorplan/leads", {
            method: "OPTIONS",
            headers: {
                Origin: liveServerOrigin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type"
            }
        });
        assert.equal(preflight.status, 204);
        assert.equal(preflight.headers.get("access-control-allow-origin"), liveServerOrigin);
        assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
        assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);

        const denied = await fetch(baseUrl + "/api/floorplan/leads", {
            method: "OPTIONS",
            headers: { Origin: "https://untrusted.example" }
        });
        assert.equal(denied.status, 403);
        assert.equal(denied.headers.get("access-control-allow-origin"), null);

        const lanOrigin = "http://192.168.23.42:5500";
        const lanHost = "192.168.23.42:" + address.port;
        const lanPreflight = await sendHttpRequest(
            baseUrl + "/api/floorplan/leads",
            "OPTIONS",
            {
                Origin: lanOrigin,
                Host: lanHost,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type"
            }
        );
        assert.equal(lanPreflight.status, 204);
        assert.equal(lanPreflight.headers["access-control-allow-origin"], lanOrigin);
        assert.equal(lanPreflight.headers["access-control-allow-credentials"], "true");

        const wrongLanHost = await sendHttpRequest(
            baseUrl + "/api/floorplan/leads",
            "OPTIONS",
            {
                Origin: lanOrigin,
                "Access-Control-Request-Method": "POST"
            }
        );
        assert.equal(wrongLanHost.status, 403);

        const lanLead = Object.assign({}, lead, {
            pageUrl: lanOrigin + "/pearl-providence.html",
            requestId: crypto.randomUUID()
        });
        const lanSubmission = await sendHttpRequest(
            baseUrl + "/api/floorplan/leads",
            "POST",
            {
                "Content-Type": "application/json",
                Host: lanHost,
                Origin: lanOrigin
            },
            JSON.stringify(lanLead)
        );
        assert.equal(lanSubmission.status, 201);
        assert.equal(lanSubmission.headers["access-control-allow-origin"], lanOrigin);
    });

    const postLead = (payload) => fetch(baseUrl + "/api/floorplan/leads", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Origin: allowedOrigin
        },
        body: JSON.stringify(payload)
    });

    await t.test("rejects invalid phone and missing consent without requiring email", async () => {
        const invalidResponse = await postLead(Object.assign({}, lead, {
            mobileNumber: "123",
            email: "not-an-email",
            consent: false,
            requestId: crypto.randomUUID()
        }));
        const invalid = await invalidResponse.json();
        assert.equal(invalidResponse.status, 400);
        assert.ok(invalid.errors.mobileNumber);
        assert.ok(invalid.errors.consent);
        assert.equal(invalid.errors.email, undefined);
    });

    await t.test("allows only the supported configurations or no preference", async () => {
        const invalidResponse = await postLead(Object.assign({}, lead, {
            preferredConfiguration: "1 BHK",
            requestId: crypto.randomUUID()
        }));
        const invalid = await invalidResponse.json();
        assert.equal(invalidResponse.status, 400);
        assert.ok(invalid.errors.preferredConfiguration);
    });

    await t.test("does not deliver documents before a successful lead", async () => {
        const response = await fetch(baseUrl + "/api/floorplan/documents/pearl-providence/floor-plans");
        assert.equal(response.status, 403);
    });

    let cookie;
    let leadId;
    await t.test("saves the lead and returns only a scoped session", async () => {
        const response = await postLead(lead);
        const result = await response.json();
        assert.equal(response.status, 201);
        assert.equal(result.success, true);
        assert.equal(result.message, "Your floor plans are now unlocked!");
        assert.ok(result.leadId);
        assert.equal(result.fullName, undefined);
        assert.match(response.headers.get("set-cookie"), /HttpOnly/);
        assert.match(response.headers.get("set-cookie"), /SameSite=Lax/);
        cookie = response.headers.get("set-cookie").split(";")[0];
        leadId = result.leadId;

        const row = application.database.prepare(
            "SELECT id, full_name, mobile_number, email_address, preferred_configuration, property_id, lead_source, consent FROM floorplan_leads WHERE id = ?"
        ).get(leadId);
        assert.equal(row.id, leadId);
        assert.equal(row.full_name, "Test Visitor");
        assert.equal(row.mobile_number, "9123456789");
        assert.equal(row.email_address, null);
        assert.equal(row.preferred_configuration, "2 BHK");
        assert.equal(row.property_id, "pearl-providence");
        assert.equal(row.lead_source, "Floor Plan Unlock");
        assert.equal(row.consent, 1);
    });

    await t.test("allows this property preview and download after unlock", async () => {
        const preview = await fetch(baseUrl + "/api/floorplan/documents/pearl-providence/floor-plans", {
            headers: { Cookie: cookie, Range: "bytes=0-4" }
        });
        assert.equal(preview.status, 206);
        assert.equal(preview.headers.get("content-type"), "application/pdf");
        assert.equal(await preview.text(), "%PDF-");

        const download = await fetch(baseUrl + "/api/floorplan/documents/pearl-providence/brochure?download=1", {
            headers: { Cookie: cookie }
        });
        assert.equal(download.status, 200);
        assert.match(download.headers.get("content-disposition"), /attachment/);
    });

    await t.test("does not unlock another property's documents", async () => {
        const unauthorized = await fetch(baseUrl + "/api/floorplan/documents/test-property/plans", {
            headers: { Cookie: cookie }
        });
        assert.equal(unauthorized.status, 403);

        const sessionResponse = await fetch(
            baseUrl + "/api/floorplan/session?propertyId=test-property",
            { headers: { Cookie: cookie } }
        );
        assert.deepEqual(await sessionResponse.json(), { unlocked: false });
    });

    await t.test("rejects direct public access to private documents and lead data", async () => {
        const hiddenDocument = await fetch(baseUrl + "/server/private-documents/pearl-providence/floor-plans.pdf");
        const legacyDocument = await fetch(baseUrl + "/assets/images/floor-plans.pdf");
        const hiddenData = await fetch(baseUrl + "/server/data/leads.sqlite");
        assert.equal(hiddenDocument.status, 404);
        assert.equal(legacyDocument.status, 404);
        assert.equal(hiddenData.status, 404);
    });
});

test("imports existing listings and keeps general and project enquiries distinct", async (t) => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "kanishq-cms-workflow-"));
    const publicRoot = path.join(temporaryDirectory, "public");
    const imagePath = path.join(publicRoot, "assets", "uploads", "cms", "media-test.png");
    fs.mkdirSync(path.dirname(imagePath), { recursive: true });
    fs.writeFileSync(imagePath, Buffer.from("test image"));
    const application = createApplication({
        allowedOrigins: ["http://127.0.0.1:5501"],
        databasePath: path.join(temporaryDirectory, "cms.sqlite"),
        privateDocumentRoot: path.join(temporaryDirectory, "private"),
        publicRoot
    });

    await new Promise((resolve) => application.server.listen(0, "127.0.0.1", resolve));
    const baseUrl = "http://127.0.0.1:" + application.server.address().port;
    t.after(async () => {
        await application.close();
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    });

    const listingRows = application.database.prepare(
        "SELECT slug, status, content_json FROM cms_projects WHERE slug IN ('b1','r1','l1','c1','pearl-providence') ORDER BY slug"
    ).all();
    assert.equal(listingRows.length, 5);
    const publicListings = await fetch(baseUrl + "/api/projects").then((response) => response.json());
    const categories = new Map(publicListings.projects.map((project) => [project.slug, project.category]));
    assert.equal(categories.get("b1"), "buy");
    assert.equal(categories.get("r1"), "rent");
    assert.equal(categories.get("l1"), "luxury");
    assert.equal(categories.get("c1"), "commercial");
    assert.equal(application.database.prepare(
        "SELECT COUNT(*) AS count FROM cms_projects WHERE slug='pearl-providence'"
    ).get().count, 1);

    const salt = crypto.randomBytes(16);
    const password = "test-password-for-cms-workflow";
    const passwordHash = await derivePassword(password, salt);
    application.database.prepare(`
        INSERT INTO cms_admins (id, username, password_salt, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        crypto.randomUUID(), "workflow-test", salt.toString("hex"),
        passwordHash.toString("hex"), new Date().toISOString(), new Date().toISOString()
    );

    const login = await fetch(baseUrl + "/api/admin/login", {
        method: "POST",
        headers: {
            Origin: "http://127.0.0.1:5501",
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ username: "workflow-test", password })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];

    const mediaId = crypto.randomUUID();
    application.database.prepare(`
        INSERT INTO cms_media
            (id, project_slug, kind, storage_path, public_path, original_name, content_type, size_bytes, created_at)
        VALUES (?, 'b1', 'image', ?, ?, 'media-test.png', 'image/png', 10, ?)
    `).run(
        mediaId, "assets/uploads/cms/media-test.png",
        "assets/uploads/cms/media-test.png", new Date().toISOString()
    );
    const mediaResponse = await fetch(baseUrl + "/api/admin/media", {
        headers: { Cookie: cookie }
    });
    assert.equal(mediaResponse.status, 200);
    const media = (await mediaResponse.json()).media.find((item) => item.id === mediaId);
    assert.equal(media.path, "assets/uploads/cms/media-test.png");
    assert.equal(media.url, "/assets/uploads/cms/media-test.png");
    assert.equal((await fetch(baseUrl + media.url)).status, 200);

    const submit = (endpoint, payload) => fetch(baseUrl + endpoint, {
        method: "POST",
        headers: {
            Origin: "http://127.0.0.1:5501",
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });
    const generalResponse = await submit("/api/contact/enquiries", {
        fullName: "General Visitor",
        phone: "+91 9876543210",
        email: "general@example.com",
        message: "I would like information about your services.",
        consent: true
    });
    assert.equal(generalResponse.status, 201);
    const projectResponse = await submit("/api/projects/b1/enquiries", {
        fullName: "Project Visitor",
        phone: "9876543210",
        email: "project@example.com",
        message: "Please share details about this apartment.",
        consent: true
    });
    assert.equal(projectResponse.status, 201);

    const general = application.database.prepare(
        "SELECT full_name, email_address, project_slug, project_name, enquiry_type, message, status FROM cms_enquiries WHERE enquiry_type='general'"
    ).get();
    assert.equal(general.full_name, "General Visitor");
    assert.equal(general.email_address, "general@example.com");
    assert.equal(general.project_slug, "");
    assert.equal(general.project_name, "");
    assert.equal(general.message, "I would like information about your services.");
    const project = application.database.prepare(
        "SELECT full_name, project_slug, project_name, enquiry_type, message FROM cms_enquiries WHERE enquiry_type='project'"
    ).get();
    assert.equal(project.full_name, "Project Visitor");
    assert.equal(project.project_slug, "b1");
    assert.equal(project.project_name, "2 BHK Apartment");
    assert.equal(project.message, "Please share details about this apartment.");

    const enquiriesResponse = await fetch(baseUrl + "/api/admin/enquiries", {
        headers: { Cookie: cookie }
    });
    assert.equal(enquiriesResponse.status, 200);
    const enquiries = (await enquiriesResponse.json()).enquiries;
    assert.ok(enquiries.some((item) => item.source === "general" && item.message === general.message));
    assert.ok(enquiries.some((item) => item.source === "project" && item.project_slug === "b1"));

    const generalEnquiry = enquiries.find((item) => item.source === "general");
    const statusResponse = await fetch(baseUrl + "/api/admin/enquiries/" + generalEnquiry.id, {
        method: "PATCH",
        headers: {
            Cookie: cookie,
            Origin: "http://127.0.0.1:5501",
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ source: "general", status: "contacted" })
    });
    assert.equal(statusResponse.status, 200);
    assert.equal(application.database.prepare(
        "SELECT status FROM cms_enquiries WHERE id=?"
    ).get(generalEnquiry.id).status, "contacted");
});
