(function () {
  "use strict";
  const params = new URLSearchParams(window.location.search);
  const slug = params.get("slug");
  if (!slug) return;

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
    }[char]));
  }
  function resolveImageUrl(value) {
    if (!value) return "";
    const text=String(value).trim();
    if (/^(?:https?:\/\/|data:image\/|blob:)/i.test(text)) return text;
    return "/" + text.replace(/^\/+/, "").replace(/^admin\//, "");
  }
  function formatIndianPrice(value) {
    if (value >= 10000000) return (value / 10000000).toFixed(2).replace(/0+$/, "").replace(/\.$/, "") + " Cr";
    if (value >= 100000) return (value / 100000).toFixed(2).replace(/0+$/, "").replace(/\.$/, "") + " L";
    return Number(value).toLocaleString("en-IN");
  }
  function section(id, eyebrow, title, description, body) {
    if (!body) return "";
    return `<section id="${id}" class="cms-pearl-section"><div class="container"><div class="cms-pearl-heading"><p class="eyebrow">${escapeHtml(eyebrow)}</p><h2>${escapeHtml(title)}</h2>${description ? `<p>${escapeHtml(description)}</p>` : ""}</div>${body}</div></section>`;
  }
  async function loadProject() {
    let response;
    let project;
    if (params.get("preview") === "1") {
      const session = await fetch("/api/admin/session", { credentials:"same-origin" }).then((item) => item.json());
      if (!session.authenticated) {
        window.location.href = "/admin/";
        return;
      }
      response = await fetch("/api/admin/projects/" + encodeURIComponent(slug), { credentials:"same-origin" });
      if (!response.ok) throw new Error("Project not found.");
      project = (await response.json()).project.content;
      project.slug = slug;
    } else {
      response = await fetch("/api/projects/" + encodeURIComponent(slug));
      if (!response.ok) throw new Error("Published project not found.");
      project = (await response.json()).project;
      project.slug = slug;
    }
    render(project);
  }
  function render(project) {
    const name = project.name || "";
    const location = project.locationDetails || {};
    const locationText = [location.locality, location.city, location.state].filter(Boolean).join(", ");
    const address = location.address || project.address || [location.area, locationText, location.pinCode].filter(Boolean).join(", ");
    const heroImage = project.hero && (project.hero.desktopImage || project.hero.image) || ((project.gallery || [])[0] && project.gallery[0].image);
    const mobileHeroImage = project.hero && project.hero.mobileImage;
    const gallery = project.gallery || [];
    const configurations = project.configurations || [];
    const amenities = project.amenities || [];
    const highlights = project.highlights || [];
    const connectivity = project.connectivity || [];
    const details = project.details || [];
    const documents = project.protectedDocuments || (project.documents || []).map((item) => ({
      id:item.mediaId, title:item.title, category:item.category
    })).filter((item) => item.id);
    const floorPlans = (project.floorPlans || []).filter((item) => item.image);

    document.title = (project.seo && project.seo.title) || (name ? name + " — KanishQ Realty" : "Property — KanishQ Realty");
    const description = document.querySelector('meta[name="description"]');
    if (description && project.seo && project.seo.description) description.setAttribute("content", project.seo.description);

    const configurationsBody = configurations.length ? `<div class="cms-pearl-grid">${configurations.map((item) => {
      const areas = (item.areas || []).map((area) => Number(area.value).toLocaleString("en-IN") + " " + (area.unit || "sq ft"));
      return `<article class="cms-pearl-card"><h3>${escapeHtml(item.name)}</h3>${areas.length ? `<p>${escapeHtml(areas.join(" · "))}</p>` : ""}${item.priceLabel || item.startingPrice ? `<strong>${escapeHtml(item.priceLabel || "₹ " + formatIndianPrice(item.startingPrice))}</strong>` : ""}${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}</article>`;
    }).join("")}</div>` : `<div class="cms-pearl-empty">Configurations will appear here</div>`;
    const amenitiesBody = amenities.length ? `<div class="cms-pearl-grid">${amenities.map((item) => `<article class="cms-pearl-card">${item.image?`<img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.name||"Amenity")}" style="width:100%;height:180px;object-fit:cover;border-radius:10px;margin-bottom:12px">`:""}<h3>${escapeHtml(item.name)}</h3>${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}</article>`).join("")}</div>` : `<div class="cms-pearl-empty">Amenities will appear here</div>`;
    const galleryBody = gallery.length ? `<div class="cms-pearl-gallery">${gallery.map((item, index) => `<button type="button" data-cms-gallery="${escapeHtml(resolveImageUrl(item.image))}" aria-label="Enlarge project image ${index + 1}"><img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.caption || name || "Project image")}" loading="lazy" onerror="this.style.display='none'"></button>`).join("")}</div>` : `<div class="cms-pearl-empty">Project gallery images will appear here</div>`;
    const highlightBody = highlights.length ? `<div class="cms-pearl-grid">${highlights.map((item) => `<article class="cms-pearl-card">${item.title ? `<strong>${escapeHtml(item.title)}</strong>` : ""}${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}</article>`).join("")}</div>` : "";
    const connectivityBody = connectivity.length ? `<div class="cms-pearl-grid">${connectivity.map((item) => `<article class="cms-pearl-card"><h3>${escapeHtml(item.title)}</h3>${item.distance || item.description ? `<p>${escapeHtml([item.distance,item.description].filter(Boolean).join(" · "))}</p>` : ""}</article>`).join("")}</div>` : `<div class="cms-pearl-empty">Connectivity information will appear here</div>`;
    const detailsBody = details.length ? `<dl class="cms-pearl-details">${details.map((item) => `<div><dt>${escapeHtml(item.label)}</dt><dd>${escapeHtml(item.value)}</dd></div>`).join("")}</dl>` : `<div class="cms-pearl-empty">Project details will appear here</div>`;
    const enquiryHeading = project.enquiry?.heading || "Enquire about " + (name || "this project");
    const enquiryBody = `<div class="cms-pearl-card"><p>${escapeHtml(project.enquiry?.text || "Share your details and our team will follow up with you.")}</p><form id="cms-project-enquiry-form" data-project-slug="${escapeHtml(project.slug||slug)}" data-validate novalidate>
      <div class="form-field"><label for="cms-enquiry-name">Full Name</label><input class="input" type="text" id="cms-enquiry-name" name="fullName" autocomplete="name" required><span class="field-error" id="cms-enquiry-name-error" role="alert"></span></div>
      <div class="form-field"><label for="cms-enquiry-phone">Phone Number</label><input class="input" type="tel" id="cms-enquiry-phone" name="phone" autocomplete="tel" required><span class="field-error" id="cms-enquiry-phone-error" role="alert"></span></div>
      <div class="form-field"><label for="cms-enquiry-email">Email <span>(optional)</span></label><input class="input" type="email" id="cms-enquiry-email" name="email" autocomplete="email"><span class="field-error" id="cms-enquiry-email-error" role="alert"></span></div>
      <div class="form-field"><label for="cms-enquiry-message">Your Enquiry</label><textarea class="input" id="cms-enquiry-message" name="message" rows="4" required>I would like details about ${escapeHtml(name)}.</textarea><span class="field-error" id="cms-enquiry-message-error" role="alert"></span></div>
      <div class="form-field"><label class="check-row" for="cms-enquiry-consent"><input type="checkbox" id="cms-enquiry-consent" name="consent" required><span class="consent-note">I agree to be contacted about this project enquiry.</span></label><span class="field-error" id="cms-enquiry-consent-error" role="alert"></span></div>
      <button class="btn btn-primary" type="submit">Submit Enquiry</button><div class="form-status" role="status" aria-live="polite"></div></form></div>`;
    const floorPlanImagesBody = floorPlans.length
      ? `<div class="cms-pearl-gallery">${floorPlans.map((item)=>`<button type="button"><img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.title||"Floor plan")}" loading="lazy"></button>`).join("")}</div>`
      : "";
    const documentsBody = documents.length
      ? `<div id="cms-floorplan-gate" data-floorplan-gate></div>`
      : "";
    const plansBody = [floorPlanImagesBody, documentsBody].filter(Boolean).join("");
    const mapUrl = location.mapsUrl || "";
    const locationBody = `<div class="cms-pearl-location"><div class="cms-pearl-map">${mapUrl && mapUrl.includes("google.com") ? `<iframe src="${escapeHtml(mapUrl)}" title="Map for ${escapeHtml(name||"project")}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>` : "Map preview"}</div><div class="cms-pearl-address-card"><h3>${escapeHtml(name||"Project")}</h3><p>${escapeHtml(address||"Property address will appear here")}</p>${mapUrl ? `<a class="btn btn-primary" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener">View location</a>` : ""}</div></div>`;

    const root = document.getElementById("property-root");
    if (!root) return;
    root.innerHTML = `<div class="cms-pearl-page">
      <nav class="cms-pearl-breadcrumb container" aria-label="Breadcrumb"><a href="index.html">Home</a><span>/</span><a href="buy.html">Buy</a>${name ? `<span>/</span><span>${escapeHtml(name)}</span>` : ""}</nav>
      ${name || heroImage || project.hero || project.tagline ? `<section class="cms-pearl-hero" ${heroImage ? `style="background-image:url('${escapeHtml(resolveImageUrl(heroImage))}')"`: ""}><div class="container cms-pearl-hero-content">${project.developer || locationText ? `<p class="cms-pearl-eyebrow">${escapeHtml(project.developer||"")}${project.developer && locationText ? " · " : ""}${escapeHtml(locationText)}</p>` : ""}${project.hero && project.hero.title || name ? `<h1>${escapeHtml(project.hero?.title||name)}</h1>` : ""}${project.hero?.subtitle||project.tagline ? `<p class="cms-pearl-subtitle">${escapeHtml(project.hero?.subtitle||project.tagline)}</p>` : ""}${address ? `<p class="cms-pearl-address">${escapeHtml(address)}</p>` : ""}<div class="cms-pearl-actions">${project.hero?.ctaLabel||name ? `<a class="btn btn-primary" href="#cms-enquiry">${escapeHtml(project.hero?.ctaLabel||"Enquire now")}</a>` : ""}</div></div></section>` : ""}
      ${section("cms-overview","The project",project.overview?.heading||"Project overview",project.overview?.text||project.shortDescription||"Project information will appear here.",highlightBody)}
      ${section("cms-configurations","Configurations","Residences for different ways of living","",configurationsBody)}
      ${section("cms-amenities","Everyday amenities","Spaces to unwind, gather and recharge","",amenitiesBody)}
      ${section("cms-gallery","Project gallery",(name ? name+" in view":"Project gallery"),"Select an image to enlarge it.",galleryBody)}
      ${section("cms-floorplans","Plans and documents","Project floor plans","",plansBody || `<div class="cms-pearl-empty">Floor plans and documents will appear here</div>`)}
      ${section("cms-location","The address",locationText||name||"Location",address||"Property address will appear here",locationBody)}
      ${section("cms-connectivity","Getting around","Connected to key routes","",connectivityBody)}
      ${section("cms-details","At a glance","Project details","",detailsBody)}
      ${section("cms-enquiry","Get in touch",enquiryHeading,"",enquiryBody)}
    </div>`;

    const enquiryForm = document.getElementById("cms-project-enquiry-form");
    if (enquiryForm && window.KANISHQ_FORMS) window.KANISHQ_FORMS.initialize(enquiryForm);

    if (params.get("preview") === "1") {
      const notice=document.createElement("div");
      notice.style.cssText="position:fixed;z-index:30;right:18px;bottom:18px;padding:10px 14px;border-radius:8px;background:#17324d;color:#fff";
      notice.textContent="Preview only — this project is not necessarily published.";
      document.body.appendChild(notice);
    }

    if (window.KANISHQ_FLOORPLAN_GATE) {
      const gateContainer=document.getElementById("cms-floorplan-gate");
      if(gateContainer){
        const gateProject={
          id:project.slug||slug,
          title:name,
          projectName:name,
          locality:location.locality||location.area||"",
          city:location.city||"",
          location:address,
          protectedDocuments:documents,
          configurations:(configurations||[]).map((item)=>item.name).filter(Boolean)
        };
        window.KANISHQ_FLOORPLAN_GATE.initialize(gateContainer,gateProject);
      }
    }

    const heroElement=document.querySelector(".cms-pearl-hero");
    if(heroElement){
      const desktopUrl=resolveImageUrl(project.hero?.desktopImage||project.hero?.image||"");
      const mobileUrl=resolveImageUrl(project.hero?.mobileImage||desktopUrl);
      const updateResponsiveHero=()=>{
        heroElement.style.backgroundImage=window.matchMedia("(max-width: 767px)").matches
          ? `url('${mobileUrl}')`
          : `url('${desktopUrl}')`;
      };
      updateResponsiveHero();
      window.matchMedia("(max-width: 767px)").addEventListener("change",updateResponsiveHero);
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    loadProject().catch((error) => {
      const root=document.getElementById("property-root");
      if(root) root.innerHTML=`<div class="container" style="padding:40px 0"><h1>Project unavailable</h1><p>${escapeHtml(error.message)}</p></div>`;
    });
  });
})();