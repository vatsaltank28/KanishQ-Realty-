(function () {
    "use strict";

    var INTERACTIVE_EFFECTS_ENABLED = true;
    var REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!INTERACTIVE_EFFECTS_ENABLED || REDUCED_MOTION) {
        return;
    }

    var TARGET_SELECTOR = "a[href], button, [role='button'], select, input[type='checkbox'], input[type='radio'], input[type='button'], input[type='submit'], input[type='reset'], .property-card, [data-filter-chip], [data-tab-target], [data-lightbox]";
    var EXCLUDED_SELECTOR = "input:not([type]), input[type='text'], input[type='search'], input[type='email'], input[type='tel'], input[type='url'], input[type='password'], input[type='number'], input[type='date'], input[type='datetime-local'], input[type='month'], input[type='week'], input[type='time'], textarea, [contenteditable]:not([contenteditable='false']), [aria-disabled='true'], [inert]";
    var BACKGROUND_SELECTOR = ".hero-section .hero-bg, .page-banner .banner-bg, .luxury-hero .banner-bg, .about-hero .banner-bg, .contact-hero .banner-bg";
    var TRANSITION_KEY = "kanishq-interactive-effect-handoff";
    var pendingTransition = null;
    var lastClick = null;
    var activeBackground = null;
    var activeEffects = null;
    var cleanupTimer = 0;

    function findBackground() {
        return document.querySelector(BACKGROUND_SELECTOR);
    }

    function createEffects(background) {
        var effects = document.createElement("div");
        effects.className = "interactive-background__effects";
        effects.setAttribute("aria-hidden", "true");

        ["glow", "light-sweep", "dust"].forEach(function (name) {
            var layer = document.createElement("span");
            layer.className = "interactive-background__" + name;
            effects.appendChild(layer);
        });

        background.appendChild(effects);
        return effects;
    }

    function triggerBackgroundEffect() {
        var background = findBackground();
        if (!background) {
            return;
        }

        var image = background.querySelector("img");
        if (!image) {
            return;
        }

        if (cleanupTimer) {
            window.clearTimeout(cleanupTimer);
        }

        var effects = background.querySelector(".interactive-background__effects");
        if (!effects) {
            effects = createEffects(background);
        }

        background.classList.remove("interactive-background--active");
        image.classList.remove("interactive-background--active");
        effects.classList.remove("is-active");
        void effects.offsetWidth;

        background.classList.add("interactive-background--active");
        image.classList.add("interactive-background--active");
        effects.classList.add("is-active");

        activeBackground = background;
        activeEffects = effects;
        cleanupTimer = window.setTimeout(function () {
            if (activeBackground) {
                activeBackground.classList.remove("interactive-background--active");
                var activeImage = activeBackground.querySelector("img");
                if (activeImage) {
                    activeImage.classList.remove("interactive-background--active");
                }
            }

            if (activeEffects) {
                activeEffects.remove();
            }

            activeBackground = null;
            activeEffects = null;
            cleanupTimer = 0;
        }, 1550);
    }

    function shouldHandoffAnchor(link, event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.hasAttribute("download") || (link.target && link.target.toLowerCase() !== "_self")) {
            return false;
        }

        var destination = new URL(link.href, window.location.href);
        if (destination.origin !== window.location.origin) {
            return false;
        }

        var changesOnlyHash = destination.pathname === window.location.pathname
            && destination.search === window.location.search
            && destination.hash !== window.location.hash;
        return !changesOnlyHash;
    }

    function storeTransitionEffect() {
        if (pendingTransition === null) {
            return;
        }

        try {
            window.sessionStorage.setItem(TRANSITION_KEY, String(pendingTransition));
        } catch (error) {
            console.warn("Could not carry the background effect across page navigation.", error);
        }
    }

    function restoreTransitionEffect() {
        var handoff;
        try {
            handoff = window.sessionStorage.getItem(TRANSITION_KEY);
            if (handoff !== null) {
                window.sessionStorage.removeItem(TRANSITION_KEY);
            }
        } catch (error) {
            console.warn("Could not restore the background effect after page navigation.", error);
            return;
        }

        if (!handoff) {
            return;
        }

        var createdAt = Number(handoff);
        var age = Date.now() - createdAt;
        if (!Number.isFinite(createdAt) || age < 0 || age > 2500) {
            return;
        }

        triggerBackgroundEffect();
    }

    document.addEventListener("click", function (event) {
        pendingTransition = null;
        lastClick = null;
        if (event.button !== 0 || !(event.target instanceof Element)) {
            return;
        }

        var target = event.target.closest(TARGET_SELECTOR);
        if (!target || target.closest(EXCLUDED_SELECTOR) || target.matches(":disabled")) {
            return;
        }

        triggerBackgroundEffect();
        lastClick = {
            target: target,
            timestamp: Date.now()
        };

        var link = target.closest("a[href]");
        if (link && shouldHandoffAnchor(link, event)) {
            pendingTransition = Date.now();
            storeTransitionEffect();
        }
    }, true);

    document.addEventListener("submit", function (event) {
        var submitter = event.submitter;
        if (!submitter || !lastClick || lastClick.target !== submitter || Date.now() - lastClick.timestamp > 2000) {
            return;
        }

        pendingTransition = Date.now();
        storeTransitionEffect();
    }, true);

    window.addEventListener("pagehide", storeTransitionEffect);
    restoreTransitionEffect();
})();
