"use strict";

const path = require("node:path");
const os = require("node:os");

const PRIVATE_DOCUMENT_ROOT = process.env.FLOORPLAN_DOCUMENT_DIR
    ? path.resolve(process.env.FLOORPLAN_DOCUMENT_DIR)
    : path.join(os.homedir(), ".kanishq-realty", "private-documents");

const PROTECTED_PROPERTIES = Object.freeze({
    "pearl-providence": Object.freeze({
        name: "Pearl Providence",
        location: "Jogeshwari West, Mumbai",
        documents: Object.freeze({
            "floor-plans": Object.freeze({
                title: "Pearl Providence floor plans",
                filename: "pearl-providence/floor-plans.pdf",
                downloadName: "pearl-providence-floor-plans.pdf",
                contentType: "application/pdf"
            }),
            brochure: Object.freeze({
                title: "Pearl Providence project brochure",
                filename: "pearl-providence/project-brochure.pdf",
                downloadName: "pearl-providence-project-brochure.pdf",
                contentType: "application/pdf"
            })
        })
    })
});

module.exports = {
    PRIVATE_DOCUMENT_ROOT,
    PROTECTED_PROPERTIES
};
