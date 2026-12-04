"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Busboy = require("busboy");

const ADMIN_COOKIE = "kq_admin_session";
const ADMIN_SESSION_SECONDS = 8 * 60 * 60;
const MAX_PROJECT_JSON_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 40 * 1024 * 1024;
const PHONE_PATTERN = /^[6-9]\d{9}$/;

function initializeCmsDatabase(database) {
    database.exec(`
        CREATE TABLE IF NOT EXISTS cms_admins (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            password_salt TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cms_admin_sessions (
            session_hash TEXT PRIMARY KEY,
            admin_id TEXT NOT NULL REFERENCES cms_admins(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS cms_admin_sessions_expiry
            ON cms_admin_sessions (expires_at);
        CREATE TABLE IF NOT EXISTS cms_projects (
            slug TEXT PRIMARY KEY,
            status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
            featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
            content_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            published_at TEXT
        );
        CREATE INDEX IF NOT EXISTS cms_projects_public
            ON cms_projects (status, featured, updated_at);
        CREATE TABLE IF NOT EXISTS cms_media (
            id TEXT PRIMARY KEY,
            project_slug TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('image', 'document')),
            storage_path TEXT NOT NULL,
            public_path TEXT,
            original_name TEXT NOT NULL,
            content_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS cms_media_project
            ON cms_media (project_slug, kind, created_at);
        CREATE TABLE IF NOT EXISTS cms_enquiries (
            id TEXT PRIMARY KEY,
            submitted_at TEXT NOT NULL,
            full_name TEXT NOT NULL,
            mobile_number TEXT NOT NULL,
            email_address TEXT,
            project_slug TEXT NOT NULL,
            project_name TEXT NOT NULL,
            enquiry_type TEXT NOT NULL DEFAULT 'project',
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'contacted', 'closed'))
        );
        CREATE INDEX IF NOT EXISTS cms_enquiries_submitted_at
            ON cms_enquiries (submitted_at);
        CREATE TABLE IF NOT EXISTS cms_enquiry_notes (
            id TEXT PRIMARY KEY,
            enquiry_id TEXT NOT NULL,
            source TEXT NOT NULL CHECK (source IN ('floorplan', 'project')),
            note TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS cms_enquiry_notes_lookup
            ON cms_enquiry_notes (enquiry_id, source);
        CREATE TABLE IF NOT EXISTS cms_settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cms_pages (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
            content_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cms_activity (
            id TEXT PRIMARY KEY,
            action TEXT NOT NULL,
            entity_type TEXT,
            entity_id TEXT,
            details TEXT,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cms_backups (
            id TEXT PRIMARY KEY,
            project_slug TEXT NOT NULL,
            backup_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
    `);

    const leadColumns = database.prepare("PRAGMA table_info(floorplan_leads)").all();
    if (leadColumns.length && !leadColumns.some((column) => column.name === "status")) {
        database.exec(`
            ALTER TABLE floorplan_leads
            ADD COLUMN status TEXT NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'contacted', 'closed'))
        `);
    }

    const projectColumns = database.prepare("PRAGMA table_info(cms_projects)").all();
    if (!projectColumns.some((column) => column.name === "trashed_at")) {
        database.exec("ALTER TABLE cms_projects ADD COLUMN trashed_at TEXT");
    }

    const enquiryColumns = database.prepare("PRAGMA table_info(cms_enquiries)").all();
    if (!enquiryColumns.some((column) => column.name === "enquiry_type")) {
        database.exec("ALTER TABLE cms_enquiries ADD COLUMN enquiry_type TEXT NOT NULL DEFAULT 'project'");
    }

    const hasProjects = database.prepare("SELECT COUNT(*) AS count FROM cms_projects").get().count;
    if (!hasProjects) {
        const now = new Date().toISOString();
        const pearl = {
            name:"Pearl Providence",
            developer:"Chandiwala Developers",
            slug:"pearl-providence",
            category:"Residential",
            propertyType:"Residential Apartments",
            projectStatus:"Ready to Move",
            listingStatus:"Available",
            visibility:"public",
            priority:100,
            referenceId:"PP-JOG-01",
            tagline:"2, 3 & 4 BHK Balcony Residences",
            location:"Jogeshwari West",
            address:"Behind Millat Hospital, SV Road, Jogeshwari West, Mumbai, Maharashtra 400102",
            shortDescription:"Pearl Providence by Chandiwala Developers offers 2, 3 and 4 BHK balcony residences across two towers.",
            hero:{label:"Chandiwala Developers",title:"Pearl Providence",subtitle:"2, 3 & 4 BHK Balcony Residences",address:"Behind Millat Hospital, SV Road, Jogeshwari West, Mumbai",desktopImage:"assets/images/pearl-providence/hero-night.jpg",mobileImage:"assets/images/pearl-providence/hero-night-mobile.jpg",ctaLabel:"Explore Residences",image:"assets/images/pearl-providence/hero-night.jpg",buttons:[]},
            overview:{heading:"A considered address in Jogeshwari West",text:"Pearl Providence brings together balcony residences, two towers and the amenities provided for the project.",facts:[
                {value:"2",label:"Magnificent towers"},
                {value:"≈ 1.5 acres",label:"Project land area"},
                {value:"4",label:"Flats per floor"},
                {value:"4",label:"High-speed elevators"}
            ]},
            configurations:[
                {name:"2 BHK",areas:[{value:653,unit:"sq ft"},{value:678,unit:"sq ft"},{value:785,unit:"sq ft"}],startingPrice:18300000,priceLabel:"₹1.83 Cr onwards",description:"2 BHK balcony residence",enquiryLabel:"Enquire about 2 BHK"},
                {name:"3 BHK",areas:[{value:838,unit:"sq ft"},{value:910,unit:"sq ft"},{value:928,unit:"sq ft"}],startingPrice:25100000,priceLabel:"₹2.51 Cr onwards",description:"3 BHK balcony residence",enquiryLabel:"Enquire about 3 BHK"},
                {name:"4 BHK",areas:[{value:1459,unit:"sq ft"}],startingPrice:46700000,priceLabel:"₹4.67 Cr onwards",description:"4 BHK balcony residence",enquiryLabel:"Enquire about 4 BHK"}
            ],
            gallery:[
                {image:"assets/images/pearl-providence/hero-night.jpg",caption:"Pearl Providence exterior at night"},
                {image:"assets/images/pearl-providence/exterior-day.jpg",caption:"Pearl Providence exterior by day"},
                {image:"assets/images/pearl-providence/podium-evening.jpg",caption:"Podium and swimming pool render"},
                {image:"assets/images/pearl-providence/banquet-hall.jpg",caption:"Banquet hall interior"},
                {image:"assets/images/pearl-providence/gym-fitness.jpg",caption:"Fitness gym"}
            ],
            amenities:[
                {name:"Swimming Pool",description:"Residential swimming pool"},
                {name:"Grand Banquet Hall",description:"Grand banquet hall"},
                {name:"Landscaped Gardens",description:"Landscaped residential walking areas"},
                {name:"Children's Play Area",description:"Dedicated children's play area"},
                {name:"Gym",description:"Residential fitness gym"}
            ],
            highlights:[
                {title:"2",description:"Magnificent towers"},
                {title:"≈ 1.5 acres",description:"Project land area"},
                {title:"4",description:"Flats per floor"},
                {title:"4",description:"High-speed elevators"}
            ],
            specifications:[],
            connectivity:[
                {title:"JVLR",description:"Minutes away",distance:"",icon:""},
                {title:"Western Express Highway",description:"Minutes away",distance:"",icon:""},
                {title:"Metro and railway stations",description:"Well connected",distance:"",icon:""},
                {title:"120-ft wide road",description:"Smooth accessibility to Andheri",distance:"",icon:""}
            ],
            locationDetails:{
                country:"India",state:"Maharashtra",city:"Mumbai",area:"Jogeshwari West",
                locality:"Jogeshwari West",pinCode:"400102",address:"Behind Millat Hospital, SV Road, Jogeshwari West, Mumbai, Maharashtra 400102",
                mapsUrl:"https://www.google.com/maps/search/?api=1&query=Behind%20Millat%20Hospital%2C%20SV%20Road%2C%20Jogeshwari%20West%2C%20Mumbai%20400102",
                latitude:null,longitude:null
            },
            details:[
                {label:"Project",value:"Pearl Providence"},
                {label:"Developer",value:"Chandiwala Developers"},
                {label:"Location",value:"Jogeshwari West, Mumbai"},
                {label:"Address",value:"Behind Millat Hospital, SV Road"},
                {label:"Property type",value:"Residential Apartments"},
                {label:"Configurations",value:"2, 3 & 4 BHK balcony residences"},
                {label:"Towers",value:"2"},
                {label:"Land area",value:"Approximately 1.5 acres"},
                {label:"Flats per floor",value:"4"},
                {label:"Elevators",value:"4 high-speed elevators"}
            ],
            documents:[],
            floorPlans:[],
            videos:[],
            seo:{title:"Pearl Providence Jogeshwari West",description:"Explore 2, 3 and 4 BHK residences by Chandiwala Developers in Jogeshwari West, Mumbai.",slug:"pearl-providence",keywords:"Pearl Providence, Jogeshwari West, 2 BHK, 3 BHK, 4 BHK",image:"assets/images/pearl-providence/hero-night.jpg"},
            contact:{person:"",phone:"",email:"",whatsapp:"917758973133"},
            enquiry:{heading:"Request Pearl Providence details",text:"Share your preferred configuration and area.",showForm:true,showWhatsapp:true,showCall:true}
        };
        database.prepare(`
            INSERT INTO cms_projects
                (slug,status,featured,content_json,created_at,updated_at,published_at)
            VALUES (?, 'published', 0, ?, ?, ?, ?)
        `).run("pearl-providence",JSON.stringify(pearl),now,now,now);
    }
}

function hashSessionId(sessionId) {
    return crypto.createHash("sha256").update(sessionId).digest("hex");
}

function readCookie(request, name) {
    const header = request.headers.cookie || "";
    const entry = header.split(";").map((value) => value.trim())
        .find((value) => value.startsWith(name + "="));
    if (!entry) { return ""; }
    const value = entry.slice(name.length + 1);
    return /^[A-Za-z0-9_-]{40,60}$/.test(value) ? value : "";
}

function derivePassword(password, salt) {
    return new Promise((resolve, reject) => {
        crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
            (error, key) => error ? reject(error) : resolve(key));
    });
}

function slugify(value) {
    return String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 70)
        .replace(/-+$/g, "");
}

function isSlug(value) {
    return typeof value === "string" && /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/.test(value);
}

function cleanText(value, field, maxLength, errors, required = false) {
    if (value === undefined || value === null) { value = ""; }
    if (typeof value !== "string") {
        errors[field] = "Enter text for this field.";
        return "";
    }
    const text = value.trim();
    if (required && !text) { errors[field] = "This field is required."; }
    if (text.length > maxLength) { errors[field] = "Keep this field under " + maxLength + " characters."; }
    return text;
}

