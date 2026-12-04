(function () {
    "use strict";

    var apiBase = (document.querySelector('meta[name="kanishq-floorplan-api"]') || {}).content || "";
    if (!apiBase && (window.location.port === "5500" ||
        (["localhost", "127.0.0.1"].includes(window.location.hostname) &&
            window.location.port !== "5501"))) {
        apiBase = window.location.protocol + "//" + window.location.hostname + ":5501";
    }
    apiBase = apiBase.replace(/\/+$/, "");
    var activeGate = null;
    var dialog;
    var form;
    var successView;
    var submitButton;
    var dialogMessage;
    var fieldNames = {
        fullName: "Full Name",
        mobileNumber: "Mobile Number",
        preferredConfiguration: "Preferred Configuration",
        consent: "Consent"
    };

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function requestId() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        var values = new Uint8Array(24);
        window.crypto.getRandomValues(values);
        return Array.from(values, function (value) {
            return value.toString(16).padStart(2, "0");
        }).join("");
    }

    function documentUrl(propertyId, documentId) {
        return apiBase + "/api/floorplan/documents/" +
            encodeURIComponent(propertyId) + "/" + encodeURIComponent(documentId);
    }

    function apiUrl(path) {
        return apiBase + path;
    }

    async function readJsonResponse(response) {
        var contentType = response.headers.get("content-type") || "";
        if (!contentType.toLowerCase().includes("application/json")) {
            throw new Error("The floor-plan API returned an unexpected response (HTTP " +
                response.status + "). Check that the backend is running on port 5501, then reload.");
        }
        try {
            return await response.json();
        } catch (error) {
            if (error instanceof SyntaxError) {
                throw new Error("The floor-plan API returned unreadable data. Restart it with `npm start`, then retry.");
            }
            throw error;
        }
    }

    function getDialog() {
        if (dialog) { return dialog; }

        dialog = document.createElement("dialog");
        dialog.className = "floorplan-unlock-dialog";
        dialog.setAttribute("aria-labelledby", "floorplan-dialog-title");
        dialog.innerHTML =
            '<div class="floorplan-unlock-dialog-inner">' +
                '<div class="floorplan-unlock-dialog-header">' +
                    '<div><span class="floorplan-gate-kicker">Private property documents</span>' +
                        '<h2 id="floorplan-dialog-title">Unlock Floor Plans</h2></div>' +
                    '<button class="floorplan-dialog-close" type="button" aria-label="Close form">×</button>' +
                "</div>" +
                '<p data-floorplan-dialog-intro>Submit your details to access the floor plans and property documents.</p>' +
                '<form class="floorplan-unlock-form" novalidate>' +
                    '<div class="form-field"><label for="fp-lead-name">Full Name</label>' +
                        '<input class="input" type="text" id="fp-lead-name" name="fullName" autocomplete="name" maxlength="100" required aria-describedby="fp-lead-name-error">' +
                        '<span class="field-error" id="fp-lead-name-error" role="alert"></span></div>' +
                    '<div class="form-field"><label for="fp-lead-mobile">Mobile Number</label>' +
                        '<input class="input" type="tel" id="fp-lead-mobile" name="mobileNumber" autocomplete="tel" inputmode="tel" maxlength="20" required aria-describedby="fp-lead-mobile-error">' +
                        '<span class="field-error" id="fp-lead-mobile-error" role="alert"></span></div>' +
                    '<div class="form-field"><label for="fp-lead-configuration">Preferred Configuration <span>(optional)</span></label>' +
                        '<select class="input" id="fp-lead-configuration" name="preferredConfiguration">' +
                            '<option value="">Select configuration</option><option>2 BHK</option>' +
                            '<option>3 BHK</option><option>4 BHK</option>' +
                        "</select></div>" +
                    '<div class="form-field floorplan-honeypot" aria-hidden="true">' +
                        '<label for="fp-lead-website">Leave this field empty</label>' +
                        '<input type="text" id="fp-lead-website" name="website" tabindex="-1" autocomplete="off"></div>' +
                    '<div class="floorplan-consent-row">' +
                        '<input type="checkbox" id="fp-lead-consent" name="consent" required aria-describedby="fp-lead-consent-error">' +
                        '<label for="fp-lead-consent">I agree that KanishQ Realty may contact me regarding this property and my floor-plan request.</label>' +
                    "</div>" +
                    '<span class="field-error" id="fp-lead-consent-error" role="alert"></span>' +
                    '<p class="floorplan-privacy-note">Your details are stored privately for this enquiry and are not displayed publicly.</p>' +
                    '<button class="btn btn-primary floorplan-unlock-submit" type="submit">Submit &amp; Unlock</button>' +
                    '<p class="floorplan-dialog-message" role="alert" aria-live="polite"></p>' +
                "</form>" +
                '<div class="floorplan-dialog-success" hidden>' +
                    "<h3>Your floor plans are now unlocked!</h3>" +
                    "<p>The property documents are available on this page for your current browsing session.</p>" +
                    '<button class="btn btn-primary" type="button" data-floorplan-success-close>View Floor Plans</button>' +
                "</div>" +
            "</div>";

        document.body.appendChild(dialog);
        form = dialog.querySelector(".floorplan-unlock-form");
        successView = dialog.querySelector(".floorplan-dialog-success");
        submitButton = dialog.querySelector(".floorplan-unlock-submit");
        dialogMessage = dialog.querySelector(".floorplan-dialog-message");

        dialog.querySelector(".floorplan-dialog-close").addEventListener("click", function () {
            dialog.close();
        });
        dialog.querySelector("[data-floorplan-success-close]").addEventListener("click", function () {
            dialog.close();
            if (activeGate) {
                activeGate.container.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        });
        form.addEventListener("submit", submitLead);
        form.addEventListener("input", function () {
            form.dataset.requestId = requestId();
        });
        return dialog;
    }

    function clearFieldErrors() {
        Object.keys(fieldNames).forEach(function (name) {
            var field = form.elements.namedItem(name);
            if (!field) { return; }
            field.removeAttribute("aria-invalid");
            var error = document.getElementById("fp-lead-" +
                (name === "mobileNumber" ? "mobile" : name === "preferredConfiguration" ? "configuration" : name === "consent" ? "consent" : name === "fullName" ? "name" : name) +
                "-error");
            if (error) { error.textContent = ""; }
        });
    }

    function showFieldErrors(errors) {
        clearFieldErrors();
        Object.keys(errors).forEach(function (name) {
            var field = form.elements.namedItem(name);
            if (field) { field.setAttribute("aria-invalid", "true"); }
            var suffix = name === "mobileNumber" ? "mobile"
                : name === "preferredConfiguration" ? "configuration"
                    : name === "consent" ? "consent"
                        : name === "fullName" ? "name" : name;
            var error = document.getElementById("fp-lead-" + suffix + "-error");
            if (error) { error.textContent = errors[name]; }
        });
    }

    function clientValidation(data) {
        var errors = {};
        var name = data.fullName.trim();
        var digits = data.mobileNumber.replace(/\D/g, "");
        if (digits.length === 12 && digits.startsWith("91")) {
            digits = digits.slice(2);
        } else if (digits.length === 11 && digits.startsWith("0")) {
            digits = digits.slice(1);
        }
        if (name.length < 2 || name.length > 100) {
            errors.fullName = "Enter your name (2–100 characters).";
        }
        if (!/^[6-9]\d{9}$/.test(digits)) {
            errors.mobileNumber = "Enter a valid 10-digit Indian mobile number.";
        }
        if (!data.consent) {
            errors.consent = "Please agree before requesting access.";
        }
        return errors;
    }

    function connectionErrorMessage(error) {
        if (error instanceof TypeError) {
            return "The secure floor-plan service cannot be reached. In the project folder, run `npm start` and keep the backend running on port 5501. If it is already running, check that this page's origin is allowed by FLOORPLAN_ALLOWED_ORIGINS.";
        }
        return error.message || "Unable to submit your request. Please try again.";
    }

    async function submitLead(event) {
        event.preventDefault();
        if (!activeGate || form.dataset.submitting === "true") { return; }

        dialogMessage.textContent = "";
        clearFieldErrors();
        var data = {
            fullName: form.elements.fullName.value.trim(),
            mobileNumber: form.elements.mobileNumber.value.trim(),
            preferredConfiguration: form.elements.preferredConfiguration.value,
            consent: form.elements.consent.checked,
            website: form.elements.website.value,
            propertyId: activeGate.property.id,
            pageUrl: window.location.href,
            requestId: form.dataset.requestId || requestId()
        };
        var errors = clientValidation(data);
        if (Object.keys(errors).length) {
            showFieldErrors(errors);
            var firstInvalid = form.querySelector('[aria-invalid="true"]');
            if (firstInvalid) { firstInvalid.focus(); }
            return;
        }

        form.dataset.submitting = "true";
        submitButton.disabled = true;
        submitButton.textContent = "Saving your request…";
        try {
            var response = await fetch(apiUrl("/api/floorplan/leads"), {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data)
            });
            var result = await readJsonResponse(response);
            if (!response.ok) {
                if (result.errors) {
                    showFieldErrors(result.errors);
                    dialogMessage.textContent = result.error || "Please correct the highlighted fields.";
                } else {
                    throw new Error(result.error || "Your request could not be saved.");
                }
                return;
            }
            if (!result.success || !result.leadId) {
                throw new Error("The server did not confirm the floor-plan request.");
            }

            activeGate.unlocked = true;
            renderUnlocked(activeGate);
            form.hidden = true;
            dialog.querySelector("[data-floorplan-dialog-intro]").hidden = true;
            successView.hidden = false;
        } catch (error) {
            dialogMessage.textContent = connectionErrorMessage(error);
        } finally {
            form.dataset.submitting = "false";
            submitButton.disabled = false;
            submitButton.textContent = "Submit & Unlock";
        }
    }

    function renderUnlocked(gate) {
        gate.container.classList.add("is-unlocked");
        gate.container.querySelector(".floorplan-gate-locked-overlay").hidden = true;
        gate.container.querySelector(".floorplan-gate-placeholder").hidden = true;

        var frame = gate.container.querySelector(".floorplan-gate-frame");
        var previewDocument = gate.documents.find(function (document) {
            return document.preview !== false;
        }) || gate.documents[0];
        frame.title = previewDocument.title;
        frame.src = documentUrl(gate.property.id, previewDocument.id);
        frame.hidden = false;

        var list = gate.container.querySelector(".floorplan-gate-document-list");
        list.innerHTML = gate.documents.map(function (document) {
            var href = documentUrl(gate.property.id, document.id);
            return '<li><span class="floorplan-gate-document-name">' + escapeHtml(document.title) +
                '</span><span class="floorplan-gate-document-actions">' +
                '<a class="btn btn-glass" href="' + href + '" target="_blank" rel="noopener">View</a>' +
                '<a class="btn btn-primary" href="' + href + '?download=1">Download</a></span></li>';
        }).join("");
        gate.container.querySelectorAll("[data-floorplan-locked-only]").forEach(function (element) {
            element.hidden = true;
        });
        gate.container.querySelectorAll("[data-floorplan-unlocked-only]").forEach(function (element) {
            element.hidden = false;
        });
        var status = gate.container.querySelector(".floorplan-gate-success");
        status.hidden = false;
        status.textContent = "Your floor plans are now unlocked!";
    }

    function renderUnavailable(container) {
        container.innerHTML =
            '<div class="floorplan-gate-unavailable"><span aria-hidden="true">ⓘ</span>' +
                "<div><strong>No verified floor-plan documents supplied</strong>" +
                "This illustrative listing does not have property-specific floor plans or documents available yet.</div></div>";
    }

    function initialize(container, property) {
        if (!container || !property) { return; }
        var documents = Array.isArray(property.protectedDocuments)
            ? property.protectedDocuments.filter(function (document) {
                return document && /^[a-z0-9-]{1,80}$/.test(document.id || "") &&
                    typeof document.title === "string" && document.title.trim();
            })
            : [];
        if (!documents.length) {
            renderUnavailable(container);
            return;
        }

        var propertyName = property.projectName || property.title || "this property";
        var description = "Submit your details to access the detailed floor plans, apartment layouts and property documents for " +
            propertyName + ".";
        container.innerHTML =
            '<div class="floorplan-gate-layout">' +
                '<div class="floorplan-gate-viewer">' +
                    '<div class="floorplan-gate-placeholder" aria-hidden="true">' +
                        '<div class="floorplan-gate-placeholder-art"><span>FLOOR PLAN</span></div></div>' +
                    '<iframe class="floorplan-gate-frame" title="Locked property document preview" loading="lazy" hidden></iframe>' +
                    '<div class="floorplan-gate-locked-overlay">' +
                        '<span class="floorplan-gate-lock-icon" aria-hidden="true">' +
                            '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/>' +
                            '<path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></span>' +
                        "<h3>Unlock Floor Plans</h3><p>" + escapeHtml(description) + "</p>" +
                        '<button class="btn btn-primary floorplan-gate-unlock-button" type="button" data-floorplan-unlock-trigger>Unlock Floor Plans</button>' +
                    "</div>" +
                "</div>" +
                '<aside class="floorplan-gate-sidebar glass">' +
                    '<span class="floorplan-gate-kicker">Property documents</span>' +
                    "<h3>Access the full details</h3>" +
                    "<p>Submit a short enquiry to view and download this property's protected documents.</p>" +
                    '<ul class="floorplan-gate-document-list">' +
                        documents.map(function (document) {
                            return '<li><span class="floorplan-gate-document-name">' + escapeHtml(document.title) +
                                '</span><span class="floorplan-gate-document-state" data-floorplan-locked-only>Locked</span></li>';
                        }).join("") +
                    "</ul>" +
                    '<button class="btn btn-primary floorplan-gate-unlock-button" type="button" data-floorplan-locked-only data-floorplan-unlock-trigger>Unlock Documents</button>' +
                    '<p class="floorplan-gate-success" role="status" aria-live="polite" hidden></p>' +
                "</aside>" +
            "</div>";

        var gate = {
            container: container,
            documents: documents,
            unlocked: false,
            property: {
                id: property.id,
                name: propertyName,
                location: property.locality
                    ? property.locality + (property.city ? ", " + property.city : "")
                    : property.location || ""
            }
        };
        container.querySelectorAll("[data-floorplan-unlock-trigger]").forEach(function (button) {
            button.addEventListener("click", function () {
                activeGate = gate;
                var activeDialog = getDialog();
                if (form.hidden) {
                    form.hidden = false;
                    successView.hidden = true;
                    dialog.querySelector("[data-floorplan-dialog-intro]").hidden = false;
                }
                clearFieldErrors();
                dialogMessage.textContent = "";
                submitButton.disabled = false;
                submitButton.textContent = "Submit & Unlock";
                dialog.showModal();
                form.elements.fullName.focus();
            });
        });
        gate.loadSession = async function () {
            try {
                var response = await fetch(apiUrl("/api/floorplan/session") +
                    "?propertyId=" + encodeURIComponent(gate.property.id), {
                    credentials: "include"
                });
                var session = await readJsonResponse(response);
                if (!response.ok) {
                    throw new Error(session.error || "Floor-plan access service is unavailable.");
                }
                if (session.unlocked) {
                    gate.unlocked = true;
                    renderUnlocked(gate);
                }
            } catch (error) {
                var serviceError = document.createElement("p");
                serviceError.className = "floorplan-gate-error";
                serviceError.setAttribute("role", "status");
                serviceError.textContent = connectionErrorMessage(error);
                container.appendChild(serviceError);
            }
        };
        gate.loadSession();
    }

    window.KANISHQ_FLOORPLAN_GATE = { initialize: initialize };
})();
