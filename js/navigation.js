/* =====================================================
   KANISHQ REALTY — NAVIGATION
   Mobile menu open/close and active-link highlighting.
   ===================================================== */

(function () {
    "use strict";

    document.addEventListener("DOMContentLoaded", function () {
        var toggle = document.querySelector(".nav-toggle");
        var menu = document.getElementById("main-menu");

        /* ---- Mobile menu ---- */
        if (toggle && menu) {
            toggle.addEventListener("click", function () {
                var isOpen = menu.classList.toggle("is-open");
                toggle.setAttribute("aria-expanded", String(isOpen));
                toggle.textContent = isOpen ? "✕" : "☰";
            });

            // Close the menu after a link is tapped
            menu.addEventListener("click", function (event) {
                if (event.target.closest("a")) {
                    menu.classList.remove("is-open");
                    toggle.setAttribute("aria-expanded", "false");
                    toggle.textContent = "☰";
                }
            });

            // Close with the Escape key
            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && menu.classList.contains("is-open")) {
                    menu.classList.remove("is-open");
                    toggle.setAttribute("aria-expanded", "false");
                    toggle.textContent = "☰";
                    toggle.focus();
                }
            });
        }

        /* ---- Active link: matches the current file name ----
           property.html is not a menu item, so we highlight nothing there. */
        var current = window.location.pathname.split("/").pop() || "index.html";
        document.querySelectorAll(".nav-links a").forEach(function (link) {
            var target = link.getAttribute("href");
            var isActive = target === current;
            link.classList.toggle("active", isActive);
            if (isActive) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        });
    });
})();