function cleanArray(value, field, maximum, errors) {
    if (value === undefined || value === null) { return []; }
    if (!Array.isArray(value)) {
        errors[field] = "This section must be a list.";
        return [];
    }
    if (value.length > maximum) {
        errors[field] = "A maximum of " + maximum + " items is allowed.";
        return [];
    }
    return value;
}

function cleanHref(value, field, errors) {
    const href = cleanText(value, field, 2048, errors);
    if (!href) { return ""; }
    if (href.startsWith("#") && /^#[A-Za-z0-9_-]+$/.test(href)) { return href; }
    if (/^(?:buy|rent|luxury|commercial|about|contact)\.html(?:\?[A-Za-z0-9_=&%-]+)?$/.test(href) ||
        /^project\.html\?slug=[a-z0-9-]+$/.test(href)) {
        return href;
    }
    try {
        const url = new URL(href);
        if (url.protocol === "https:" || url.protocol === "http:") { return url.href; }
    } catch (error) {
        // The value is rejected below.
    }
    errors[field] = "Use an internal page, section, or HTTP(S) link.";
    return "";
}

function safeMapUrl(value, field, errors) {
    const urlText = cleanText(value, field, 2048, errors);
    if (!urlText) { return ""; }
    try {
        const url = new URL(urlText);
        const allowedHost = /(^|\.)google\.[a-z.]+$/i.test(url.hostname) ||
            url.hostname === "maps.app.goo.gl";
        if (url.protocol === "https:" && allowedHost) { return url.href; }
    } catch (error) {
        // The value is rejected below.
    }
    errors[field] = "Use a Google Maps HTTPS link.";
    return "";
}

function safePublicImagePath(value, field, errors, publicRoot, database, projectSlug) {
    const imagePath = cleanText(value, field, 500, errors);
    if (!imagePath) { return ""; }
    if (imagePath.startsWith("assets/uploads/cms/")) {
        const media = database.prepare(
            "SELECT id FROM cms_media WHERE project_slug = ? AND kind = 'image' AND public_path = ?"
        ).get(projectSlug, imagePath);
        if (media) { return imagePath; }
        errors[field] = "Choose an image uploaded for this project.";
        return "";
    }
    if (!/^assets\/images\/[A-Za-z0-9._/-]+$/.test(imagePath) ||
        imagePath.split("/").includes("..")) {
        errors[field] = "Choose an existing project image or upload an image.";
        return "";
    }
    const resolved = path.resolve(publicRoot, imagePath);
    if (!resolved.startsWith(path.resolve(publicRoot, "assets", "images") + path.sep) ||
        !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        errors[field] = "This image is not available in the website assets.";
        return "";
    }
    return imagePath;
}

function normalizeProject(input, slug, publicRoot, database, status = "draft") {
    const errors = {};
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { errors: { project: "Project data must be an object." } };
    }
    const projectSlug = slug || slugify(input.slug || input.name);
    if (!isSlug(projectSlug)) {
        return { errors: { slug: "Enter a project name that can be used as a URL." } };
    }
    const content = {
        name: cleanText(input.name, "name", 120, errors, status !== "draft"),
        developer: cleanText(input.developer, "developer", 120, errors),
        slug: projectSlug,
        category: cleanText(input.category, "category", 40, errors) || "Residential",
        seo: {},
        contact: {},
        location: cleanText(input.location, "location", 180, errors),
        address: cleanText(input.address, "address", 500, errors),
        propertyType: cleanText(input.propertyType, "propertyType", 80, errors),
        projectStatus: cleanText(input.projectStatus, "projectStatus", 80, errors),
        tagline: cleanText(input.tagline, "tagline", 240, errors),
        reraNumber: cleanText(input.reraNumber, "reraNumber", 100, errors),
        projectInfo: {
            towers: cleanText(input.projectInfo && input.projectInfo.towers, "projectInfo.towers", 40, errors),
            buildings: cleanText(input.projectInfo && input.projectInfo.buildings, "projectInfo.buildings", 40, errors),
            floors: cleanText(input.projectInfo && input.projectInfo.floors, "projectInfo.floors", 40, errors),
            units: cleanText(input.projectInfo && input.projectInfo.units, "projectInfo.units", 40, errors),
            landArea: cleanText(input.projectInfo && input.projectInfo.landArea, "projectInfo.landArea", 100, errors),
            flatsPerFloor: cleanText(input.projectInfo && input.projectInfo.flatsPerFloor, "projectInfo.flatsPerFloor", 40, errors),
            elevators: cleanText(input.projectInfo && input.projectInfo.elevators, "projectInfo.elevators", 40, errors),
            constructionStatus: cleanText(input.projectInfo && input.projectInfo.constructionStatus, "projectInfo.constructionStatus", 100, errors),
            possessionDate: cleanText(input.projectInfo && input.projectInfo.possessionDate, "projectInfo.possessionDate", 40, errors),
            completionDate: cleanText(input.projectInfo && input.projectInfo.completionDate, "projectInfo.completionDate", 40, errors)
        },
        shortDescription: cleanText(input.shortDescription, "shortDescription", 500, errors),
        subtitle: cleanText(input.subtitle, "subtitle", 240, errors),
        featured: Boolean(input.featured),
        listingStatus: cleanText(input.listingStatus, "listingStatus", 60, errors) || "Available",
        visibility: cleanText(input.visibility, "visibility", 20, errors) || "public",
        priority: Number.isFinite(Number(input.priority)) ? Number(input.priority) : 0,
        referenceId: cleanText(input.referenceId, "referenceId", 80, errors),
        listing: {},
        hero: {},
        overview: {},
        configurations: [],
        gallery: [],
        amenities: [],
        documents: [],
        floorPlans: [],
        highlights: [],
        specifications: [],
        videos: [],
        locationDetails: {},
        connectivity: [],
        details: [],
        enquiry: {}
    };

    const listing = input.listing && typeof input.listing === "object" ? input.listing : {};
    function optionalListingNumber(value, field, maximum) {
        if (value === "" || value === null || value === undefined) { return null; }
        const number = Number(value);
        if (!Number.isFinite(number) || number < 0 || number > maximum) {
            errors[field] = "Enter a valid non-negative number.";
            return null;
        }
        return number;
    }
    content.listing = {
        mode: cleanText(listing.mode, "listing.mode", 20, errors),
        priceValue: optionalListingNumber(listing.priceValue, "listing.priceValue", 1000000000000),
        priceLabel: cleanText(listing.priceLabel, "listing.priceLabel", 120, errors),
        beds: optionalListingNumber(listing.beds, "listing.beds", 100),
        baths: optionalListingNumber(listing.baths, "listing.baths", 100),
        area: optionalListingNumber(listing.area, "listing.area", 10000000),
        furnished: cleanText(listing.furnished, "listing.furnished", 80, errors),
        availability: cleanText(listing.availability, "listing.availability", 100, errors),
        zone: cleanText(listing.zone, "listing.zone", 180, errors),
        label: cleanText(listing.label, "listing.label", 80, errors),
        searchKeywords: cleanText(listing.searchKeywords, "listing.searchKeywords", 500, errors)
    };

    const hero = input.hero && typeof input.hero === "object" ? input.hero : {};
    content.hero = {
        label: cleanText(hero.label, "hero.label", 180, errors),
        title: cleanText(hero.title, "hero.title", 180, errors),
        subtitle: cleanText(hero.subtitle, "hero.subtitle", 300, errors),
        address: cleanText(hero.address, "hero.address", 300, errors),
        image: safePublicImagePath(hero.image, "hero.image", errors, publicRoot, database, projectSlug),
        desktopImage: safePublicImagePath(hero.desktopImage, "hero.desktopImage", errors, publicRoot, database, projectSlug),
        mobileImage: safePublicImagePath(hero.mobileImage, "hero.mobileImage", errors, publicRoot, database, projectSlug),
        videoUrl: cleanText(hero.videoUrl, "hero.videoUrl", 2048, errors),
        imagePosition: cleanText(hero.imagePosition, "hero.imagePosition", 40, errors),
        badges: cleanArray(hero.badges, "hero.badges", 10, errors).map((badge) => cleanText(badge, "hero.badges", 80, errors)),
        ctaLabel: cleanText(hero.ctaLabel, "hero.ctaLabel", 60, errors),
        ctaHref: cleanHref(hero.ctaHref, "hero.ctaHref", errors),
        buttons: cleanArray(hero.buttons, "hero.buttons", 4, errors).map((button, index) => {
            if (!button || typeof button !== "object" || Array.isArray(button)) {
                errors["hero.buttons." + index] = "Enter button text and a valid link.";
                return { label: "", href: "" };
            }
            return {
                label: cleanText(button.label, "hero.buttons." + index + ".label", 60, errors),
                href: cleanHref(button.href, "hero.buttons." + index + ".href", errors)
            };
        })
    };

    const overview = input.overview && typeof input.overview === "object" ? input.overview : {};
    content.overview = {
        heading: cleanText(overview.heading, "overview.heading", 180, errors),
        text: cleanText(overview.text, "overview.text", 5000, errors),
        facts: cleanArray(overview.facts, "overview.facts", 40, errors).map((fact, index) => ({
            value: cleanText(fact && fact.value, "overview.facts." + index + ".value", 100, errors),
            label: cleanText(fact && fact.label, "overview.facts." + index + ".label", 140, errors)
        }))
    };

    content.configurations = cleanArray(input.configurations, "configurations", 50, errors)
        .map((configuration, index) => {
            configuration = configuration && typeof configuration === "object" ? configuration : {};
            const areas = cleanArray(configuration.areas, "configurations." + index + ".areas", 40, errors)
                .map((area, areaIndex) => {
                    area = area && typeof area === "object" ? area : {};
                    const value = Number(area.value);
                    if (!Number.isFinite(value) || value <= 0 || value > 10000000) {
                        errors["configurations." + index + ".areas." + areaIndex] = "Enter a positive area.";
                    }
                    return {
                        value: Number.isFinite(value) && value > 0 ? value : 0,
                        unit: cleanText(area.unit || "sq ft", "configurations." + index + ".areas." + areaIndex + ".unit", 24, errors)
                    };
                });
            const price = configuration.startingPrice === "" || configuration.startingPrice === null
                ? null : Number(configuration.startingPrice);
            if (price !== null && (!Number.isFinite(price) || price < 0 || price > 100000000000)) {
                errors["configurations." + index + ".startingPrice"] = "Enter a valid starting price.";
            }
            return {
                name: cleanText(configuration.name, "configurations." + index + ".name", 80, errors, true),
                bhk: cleanText(configuration.bhk, "configurations." + index + ".bhk", 40, errors),
                propertyType: cleanText(configuration.propertyType, "configurations." + index + ".propertyType", 80, errors),
                carpetArea: cleanText(configuration.carpetArea, "configurations." + index + ".carpetArea", 60, errors),
                builtUpArea: cleanText(configuration.builtUpArea, "configurations." + index + ".builtUpArea", 60, errors),
                areaUnit: cleanText(configuration.areaUnit, "configurations." + index + ".areaUnit", 24, errors) || "sq ft",
                maximumPrice: configuration.maximumPrice === "" || configuration.maximumPrice === null ? null : Number(configuration.maximumPrice),
                availability: cleanText(configuration.availability, "configurations." + index + ".availability", 80, errors),
                floorPlanMediaId: cleanText(configuration.floorPlanMediaId, "configurations." + index + ".floorPlanMediaId", 80, errors),
                order: Number.isFinite(Number(configuration.order)) ? Number(configuration.order) : index,
                areas,
                startingPrice: price !== null && Number.isFinite(price) ? price : null,
                priceLabel: cleanText(configuration.priceLabel, "configurations." + index + ".priceLabel", 120, errors),
                description: cleanText(configuration.description, "configurations." + index + ".description", 600, errors),
                enquiryLabel: cleanText(configuration.enquiryLabel, "configurations." + index + ".enquiryLabel", 80, errors)
            };
        });

    content.gallery = cleanArray(input.gallery, "gallery", 60, errors).map((image, index) => ({
        image: safePublicImagePath(image && image.image, "gallery." + index + ".image",
            errors, publicRoot, database, projectSlug),
        caption: cleanText(image && image.caption, "gallery." + index + ".caption", 180, errors)
    }));
    content.amenities = cleanArray(input.amenities, "amenities", 50, errors).map((amenity, index) => ({
        name: cleanText(amenity && amenity.name, "amenities." + index + ".name", 120, errors, true),
        icon: cleanText(amenity && amenity.icon, "amenities." + index + ".icon", 100, errors),
        category: cleanText(amenity && amenity.category, "amenities." + index + ".category", 60, errors),
        order: Number.isFinite(Number(amenity && amenity.order)) ? Number(amenity.order) : index,
        image: safePublicImagePath(amenity && amenity.image, "amenities." + index + ".image",
            errors, publicRoot, database, projectSlug),
        description: cleanText(amenity && amenity.description, "amenities." + index + ".description", 500, errors)
    }));
    content.documents = cleanArray(input.documents, "documents", 40, errors).map((document, index) => {
        document = document && typeof document === "object" ? document : {};
        const mediaId = cleanText(document.mediaId, "documents." + index + ".mediaId", 80, errors);
        const media = mediaId && database.prepare(
            "SELECT id FROM cms_media WHERE id = ? AND project_slug = ? AND kind = 'document'"
        ).get(mediaId, projectSlug);
        if (mediaId && !media) {
            errors["documents." + index + ".mediaId"] = "Select a document uploaded for this project.";
        }
        return {
            mediaId: media ? media.id : "",
            title: cleanText(document.title, "documents." + index + ".title", 160, errors, true),
            description: cleanText(document.description, "documents." + index + ".description", 400, errors),
            preview: Boolean(document.preview),
            category: cleanText(document.category, "documents." + index + ".category", 40, errors) || "document",
            visibility: cleanText(document.visibility, "documents." + index + ".visibility", 20, errors) || "private",
            order: Number.isFinite(Number(document.order)) ? Number(document.order) : index
        };
    });
    content.floorPlans = cleanArray(input.floorPlans, "floorPlans", 40, errors).map((item, index) => ({
        mediaId: cleanText(item && item.mediaId, "floorPlans." + index + ".mediaId", 80, errors),
        title: cleanText(item && item.title, "floorPlans." + index + ".title", 160, errors),
        configuration: cleanText(item && item.configuration, "floorPlans." + index + ".configuration", 80, errors),
        area: cleanText(item && item.area, "floorPlans." + index + ".area", 80, errors),
        description: cleanText(item && item.description, "floorPlans." + index + ".description", 500, errors),
        image: safePublicImagePath(item && item.image, "floorPlans." + index + ".image",
            errors, publicRoot, database, projectSlug)
    }));

    const location = input.locationDetails && typeof input.locationDetails === "object"
        ? input.locationDetails : {};
    const latitudeText = typeof location.latitude === "string" ? location.latitude.trim() : location.latitude;
    const longitudeText = typeof location.longitude === "string" ? location.longitude.trim() : location.longitude;
    const parsedLatitude = latitudeText === "" || latitudeText === undefined || latitudeText === null ? null : Number(latitudeText);
    const parsedLongitude = longitudeText === "" || longitudeText === undefined || longitudeText === null ? null : Number(longitudeText);
    const latitude = Number.isFinite(parsedLatitude) ? parsedLatitude : null;
    const longitude = Number.isFinite(parsedLongitude) ? parsedLongitude : null;
    if (latitude !== null && (latitude < -90 || latitude > 90)) {
        errors["locationDetails.latitude"] = "Enter a valid latitude.";
    }
    if (longitude !== null && (longitude < -180 || longitude > 180)) {
        errors["locationDetails.longitude"] = "Enter a valid longitude.";
    }
    content.locationDetails = {
        address: cleanText(location.address, "locationDetails.address", 500, errors),
        country: cleanText(location.country, "locationDetails.country", 100, errors),
        state: cleanText(location.state, "locationDetails.state", 100, errors),
        city: cleanText(location.city, "locationDetails.city", 100, errors),
        area: cleanText(location.area, "locationDetails.area", 100, errors),
        locality: cleanText(location.locality, "locationDetails.locality", 100, errors),
        pinCode: cleanText(location.pinCode, "locationDetails.pinCode", 20, errors),
        heading: cleanText(location.heading, "locationDetails.heading", 180, errors),
        description: cleanText(location.description, "locationDetails.description", 1000, errors),
        latitude: Number.isFinite(latitude) ? latitude : null,
        longitude: Number.isFinite(longitude) ? longitude : null,
        mapsUrl: safeMapUrl(location.mapsUrl, "locationDetails.mapsUrl", errors)
    };

    content.connectivity = cleanArray(input.connectivity, "connectivity", 60, errors).map((item, index) => ({
        title: cleanText(item && item.title, "connectivity." + index + ".title", 140, errors, true),
        description: cleanText(item && item.description, "connectivity." + index + ".description", 300, errors),
        distance: cleanText(item && item.distance, "connectivity." + index + ".distance", 80, errors),
        icon: cleanText(item && item.icon, "connectivity." + index + ".icon", 40, errors)
    }));
    content.details = cleanArray(input.details, "details", 60, errors).map((detail, index) => ({
        label: cleanText(detail && detail.label, "details." + index + ".label", 120, errors, true),
        value: cleanText(detail && detail.value, "details." + index + ".value", 400, errors)
    }));

    content.highlights = cleanArray(input.highlights, "highlights", 40, errors).map((item, index) => ({
        title: cleanText(item && item.title, "highlights." + index + ".title", 120, errors, true),
        description: cleanText(item && item.description, "highlights." + index + ".description", 800, errors),
        image: safePublicImagePath(item && item.image, "highlights." + index + ".image",
            errors, publicRoot, database, projectSlug)
    }));
    content.specifications = cleanArray(input.specifications, "specifications", 100, errors).map((item, index) => ({
        category: cleanText(item && item.category, "specifications." + index + ".category", 120, errors, true),
        value: cleanText(item && item.value, "specifications." + index + ".value", 800, errors)
    }));
    content.videos = cleanArray(input.videos, "videos", 20, errors).map((item, index) => {
        let url = cleanText(item && item.url, "videos." + index + ".url", 2048, errors);
        if (url) {
            try {
                const videoUrl = new URL(url);
                if (videoUrl.protocol !== "https:" && videoUrl.protocol !== "http:") {
                    url = "";
                    errors["videos." + index + ".url"] = "Use an HTTP(S) video URL.";
                }
            } catch (error) {
                url = "";
                errors["videos." + index + ".url"] = "Enter a valid video URL.";
            }
        }
        return {
            title: cleanText(item && item.title, "videos." + index + ".title", 120, errors),
            url,
            description: cleanText(item && item.description, "videos." + index + ".description", 500, errors)
        };
    });

    const seo = input.seo && typeof input.seo === "object" ? input.seo : {};
    content.seo = {
        title: cleanText(seo.title, "seo.title", 180, errors),
        description: cleanText(seo.description, "seo.description", 320, errors),
        image: safePublicImagePath(seo.image, "seo.image", errors, publicRoot, database, projectSlug),
        slug: cleanText(seo.slug, "seo.slug", 80, errors) || projectSlug,
        keywords: cleanText(seo.keywords, "seo.keywords", 500, errors),
        canonicalUrl: cleanText(seo.canonicalUrl, "seo.canonicalUrl", 2048, errors),
        robots: cleanText(seo.robots, "seo.robots", 100, errors) || "index,follow",
        ogTitle: cleanText(seo.ogTitle, "seo.ogTitle", 180, errors),
        ogDescription: cleanText(seo.ogDescription, "seo.ogDescription", 320, errors),
        ogImage: safePublicImagePath(seo.ogImage, "seo.ogImage", errors, publicRoot, database, projectSlug)
    };
    const contact = input.contact && typeof input.contact === "object" ? input.contact : {};
    content.contact = {
        person: cleanText(contact.person, "contact.person", 120, errors),
        phone: cleanText(contact.phone, "contact.phone", 30, errors),
        email: cleanText(contact.email, "contact.email", 254, errors),
        whatsapp: cleanText(contact.whatsapp, "contact.whatsapp", 30, errors)
    };

    const enquiry = input.enquiry && typeof input.enquiry === "object" ? input.enquiry : {};
    content.enquiry = {
        heading: cleanText(enquiry.heading, "enquiry.heading", 180, errors),
        text: cleanText(enquiry.text, "enquiry.text", 1000, errors),
        whatsappMessage: cleanText(enquiry.whatsappMessage, "enquiry.whatsappMessage", 500, errors),
        callLabel: cleanText(enquiry.callLabel, "enquiry.callLabel", 80, errors),
        whatsappLabel: cleanText(enquiry.whatsappLabel, "enquiry.whatsappLabel", 80, errors),
        showForm: enquiry.showForm !== false,
        showWhatsapp: enquiry.showWhatsapp !== false,
        showCall: enquiry.showCall !== false
    };

    return Object.keys(errors).length ? { errors } : { slug: projectSlug, content, errors };
}

