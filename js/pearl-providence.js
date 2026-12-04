(function () {
    "use strict";

    var project = window.KANISHQ_PEARL_PROVIDENCE;
    if (!project) {
        throw new Error("Pearl Providence project data is missing.");
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function imagePath(name) {
        return "assets/images/" + name;
    }

    function formatArea(value) {
        return Number(value).toLocaleString("en-IN") + " sq. ft.";
    }

    function renderOverview() {
        var target = document.getElementById("project-overview-facts");
        target.innerHTML = project.overviewFacts.map(function (fact) {
            return '<article class="pearl-fact-card"><strong>' + escapeHtml(fact.value) +
                "</strong><span>" + escapeHtml(fact.label) + "</span></article>";
        }).join("");
    }

    function renderConfigurations() {
        var target = document.getElementById("project-configurations");
        target.innerHTML = project.configurations.map(function (configuration) {
            var sizeItems = configuration.sizes.map(function (size) {
                return "<li><span>" + formatArea(size) + "</span></li>";
            }).join("");
            var priceArea = formatArea(configuration.pricedFromArea);

            return '<article class="pearl-config-card">' +
                "<h3>" + configuration.beds + " BHK Balcony Residence</h3>" +
                "<p>Supplied size options</p>" +
                '<ul class="pearl-size-list">' + sizeItems + "</ul>" +
                '<div class="pearl-starting-price"><span>Starting price</span><strong>' +
                escapeHtml(configuration.startingPriceLabel) + "</strong><small>For the " +
                priceArea + " size only</small></div>" +
                '<button class="btn btn-glass" type="button" data-project-configuration="' +
                configuration.beds + '">Enquire about ' + configuration.beds + " BHK</button>" +
                "</article>";
        }).join("");
    }

    function renderAmenities() {
        var target = document.getElementById("project-amenities");
        target.innerHTML = project.amenities.map(function (amenity) {
            var visual = amenity.image
                ? '<img src="' + imagePath(escapeHtml(amenity.image)) + '" alt="' + escapeHtml(amenity.alt) + '" loading="lazy">' +
                    '<img class="pearl-amenity-icon" src="assets/images/svg-icons/' + escapeHtml(amenity.icon) + '" alt="" aria-hidden="true">'
                : '<img class="pearl-amenity-placeholder" src="assets/images/svg-icons/' + escapeHtml(amenity.icon) + '" alt="" aria-hidden="true">';

            return '<article class="pearl-amenity-card"><div class="pearl-amenity-visual">' +
                visual + "</div><h3>" + escapeHtml(amenity.name) + "</h3></article>";
        }).join("");
    }

    function renderGallery() {
        var target = document.getElementById("project-gallery");
        target.innerHTML = project.gallery.map(function (image, index) {
            var caption = project.galleryCaptions[index] || "Pearl Providence project image";
            var path = imagePath(image);
            return '<button type="button" data-lightbox="' + escapeHtml(path) +
                '" aria-label="Enlarge image: ' + escapeHtml(caption) + '">' +
                '<img src="' + escapeHtml(path) + '" alt="' + escapeHtml(caption) +
                '" loading="lazy"><span class="pearl-gallery-caption">' +
                escapeHtml(caption) + "</span></button>";
        }).join("");
    }

    function renderConnectivity() {
        var target = document.getElementById("project-connectivity");
        target.innerHTML = project.connectivity.map(function (item) {
            return '<article class="pearl-connectivity-card"><span>' + escapeHtml(item.title) +
                "</span><strong>" + escapeHtml(item.detail) + "</strong></article>";
        }).join("");
    }

    function renderDetails() {
        var target = document.getElementById("project-details");
        target.innerHTML = project.projectDetails.map(function (detail) {
            return "<div><dt>" + escapeHtml(detail.label) + "</dt><dd>" +
                escapeHtml(detail.value) + "</dd></div>";
        }).join("");
    }

    function initEnquiry() {
        var form = document.getElementById("pearl-enquiry-form");
        var configurationSelect = document.getElementById("pp-configuration");
        var areaSelect = document.getElementById("pp-area");
        var messageField = document.getElementById("pp-message");

        function selectedConfiguration() {
            return project.configurations.find(function (configuration) {
                return String(configuration.beds) === configurationSelect.value;
            });
        }

        function updateAreaOptions() {
            var previousArea = areaSelect.value;
            var configuration = selectedConfiguration();
            var sizes = configuration
                ? configuration.sizes
                : project.configurations.reduce(function (allSizes, item) {
                    return allSizes.concat(item.sizes);
                }, []);

            areaSelect.innerHTML = '<option value="">Choose area (optional)</option>' +
                sizes.map(function (size) {
                    return '<option value="' + size + '">' + formatArea(size) + "</option>";
                }).join("");
            if (sizes.indexOf(Number(previousArea)) !== -1) {
                areaSelect.value = previousArea;
            }
        }

        function updateMessage() {
            if (messageField.dataset.customized === "true") { return; }
            var configuration = selectedConfiguration();
            var parts = ["I would like details about " + project.projectName];
            if (configuration) {
                parts.push(configuration.beds + " BHK");
            }
            if (areaSelect.value) {
                parts.push(formatArea(areaSelect.value));
            }
            messageField.value = parts.join(", ") + ". Please share the project details.";
        }

        updateAreaOptions();
        messageField.dataset.customized = "false";
        configurationSelect.addEventListener("change", function () {
            updateAreaOptions();
            updateMessage();
        });
        areaSelect.addEventListener("change", updateMessage);
        messageField.addEventListener("input", function () {
            messageField.dataset.customized = "true";
        });

        document.querySelectorAll("[data-project-configuration]").forEach(function (button) {
            button.addEventListener("click", function () {
                configurationSelect.value = button.getAttribute("data-project-configuration");
                updateAreaOptions();
                updateMessage();
                document.getElementById("enquiry-form").scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            });
        });

        var contact = window.KANISHQ_CONTACT;
        if (contact && contact.phones && contact.phones.length) {
            var phone = contact.phones[0];
            var whatsappText = "Hello KanishQ Realty, I would like to enquire about " +
                project.projectName + " by " + project.developer + " in " +
                project.locality + ", " + project.city + ".";

            document.querySelectorAll("[data-project-call]").forEach(function (link) {
                link.href = "tel:" + phone.tel;
            });
            document.querySelectorAll("[data-project-whatsapp]").forEach(function (link) {
                link.href = phone.whatsapp + "?text=" + encodeURIComponent(whatsappText);
            });
        }

        form.addEventListener("reset", function () {
            window.setTimeout(function () {
                messageField.dataset.customized = "false";
                updateAreaOptions();
                updateMessage();
            }, 0);
        });
    }

    document.addEventListener("DOMContentLoaded", function () {
        renderOverview();
        renderConfigurations();
        renderAmenities();
        renderGallery();
        renderConnectivity();
        renderDetails();
        window.KANISHQ_FLOORPLAN_GATE.initialize(
            document.getElementById("pearl-floorplan-gate"),
            project
        );
        initEnquiry();
    });
})();
