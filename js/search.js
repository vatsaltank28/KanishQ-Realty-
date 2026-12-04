/* =====================================================
   KANISHQ REALTY — HOME PAGE SEARCH PANEL
   Buy / Rent / Sell switch, then sends the visitor to the
   right page with the chosen filters in the web address.
   ===================================================== */

(function () {
    "use strict";

    // Budget ranges are "min-max" in rupees (blank max = no limit)
    var BUDGETS = {
        buy: [
            ["", "Any budget"],
            ["0-10000000", "Under ₹1 Cr"],
            ["10000000-20000000", "₹1 Cr – ₹2 Cr"],
            ["20000000-50000000", "₹2 Cr – ₹5 Cr"],
            ["50000000-100000000", "₹5 Cr – ₹10 Cr"],
            ["100000000-", "₹10 Cr +"]
        ],
        rent: [
            ["", "Any budget"],
            ["0-30000", "Under ₹30,000 / mo"],
            ["30000-60000", "₹30,000 – ₹60,000 / mo"],
            ["60000-100000", "₹60,000 – ₹1 L / mo"],
            ["100000-", "₹1 L / mo +"]
        ]
    };

    var TYPES = {
        buy:  ["Apartment", "Villa", "Penthouse", "Independent House", "Land/Plot"],
        rent: ["Apartment", "Commercial Space"],
        sell: ["Apartment", "Villa", "Penthouse", "Independent House", "Land/Plot"]
    };

    function fillSelect(select, options, valueIsPair) {
        select.innerHTML = options.map(function (item) {
            var value = valueIsPair ? item[0] : item;
            var label = valueIsPair ? item[1] : item;
            return '<option value="' + value + '">' + label + "</option>";
        }).join("");
    }

    document.addEventListener("DOMContentLoaded", function () {
        var form = document.getElementById("hero-search");
        if (!form) { return; }

        var mode = "buy";
        var typeSelect = document.getElementById("search-type");
        var budgetSelect = document.getElementById("search-budget");
        var budgetLabel = document.getElementById("search-budget-label");
        var locationSelect = document.getElementById("search-location");
        var keywordInput = document.getElementById("search-query");
        var modeButtons = form.querySelectorAll("[data-mode]");

        function applyMode(newMode) {
            mode = newMode;

            modeButtons.forEach(function (btn) {
                var active = btn.getAttribute("data-mode") === mode;
                btn.classList.toggle("is-active", active);
                btn.setAttribute("aria-pressed", String(active));
            });

            // Property type list
            fillSelect(typeSelect, [""].concat(TYPES[mode]).map(function (t) { return t; }), false);
            typeSelect.options[0].textContent = "Any type";

            // Budget list ("sell" uses the buy ranges as an expected price)
            fillSelect(budgetSelect, BUDGETS[mode === "rent" ? "rent" : "buy"], true);
            budgetLabel.textContent = mode === "rent" ? "Monthly budget" : (mode === "sell" ? "Expected price" : "Price range");
        }

        modeButtons.forEach(function (btn) {
            btn.addEventListener("click", function () {
                applyMode(btn.getAttribute("data-mode"));
            });
        });

        form.addEventListener("submit", function (event) {
            event.preventDefault();

            var params = new URLSearchParams();
            // "Mumbai" means all areas, so it is not sent as a filter
            if (locationSelect.value && locationSelect.value !== "Mumbai") {
                params.set("location", locationSelect.value);
            }
            if (keywordInput && keywordInput.value.trim()) {
                params.set("q", keywordInput.value.trim());
            }
            if (typeSelect.value) { params.set("type", typeSelect.value); }
            if (budgetSelect.value) { params.set("budget", budgetSelect.value); }

            var query = params.toString() ? "?" + params.toString() : "";

            if (mode === "buy") {
                window.location.href = "buy.html" + query;
            } else if (mode === "rent") {
                window.location.href = "rent.html" + query;
            } else {
                // Selling: take the owner to the enquiry form
                window.location.href = "contact.html?interest=sell";
            }
        });

        applyMode("buy");
    });
})();