function getCmsFloorplanProperty(database, projectSlug) {
    if (!isSlug(projectSlug)) { return null; }
    const row = database.prepare(
        "SELECT content_json FROM cms_projects WHERE slug = ? AND status = 'published'"
    ).get(projectSlug);
    if (!row) { return null; }
    let content;
    try {
        content = JSON.parse(row.content_json);
    } catch (error) {
        console.error("Could not read published CMS project:", projectSlug, error.message);
        return null;
    }
    const documents = {};
    for (const item of content.documents || []) {
        const media = database.prepare(
            "SELECT storage_path, original_name FROM cms_media WHERE id = ? AND project_slug = ? AND kind = 'document'"
        ).get(item.mediaId, projectSlug);
        if (!media) { continue; }
        documents[item.mediaId] = {
            title: item.title,
            filename: media.storage_path,
            downloadName: path.basename(media.original_name).replace(/["\\\r\n]/g, "_"),
            contentType: "application/pdf"
        };
    }
    return {
        name: content.name,
        location: content.locationDetails.address || content.address || content.location,
        configurations: (content.configurations || []).map((item) => item.name),
        documents
    };
}

function cleanPhone(value) {
    const digits = String(value || "").replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) { return digits.slice(2); }
    if (digits.length === 11 && digits.startsWith("0")) { return digits.slice(1); }
    return digits;
}

function publicProject(database, row) {
    const content = JSON.parse(row.content_json);
    const protectedDocuments = (content.documents || []).map((document) => ({
        id: document.mediaId,
        title: document.title,
        preview: document.preview
    })).filter((document) => document.id);
    return Object.assign({}, content, {
        id: row.slug,
        slug: row.slug,
        status: row.status,
        featured: Boolean(row.featured),
        projectName: content.name,
        locality: content.location,
        city: content.locationDetails && content.locationDetails.city || "",
        protectedDocuments
    });
}

function mediaPublicPath(media, publicRoot) {
    if (media.kind !== "image") { return ""; }
    for (const candidate of [media.public_path, media.storage_path]) {
        const storedPath = String(candidate || "").replace(/\\/g, "/").replace(/^\/+/, "");
        if (!storedPath.startsWith("assets/uploads/cms/") || storedPath.split("/").includes("..")) { continue; }
        const absolutePath = path.resolve(publicRoot, storedPath);
        if (!absolutePath.startsWith(path.resolve(publicRoot, "assets", "uploads", "cms") + path.sep)) { continue; }
        try {
            if (fs.statSync(absolutePath).isFile()) { return storedPath; }
        } catch (error) {
            if (error.code === "ENOENT") { continue; }
            throw error;
        }
    }
    return "";
}

function importLegacyListings(database) {
    const migrationKey = "migration.static-listings-v1";
    if (database.prepare("SELECT key FROM cms_settings WHERE key = ?").get(migrationKey)) { return; }
    const { properties } = require("../js/data.js");
    const now = new Date().toISOString();
    database.exec("BEGIN IMMEDIATE");
    try {
        const insert = database.prepare(`
            INSERT INTO cms_projects
                (slug,status,featured,content_json,created_at,updated_at,published_at)
            VALUES (?, 'published', ?, ?, ?, ?, ?)
        `);
        const exists = database.prepare("SELECT slug FROM cms_projects WHERE slug = ?");
        const toImagePath = (image) => {
            const name = String(image || "");
            const filename = name.includes(".") ? name : name + ".svg";
            return "assets/images/" + filename.replace(/^assets\/images\//, "");
        };
        for (const property of properties) {
            const slug = String(property.id || "").toLowerCase();
            if (!isSlug(slug) || exists.get(slug)) { continue; }
            const gallery = (Array.isArray(property.gallery) ? property.gallery : [property.image])
                .filter(Boolean)
                .map((image) => ({ image: toImagePath(image), caption: "" }));
            const address = [property.locality, property.city].filter(Boolean).join(", ");
            const content = {
                name: property.title,
                developer: property.developer || "",
                slug,
                category: property.category || "buy",
                propertyType: property.type || "",
                projectStatus: property.status || property.availability || "",
                listingStatus: property.status || property.availability || "Available",
                visibility: "public",
                priority: property.featured ? 50 : 0,
                featured: Boolean(property.featured),
                location: property.locality || "",
                address,
                shortDescription: property.description || "",
                tagline: property.label || property.type || "",
                listing: {
                    mode: property.mode || "",
                    priceValue: Number.isFinite(property.priceValue) ? property.priceValue : null,
                    priceLabel: property.priceLabel || "",
                    beds: Number.isFinite(property.beds) ? property.beds : null,
                    baths: Number.isFinite(property.baths) ? property.baths : null,
                    area: Number.isFinite(property.area) ? property.area : null,
                    furnished: property.furnished || "",
                    availability: property.availability || "",
                    zone: property.zone || "",
                    label: property.label || "",
                    searchKeywords: Array.isArray(property.searchKeywords) ? property.searchKeywords.join(" ") : ""
                },
                hero: {
                    label: property.developer || "",
                    title: property.title || "",
                    subtitle: [property.type, property.locality].filter(Boolean).join(" · "),
                    address,
                    image: toImagePath(property.image),
                    desktopImage: toImagePath(property.image),
                    mobileImage: "",
                    videoUrl: "",
                    imagePosition: "",
                    badges: [],
                    ctaLabel: "Enquire now",
                    ctaHref: "",
                    buttons: []
                },
                overview: { heading: "", text: property.description || "", facts: [] },
                configurations: [],
                gallery,
                amenities: [],
                documents: [],
                floorPlans: [],
                highlights: [],
                specifications: [],
                videos: [],
                locationDetails: {
                    country: "India",
                    state: "Maharashtra",
                    city: property.city || "",
                    area: property.locality || "",
                    locality: property.locality || "",
                    pinCode: "",
                    address,
                    mapsUrl: "",
                    latitude: null,
                    longitude: null
                },
                connectivity: [],
                details: [
                    { label: "Property type", value: property.type || "" },
                    { label: "Category", value: property.category || "" },
                    { label: "Price", value: property.priceLabel || "" },
                    { label: "Bedrooms", value: property.beds ? String(property.beds) : "" },
                    { label: "Bathrooms", value: property.baths ? String(property.baths) : "" },
                    { label: "Area", value: property.area ? property.area.toLocaleString("en-IN") + " sq ft" : "" },
                    { label: "Availability", value: property.status || property.availability || "" }
                ].filter((item) => item.value),
                seo: { title: property.title || "", description: property.description || "", keywords: "", image: toImagePath(property.image) },
                contact: {},
                enquiry: { heading: "", text: "", showForm: true, showWhatsapp: true, showCall: true }
            };
            insert.run(slug, property.featured ? 1 : 0, JSON.stringify(content), now, now, now);
        }
        database.prepare("INSERT INTO cms_settings (key,value_json,updated_at) VALUES (?,?,?)")
            .run(migrationKey, JSON.stringify(true), now);
        database.exec("COMMIT");
    } catch (error) {
        database.exec("ROLLBACK");
        throw error;
    }
}

function parseUpload(request) {
    return new Promise((resolve, reject) => {
        let parser;
        try {
            parser = Busboy({
                headers: request.headers,
                limits: { files: 1, fields: 3, fieldSize: 500, fileSize: MAX_DOCUMENT_BYTES }
            });
        } catch (error) {
            reject(Object.assign(new Error("Send a multipart file upload."), { statusCode: 415 }));
            return;
        }

        const fields = {};
        let fileResult = null;
        let filePromise = Promise.resolve();
        let parseError = null;
        parser.on("field", (name, value, info) => {
            if (info.valueTruncated) { parseError = new Error("An upload field is too long."); return; }
            fields[name] = value;
        });
        parser.on("file", (fieldName, stream, info) => {
            if (fieldName !== "file" || fileResult) {
                stream.resume();
                parseError = new Error("Upload one file at a time.");
                return;
            }
            const tempPath = path.join(os.tmpdir(), "kq-cms-" + crypto.randomUUID());
            const output = fs.createWriteStream(tempPath, { flags: "wx", mode: 0o600 });
            let size = 0;
            const prefix = [];
            let prefixLength = 0;
            let truncated = false;
            stream.on("data", (chunk) => {
                size += chunk.length;
                if (prefixLength < 16) {
                    const part = chunk.subarray(0, 16 - prefixLength);
                    prefix.push(part);
                    prefixLength += part.length;
                }
            });
            stream.on("limit", () => { truncated = true; });
            filePromise = new Promise((resolveFile, rejectFile) => {
                output.on("error", rejectFile);
                stream.on("error", rejectFile);
                output.on("close", () => {
                    fileResult = {
                        tempPath,
                        size,
                        prefix: Buffer.concat(prefix),
                        filename: info.filename,
                        truncated
                    };
                    resolveFile(fileResult);
                });
                stream.pipe(output);
            });
        });
        parser.on("filesLimit", () => { parseError = new Error("Upload one file at a time."); });
        parser.on("fieldsLimit", () => { parseError = new Error("Too many upload fields."); });
        parser.on("error", reject);
        parser.on("close", async () => {
            try {
                await filePromise;
                if (parseError) { throw parseError; }
                if (!fileResult) { throw new Error("Choose a file to upload."); }
                resolve({ fields, file: fileResult });
            } catch (error) {
                if (fileResult && fileResult.tempPath) {
                    try { fs.rmSync(fileResult.tempPath, { force: true }); } catch (cleanupError) {
                        console.error("Could not remove temporary upload:", cleanupError.message);
                    }
                }
                reject(error);
            }
        });
        request.pipe(parser);
    });
}

function detectFileType(prefix) {
    if (prefix.length >= 8 && prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return { kind: "image", extension: ".png", contentType: "image/png" };
    }
    if (prefix.length >= 3 && prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) {
        return { kind: "image", extension: ".jpg", contentType: "image/jpeg" };
    }
    if (prefix.length >= 12 && prefix.toString("ascii", 0, 4) === "RIFF" &&
        prefix.toString("ascii", 8, 12) === "WEBP") {
        return { kind: "image", extension: ".webp", contentType: "image/webp" };
    }
    if (prefix.toString("ascii", 0, 5) === "%PDF-") {
        return { kind: "document", extension: ".pdf", contentType: "application/pdf" };
    }
    return null;
}

function detectSvgFile(filePath) {
    const content = fs.readFileSync(filePath, "utf8").slice(0, 1024 * 1024);
    if (!/<svg(?:\s|>)/i.test(content)) return null;
    if (/<!DOCTYPE|<!ENTITY|<script|<foreignObject|onload\s*=|onerror\s*=|javascript:/i.test(content)) {
        return { unsafe:true };
    }
    return { kind:"image", extension:".svg", contentType:"image/svg+xml" };
}

function cleanOriginalName(value) {
    const base = path.basename(String(value || "upload").replace(/\\/g, "/"));
    const cleaned = base.replace(/[^\w .()-]/g, "_").replace(/\s+/g, " ").trim().slice(0, 140);
    return cleaned || "upload";
}

function safelyRemoveStoredFile(root, relativePath) {
    if (!relativePath) { return; }
    const base = path.resolve(root);
    const target = path.resolve(base, relativePath);
    if (!target.startsWith(base + path.sep)) {
        throw new Error("Refusing to remove a file outside the CMS media directory.");
    }
    try {
        fs.unlinkSync(target);
    } catch (error) {
        if (error.code !== "ENOENT") { throw error; }
    }
}

function isMediaReferenced(content, media) {
    if (typeof content === "string") {
        return content === media.public_path || content === media.id;
    }
    if (Array.isArray(content)) { return content.some((item) => isMediaReferenced(item, media)); }
    if (content && typeof content === "object") {
        return Object.values(content).some((item) => isMediaReferenced(item, media));
    }
    return false;
}

function createCmsService(options) {
    const database = options.database;
    const publicRoot = path.resolve(options.publicRoot);
    const privateDocumentRoot = path.resolve(options.privateDocumentRoot);
    const sendJson = options.sendJson;
    const readJsonBody = options.readJsonBody;
    const isAllowedOrigin = options.isAllowedOrigin;
    const rateLimit = new Map();
    importLegacyListings(database);

    function requireOrigin(request) {
        const origin = request.headers.origin;
        return Boolean(origin && isAllowedOrigin(origin, request));
    }

    function getAdmin(request) {
        const sessionId = readCookie(request, ADMIN_COOKIE);
        if (!sessionId) { return null; }
        const row = database.prepare(`
            SELECT admins.id, admins.username
            FROM cms_admin_sessions AS sessions
            JOIN cms_admins AS admins ON admins.id = sessions.admin_id
            WHERE sessions.session_hash = ? AND sessions.expires_at > ?
        `).get(hashSessionId(sessionId), Math.floor(Date.now() / 1000));
        return row || null;
    }

    function authorize(request, response) {
        const admin = getAdmin(request);
        if (!admin) {
            sendJson(response, 401, { error: "Sign in to continue." });
            return null;
        }
        return admin;
    }

    function limited(request, prefix, maximum, windowMs) {
        const ip = request.socket.remoteAddress || "unknown";
        const key = prefix + ":" + ip;
        const now = Date.now();
        const entry = rateLimit.get(key);
        if (!entry || now - entry.startedAt >= windowMs) {
            rateLimit.set(key, { startedAt: now, count: 1 });
            return true;
        }
        entry.count += 1;
        return entry.count <= maximum;
    }

    function findProject(slug) {
        if (!isSlug(slug)) { return null; }
        return database.prepare("SELECT * FROM cms_projects WHERE slug = ?").get(slug) || null;
    }

    function adminProject(row) {
        return {
            slug: row.slug,
            status: row.status,
            featured: Boolean(row.featured),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            publishedAt: row.published_at,
            content: JSON.parse(row.content_json)
        };
    }

    function saveProject(request, response, slug, isCreate, status) {
        return readJsonBody(request, MAX_PROJECT_JSON_BYTES).then((body) => {
            if(status === "draft" && !slug && !body.slug && !body.name){
                body.slug = "draft-" + crypto.randomUUID();
            }
            const normalized = normalizeProject(body, slug, publicRoot, database, status);
            if (Object.keys(normalized.errors).length) {
                sendJson(response, 400, { errors: normalized.errors });
                return;
            }
            const now = new Date().toISOString();
            const existing = findProject(normalized.slug);
            if (isCreate && existing) {
                sendJson(response, 409, { error: "A project with this URL already exists." });
                return;
            }
            if (!isCreate && !existing) {
                sendJson(response, 404, { error: "Project not found." });
                return;
            }
            const oldSlug = slug || "";
            const targetStatus = status || (existing ? existing.status : "draft");
            const publishedAt = targetStatus === "published"
                ? (existing && existing.published_at) || now : null;
            if (!isCreate && oldSlug && normalized.slug !== oldSlug) {
                if (findProject(normalized.slug)) {
                    sendJson(response, 409, { error: "A project with this URL already exists." });
                    return;
                }
                database.exec("BEGIN IMMEDIATE");
                try {
                    database.prepare("UPDATE cms_media SET project_slug = ? WHERE project_slug = ?")
                        .run(normalized.slug, oldSlug);
                    const oldDocumentPrefix = path.join("cms", oldSlug);
                    const newDocumentPrefix = path.join("cms", normalized.slug);
                    for (const media of database.prepare(
                        "SELECT id, storage_path FROM cms_media WHERE project_slug = ? AND kind = 'document'"
                    ).all(normalized.slug)) {
                        if (media.storage_path.split(path.sep)[0] === "cms") {
                            const newStoragePath = media.storage_path.replace(
                                oldDocumentPrefix, newDocumentPrefix
                            ).split(path.sep).join(path.sep);
                            database.prepare("UPDATE cms_media SET storage_path = ? WHERE id = ?")
                                .run(newStoragePath, media.id);
                        }
                    }
                    database.prepare("DELETE FROM cms_projects WHERE slug = ?").run(oldSlug);
                    database.prepare(`
                        INSERT INTO cms_projects
                            (slug, status, featured, content_json, created_at, updated_at, published_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    `).run(normalized.slug, targetStatus, normalized.content.featured ? 1 : 0,
                        JSON.stringify(normalized.content), existing.created_at, now, publishedAt);
                    database.prepare("UPDATE cms_enquiries SET project_slug = ?, project_name = ? WHERE project_slug = ?")
                        .run(normalized.slug, normalized.content.name, oldSlug);
                    database.exec("COMMIT");
                } catch (error) {
                    database.exec("ROLLBACK");
                    throw error;
                }
                const oldDirectory = path.join(privateDocumentRoot, "cms", oldSlug);
                const newDirectory = path.join(privateDocumentRoot, "cms", normalized.slug);
                if (fs.existsSync(oldDirectory) && !fs.existsSync(newDirectory)) {
                    fs.mkdirSync(path.dirname(newDirectory), { recursive: true });
                    fs.renameSync(oldDirectory, newDirectory);
                }
                sendJson(response, 200, { project: adminProject(findProject(normalized.slug)) });
                return;
            }
            database.prepare(`
                INSERT INTO cms_projects
                    (slug, status, featured, content_json, created_at, updated_at, published_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(slug) DO UPDATE SET
                    status = excluded.status,
                    featured = excluded.featured,
                    content_json = excluded.content_json,
                    updated_at = excluded.updated_at,
                    published_at = excluded.published_at
            `).run(
                normalized.slug,
                targetStatus,
                normalized.content.featured ? 1 : 0,
                JSON.stringify(normalized.content),
                existing ? existing.created_at : now,
                now,
                publishedAt
            );
            sendJson(response, isCreate ? 201 : 200, {
                project: adminProject(findProject(normalized.slug))
            });
        });
    }

    async function uploadMedia(request, response) {
        let parsed;
        try {
            parsed = await parseUpload(request);
        } catch (error) {
            sendJson(response, error.statusCode || 400, { error: error.message });
            return;
        }
        const slug = parsed.fields.projectSlug;
        const requestedKind = parsed.fields.kind;
        const file = parsed.file;
        let type = detectFileType(file.prefix);
        if (!type && requestedKind === "image") {
            try {
                type = detectSvgFile(file.tempPath);
                if (type && type.unsafe) type = null;
            } catch (error) {
                type = null;
            }
        }
        if (file.truncated || !file.size) {
            fs.rmSync(file.tempPath, { force: true });
            sendJson(response, 413, { error: "The uploaded file is empty or too large." });
            return;
        }
        if (!isSlug(slug) || !["image", "document"].includes(requestedKind)) {
            fs.rmSync(file.tempPath, { force: true });
            sendJson(response, 400, { error: "Choose a valid project and upload type." });
            return;
        }
        const limit = requestedKind === "image" ? MAX_IMAGE_BYTES : MAX_DOCUMENT_BYTES;
        if (!type || type.kind !== requestedKind || file.size > limit) {
            fs.rmSync(file.tempPath, { force: true });
            sendJson(response, 415, {
                error: requestedKind === "image"
                    ? "Use a JPEG, PNG, WebP or safe SVG image up to 15 MB."
                    : "Use a PDF document up to 40 MB."
            });
            return;
        }

        const id = crypto.randomUUID();
        const originalName = cleanOriginalName(file.filename);
        const storageName = id + type.extension;
        let storagePath;
        let publicPath = null;
        let storageRoot;
        if (requestedKind === "image") {
            const relative = path.join("assets", "uploads", "cms", storageName);
            storageRoot = publicRoot;
            storagePath = relative;
            publicPath = relative.split(path.sep).join("/");
            fs.mkdirSync(path.join(publicRoot, "assets", "uploads", "cms"), { recursive: true, mode: 0o755 });
        } else {
            const relative = path.join("cms", slug, storageName);
            storageRoot = privateDocumentRoot;
            storagePath = relative;
            fs.mkdirSync(path.join(privateDocumentRoot, "cms", slug), { recursive: true, mode: 0o700 });
        }

        const target = path.resolve(storageRoot, storagePath);
        if (!target.startsWith(storageRoot + path.sep)) {
            fs.rmSync(file.tempPath, { force: true });
            sendJson(response, 400, { error: "Invalid upload destination." });
            return;
        }
        try {
            fs.copyFileSync(file.tempPath, target, fs.constants.COPYFILE_EXCL);
            fs.chmodSync(target, requestedKind === "image" ? 0o644 : 0o600);
            database.prepare(`
                INSERT INTO cms_media
                    (id, project_slug, kind, storage_path, public_path, original_name, content_type, size_bytes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(id, slug, requestedKind, storagePath, publicPath, originalName, type.contentType, file.size,
                new Date().toISOString());
        } catch (error) {
            try { safelyRemoveStoredFile(storageRoot, storagePath); } catch (cleanupError) {
                console.error("Could not clean failed CMS upload:", cleanupError.message);
            }
            fs.rmSync(file.tempPath, { force: true });
            throw error;
        }
        fs.rmSync(file.tempPath, { force: true });
        sendJson(response, 201, {
            media: {
                id,
                projectSlug: slug,
                kind: requestedKind,
                path: publicPath,
                originalName,
                contentType: type.contentType,
                size: file.size
            }
        });
    }

    function streamMediaDownload(response, media) {
        if (media.kind !== "document") {
            sendJson(response, 404, { error: "Document not found." });
            return;
        }
        const filename = path.resolve(privateDocumentRoot, media.storage_path);
        if (!filename.startsWith(privateDocumentRoot + path.sep)) {
            sendJson(response, 404, { error: "Document not found." });
            return;
        }
        let stat;
        try {
            stat = fs.statSync(filename);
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
        response.writeHead(200, {
            "Cache-Control": "no-store",
            "Content-Disposition": 'attachment; filename="' + cleanOriginalName(media.original_name).replace(/["\\]/g, "_") + '"',
            "Content-Length": stat.size,
            "Content-Type": "application/pdf",
            "X-Content-Type-Options": "nosniff"
        });
        fs.createReadStream(filename).pipe(response);
    }

    function referenced(media) {
        for (const row of database.prepare("SELECT content_json FROM cms_projects").all()) {
            const content = JSON.parse(row.content_json);
            if (isMediaReferenced(content, media)) { return true; }
        }
        return false;
    }

    function deleteMedia(response, media) {
        if (!media) {
            sendJson(response, 404, { error: "Media not found." });
            return;
        }
        if (referenced(media)) {
            sendJson(response, 409, { error: "This file is still used by a project. Remove it from the project and save before deleting." });
            return;
        }
        database.prepare("DELETE FROM cms_media WHERE id = ?").run(media.id);
        safelyRemoveStoredFile(media.kind === "image" ? publicRoot : privateDocumentRoot, media.storage_path);
        sendJson(response, 200, { success: true });
    }

    async function handleApi(request, response, url) {
        const pathname = url.pathname;
        const method = request.method;

        if (pathname === "/api/admin/login" && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This sign-in request is not allowed." });
                return true;
            }
            if (!limited(request, "login", 8, 10 * 60 * 1000)) {
                sendJson(response, 429, { error: "Too many sign-in attempts. Please wait and try again." });
                return true;
            }
            const body = await readJsonBody(request);
            const username = typeof body.username === "string" ? body.username.trim() : "";
            const password = typeof body.password === "string" ? body.password : "";
            const admin = username.length <= 100
                ? database.prepare("SELECT * FROM cms_admins WHERE username = ?").get(username)
                : null;
            let valid = false;
            if (admin && password.length <= 256) {
                const submitted = await derivePassword(password, Buffer.from(admin.password_salt, "hex"));
                const expected = Buffer.from(admin.password_hash, "hex");
                valid = submitted.length === expected.length && crypto.timingSafeEqual(submitted, expected);
            }
            if (!valid) {
                sendJson(response, 401, { error: "Username or password is incorrect." });
                return true;
            }
            const sessionId = crypto.randomBytes(32).toString("base64url");
            const expiresAt = Math.floor(Date.now() / 1000) + ADMIN_SESSION_SECONDS;
            database.prepare("DELETE FROM cms_admin_sessions WHERE expires_at <= ?").run(Math.floor(Date.now() / 1000));
            database.prepare(
                "INSERT INTO cms_admin_sessions (session_hash, admin_id, expires_at) VALUES (?, ?, ?)"
            ).run(hashSessionId(sessionId), admin.id, expiresAt);
            const cookie = ADMIN_COOKIE + "=" + sessionId +
                "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + ADMIN_SESSION_SECONDS +
                (options.secureCookies ? "; Secure" : "");
            sendJson(response, 200, { authenticated: true, username: admin.username }, { "Set-Cookie": cookie });
            return true;
        }

        if (pathname === "/api/admin/logout" && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This sign-out request is not allowed." });
                return true;
            }
            const sessionId = readCookie(request, ADMIN_COOKIE);
            if (sessionId) {
                database.prepare("DELETE FROM cms_admin_sessions WHERE session_hash = ?")
                    .run(hashSessionId(sessionId));
            }
            sendJson(response, 200, { authenticated: false }, {
                "Set-Cookie": ADMIN_COOKIE + "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" +
                    (options.secureCookies ? "; Secure" : "")
            });
            return true;
        }

        if (pathname === "/api/admin/session" && method === "GET") {
            const admin = getAdmin(request);
            sendJson(response, 200, { authenticated: Boolean(admin), username: admin ? admin.username : "" });
            return true;
        }

        if (pathname === "/api/settings" && method === "GET") {
            const rows = database.prepare("SELECT key, value_json FROM cms_settings").all();
            const settings = {};
            for (const row of rows) {
                try { settings[row.key] = JSON.parse(row.value_json); } catch (error) {}
            }
            sendJson(response, 200, { settings });
            return true;
        }

        const publicPageMatch = /^\/api\/pages\/([a-z0-9-]+)$/.exec(pathname);
        if (publicPageMatch && method === "GET") {
            const row = database.prepare(
                "SELECT * FROM cms_pages WHERE slug = ? AND status = 'published'"
            ).get(publicPageMatch[1]);
            if (!row) { sendJson(response, 200, { page: null }); }
            else { sendJson(response, 200, { page: { id: row.id, title: row.title, slug: row.slug, content: JSON.parse(row.content_json) } }); }
            return true;
        }

        if (pathname === "/api/projects" && method === "GET") {
            const rows = database.prepare(`
                SELECT slug, featured, content_json FROM cms_projects
                WHERE status = 'published' AND trashed_at IS NULL
                ORDER BY featured DESC, updated_at DESC
            `).all();
            const projects = rows.map((row) => {
                const content = JSON.parse(row.content_json);
                return {
                    slug: row.slug,
                    name: content.name,
                    developer: content.developer,
                    location: content.location,
                    propertyType: content.propertyType,
                    category: content.category,
                    mode: content.listing && content.listing.mode || "",
                    listingStatus: content.listingStatus,
                    visibility: content.visibility,
                    priority: content.priority,
                    listing: content.listing || {},
                    locationDetails: content.locationDetails,
                    shortDescription: content.shortDescription,
                    featured: Boolean(row.featured),
                    image: content.hero && (content.hero.desktopImage || content.hero.image) || "",
                    gallery: Array.isArray(content.gallery) ? content.gallery : [],
                    detailUrl: row.slug === "pearl-providence"
                        ? "pearl-providence.html"
                        : "property.html?slug=" + encodeURIComponent(row.slug)
                };
            });
            sendJson(response, 200, { projects });
            return true;
        }

        const publicProjectMatch = /^\/api\/projects\/([a-z0-9-]+)$/.exec(pathname);
        if (publicProjectMatch && method === "GET") {
            const row = database.prepare(
                "SELECT * FROM cms_projects WHERE slug = ? AND status = 'published' AND trashed_at IS NULL"
            ).get(publicProjectMatch[1]);
            if (!row) { sendJson(response, 404, { error: "Published project not found." }); }
            else { sendJson(response, 200, { project: publicProject(database, row) }); }
            return true;
        }

        const publicEnquiryMatch = /^\/api\/projects\/([a-z0-9-]+)\/enquiries$/.exec(pathname);
        if (publicEnquiryMatch && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This enquiry request is not allowed." });
                return true;
            }
            if (!limited(request, "enquiry", 10, 10 * 60 * 1000)) {
                sendJson(response, 429, { error: "Too many enquiry attempts. Please wait and try again." });
                return true;
            }
            const projectRow = database.prepare(
                "SELECT slug, content_json FROM cms_projects WHERE slug = ? AND status = 'published' AND trashed_at IS NULL"
            ).get(publicEnquiryMatch[1]);
            if (!projectRow) {
                sendJson(response, 404, { error: "Published project not found." });
                return true;
            }
            const body = await readJsonBody(request);
            if (!body || typeof body !== "object" || Array.isArray(body)) {
                sendJson(response, 400, { error: "The submitted enquiry is invalid." });
                return true;
            }
            const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
            const mobileNumber = cleanPhone(body.phone);
            const email = typeof body.email === "string" ? body.email.trim() : "";
            const message = typeof body.message === "string" ? body.message.trim() : "";
            const errors = {};
            if (fullName.length < 2 || fullName.length > 100) { errors.fullName = "Enter a name between 2 and 100 characters."; }
            if (!PHONE_PATTERN.test(mobileNumber)) { errors.phone = "Enter a valid 10-digit Indian mobile number."; }
            if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) {
                errors.email = "Enter a valid email address.";
            }
            if (message.length < 10 || message.length > 2000) { errors.message = "Enter a message between 10 and 2,000 characters."; }
            if (body.consent !== true) { errors.consent = "Consent is required before submitting this enquiry."; }
            if (Object.keys(errors).length) {
                sendJson(response, 400, { errors });
                return true;
            }
            const content = JSON.parse(projectRow.content_json);
            const id = crypto.randomUUID();
            database.prepare(`
                INSERT INTO cms_enquiries
                    (id, submitted_at, full_name, mobile_number, email_address, project_slug, project_name, enquiry_type, message, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'project', ?, 'new')
            `).run(id, new Date().toISOString(), fullName, mobileNumber, email || null,
                projectRow.slug, content.name, message);
            sendJson(response, 201, { success: true, enquiryId: id });
            return true;
        }

if (pathname === "/api/contact/enquiries" && method === "POST") {
    if (!requireOrigin(request)) {
        sendJson(response, 403, { error: "This enquiry request is not allowed." });
        return true;
    }

    if (!limited(request, "contact-enquiry", 10, 10 * 60 * 1000)) {
        sendJson(response, 429, { error: "Too many enquiry attempts. Please wait and try again." });
        return true;
    }

    const body = await readJsonBody(request);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "The submitted enquiry is invalid." });
        return true;
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const mobileNumber = cleanPhone(body.phone);
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";

    const errors = {};

    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) {
        errors.email = "Enter a valid email address.";
    }

    if (fullName.length < 2 || fullName.length > 100) {
        errors.fullName = "Enter a name between 2 and 100 characters.";
    }

    if (!PHONE_PATTERN.test(mobileNumber)) {
        errors.phone = "Enter a valid 10-digit Indian mobile number.";
    }

    if (message.length > 2000) {
        errors.message = "Keep your message under 2,000 characters.";
    }

    if (Object.keys(errors).length) {
        sendJson(response, 400, { errors });
        return true;
    }

    const id = crypto.randomUUID();

    database.prepare(`
        INSERT INTO cms_enquiries
            (id, submitted_at, full_name, mobile_number, email_address,
             project_slug, project_name, enquiry_type, message, status)
        VALUES (?, ?, ?, ?, ?, '', '', 'general', ?, 'new')
    `).run(
        id,
        new Date().toISOString(),
        fullName,
        mobileNumber,
        email || null,
        message
    );

    sendJson(response, 201, { success: true, enquiryId: id });
    return true;
}

        if (!pathname.startsWith("/api/admin/")) { return false; }
        if (!authorize(request, response)) { return true; }

        if (pathname === "/api/admin/settings" && method === "GET") {
            const rows = database.prepare("SELECT key, value_json, updated_at FROM cms_settings").all();
            const settings = {};
            for (const row of rows) {
                try { settings[row.key] = JSON.parse(row.value_json); } catch (error) {}
            }
            sendJson(response, 200, { settings });
            return true;
        }
        if (pathname === "/api/admin/settings" && method === "PUT") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This settings request is not allowed." }); return true; }
            const body = await readJsonBody(request);
            if (!body || typeof body !== "object" || Array.isArray(body)) {
                sendJson(response, 400, { error: "Invalid settings." }); return true;
            }
            const now = new Date().toISOString();
            database.exec("BEGIN IMMEDIATE");
            try {
                for (const [key, value] of Object.entries(body)) {
                    if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(key)) continue;
                    database.prepare(`
                        INSERT INTO cms_settings (key, value_json, updated_at)
                        VALUES (?, ?, ?)
                        ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
                    `).run(key, JSON.stringify(value), now);
                }
                database.exec("COMMIT");
            } catch (error) { database.exec("ROLLBACK"); throw error; }
            sendJson(response, 200, { success: true });
            return true;
        }

        if (pathname === "/api/admin/pages" && method === "GET") {
            const rows = database.prepare("SELECT * FROM cms_pages ORDER BY updated_at DESC").all();
            sendJson(response, 200, { pages: rows.map(row => ({ id:row.id, title:row.title, slug:row.slug, status:row.status, content:JSON.parse(row.content_json), updatedAt:row.updated_at })) });
            return true;
        }
        const pageMatch = /^\/api\/admin\/pages\/([a-z0-9-]+)$/.exec(pathname);
        if (pageMatch && ["GET", "PUT", "DELETE"].includes(method)) {
            if (!requireOrigin(request) && method !== "GET") { sendJson(response, 403, { error: "This page request is not allowed." }); return true; }
            const row = database.prepare("SELECT * FROM cms_pages WHERE slug = ?").get(pageMatch[1]);
            if (method === "GET") {
                if (!row) { sendJson(response, 404, { error: "Page not found." }); }
                else { sendJson(response, 200, { page:{ id:row.id, title:row.title, slug:row.slug, status:row.status, content:JSON.parse(row.content_json) } }); }
                return true;
            }
            if (method === "DELETE") {
                if (!row) { sendJson(response, 404, { error: "Page not found." }); return true; }
                database.prepare("DELETE FROM cms_pages WHERE slug = ?").run(pageMatch[1]);
                sendJson(response, 200, { success:true });
                return true;
            }
        }
        if (pathname === "/api/admin/pages" && method === "POST") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This page request is not allowed." }); return true; }
            const body = await readJsonBody(request);
            const slug = slugify(body.slug || body.title);
            if (!slug || !body.title) { sendJson(response, 400, { error: "A page title and valid slug are required." }); return true; }
            if (database.prepare("SELECT id FROM cms_pages WHERE slug = ?").get(slug)) { sendJson(response, 409, { error: "A page with this URL already exists." }); return true; }
            const now = new Date().toISOString();
            database.prepare("INSERT INTO cms_pages (id,title,slug,status,content_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
                .run(crypto.randomUUID(), String(body.title).trim().slice(0,180), slug, body.status === "published" ? "published" : "draft", JSON.stringify(body.content || {}), now, now);
            sendJson(response, 201, { page: database.prepare("SELECT * FROM cms_pages WHERE slug = ?").get(slug) });
            return true;
        }
        if (pageMatch && method === "PUT") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This page request is not allowed." }); return true; }
            const row = database.prepare("SELECT * FROM cms_pages WHERE slug = ?").get(pageMatch[1]);
            const body = await readJsonBody(request);
            if (!row) { sendJson(response, 404, { error: "Page not found." }); return true; }
            const now = new Date().toISOString();
            const newSlug = slugify(body.slug || row.slug);
            if (!newSlug) { sendJson(response, 400, { error: "Enter a valid page URL." }); return true; }
            const conflict = database.prepare("SELECT id FROM cms_pages WHERE slug = ? AND id <> ?").get(newSlug,row.id);
            if (conflict) { sendJson(response, 409, { error: "A page with this URL already exists." }); return true; }
            database.prepare("UPDATE cms_pages SET title=?,slug=?,status=?,content_json=?,updated_at=? WHERE id=?")
                .run(String(body.title || row.title).trim().slice(0,180), newSlug, body.status === "published" ? "published" : "draft", JSON.stringify(body.content || {}), now, row.id);
            sendJson(response, 200, { page:{ id:row.id,title:body.title||row.title,slug:newSlug,status:body.status||row.status,content:body.content||{} } });
            return true;
        }

        if (pathname === "/api/admin/account/username" && method === "PUT") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This account request is not allowed." }); return true; }
            const admin = getAdmin(request);
            const body = await readJsonBody(request);
            const username = typeof body.username === "string" ? body.username.trim() : "";
            if (!/^[A-Za-z0-9._-]{3,100}$/.test(username)) { sendJson(response, 400, { error: "Use a username with 3-100 letters, numbers, dots, underscores or hyphens." }); return true; }
            const existing = database.prepare("SELECT id FROM cms_admins WHERE username=? AND id<>?").get(username,admin.id);
            if(existing){sendJson(response,409,{error:"That username is already in use."});return true;}
            database.prepare("UPDATE cms_admins SET username=?,updated_at=? WHERE id=?").run(username,new Date().toISOString(),admin.id);
            sendJson(response,200,{success:true,username});
            return true;
        }

        if (pathname === "/api/admin/account/password" && method === "PUT") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This account request is not allowed." }); return true; }
            const admin = getAdmin(request);
            const body = await readJsonBody(request);
            const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
            const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
            if (newPassword.length < 12 || newPassword.length > 256) { sendJson(response, 400, { error: "Use a password between 12 and 256 characters." }); return true; }
            const row = database.prepare("SELECT * FROM cms_admins WHERE id = ?").get(admin.id);
            const current = await derivePassword(currentPassword, Buffer.from(row.password_salt, "hex"));
            const expected = Buffer.from(row.password_hash, "hex");
            if (current.length !== expected.length || !crypto.timingSafeEqual(current, expected)) { sendJson(response, 401, { error: "The current password is incorrect." }); return true; }
            const salt = crypto.randomBytes(16);
            const hash = await derivePassword(newPassword, salt);
            database.prepare("UPDATE cms_admins SET password_salt=?,password_hash=?,updated_at=? WHERE id=?")
                .run(salt.toString("hex"), hash.toString("hex"), new Date().toISOString(), admin.id);
            sendJson(response, 200, { success:true });
            return true;
        }

        if (pathname === "/api/admin/backup" && method === "GET") {
            const backup = {
                createdAt:new Date().toISOString(),
                projects:database.prepare("SELECT * FROM cms_projects").all(),
                settings:database.prepare("SELECT * FROM cms_settings").all(),
                pages:database.prepare("SELECT * FROM cms_pages").all(),
                media:database.prepare("SELECT id,project_slug,kind,original_name,content_type,size_bytes,created_at FROM cms_media").all()
            };
            sendJson(response, 200, backup);
            return true;
        }

        if (pathname === "/api/admin/dashboard" && method === "GET") {
            const rows = database.prepare("SELECT * FROM cms_projects WHERE trashed_at IS NULL ORDER BY updated_at DESC").all();
            const recent = rows.slice(0, 5).map(adminProject);
            const totalEnquiries = database.prepare("SELECT COUNT(*) AS count FROM cms_enquiries").get().count +
                database.prepare("SELECT COUNT(*) AS count FROM floorplan_leads").get().count;
            const newEnquiries = database.prepare("SELECT COUNT(*) AS count FROM cms_enquiries WHERE status = 'new'").get().count +
                database.prepare("SELECT COUNT(*) AS count FROM floorplan_leads WHERE status = 'new'").get().count;
            const activity = database.prepare("SELECT * FROM cms_activity ORDER BY created_at DESC LIMIT 10").all();
            const trashedProjects = database.prepare("SELECT COUNT(*) AS count FROM cms_projects WHERE trashed_at IS NOT NULL").get().count;
            sendJson(response, 200, {
                statistics: {
                    totalProjects: rows.length,
                    publishedProjects: rows.filter((row) => row.status === "published").length,
                    draftProjects: rows.filter((row) => row.status === "draft").length,
                    trashedProjects,
                    unpublishedProjects: rows.filter((row) => row.status === "draft").length,
                    featuredProjects: rows.filter((row) => row.featured === 1).length,
                    totalEnquiries,
                    newEnquiries
                },
                recentProjects: recent,
                recentlyAdded: rows.slice(0, 5).map(adminProject),
                activity
            });
            return true;
        }

        if (pathname === "/api/admin/projects" && method === "GET") {
            const search = (url.searchParams.get("search") || "").trim().toLowerCase();
            const status = url.searchParams.get("status") || "";
            const featured = url.searchParams.get("featured") || "";
            const category = (url.searchParams.get("category") || "").trim().toLowerCase();
            const location = (url.searchParams.get("location") || "").trim().toLowerCase();
            const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
            const pageSize = Math.min(50, Math.max(10, Number(url.searchParams.get("pageSize")) || 20));
            let rows = database.prepare("SELECT * FROM cms_projects WHERE trashed_at IS NULL ORDER BY updated_at DESC").all();
            rows = rows.filter((row) => {
                const content = JSON.parse(row.content_json);
                const haystack = [content.name, content.developer, content.location, content.category, content.propertyType]
                    .join(" ").toLowerCase();
                return (!search || haystack.includes(search)) &&
                    (!status || row.status === status) &&
                    (!category || String(content.category || "").toLowerCase().includes(category)) &&
                    (!location || [content.location, content.locationDetails?.locality, content.locationDetails?.city]
                        .join(" ").toLowerCase().includes(location)) &&
                    (!featured || (featured === "yes" ? row.featured === 1 : row.featured === 0));
            });
            const total = rows.length;
            const projects = rows.slice((page - 1) * pageSize, page * pageSize).map(adminProject);
            sendJson(response, 200, { projects, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
            return true;
        }
        if (pathname === "/api/admin/projects" && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This project request is not allowed." });
                return true;
            }
            await saveProject(request, response, "", true, "draft");
            return true;
        }

        if (pathname === "/api/admin/trash" && method === "GET") {
            const rows = database.prepare("SELECT * FROM cms_projects WHERE trashed_at IS NOT NULL ORDER BY trashed_at DESC").all();
            sendJson(response, 200, { projects: rows.map(adminProject) });
            return true;
        }
        const trashMatch = /^\/api\/admin\/projects\/([a-z0-9-]+)\/(trash|restore|permanent)$/.exec(pathname);
        if (trashMatch && method === "POST") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This project request is not allowed." }); return true; }
            const slug=trashMatch[1], action=trashMatch[2];
            const row=findProject(slug);
            if(!row){sendJson(response,404,{error:"Project not found."});return true;}
            if(action==="trash"){
                database.prepare("UPDATE cms_projects SET trashed_at=?,updated_at=? WHERE slug=?")
                    .run(new Date().toISOString(),new Date().toISOString(),slug);
                sendJson(response,200,{project:adminProject(findProject(slug))});return true;
            }
            if(action==="restore"){
                database.prepare("UPDATE cms_projects SET trashed_at=NULL,updated_at=? WHERE slug=?")
                    .run(new Date().toISOString(),slug);
                sendJson(response,200,{project:adminProject(findProject(slug))});return true;
            }
            if(action==="permanent"){
                const backupId=crypto.randomUUID();
                const backupRoot=path.join(privateDocumentRoot,"backups",backupId);
                fs.mkdirSync(backupRoot,{recursive:true,mode:0o700});
                const media=database.prepare("SELECT * FROM cms_media WHERE project_slug=?").all(slug);
                const backup={project:adminProject(row),media:media.map((item)=>({id:item.id,kind:item.kind,originalName:item.original_name,contentType:item.content_type,storagePath:item.storage_path}))};
                let copied=true;
                for(const item of media){
                    const source=item.kind==="image"
                        ? path.resolve(publicRoot,item.storage_path)
                        : path.resolve(privateDocumentRoot,item.storage_path);
                    if(fs.existsSync(source)){
                        const destination=path.join(backupRoot,path.basename(item.storage_path));
                        try{fs.copyFileSync(source,destination);fs.chmodSync(destination,0o600);}catch(error){copied=false;}
                    }
                }
                if(!copied){
                    fs.rmSync(backupRoot,{recursive:true,force:true});
                    sendJson(response,500,{error:"Backup failed. The project was not permanently deleted."});return true;
                }
                fs.writeFileSync(path.join(backupRoot,"project.json"),JSON.stringify(backup,null,2),{mode:0o600});
                database.prepare("INSERT INTO cms_backups (id,project_slug,backup_json,created_at) VALUES (?,?,?,?)")
                    .run(backupId,slug,JSON.stringify(backup),new Date().toISOString());
                database.exec("BEGIN IMMEDIATE");
                try{
                    database.prepare("DELETE FROM cms_enquiries WHERE project_slug=?").run(slug);
                    database.prepare("DELETE FROM cms_media WHERE project_slug=?").run(slug);
                    database.prepare("DELETE FROM cms_projects WHERE slug=?").run(slug);
                    database.exec("COMMIT");
                }catch(error){database.exec("ROLLBACK");throw error;}
                for(const item of media){safelyRemoveStoredFile(item.kind==="image"?publicRoot:privateDocumentRoot,item.storage_path);}
                sendJson(response,200,{success:true,backupId});
                return true;
            }
        }
        const duplicateMatch = /^\/api\/admin\/projects\/([a-z0-9-]+)\/duplicate$/.exec(pathname);
        if (duplicateMatch && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This project request is not allowed." });
                return true;
            }

            const source = findProject(duplicateMatch[1]);
            if (!source) { sendJson(response, 404, { error: "Project not found." }); return true; }
            const content = JSON.parse(source.content_json);
            const baseSlug = slugify(content.name + " copy");
            let slug = baseSlug;
            let counter = 2;
            while (findProject(slug)) { slug = baseSlug + "-" + counter++; }
            content.name = content.name + " (Copy)";
            content.slug = slug;
            const now = new Date().toISOString();
            database.prepare(`
                INSERT INTO cms_projects
                    (slug, status, featured, content_json, created_at, updated_at, published_at)
                VALUES (?, 'draft', 0, ?, ?, ?, NULL)
            `).run(slug, JSON.stringify(content), now, now);
            sendJson(response, 201, { project: adminProject(findProject(slug)) });
            return true;
        }

        const projectMatch = /^\/api\/admin\/projects\/([a-z0-9-]+)(?:\/(publish|draft))?$/.exec(pathname);
        if (projectMatch) {
            const slug = projectMatch[1];
            const action = projectMatch[2];
            if (!requireOrigin(request) && method !== "GET") {
                sendJson(response, 403, { error: "This project request is not allowed." });
                return true;
            }
            if (!action && method === "GET") {
                const row = findProject(slug);
                if (!row) { sendJson(response, 404, { error: "Project not found." }); }
                else { sendJson(response, 200, { project: adminProject(row) }); }
                return true;
            }
            if (!action && method === "PUT") {
                const row = findProject(slug);
                if (!row) { sendJson(response, 404, { error: "Project not found." }); return true; }
                await saveProject(request, response, slug, false, row.status);
                return true;
            }
            if (action && method === "POST") {
                const row = findProject(slug);
                if (!row) { sendJson(response, 404, { error: "Project not found." }); return true; }
                const status = action === "publish" ? "published" : "draft";
                if(status==="published"){
                    const content=JSON.parse(row.content_json);
                    if(!content.name||!content.slug){
                        sendJson(response,400,{error:"Project name and URL slug are required before publishing."});return true;
                    }
                }
                const publishedAt = status === "published" ? row.published_at || new Date().toISOString() : null;
                database.prepare(
                    "UPDATE cms_projects SET status = ?, published_at = ?, updated_at = ? WHERE slug = ?"
                ).run(status, publishedAt, new Date().toISOString(), slug);
                sendJson(response, 200, { project: adminProject(findProject(slug)) });
                return true;
            }
            if (!action && method === "DELETE") {
                const row = findProject(slug);
                if (!row) { sendJson(response, 404, { error: "Project not found." }); return true; }
                database.prepare("UPDATE cms_projects SET trashed_at=?,updated_at=? WHERE slug=?")
                    .run(new Date().toISOString(),new Date().toISOString(),slug);
                sendJson(response, 200, { success: true, trashed: true });
                return true;
            }
        }

        if (pathname === "/api/admin/media" && method === "GET") {
            const rows = database.prepare("SELECT * FROM cms_media ORDER BY created_at DESC").all();
            sendJson(response, 200, {
                media: rows.map((media) => ({
                    id: media.id,
                    projectSlug: media.project_slug,
                    kind: media.kind,
                    originalName: media.original_name,
                    contentType: media.content_type,
                    size: media.size_bytes,
                    createdAt: media.created_at,
                    path: mediaPublicPath(media, publicRoot),
                    url: mediaPublicPath(media, publicRoot)
                        ? "/" + mediaPublicPath(media, publicRoot)
                        : "",
                    downloadUrl: media.kind === "document" ? "/api/admin/media/" + media.id + "/download" : ""
                }))
            });
            return true;
        }
        if (pathname === "/api/admin/media/upload" && method === "POST") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This upload request is not allowed." });
                return true;
            }
            await uploadMedia(request, response);
            return true;
        }
        const mediaMatch = /^\/api\/admin\/media\/([0-9a-f-]{36})(?:\/(download))?$/.exec(pathname);
        if (mediaMatch) {
            const media = database.prepare("SELECT * FROM cms_media WHERE id = ?").get(mediaMatch[1]);
            if (mediaMatch[2] && method === "GET") {
                if (!media) { sendJson(response, 404, { error: "Media not found." }); }
                else { streamMediaDownload(response, media); }
                return true;
            }
            if (!mediaMatch[2] && method === "DELETE") {
                if (!requireOrigin(request)) {
                    sendJson(response, 403, { error: "This media request is not allowed." });
                } else {
                    deleteMedia(response, media);
                }
                return true;
            }
        }

        if (pathname === "/api/admin/enquiries" && method === "GET") {
            const floorplanLeads = database.prepare(`
                SELECT id, submitted_at, full_name, mobile_number, email_address,
                       property_id AS project_slug, property_name AS project_name,
                       'Floor-plan document access request' AS message,
                       status, 'floorplan' AS source, 'floorplan' AS enquiry_type
                FROM floorplan_leads
            `).all();
            const projectEnquiries = database.prepare(`
                SELECT id, submitted_at, full_name, mobile_number, email_address,
                       project_slug, project_name, message, status,
                       CASE WHEN enquiry_type = 'general' THEN 'general' ELSE 'project' END AS source,
                       enquiry_type
                FROM cms_enquiries
            `).all();
            const enquiries = floorplanLeads.concat(projectEnquiries)
                .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
            const withNotes = enquiries.map((enquiry) => Object.assign({}, enquiry, {
                notes: database.prepare(
                    "SELECT id, note, created_at FROM cms_enquiry_notes WHERE enquiry_id = ? AND source = ? ORDER BY created_at DESC"
                ).all(enquiry.id, enquiry.source === "general" ? "project" : enquiry.source)
            }));
            sendJson(response, 200, { enquiries: withNotes });
            return true;
        }
        const enquiryMatch = /^\/api\/admin\/enquiries\/([0-9a-f-]{36})$/.exec(pathname);
        if (enquiryMatch && method === "DELETE") {
            if (!requireOrigin(request)) { sendJson(response, 403, { error: "This enquiry request is not allowed." }); return true; }
            const source = url.searchParams.get("source") || "";
            if (!["floorplan", "project", "general"].includes(source)) { sendJson(response, 400, { error: "Choose a valid enquiry source." }); return true; }
            const table = source === "floorplan" ? "floorplan_leads" : "cms_enquiries";
            const result = database.prepare("DELETE FROM " + table + " WHERE id = ?").run(enquiryMatch[1]);
            if (!result.changes) { sendJson(response, 404, { error: "Enquiry not found." }); }
            else { sendJson(response, 200, { success:true }); }
            return true;
        }
        if (enquiryMatch && method === "PATCH") {
            if (!requireOrigin(request)) {
                sendJson(response, 403, { error: "This enquiry request is not allowed." });
                return true;
            }
            const body = await readJsonBody(request);
            if (!["new", "contacted", "follow_up", "interested", "closed"].includes(body.status) ||
                !["floorplan", "project", "general"].includes(body.source)) {
                sendJson(response, 400, { error: "Choose a valid enquiry status." });
                return true;
            }
            const table = body.source === "floorplan" ? "floorplan_leads" : "cms_enquiries";
            let result;
            try {
                const storedStatus = ["follow_up", "interested"].includes(body.status) ? "contacted" : body.status;
                result = database.prepare("UPDATE " + table + " SET status = ? WHERE id = ?")
                    .run(storedStatus, enquiryMatch[1]);
            } catch (error) {
                sendJson(response, 400, { error: "The selected status is not supported by this database." });
                return true;
            }
            if (!result.changes) { sendJson(response, 404, { error: "Enquiry not found." }); }
            else {
                if (typeof body.note === "string" && body.note.trim()) {
                    database.prepare(`
                        INSERT INTO cms_enquiry_notes (id, enquiry_id, source, note, created_at)
                        VALUES (?, ?, ?, ?, ?)
                    `).run(crypto.randomUUID(), enquiryMatch[1], body.source === "general" ? "project" : body.source,
                        body.note.trim().slice(0, 2000), new Date().toISOString());
                }
                sendJson(response, 200, { success: true });
            }
            return true;
        }

        sendJson(response, 404, { error: "Admin API route not found." });
        return true;
    }

    return { handleApi, getAdmin };
}

module.exports = {
    createCmsService,
    derivePassword,
    getCmsFloorplanProperty,
    initializeCmsDatabase,
    isSlug,
    slugify
};