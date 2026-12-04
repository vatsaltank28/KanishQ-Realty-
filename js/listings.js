/* =====================================================
   KANISHQ REALTY — LISTINGS
   Builds property cards, runs the filters, handles the
   favourite buttons and fills the Property Details page.
   Data comes from js/data.js (sample data only).
   ===================================================== */

(function () {
    "use strict";

    var PROPERTIES = window.KANISHQ_PROPERTIES || [];
    var CONTACT = window.KANISHQ_CONTACT;

    /* ---------------------------------------------
       1. SMALL HELPERS
       --------------------------------------------- */

    // Escape text before putting it in HTML
    function esc(text) {
        return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // Names that already have an extension (e.g. "luxury-villa-juhu.webp") are used as they are.
    // Names without one are the illustration files (.svg).
    function imagePath(name) {
        var imageName = String(name || "");
        if (!imageName) { return ""; }
        if (/^(?:https?:\/\/|\/|assets\/)/i.test(imageName)) { return imageName; }
        return "assets/images/" + (imageName.indexOf(".") === -1 ? imageName + ".svg" : imageName);
    }

    var MOBILE_IMAGE_VARIANTS = {
        "commercial-office-building.webp": "commercial-office-building-mobile.webp",
        "home-hero-villa.webp": "home-hero-villa-mobile.webp",
        "luxury-penthouse-interior.webp": "luxury-penthouse-interior-mobile.webp",
        "luxury-villa-juhu.webp": "luxury-villa-juhu-mobile.webp",
        "mumbai-skyline.webp": "mumbai-skyline-mobile.webp",
        "property-2bhk-andheri.webp": "property-2bhk-andheri-mobile.webp",
        "property-3bhk-residence.webp": "property-3bhk-residence-mobile.webp",
        "property-details-luxury-interior.webp": "property-details-luxury-interior-mobile.webp",
        "rent-premium-apartment.webp": "rent-premium-apartment-mobile.webp",
        "pearl-providence/hero-night.webp": "pearl-providence/hero-night-mobile.webp"
    };

    function mobileImagePath(name) {
        var imageName = String(name || "").replace(/^assets\/images\//, "");
        // CMS records may still use the original .jpg/.png names; match their .webp entries too.
        var variant = MOBILE_IMAGE_VARIANTS[imageName] ||
            MOBILE_IMAGE_VARIANTS[imageName.replace(/\.(jpe?g|png)$/i, ".webp")];
        return variant ? "assets/images/" + variant : "";
    }

    function responsiveImageMarkup(name, alt, loading) {
        var mobilePath = mobileImagePath(name);
        var source = mobilePath
            ? '<source data-mobile-image media="(max-width: 767px)" srcset="' + mobilePath + '">'
            : "";
        var loadingAttribute = loading ? ' loading="' + loading + '"' : "";

        return '<picture class="responsive-image">' + source +
            '<img src="' + imagePath(name) + '" alt="' + esc(alt) + '"' + loadingAttribute + "></picture>";
    }

    function setResponsiveImage(img, name) {
        img.src = imagePath(name);

        var picture = img.parentNode;
        var source = picture.querySelector("source[data-mobile-image]");
        var mobilePath = mobileImagePath(name);
        if (source) {
            if (mobilePath) {
                source.srcset = mobilePath;
            } else {
                source.removeAttribute("srcset");
            }
        }
    }

    function findProperty(id) {
        for (var i = 0; i < PROPERTIES.length; i++) {
            if (PROPERTIES[i].id === id) {
                return PROPERTIES[i];
            }
        }
        return null;
    }

    function formatArea(area) {
        return area.toLocaleString("en-IN") + " sq ft";
    }

    function formatAreaRange(sizes) {
        var minSize = Math.min.apply(Math, sizes);
        var maxSize = Math.max.apply(Math, sizes);
        return minSize === maxSize
            ? formatArea(minSize)
            : formatArea(minSize) + "–" + formatArea(maxSize);
    }

    // Favourites are saved in the browser (front-end demo only)
    function getFavourites() {
        try {
            return JSON.parse(localStorage.getItem("kanishq-favourites") || "[]");
        } catch (error) {
            return [];
        }
    }

    function saveFavourites(list) {
        try {
            localStorage.setItem("kanishq-favourites", JSON.stringify(list));
        } catch (error) {
            /* storage not available — ignore */
        }
    }

    /* ---------------------------------------------
       2. PROPERTY CARD
       --------------------------------------------- */

    function buildCard(p) {
        var favourites = getFavourites();
        var isFav = favourites.indexOf(p.id) !== -1;

        // Label shown on the image (Featured / Luxury / type)
        var label = p.label || (p.featured ? "Featured" : p.type);
        var labelClass = p.label === "Luxury" ? "card-label is-luxury" : "card-label";

        // Meta line changes by category
        var meta = "";
        if (p.configurations && p.configurations.length) {
            var configurationLabels = p.configurations.map(function (configuration) {
                return configuration.beds + " BHK";
            });
            var sizes = p.configurations.reduce(function (allSizes, configuration) {
                return allSizes.concat(configuration.sizes);
            }, []);
            var minSize = Math.min.apply(Math, sizes);
            var maxSize = Math.max.apply(Math, sizes);
            meta =
                "<span>🏠 " + esc(configurationLabels.slice(0, -1).join(", ") + " & " + configurationLabels[configurationLabels.length - 1]) + "</span>" +
                "<span>📐 " + minSize.toLocaleString("en-IN") + "–" + maxSize.toLocaleString("en-IN") + " sq ft</span>";
        } else if (p.category === "commercial") {
            meta =
                "<span>📐 " + formatArea(p.area) + "</span>" +
                "<span>🕒 " + esc(p.availability) + "</span>";
        } else if (p.category === "rent") {
            meta =
                (p.beds ? "<span>🛏 " + p.beds + " Beds</span>" : "") +
                "<span>🛁 " + p.baths + " Baths</span>" +
                "<span>📐 " + formatArea(p.area) + "</span>" +
                "<span>🪑 " + esc(p.furnished) + "</span>" +
                "<span>🕒 " + esc(p.availability) + "</span>";
        } else {
            meta =
                "<span>🛏 " + p.beds + " Beds</span>" +
                "<span>🛁 " + p.baths + " Baths</span>" +
                "<span>📐 " + formatArea(p.area) + "</span>";
        }

        var zoneLine = p.zone ? '<p class="card-details-line">' + esc(p.zone) + "</p>" : "";
        var detailsUrl = p.detailUrl || "property.html?id=" + encodeURIComponent(p.id);

        return (
            '<article class="property-card">' +
                '<div class="card-image">' +
                    responsiveImageMarkup(p.image, p.title + " in " + p.locality, "lazy") +
                    '<span class="' + labelClass + '">' + esc(label) + "</span>" +
                    '<button type="button" class="fav-btn' + (isFav ? " is-active" : "") + '" data-fav="' + p.id + '" ' +
                        'aria-label="Save ' + esc(p.title) + ' to favourites" aria-pressed="' + isFav + '">' +
                        (isFav ? "♥" : "♡") +
                    "</button>" +
                "</div>" +
                '<div class="card-body">' +
                    '<h3 class="card-title">' + esc(p.title) + "</h3>" +
                    '<p class="card-location">📍 ' + esc(p.locality) + ", " + esc(p.city) + "</p>" +
                    zoneLine +
                    '<div class="card-price">' + esc(p.priceLabel) + "</div>" +
                    '<div class="card-meta">' + meta + "</div>" +
                    '<div class="card-footer">' +
                        '<span class="card-note">' + esc(p.developer || "Sample listing") + "</span>" +
                        '<a class="btn btn-primary btn-small" href="' + esc(detailsUrl) + '">Details</a>' +
                    "</div>" +
                "</div>" +
            "</article>"
        );
    }

    function renderCards(container, list) {
        if (!container) { return; }

        if (list.length === 0) {
            container.innerHTML =
                '<div class="empty-state"><h3>No properties match these filters</h3>' +
                "<p>Try widening the budget or clearing a filter.</p></div>";
            return;
        }

        container.innerHTML = list.map(buildCard).join("");
    }

    /* ---------------------------------------------
       3. FAVOURITE BUTTONS (works on every page)
       --------------------------------------------- */

    document.addEventListener("click", function (event) {
        var button = event.target.closest("[data-fav]");
        if (!button) { return; }

        var id = button.getAttribute("data-fav");
        var favourites = getFavourites();
        var index = favourites.indexOf(id);

        if (index === -1) {
            favourites.push(id);
        } else {
            favourites.splice(index, 1);
        }
        saveFavourites(favourites);

        // Update every button for this property on the page
        var active = favourites.indexOf(id) !== -1;
        document.querySelectorAll('[data-fav="' + id + '"]').forEach(function (btn) {
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", String(active));
            btn.textContent = active ? "♥" : "♡";
        });
    });

    /* ---------------------------------------------
       4. FILTERING
       Any element with data-filter="name" is a filter control.
       Supported controls: <select>, <input type=number>,
       <input type=checkbox> and chip buttons (data-chip-filter).
       --------------------------------------------- */

    var chipState = {};   // e.g. { type: "Office Space" }

    // "min-max" strings: "0-10000000" ("-" with no max means no upper limit)
    function inRange(value, rangeText) {
        var parts = rangeText.split("-");
        var min = Number(parts[0]) || 0;
        var max = Number(parts[1]) || Infinity;
        return value >= min && value <= max;
    }

    function normalizeSearchText(value) {
        return String(value || "")
            .toLowerCase()
            .replace(/(\d)\s*[- ]?\s*bhk\b/g, "$1 bhk")
            .replace(/(\d{3,5})\s*(?:sq\.?\s*ft|sqft|square\s*feet)\b/g, "$1 sq ft")
            .replace(/(\d)\s*bed(?:room)?s?\b/g, "$1 bhk")
            .replace(/[^a-z0-9]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function parseSearchQuery(value) {
        var raw = String(value || "").trim();
        if (!raw) { return null; }

        var maxPrice = null;
        var priceMatch = raw.match(/\b(?:under|below|up\s*to|upto|max(?:imum)?|less\s+than)\s*(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)\s*(crores?|cr|lakhs?|l)\b/i);
        if (priceMatch) {
            var amount = Number(priceMatch[1].replace(/,/g, ""));
            var unit = priceMatch[2].toLowerCase();
            maxPrice = amount * (/^(?:cr|crore)/.test(unit) ? 10000000 : 100000);
            raw = raw.replace(priceMatch[0], " ");
        }

        var normalized = normalizeSearchText(raw);
        var bedMatch = normalized.match(/\b(\d+)\s*bhk\b/);
        var areaMatch = normalized.match(/\b(\d{3,5})\s*sq\s*ft\b/);
        var terms = normalized ? normalized.split(" ") : [];
        if (!terms.length && maxPrice === null) { return null; }

        return {
            terms: terms,
            beds: bedMatch ? Number(bedMatch[1]) : null,
            area: areaMatch ? Number(areaMatch[1]) : null,
            maxPrice: maxPrice
        };
    }

    function searchableText(property) {
        var fields = [
            property.title, property.projectName, property.developer,
            property.locality, property.city, property.address, property.zone,
            property.type, property.priceLabel
        ];
        if (property.searchKeywords) {
            fields = fields.concat(property.searchKeywords);
        }
        if (property.beds) {
            fields.push(property.beds + " BHK");
        }
        if (property.area) {
            fields.push(property.area + " sq ft");
        }
        if (property.configurations) {
            property.configurations.forEach(function (configuration) {
                fields.push(configuration.beds + " BHK");
                configuration.sizes.forEach(function (size) {
                    fields.push(size + " sq ft");
                });
                fields.push(configuration.startingPriceLabel);
            });
        }
        return normalizeSearchText(fields.join(" "));
    }

    function searchMatches(property, query) {
        if (!query) { return true; }
        var text = searchableText(property);
        return query.terms.every(function (term) {
            return text.indexOf(term) !== -1;
        });
    }

    function configurationMatches(configuration, filters, query) {
        var selects = filters.selects;
        var checks = filters.checks;
        var numbers = filters.numbers;

        if (selects.bhk && !bhkMatches(configuration.beds, selects.bhk)) { return false; }
        if (checks.bhk && checks.bhk.length && !checks.bhk.some(function (value) {
            return bhkMatches(configuration.beds, value);
        })) { return false; }
        if (query && query.beds !== null && configuration.beds !== query.beds) { return false; }
        if (query && query.area !== null && configuration.sizes.indexOf(query.area) === -1) { return false; }
        if (selects.area && !configuration.sizes.some(function (size) {
            return inRange(size, selects.area);
        })) { return false; }

        var hasPriceFilter = Boolean(selects.budget || query && query.maxPrice !== null) ||
            numbers.minPrice !== undefined || numbers.maxPrice !== undefined;
        if (hasPriceFilter && query && query.area !== null && configuration.pricedFromArea !== query.area) {
            return false;
        }
        if (selects.budget && !inRange(configuration.startingPrice, selects.budget)) { return false; }
        if (query && query.maxPrice !== null && configuration.startingPrice > query.maxPrice) { return false; }
        if (numbers.minPrice !== undefined && configuration.startingPrice < numbers.minPrice) { return false; }
        if (numbers.maxPrice !== undefined && configuration.startingPrice > numbers.maxPrice) { return false; }

        return true;
    }

    function readFilters(scope) {
        var filters = { selects: {}, checks: {}, numbers: {} };

        scope.querySelectorAll("[data-filter]").forEach(function (el) {
            var name = el.getAttribute("data-filter");

            if (el.type === "checkbox") {
                if (!filters.checks[name]) { filters.checks[name] = []; }
                if (el.checked) { filters.checks[name].push(el.value); }
            } else if (el.type === "number") {
                if (el.value !== "") {
                    var multiplier = Number(el.getAttribute("data-multiplier")) || 1;
                    filters.numbers[name] = Number(el.value) * multiplier;
                }
            } else if (el.value) {
                filters.selects[name] = el.value;
            }
        });

        return filters;
    }

    function matches(p, filters, searchQuery) {
        var s = filters.selects;
        var c = filters.checks;
        var n = filters.numbers;
        var configurations = p.configurations || [];

        if (s.location && p.locality !== s.location) { return false; }
        if (s.type && p.type !== s.type) { return false; }
        if (!configurations.length && s.budget && !inRange(p.priceValue, s.budget)) { return false; }
        if (!configurations.length && s.area && !inRange(p.area, s.area)) { return false; }
        if (s.mode && p.mode !== s.mode) { return false; }
        if (s.status && p.status !== s.status) { return false; }
        if (s.furnished && p.furnished !== s.furnished) { return false; }
        if (s.availability && p.availability !== s.availability) { return false; }
        if (configurations.length) {
            if (!configurations.some(function (configuration) {
                return configurationMatches(configuration, filters, searchQuery);
            })) { return false; }
        } else {
            if (s.bhk && !bhkMatches(p.beds, s.bhk)) { return false; }
            if (c.bhk && c.bhk.length) {
                var anyBhk = c.bhk.some(function (value) { return bhkMatches(p.beds, value); });
                if (!anyBhk) { return false; }
            }
            if (n.minPrice !== undefined && p.priceValue < n.minPrice) { return false; }
            if (n.maxPrice !== undefined && p.priceValue > n.maxPrice) { return false; }
            if (searchQuery && searchQuery.maxPrice !== null && p.priceValue > searchQuery.maxPrice) { return false; }
        }

        // Chip buttons (luxury type chips, commercial category tiles)
        if (chipState.type && p.type !== chipState.type) { return false; }

        // Check-box groups: property must match at least one ticked box
        if (c.type && c.type.length && c.type.indexOf(p.type) === -1) { return false; }
        if (c.status && c.status.length && c.status.indexOf(p.status) === -1) { return false; }
        if (c.furnished && c.furnished.length && c.furnished.indexOf(p.furnished) === -1) { return false; }
        if (c.availability && c.availability.length && c.availability.indexOf(p.availability) === -1) { return false; }
        return searchMatches(p, searchQuery);
    }

    // "5" means 5 or more bedrooms
    function bhkMatches(beds, value) {
        if (value === "5") { return beds >= 5; }
        return beds === Number(value);
    }

    function initListingPage(grid) {
        var category = grid.getAttribute("data-category");
        var scope = document;
        var countEl = document.getElementById("results-count");
        var params = new URLSearchParams(window.location.search);
        var searchQuery = parseSearchQuery(params.get("q"));
        var base = PROPERTIES.filter(function (p) {
            // Rent page also shows commercial spaces that are for rent in the sample data (r4).
            return p.category === category;
        });

        function update() {
            var filters = readFilters(scope);
            var result = base.filter(function (p) { return matches(p, filters, searchQuery); });
            renderCards(grid, result);
            if (countEl) {
                countEl.textContent = result.length + (result.length === 1 ? " property" : " properties") + " found";
            }
        }

        // Fill the counts next to each property type in the sidebar
        document.querySelectorAll("[data-count-type]").forEach(function (el) {
            var type = el.getAttribute("data-count-type");
            el.textContent = base.filter(function (p) { return p.type === type; }).length;
        });

        // Pre-fill controls from the URL (the Home page search uses this)
        ["location", "type", "budget"].forEach(function (key) {
            var value = params.get(key);
            var el = document.querySelector('select[data-filter="' + key + '"]');
            if (value && el) { el.value = value; }
        });

        // Listen for changes
        document.addEventListener("change", function (event) {
            if (event.target.closest("[data-filter]")) { update(); }
        });
        document.addEventListener("input", function (event) {
            if (event.target.matches('input[type="number"][data-filter]')) { update(); }
        });

        // Filter button on the glass strip
        document.querySelectorAll("[data-apply-filters]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                update();
                grid.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        });

        // Chip buttons / category tiles
        document.querySelectorAll("[data-filter-chip]").forEach(function (chip) {
            chip.addEventListener("click", function (event) {
                event.preventDefault();
                var name = chip.getAttribute("data-filter-chip");
                var value = chip.getAttribute("data-value");
                var isActive = chip.classList.contains("is-active");

                document.querySelectorAll('[data-filter-chip="' + name + '"]').forEach(function (other) {
                    other.classList.remove("is-active");
                });

                if (isActive || !value) {
                    chipState[name] = "";
                    // "All" chip stays highlighted when nothing is selected
                    var allChip = document.querySelector('[data-filter-chip="' + name + '"]:not([data-value]), [data-filter-chip="' + name + '"][data-value=""]');
                    if (allChip) { allChip.classList.add("is-active"); }
                } else {
                    chipState[name] = value;
                    chip.classList.add("is-active");
                }
                update();
                if (chip.classList.contains("tile")) {
                    grid.scrollIntoView({ behavior: "smooth", block: "start" });
                }
            });
        });

        // Reset button
        document.querySelectorAll("[data-reset-filters]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                document.querySelectorAll("[data-filter]").forEach(function (el) {
                    if (el.type === "checkbox") { el.checked = false; } else { el.value = ""; }
                });
                chipState = {};
                document.querySelectorAll("[data-filter-chip]").forEach(function (chip) {
                    chip.classList.toggle("is-active", !chip.getAttribute("data-value"));
                });
                update();
            });
        });

        update();
    }

    /* ---------------------------------------------
       5. HOME PAGE — FEATURED PROPERTIES
       --------------------------------------------- */

    function initFeatured(grid) {
        var featured = PROPERTIES.filter(function (p) { return p.featured; }).slice(0, 4);
        renderCards(grid, featured);
    }

    /* ---------------------------------------------
       6. LUXURY PAGE — HORIZONTAL STRIP
       --------------------------------------------- */

    function initLuxuryStrip(strip) {
        var list = PROPERTIES.filter(function (p) { return p.category === "luxury" && p.featured; });
        renderCards(strip, list);

        var prev = document.querySelector(".strip-arrow.prev");
        var next = document.querySelector(".strip-arrow.next");
        if (prev) { prev.addEventListener("click", function () { strip.scrollBy({ left: -360, behavior: "smooth" }); }); }
        if (next) { next.addEventListener("click", function () { strip.scrollBy({ left: 360, behavior: "smooth" }); }); }
    }

    /* ---------------------------------------------
       7. PROPERTY DETAILS PAGE
       --------------------------------------------- */

    var AMENITIES = [
        { icon: "🏊", name: "Swimming Pool" },
        { icon: "🏋️", name: "Gym" },
        { icon: "🏛️", name: "Clubhouse" },
        { icon: "🔒", name: "24x7 Security" },
        { icon: "🚗", name: "Parking" },
        { icon: "🛗", name: "Lifts" },
        { icon: "🌳", name: "Garden" },
        { icon: "⚡", name: "Power Backup" }
    ];

    function setText(id, text) {
        var el = document.getElementById(id);
        if (el) { el.textContent = text; }
    }

    function initPropertyPage(root) {
        var params = new URLSearchParams(window.location.search);
        if (params.get("slug")) { return; }
        var p = findProperty(params.get("id"));
        var notice = document.getElementById("property-notice");

        // If the id is missing or wrong, show the first property and say so
        if (!p) {
            p = PROPERTIES[0];
            if (notice) {
                notice.hidden = false;
                notice.classList.add("is-visible");
                notice.textContent = "That property was not found, so a sample listing is shown instead.";
            }
        }

        document.title = p.title + " — " + p.locality + " | KanishQ Realty";

        // Favourite button on the main photo
        var detailFav = document.getElementById("detail-fav");
        if (detailFav) {
            var isFav = getFavourites().indexOf(p.id) !== -1;
            detailFav.setAttribute("data-fav", p.id);
            detailFav.classList.toggle("is-active", isFav);
            detailFav.textContent = isFav ? "♥" : "♡";
        }

        setText("prop-title", p.title);
        setText("prop-location", p.locality + ", " + p.city);
        setText("prop-price", p.priceLabel);
        setText("prop-type-label", p.type);

        // Quick facts (configuration-aware for multi-unit projects)
        var facts = document.getElementById("prop-facts");
        if (facts) {
            if (p.configurations && p.configurations.length) {
                var projectSizes = p.configurations.reduce(function (allSizes, configuration) {
                    return allSizes.concat(configuration.sizes);
                }, []);
                var projectBeds = p.configurations.map(function (configuration) {
                    return configuration.beds + " BHK";
                });
                facts.innerHTML = "<span>🏠 " + esc(projectBeds.join(", ")) + "</span>" +
                    "<span>📐 " + formatAreaRange(projectSizes) + "</span>";
            } else {
                facts.innerHTML =
                    (p.beds ? "<span>🛏 " + p.beds + " Beds</span>" : "") +
                    (p.baths ? "<span>🛁 " + p.baths + " Baths</span>" : "") +
                    (p.area ? "<span>📐 " + formatArea(p.area) + "</span>" : "");
            }
        }

        // Main image + thumbnails
        var main = document.getElementById("main-image");
        var thumbs = document.getElementById("thumb-strip");
        if (main) {
            setResponsiveImage(main, p.gallery[0]);
            main.alt = p.title + " main photo";
        }
        if (thumbs) {
            thumbs.innerHTML = p.gallery.map(function (name, index) {
                return '<button type="button" class="thumb' + (index === 0 ? " is-active" : "") + '" data-image="' + name + '" aria-label="Show photo ' + (index + 1) + '">' +
                    responsiveImageMarkup(name, "", "lazy") + "</button>";
            }).join("");

            thumbs.addEventListener("click", function (event) {
                var thumb = event.target.closest(".thumb");
                if (!thumb) { return; }
                setResponsiveImage(main, thumb.getAttribute("data-image"));
                thumbs.querySelectorAll(".thumb").forEach(function (t) { t.classList.remove("is-active"); });
                thumb.classList.add("is-active");
            });
        }

        // Overview text and specification grid
        setText("prop-description", p.description ||
            "A sample " + p.title.toLowerCase() + " in " + p.locality + ", " + p.city +
            ". This is placeholder description text for demonstration — replace it with the verified property description when real inventory is supplied.");

        var projectConfigurations = p.configurations && p.configurations.length ? p.configurations : null;
        var propertySizes = projectConfigurations
            ? projectConfigurations.reduce(function (allSizes, configuration) {
                return allSizes.concat(configuration.sizes);
            }, [])
            : [];
        var specs = [["Property type", p.type]];
        if (projectConfigurations) {
            specs.push(
                ["Configurations", projectConfigurations.map(function (configuration) {
                    return configuration.beds + " BHK";
                }).join(", ")],
                ["Area", formatAreaRange(propertySizes)]
            );
        } else {
            if (p.area) { specs.push(["Area", formatArea(p.area)]); }
            specs.push(["Bedrooms", p.beds ? String(p.beds) : "—"]);
        }
        if (p.baths) { specs.push(["Bathrooms", String(p.baths)]); }
        specs.push([p.mode === "rent" ? "Monthly rent" : "Price", p.priceLabel]);
        if (p.status) { specs.push(["Status", p.status]); }
        if (p.furnished) { specs.push(["Furnishing", p.furnished]); }
        if (p.availability) { specs.push(["Availability", p.availability]); }
        if (p.zone) { specs.push(["Zone", p.zone]); }

        var specGrid = document.getElementById("spec-grid");
        if (specGrid) {
            specGrid.innerHTML = specs.map(function (row) {
                return '<div class="spec-item"><span>' + esc(row[0]) + "</span><strong>" + esc(row[1]) + "</strong></div>";
            }).join("");
        }

        // Amenities
        var amenityGrid = document.getElementById("amenity-grid");
        if (amenityGrid) {
            amenityGrid.innerHTML = AMENITIES.map(function (a) {
                return '<div class="amenity"><span class="amenity-icon" aria-hidden="true">' + a.icon + "</span>" + esc(a.name) + "</div>";
            }).join("");
        }

        // Location text
        setText("map-text", p.locality + ", " + p.city + " — map integration slot");

        // Gallery grid (opens the lightbox in ui.js)
        var galleryGrid = document.getElementById("gallery-grid");
        if (galleryGrid) {
            galleryGrid.innerHTML = p.gallery.map(function (name, index) {
                var mobilePath = mobileImagePath(name);
                var mobileAttribute = mobilePath ? ' data-lightbox-mobile="' + mobilePath + '"' : "";
                return '<button type="button" data-lightbox="' + imagePath(name) + '"' + mobileAttribute + ' aria-label="Open photo ' + (index + 1) + '">' +
                    responsiveImageMarkup(name, p.title + " photo " + (index + 1), "lazy") + "</button>";
            }).join("");
        }

        var floorPlanGate = document.getElementById("property-floorplan-gate");
        if (floorPlanGate && window.KANISHQ_FLOORPLAN_GATE) {
            window.KANISHQ_FLOORPLAN_GATE.initialize(floorPlanGate, p);
        }

        var disclaimer = document.getElementById("property-disclaimer");
        if (disclaimer && p.projectName) {
            disclaimer.textContent = "Project information and starting prices are supplied for reference; confirm current availability and terms with the developer.";
        }

        // WhatsApp button (pre-filled message, correct number)
        var message = p.projectName
            ? "Hello KanishQ Realty, I would like to enquire about " + p.projectName + ", " + p.locality + "."
            : "Hello KanishQ Realty, I would like to enquire about: " + p.title + ", " + p.locality + " (sample ref " + p.id + ").";
        var wa = document.querySelectorAll("[data-whatsapp-property]");
        wa.forEach(function (link) {
            link.href = CONTACT.phones[0].whatsapp + "?text=" + encodeURIComponent(message);
        });

        // Pre-fill the enquiry message
        var msgField = document.getElementById("enquiry-message");
        if (msgField && !msgField.value) {
            msgField.value = "I am interested in " + p.title + ", " + p.locality + " (sample ref " + p.id + "). Please share details.";
        }
        var enquiryForm = document.querySelector("#enquiry-form form[data-validate]");
        if (enquiryForm) { enquiryForm.dataset.projectSlug = p.projectSlug || p.id; }

        // Related listings: same category, different property
        var related = PROPERTIES.filter(function (other) {
            return other.id !== p.id && other.category === p.category;
        }).slice(0, 3);
        renderCards(document.getElementById("related-grid"), related);
    }

    /* ---------------------------------------------
       8. START-UP: run what each page needs
       --------------------------------------------- */

    document.addEventListener("DOMContentLoaded", function () {
        var listingGrid = document.getElementById("listing-grid");
        var featuredGrid = document.getElementById("featured-grid");
        var luxuryStrip = document.getElementById("luxury-strip");
        var propertyRoot = document.getElementById("property-root");

        fetch("/api/projects", { cache: "no-store", credentials: "same-origin" })
            .then(function (response) { return response.ok ? response.json() : { projects: [] }; })
            .then(function (data) {
                (data.projects || []).forEach(function (project) {
                    var listing = project.listing || {};
                    var category = String(project.category || "").toLowerCase();
                    if (category === "rental") { category = "rent"; }
                    if (category === "residential") { category = listing.mode === "rent" ? "rent" : "buy"; }
                    if (!["buy", "rent", "luxury", "commercial"].includes(category)) {
                        category = String(project.propertyType || "").toLowerCase().indexOf("commercial") !== -1
                            ? "commercial" : (listing.mode === "rent" ? "rent" : "buy");
                    }
                    var image = project.image || "";
                    var gallery = (project.gallery || []).map(function (item) {
                        return item && item.image ? item.image : "";
                    }).filter(Boolean);
                    var existingIndex = PROPERTIES.findIndex(function (item) { return item.id === project.slug; });
                    var existing = existingIndex === -1 ? {} : PROPERTIES[existingIndex];
                    var cmsListing = {
                        id: project.slug,
                        projectSlug: project.slug,
                        category: category,
                        mode: project.mode || listing.mode || (category === "rent" ? "rent" : "sale"),
                        type: project.propertyType || existing.type || "Apartment",
                        featured: project.featured,
                        title: project.name || "",
                        projectName: project.name,
                        developer: project.developer,
                        locality: project.location,
                        city: project.locationDetails && project.locationDetails.city || "",
                        address: project.locationDetails && project.locationDetails.address || "",
                        priceValue: Number(listing.priceValue) || existing.priceValue || 0,
                        priceLabel: listing.priceLabel || existing.priceLabel || "Enquire for price",
                        beds: Number(listing.beds) || existing.beds || 0,
                        baths: Number(listing.baths) || existing.baths || 0,
                        area: Number(listing.area) || existing.area || 0,
                        furnished: listing.furnished || existing.furnished || "",
                        availability: listing.availability || existing.availability || project.listingStatus || "",
                        status: project.listingStatus || existing.status || "",
                        zone: listing.zone || existing.zone || "",
                        label: listing.label || existing.label || "",
                        searchKeywords: listing.searchKeywords || "",
                        image: image || existing.image || "",
                        gallery: gallery.length ? gallery : existing.gallery || (image ? [image] : []),
                        detailUrl: project.detailUrl || "property.html?slug=" + encodeURIComponent(project.slug),
                        configurations: []
                    };
                    if (existingIndex === -1) { PROPERTIES.push(cmsListing); }
                    else { PROPERTIES[existingIndex] = Object.assign({}, PROPERTIES[existingIndex], cmsListing); }
                });
                if (listingGrid) { initListingPage(listingGrid); }
                if (featuredGrid) { initFeatured(featuredGrid); }
                if (luxuryStrip) { initLuxuryStrip(luxuryStrip); }
                if (propertyRoot) { initPropertyPage(propertyRoot); }
            })
            .catch(function () {
                if (listingGrid) { initListingPage(listingGrid); }
                if (featuredGrid) { initFeatured(featuredGrid); }
                if (luxuryStrip) { initLuxuryStrip(luxuryStrip); }
                if (propertyRoot) { initPropertyPage(propertyRoot); }
            });
    });
})();