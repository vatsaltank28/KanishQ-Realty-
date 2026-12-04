(function () {
  "use strict";

  function applyText(selector, text) {
    if (typeof text !== "string" || !text.trim()) return;
    document.querySelectorAll(selector).forEach((element) => {
      element.textContent = text;
    });
  }

  function currentPageSlug() {
    const path = window.location.pathname.toLowerCase();
    const map = {
      "/": "home",
      "/index.html": "home",
      "/buy.html": "buy",
      "/rent.html": "rent",
      "/luxury.html": "luxury",
      "/commercial.html": "commercial",
      "/about.html": "about-us",
      "/contact.html": "contact"
    };
    return map[path] || "";
  }

  function applyPageContent(page) {
    if (!page || !page.content) return;
    const content = page.content;

    // Update only the page's existing primary heading and introductory copy.
    const headingSelectors = {
      home: ".hero-content h1",
      buy: ".page-banner h1",
      rent: ".page-banner h1",
      luxury: ".page-banner h1",
      commercial: ".page-banner h1",
      "about-us": ".about-hero h1",
      contact: ".contact-split h1"
    };
    const introSelectors = {
      home: ".hero-content .hero-tagline",
      buy: ".page-banner .container > p",
      rent: ".page-banner .container > p",
      luxury: ".page-banner .container > p",
      commercial: ".page-banner .container > p",
      "about-us": ".about-hero .container > p",
      contact: ".contact-split > div:first-child > p"
    };

    const slug = page.slug;
    if (headingSelectors[slug]) applyText(headingSelectors[slug], content.heading);
    if (introSelectors[slug]) applyText(introSelectors[slug], content.body);

    if (content.seoTitle) document.title = content.seoTitle;
    if (content.seoDescription) {
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.setAttribute("content", content.seoDescription);
    }
  }

  async function loadCmsPage() {
    const slug = currentPageSlug();
    if (!slug) return;
    try {
      const response = await fetch("/api/pages/" + encodeURIComponent(slug), {
        credentials: "same-origin",
        cache: "no-store"
      });
      if (!response.ok) return; // No published CMS override: retain the designed HTML.
      const data = await response.json();
      if (data && data.page) applyPageContent(data.page);
    } catch (error) {
      // Keep the original public page working if the CMS API is unavailable.
    }
  }

  async function initialize() {
    try {
      const response = await fetch("/api/settings", {
        credentials: "same-origin",
        cache: "no-store"
      });
      if (response.ok) {
        const data = await response.json();
        const settings = data.settings || {};
        const website = settings.website || {};
        const footer = settings.footer || {};
        const navigation = settings.navigation || {};
        if (website.websiteName) {
          document.title = document.title.replace(/KanishQ Realty/g, website.websiteName);
        }
        if (website.logo) {
          document.querySelectorAll(".brand img").forEach((image) => {
            image.src = "/" + website.logo.replace(/^\/+/, "");
          });
        }
        if (footer.description) applyText(".footer-description", footer.description);
        if (footer.copyright) applyText(".footer-bottom-meta p", footer.copyright);
        if (footer.disclaimer) applyText(".footer-bottom > p", footer.disclaimer);
        if (footer.address) applyText(".footer-location span:last-child", footer.address);
        if (Array.isArray(navigation.items)) {
          document.querySelectorAll(".main-navigation .nav-links").forEach((list) => {
            list.innerHTML = navigation.items
              .filter((item) => item.enabled !== false)
              .map((item) =>
                `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a></li>`
              ).join("");
          });
        }
        const homepage = settings.homepage || {};
        if (document.querySelector(".hero-section") && homepage.heading) {
          applyText(".hero-content h1", homepage.heading);
        }
        if (document.querySelector(".hero-section") && homepage.subtitle) {
          applyText(".hero-content .hero-tagline", homepage.subtitle);
        }
        if (document.querySelector(".hero-section") && homepage.desktopImage) {
          const image = document.querySelector(".hero-bg img");
          if (image) image.src = homepage.desktopImage;
        }
        if (document.querySelector(".hero-section") && homepage.mobileImage) {
          const source = document.querySelector(".hero-bg picture source");
          if (source) source.srcset = homepage.mobileImage;
        }
      }
    } catch (error) {
      // Public pages remain usable when settings cannot be loaded.
    }

    await loadCmsPage();
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    }[char]));
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();