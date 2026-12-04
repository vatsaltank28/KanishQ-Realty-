/* =====================================================
   KANISHQ REALTY — UI HELPERS
   Form validation, property tabs, lightbox, sidebar toggle,
   scroll animations and image fallback.
   ===================================================== */

(function () {
    "use strict";

    var CONTACT = window.KANISHQ_CONTACT;

    /* ---------------------------------------------
       1. IMAGE FALLBACK
       If an image fails to load, show a dark gradient instead.
       --------------------------------------------- */
    var FALLBACK =
        "data:image/svg+xml;utf8," +
        encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
            '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#17293d"/><stop offset="1" stop-color="#3b5a78"/>' +
            "</linearGradient></defs>" +
            '<rect width="400" height="300" fill="url(#g)"/></svg>'
        );

    // "error" does not bubble, so we listen in the capture phase
    document.addEventListener("error", function (event) {
        var img = event.target;
        if (img && img.tagName === "IMG" && img.src !== FALLBACK && !img.dataset.failed) {
            img.dataset.failed = "true";
            img.src = FALLBACK;
        }
    }, true);

    /* ---------------------------------------------
       2. FORM VALIDATION
       Add data-validate to a <form> to use this.
       --------------------------------------------- */

    function cleanPhone(value) {
        // Remove spaces, dashes and a leading +91 / 91 / 0
        var digits = value.replace(/[\s-]/g, "").replace(/^\+?91/, "").replace(/^0/, "");
        return digits;
    }

    function validateField(field) {
        var value = field.value.trim();
        var name = field.getAttribute("name");
        var message = "";

        if (field.type === "checkbox") {
            if (field.required && !field.checked) {
                message = "Please tick this box to continue.";
            }
        } else if (field.required && value === "") {
            message = "This field is required.";
        } else if (name === "phone" && value !== "" && !/^[6-9]\d{9}$/.test(cleanPhone(value))) {
            message = "Enter a valid 10-digit Indian mobile number.";
        } else if (name === "email" && value !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
            message = "Enter a valid email address.";
        } else if (name === "fullName" && value !== "" && value.length < 2) {
            message = "Please enter your full name.";
        }

        var errorEl = document.getElementById(field.id + "-error");
        if (errorEl) { errorEl.textContent = message; }
        field.classList.toggle("is-invalid", message !== "");
        field.setAttribute("aria-invalid", message !== "" ? "true" : "false");

        return message === "";
    }

    var apiBase = (document.querySelector('meta[name="kanishq-floorplan-api"]') || {}).content || "";
    if (!apiBase && (window.location.port === "5500" ||
        (["localhost", "127.0.0.1"].includes(window.location.hostname) &&
            window.location.port !== "5501"))) {
        apiBase = window.location.protocol + "//" + window.location.hostname + ":5501";
    }
    apiBase = apiBase.replace(/\/+$/, "");

    // Fallback when the enquiry server is not available (e.g. static hosting):
    // open WhatsApp with the visitor's details pre-filled so the lead is never lost.
    function sendEnquiryViaWhatsApp(payload, form, status) {
        var phones = (window.KANISHQ_CONTACT && window.KANISHQ_CONTACT.phones) || [];
        var number = phones.length ? phones[0].tel.replace(/\D/g, "") : "917758973133";
        var project = form.dataset.projectName || form.dataset.projectSlug || "";
        var lines = ["New enquiry from the KanishQ Realty website"];
        if (project) { lines.push("Property: " + project); }
        lines.push("Name: " + (payload.fullName || ""));
        lines.push("Phone: " + (payload.phone || ""));
        if (payload.email) { lines.push("Email: " + payload.email); }
        if (payload.message) { lines.push("Message: " + payload.message); }
        var url = "https://wa.me/" + number + "?text=" + encodeURIComponent(lines.join("\n"));
        var opened = window.open(url, "_blank", "noopener");
        if (!opened) { window.location.href = url; }
        if (status) {
            status.innerHTML = "";
            status.append("Opening WhatsApp to send your enquiry. If it did not open, ");
            var link = document.createElement("a");
            link.href = url; link.target = "_blank"; link.rel = "noopener";
            link.textContent = "tap here to send it";
            status.append(link, ".");
            status.classList.add("is-visible");
        }
        form.reset();
    }

    async function submitEnquiry(form, status) {
        var formData = new FormData(form);
        var projectSlug = form.dataset.projectSlug || "";
        var endpoint = projectSlug
            ? "/api/projects/" + encodeURIComponent(projectSlug) + "/enquiries"
            : "/api/contact/enquiries";
        var payload = {
            fullName: formData.get("fullName"),
            phone: formData.get("phone"),
            email: formData.get("email") || "",
            message: formData.get("message"),
            consent: Boolean(form.querySelector('[name="consent"]')?.checked)
        };
        var submitButton = form.querySelector('[type="submit"]');
        if (submitButton) { submitButton.disabled = true; }
        if (status) {
            status.textContent = "Submitting your enquiry…";
            status.classList.add("is-visible");
        }
        try {
            var response;
            try {
                response = await fetch(apiBase + endpoint, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });
            } catch (networkError) {
                sendEnquiryViaWhatsApp(payload, form, status);
                return;
            }
            var isJson = /application\/json/i.test(response.headers.get("content-type") || "");
            if (!isJson && (response.status === 404 || response.status === 405 || response.status >= 500 || response.ok)) {
                sendEnquiryViaWhatsApp(payload, form, status);
                return;
            }
            var result = {};
            try { result = await response.json(); } catch (error) {}
            if (!response.ok) {
                if (result.errors && typeof result.errors === "object") {
                    Object.keys(result.errors).forEach(function (name) {
                        var fieldName = name === "consent" ? "consent" : name;
                        var field = form.querySelector('[name="' + fieldName + '"]');
                        if (!field) { return; }
                        field.classList.add("is-invalid");
                        field.setAttribute("aria-invalid", "true");
                        var errorEl = document.getElementById(field.id + "-error");
                        if (errorEl) { errorEl.textContent = result.errors[name]; }
                    });
                    var firstInvalid = form.querySelector(".is-invalid");
                    if (firstInvalid) { firstInvalid.focus(); }
                }
                throw new Error(result.error || (result.errors ? Object.values(result.errors)[0] : "Unable to submit your enquiry."));
            }
            if (status) {
                status.textContent = "Thank you. Your enquiry has been sent to KanishQ Realty.";
                status.classList.add("is-visible");
            }
            form.reset();
        } catch (error) {
            if (status) {
                status.textContent = error.message || "Unable to submit your enquiry. Please try again.";
                status.classList.add("is-visible");
            }
        } finally {
            if (submitButton) { submitButton.disabled = false; }
        }
    }

    function initForm(form) {
        var fields = form.querySelectorAll("input, textarea, select");
        var status = form.querySelector(".form-status");

        // Validate when the user leaves a field
        fields.forEach(function (field) {
            field.addEventListener("blur", function () { validateField(field); });
            field.addEventListener("input", function () {
                if (field.classList.contains("is-invalid")) { validateField(field); }
            });
        });

        form.addEventListener("submit", function (event) {
            event.preventDefault();

            var allValid = true;
            var firstInvalid = null;
            fields.forEach(function (field) {
                if (!validateField(field)) {
                    allValid = false;
                    if (!firstInvalid) { firstInvalid = field; }
                }
            });

            if (!allValid) {
                if (status) { status.classList.remove("is-visible"); }
                firstInvalid.focus();
                return;
            }

            submitEnquiry(form, status);
        });
    }

    window.KANISHQ_FORMS = {
        initialize: function (root) {
            if (root && root.matches && root.matches("form[data-validate]")) {
                initForm(root);
                return;
            }
            (root || document).querySelectorAll("form[data-validate]").forEach(initForm);
        }
    };

    /* ---------------------------------------------
       3. PROPERTY PAGE — TAB BAR (scrolls to each section)
       --------------------------------------------- */

    function initTabs(bar) {
        var buttons = bar.querySelectorAll("[data-tab-target]");

        function setActive(id) {
            buttons.forEach(function (btn) {
                btn.classList.toggle("is-active", btn.getAttribute("data-tab-target") === id);
            });
        }

        buttons.forEach(function (btn) {
            btn.addEventListener("click", function () {
                var id = btn.getAttribute("data-tab-target");
                var panel = document.getElementById(id);
                if (panel) { panel.scrollIntoView({ behavior: "smooth", block: "start" }); }
                setActive(id);
            });
        });

        // Highlight the tab of the section currently on screen
        if ("IntersectionObserver" in window) {
            var observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) { setActive(entry.target.id); }
                });
            }, { rootMargin: "-30% 0px -60% 0px" });

            buttons.forEach(function (btn) {
                var panel = document.getElementById(btn.getAttribute("data-tab-target"));
                if (panel) { observer.observe(panel); }
            });
        }
    }

    /* ---------------------------------------------
       4. LIGHTBOX (property gallery)
       --------------------------------------------- */

    function initLightbox() {
        var box = document.getElementById("lightbox");
        if (!box) { return; }
        var image = box.querySelector("img");

        function close() { box.classList.remove("is-open"); }

        document.addEventListener("click", function (event) {
            var opener = event.target.closest("[data-lightbox]");
            if (opener) {
                var mobileSource = opener.getAttribute("data-lightbox-mobile");
                var useMobileSource = mobileSource && window.matchMedia &&
                    window.matchMedia("(max-width: 767px)").matches;
                image.src = useMobileSource ? mobileSource : opener.getAttribute("data-lightbox");
                box.classList.add("is-open");
                return;
            }
            if (event.target === box || event.target.closest(".lightbox-close")) { close(); }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") { close(); }
        });
    }

    /* ---------------------------------------------
       5. SIDEBAR FILTER TOGGLE (tablet / mobile)
       --------------------------------------------- */

    function initSidebarToggle() {
        var button = document.querySelector("[data-sidebar-toggle]");
        var sidebar = document.getElementById("filter-sidebar");
        if (!button || !sidebar) { return; }

        button.addEventListener("click", function () {
            var open = sidebar.classList.toggle("is-open");
            button.setAttribute("aria-expanded", String(open));
            button.textContent = open ? "Hide Filters" : "More Filters";
        });
    }

    /* ---------------------------------------------
       6. SCROLL REVEAL
       --------------------------------------------- */

    function initReveal() {
        document.documentElement.classList.add("js");
        var items = document.querySelectorAll(".reveal");
        if (!("IntersectionObserver" in window)) {
            items.forEach(function (el) { el.classList.add("is-visible"); });
            return;
        }
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-visible");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        items.forEach(function (el) { observer.observe(el); });
    }

    /* ---------------------------------------------
       7. CONTACT PAGE — pre-fill when coming from "Sell"
       --------------------------------------------- */

    function initContactPrefill() {
        var field = document.getElementById("contact-message");
        if (!field) { return; }
        var params = new URLSearchParams(window.location.search);
        if (params.get("interest") === "sell" && !field.value) {
            field.value = "I would like to sell / list my property in Mumbai. Please contact me.";
        }
    }

    /* ---------------------------------------------
       START-UP
       --------------------------------------------- */

    document.addEventListener("DOMContentLoaded", function () {
        window.KANISHQ_FORMS.initialize(document);

        var tabBar = document.getElementById("tab-bar");
        if (tabBar) { initTabs(tabBar); }

        initLightbox();
        initSidebarToggle();
        initReveal();
        initContactPrefill();

        // Footer year
        document.querySelectorAll("[data-year]").forEach(function (el) {
            el.textContent = new Date().getFullYear();
        });
    });
})();
