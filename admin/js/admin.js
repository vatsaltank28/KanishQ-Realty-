(function () {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  let currentProject = null;
  let projectsPage = 1;
  let currentCoverImage = "";
  let unsavedChanges = false;
  let currentWizardStep = 0;
  const completedWizardSteps = new Set();
  let knownEnquiryIds = null;
  const ENQUIRY_READ_KEY = "kanishq.cms.read-enquiry-ids.v1";
  let unreadEnquiryIds = new Set();
  try {
    const savedReadIds = JSON.parse(localStorage.getItem(ENQUIRY_READ_KEY) || "[]");
    if (Array.isArray(savedReadIds)) window.__kanishqReadEnquiryIds = new Set(savedReadIds.map(String));
  } catch (_) {}
  const readEnquiryIds = window.__kanishqReadEnquiryIds || new Set();
  let enquiryPollTimer = null;
  let enquiryPollBusy = false;
  let enquiryAudioContext = null;
  let enquirySoundUnlocked = false;

  async function api(url, options = {}) {
    const response = await fetch(url, Object.assign({ credentials: "same-origin" }, options));
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data.error || (data.errors ? Object.values(data.errors)[0] : "Request failed"));
    return data;
  }

  function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2600);
  }

  // Browsers require a user gesture before audio can play. Unlock audio on the
  // first interaction with the CMS, then play a short local alert for new enquiries.
  function unlockEnquirySound() {
    if (enquirySoundUnlocked) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      enquiryAudioContext = enquiryAudioContext || new AudioContextClass();
      if (enquiryAudioContext.state === "suspended") enquiryAudioContext.resume();
      enquirySoundUnlocked = true;
    } catch (_) {
      enquirySoundUnlocked = false;
    }
  }

  function playEnquirySound() {
    if (!enquirySoundUnlocked || !enquiryAudioContext) return;
    try {
      if (enquiryAudioContext.state === "suspended") enquiryAudioContext.resume();
      const now = enquiryAudioContext.currentTime;
      [0, 0.2].forEach((offset) => {
        const oscillator = enquiryAudioContext.createOscillator();
        const gain = enquiryAudioContext.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(880, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
        oscillator.connect(gain);
        gain.connect(enquiryAudioContext.destination);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.15);
      });
    } catch (_) {
      // Sound is optional; the visual notification remains available.
    }
  }

  window.addEventListener("pointerdown", unlockEnquirySound, { once: true, passive: true });
  window.addEventListener("keydown", unlockEnquirySound, { once: true });

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[char]));
  }

  function resolveImageUrl(value) {
    if (!value) return "";
    const text = String(value).trim();
    if (/^(?:https?:\/\/|data:image\/|blob:)/i.test(text)) return text;
    return "/" + text.replace(/^\/+/, "").replace(/^admin\//, "");
  }

  function showView(name) {
    $$(".view").forEach((view) => view.hidden = true);
    const view = $("#view-" + name);
    if (view) view.hidden = false;
    $$(".nav-item[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === name));
    $("#page-title").textContent = ({
      dashboard:"Dashboard", projects:"Projects", editor:"Project editor", media:"Media Library",
      enquiries:"Enquiries", floorplans:"Floor Plans", documents:"Documents & Brochures",
      amenities:"Amenities", configurations:"Property Configurations", pages:"Website Pages",
      homepage:"Homepage Management", navigation:"Navigation", footer:"Footer",
      settings:"Website Settings", account:"Admin Account", backup:"Backup"
    })[name] || name;
  }

  async function loadDashboard() {
    showView("dashboard");
    const data = await api("/api/admin/dashboard");
    const s = data.statistics;
    $("#view-dashboard").innerHTML = `
      <div class="stats-grid">
        ${stat("Total projects", s.totalProjects)}${stat("Published", s.publishedProjects)}
        ${stat("Drafts", s.draftProjects)}${stat("Trashed", s.trashedProjects)}${stat("Enquiries", s.totalEnquiries)}${stat("New enquiries", s.newEnquiries)}
      </div>
      <div class="analytics-grid">
        <div class="panel"><h2>Project status</h2><p>${s.publishedProjects} published · ${s.draftProjects} draft</p></div>
        <div class="panel"><h2>Enquiry activity</h2><p>${s.newEnquiries} new · ${Math.max(0,(s.totalEnquiries||0)-(s.newEnquiries||0))} other</p></div>
      </div>
      <div class="panel"><h2>Quick actions</h2><div class="actions">
        <button class="btn primary" data-view-action="editor">Add new project</button>
        <button class="btn secondary" data-view-action="projects">Manage projects</button>
        <button class="btn secondary" data-view-action="enquiries">View enquiries</button>
        <button class="btn secondary" data-view-action="media">Upload media</button>
        <a class="btn secondary" href="/" target="_blank" rel="noopener">Preview website</a>
      </div></div>
      <div class="panel"><h2>Recently updated projects</h2>
        ${table(data.recentProjects, false)}
      </div>`;
  }

  function stat(label, value) {
    return `<article class="stat-card"><span>${label}</span><strong>${value}</strong></article>`;
  }

  function table(projects, full = true) {
    if (!projects.length) return `<div class="empty"><img src="/assets/dashboard-images/empty-states/empty-projects.png" alt=""><strong>No projects found</strong></div>`;
    return `<div class="table-wrap"><table class="table"><thead><tr><th>Project</th><th>Location</th><th>Status</th><th>Updated</th>${full ? "<th>Actions</th>" : ""}</tr></thead><tbody>
      ${projects.map((item) => {
        const c = item.content;
        const thumb=c.hero?.desktopImage||c.hero?.image||c.gallery?.[0]?.image||"";
          return `<tr><td><div style="display:flex;align-items:center;gap:10px">${thumb?`<img src="${escapeHtml(resolveImageUrl(thumb))}" alt="" style="width:64px;height:48px;object-fit:cover;border-radius:8px" onerror="this.style.display='none'">`:""}<span><strong>${escapeHtml(c.name)}</strong><br><small>${escapeHtml(c.developer || "")}</small></span></div></td>
          <td>${escapeHtml(c.location || "")}</td><td><span class="status ${item.status}">${item.status}</span></td>
          <td>${new Date(item.updatedAt).toLocaleDateString("en-IN")}</td>
          ${full ? `<td><div class="actions">
            <button data-edit="${item.slug}">Edit</button><button data-preview="${item.slug}">Preview</button>
            ${item.status === "published"
              ? `<button data-unpublish="${item.slug}">Unpublish</button>`
              : `<button data-publish="${item.slug}">Publish</button>`}
            <button data-duplicate="${item.slug}">Duplicate</button><button data-delete="${item.slug}">Delete</button>
          </div></td>` : ""}</tr>`;
      }).join("")}</tbody></table></div>`;
  }

  async function loadProjects(page = 1) {
    projectsPage = page;
    showView("projects");
    const search = $("#project-search")?.value || "";
    const status = $("#project-status")?.value || "";
    const category = $("#project-category")?.value || "";
    const location = $("#project-location")?.value || "";
    const featured = $("#project-featured")?.value || "";
    const [data,dashboard]=await Promise.all([
      api(`/api/admin/projects?page=${page}&pageSize=20&search=${encodeURIComponent(search)}&status=${status}&category=${encodeURIComponent(category)}&location=${encodeURIComponent(location)}&featured=${featured}`),
      api("/api/admin/dashboard")
    ]);
    const s=dashboard.statistics;
    $("#view-projects").innerHTML = `
      <div class="stats-grid"><article class="stat-card"><span>All Properties</span><strong>${s.totalProjects}</strong></article><article class="stat-card"><span>Published</span><strong>${s.publishedProjects}</strong></article><article class="stat-card"><span>Draft</span><strong>${s.draftProjects}</strong></article></div>
      <div class="toolbar"><div class="filters">
        <input id="project-search" class="field" placeholder="Search projects" value="${escapeHtml(search)}">
        <select id="project-status" class="field"><option value="">All statuses</option><option value="draft" ${status==="draft"?"selected":""}>Draft</option><option value="published" ${status==="published"?"selected":""}>Published</option></select>
        <input id="project-category" class="field" placeholder="Category" value="${escapeHtml(category)}">
        <input id="project-location" class="field" placeholder="Location" value="${escapeHtml(location)}">
        <select id="project-featured" class="field"><option value="">Any feature</option><option value="yes" ${featured==="yes"?"selected":""}>Featured</option><option value="no" ${featured==="no"?"selected":""}>Not featured</option></select>
      </div><button class="btn primary" id="add-project">+ Add New Project</button></div>
      <div class="panel">${table(data.projects, true)}
      <div class="actions" style="justify-content:flex-end;margin-top:12px">
        <button id="prev-page" ${data.pagination.page<=1?"disabled":""}>Previous</button>
        <span>Page ${data.pagination.page} of ${Math.max(1,data.pagination.pages)}</span>
        <button id="next-page" ${data.pagination.page>=data.pagination.pages?"disabled":""}>Next</button>
      </div></div>`;
    $("#add-project")?.addEventListener("click",()=>openEditor());
    $("#project-search")?.addEventListener("change",()=>loadProjects(1));
    $("#project-status")?.addEventListener("change",()=>loadProjects(1));
    ["project-category","project-location","project-featured"].forEach((id)=>$("#"+id)?.addEventListener("change",()=>loadProjects(1)));
    $("#prev-page")?.addEventListener("click",()=>loadProjects(projectsPage-1));
    $("#next-page")?.addEventListener("click",()=>loadProjects(projectsPage+1));
  }

  // Reusable form-field builders used by the project editor and other CMS screens.
  // Optional placeholders are supported by the redesigned Pearl Providence form.
  function input(name, label, value = "", type = "text", span = "", placeholder = "") {
    const placeholderAttr = placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : "";
    return `<label class="${escapeHtml(span)}">${label}<input class="field" name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${escapeHtml(value)}"${placeholderAttr}></label>`;
  }

  function textarea(name, label, value = "", span = "span-full", placeholder = "") {
    const placeholderAttr = placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : "";
    return `<label class="${escapeHtml(span)}">${label}<textarea class="field" name="${escapeHtml(name)}"${placeholderAttr}>${escapeHtml(value)}</textarea></label>`;
  }

  function editorHtml(c = {}) {
    c.locationDetails = c.locationDetails || {};
    c.projectInfo = c.projectInfo || {};
    c.listing = c.listing || {};
    c.seo = c.seo || {};
    c.contact = c.contact || {};
    c.enquiry = c.enquiry || {};
    c.hero = c.hero || {};
    c.overview = c.overview || {};
    c.gallery = c.gallery || [];
    c.configurations = c.configurations || [];
    c.amenities = c.amenities || [];
    c.highlights = c.highlights || [];
    c.specifications = c.specifications || [];
    c.connectivity = c.connectivity || [];
    c.videos = c.videos || [];
    c.documents = c.documents || [];
    c.details = c.details || [];

    const heroSubtitleValue = c.hero.subtitle || c.tagline || "";
    const sections = [
      ["details","01","Project Details"],
      ["project","02","The Project"],
      ["config","03","Configurations"],
      ["amenities","04","Everyday Amenities"],
      ["gallery","05","Project Gallery"],
      ["plans","06","Plans & Documents"],
      ["address","07","The Address"],
      ["connectivity","08","Getting Around"],
      ["atglance","09","At a Glance"]
    ];
    const categoryOptions = [
      ["buy","Buy"],["rent","Rent"],["luxury","Luxury"],["commercial","Commercial"],
      ["Residential","Residential (legacy)"],["Land/Plot","Land / Plot"],["Rental","Rental (legacy)"]
    ];

    return `
      <div class="pe-editor">
        <header class="pe-editor-topbar">
          <div class="pe-editor-title">
            <p class="eyebrow">${currentProject ? "EDIT PROPERTY" : "NEW PROPERTY"}</p>
            <h2>${escapeHtml(c.name || "New Project")}</h2>
            <p class="pe-editor-subtitle">Enter the project details once. The preview updates as you edit.</p>
          </div>
          <div class="pe-editor-actions">
            <span class="pe-save-indicator"><span class="pe-save-dot"></span><span id="save-status" class="save-status">Draft</span></span>
            <button class="btn secondary" id="save-draft" type="button">Save Draft</button>
            <button class="btn gold" id="publish-project" type="button">Publish</button>
          </div>
        </header>

        <div class="pe-editor-layout">
          <section class="pe-editor-form-column" aria-label="Project information">
            <nav class="setup-nav pe-section-nav" aria-label="Project sections">
              ${sections.map((section,index)=>`
                <button type="button" class="setup-section ${index===0?"active":""}" data-editor-section="${section[0]}">
                  <span class="setup-number">${section[1]}</span>
                  <span class="setup-copy"><strong>${section[2]}</strong><small>${sectionIndexDescription(section[0])}</small></span>
                </button>`).join("")}
            </nav>

            <form id="project-form" class="project-form-center pe-editor-form">
              <section class="project-form-pane active" data-pane="details">
                <div class="pe-pane-heading"><span class="pe-pane-number">01</span><div><p class="eyebrow">PROJECT INFORMATION</p><h3>Project Details</h3></div></div>
                <p class="pe-section-intro">These details appear in the project heading and property information. Use the real project information supplied by the developer.</p>
                <div class="field-grid">
                  ${input("name","Project Name",c.name,"text","","e.g. Pearl Providence")}
                  ${input("slug","Page URL Slug",c.slug,"text","","e.g. pearl-providence")}
                  ${input("developer","Developer / Builder",c.developer,"text","","e.g. Chandiwala Developers")}
                  <label>Property Category
                    <select class="field" name="category">
                      ${categoryOptions.map(([value,label])=>`<option value="${escapeHtml(value)}" ${c.category===value?"selected":""}>${label}</option>`).join("")}
                    </select>
                  </label>
                  ${input("propertyType","Property Type",c.propertyType,"text","","e.g. Residential Apartments")}
                  ${input("area","Locality / Neighbourhood",c.locationDetails.area||c.locationDetails.locality,"text","","e.g. Jogeshwari West")}
                  ${input("city","City",c.locationDetails.city,"text","","e.g. Mumbai")}
                  ${input("state","State",c.locationDetails.state,"text","","e.g. Maharashtra")}
                  ${input("pinCode","PIN Code",c.locationDetails.pinCode,"text","","e.g. 400102")}
                  ${input("tagline","Hero Subtitle",c.tagline||heroSubtitleValue,"text","pe-span-full","e.g. 2, 3 & 4 BHK Balcony Residences")}
                </div>

                <div class="pe-upload-section">
                  <div class="pe-subsection-heading"><div><h4>Hero Images</h4><p>Choose the main project image shown at the top of the website.</p></div></div>
                  <div class="pe-hero-upload-grid">
                    <article class="pe-upload-card">
                      <div class="pe-upload-card-heading"><strong>Desktop Hero Image</strong><span>Desktop</span></div>
                      <input type="file" id="desktop-hero-upload" accept="image/jpeg,image/png,image/webp,image/svg+xml">
                      <div id="desktop-hero-preview" class="hero-image-preview"></div>
                      <div class="image-actions">
                        <button type="button" id="replace-desktop-hero" class="btn secondary">Replace</button>
                        <button type="button" id="remove-desktop-hero" class="btn danger">Remove</button>
                      </div>
                    </article>
                    <article class="pe-upload-card">
                      <div class="pe-upload-card-heading"><strong>Mobile Hero Image</strong><span>Mobile</span></div>
                      <input type="file" id="mobile-hero-upload" accept="image/jpeg,image/png,image/webp,image/svg+xml">
                      <div id="mobile-hero-preview" class="hero-image-preview"></div>
                      <div class="image-actions">
                        <button type="button" id="replace-mobile-hero" class="btn secondary">Replace</button>
                        <button type="button" id="remove-mobile-hero" class="btn danger">Remove</button>
                      </div>
                    </article>
                  </div>
                </div>
              </section>

              <section class="project-form-pane" data-pane="project">
                <div class="pe-pane-heading"><span class="pe-pane-number">02</span><div><p class="eyebrow">PROJECT OVERVIEW</p><h3>The Project</h3></div></div>
                <p class="pe-section-intro">Add the short project paragraph and the four key facts shown in the highlighted row on the project page.</p>
                <div class="field-grid">
                  ${input("overviewHeading","Project Section Heading",c.overview.heading,"text","","e.g. A considered address in Jogeshwari West")}
                  ${textarea("overviewText","Project Description",c.overview.text,"pe-span-full","Write a short paragraph about the project, its towers and the lifestyle it offers.")}
                </div>
                <div class="pe-subsection-heading"><div><h4>Key Facts</h4><p>These become the four highlight cards below the project description.</p></div></div>
                <div class="field-grid pe-facts-grid">
                  ${input("towers","Number of Towers",c.projectInfo.towers,"text","","e.g. 2")}
                  ${input("landArea","Project Land Area",c.projectInfo.landArea,"text","","e.g. Approximately 1.5 acres")}
                  ${input("flatsPerFloor","Flats per Floor",c.projectInfo.flatsPerFloor,"text","","e.g. 4")}
                  ${input("elevators","High-speed Elevators",c.projectInfo.elevators,"text","","e.g. 4")}
                </div>
              </section>

              <section class="project-form-pane" data-pane="config">
                <div class="pe-pane-heading"><span class="pe-pane-number">03</span><div><p class="eyebrow">HOME OPTIONS</p><h3>Configurations</h3></div></div>
                <p class="pe-section-intro">Add one card for each home type. Enter all available carpet-area sizes separated by commas and the starting price.</p>
                <div id="configuration-list">${c.configurations.map(dynamicConfiguration).join("")}</div>
                <button type="button" class="btn secondary pe-add-row" id="add-configuration">+ Add Configuration</button>
              </section>

              <section class="project-form-pane" data-pane="amenities">
                <div class="pe-pane-heading"><span class="pe-pane-number">04</span><div><p class="eyebrow">LIFESTYLE SPACES</p><h3>Everyday Amenities</h3></div></div>
                <p class="pe-section-intro">Add the amenities that belong to this project. Each item can have a name, image and short description.</p>
                <div id="amenity-list">${c.amenities.map(dynamicAmenity).join("")}</div>
                <button type="button" class="btn secondary pe-add-row" id="add-amenity">+ Add Amenity</button>
              </section>

              <section class="project-form-pane" data-pane="gallery">
                <div class="pe-pane-heading"><span class="pe-pane-number">05</span><div><p class="eyebrow">PROJECT PHOTOGRAPHS</p><h3>Project Gallery</h3></div></div>
                <p class="pe-section-intro">Upload the project images that visitors can browse on the website. Add a caption to each image when needed.</p>
                <label class="pe-file-drop" for="image-upload"><span class="pe-file-icon">＋</span><strong>Add Project Images</strong><small>JPG, PNG, WebP or safe SVG · You can select multiple images</small></label>
                <input class="pe-hidden-file" type="file" id="image-upload" accept="image/jpeg,image/png,image/webp,image/svg+xml" multiple>
                <div id="project-media" class="media-grid"></div>
              </section>

              <section class="project-form-pane" data-pane="plans">
                <div class="pe-pane-heading"><span class="pe-pane-number">06</span><div><p class="eyebrow">DOWNLOADABLE MATERIAL</p><h3>Plans & Documents</h3></div></div>
                <p class="pe-section-intro">Upload floor-plan images and protected PDF files. Floor plans and brochures appear as locked documents on the public project page.</p>

                <div class="pe-document-upload-block">
                  <div class="pe-subsection-heading"><div><h4>Floor Plan Images</h4><p>Upload JPG, PNG or WebP floor-plan images.</p></div></div>
                  <label class="pe-file-drop pe-file-drop-compact" for="floorplan-image-upload"><span class="pe-file-icon">＋</span><strong>Add Floor Plan Images</strong><small>Select one or multiple images</small></label>
                  <input class="pe-hidden-file" type="file" id="floorplan-image-upload" accept="image/jpeg,image/png,image/webp,image/svg+xml" multiple>
                  <div id="floorplan-image-grid" class="media-grid"></div>
                </div>

                <div class="pe-document-upload-block">
                  <div class="pe-subsection-heading"><div><h4>Floor Plan PDF or Project Brochure</h4><p>Select the document type first, then choose the PDF file.</p></div></div>
                  <div class="pe-document-upload-controls">
                    <label>Document Type
                      <select id="document-category" class="field">
                        <option value="floorplan">Floor Plan PDF</option>
                        <option value="brochure">Project Brochure</option>
                        <option value="document">Other Project PDF</option>
                      </select>
                    </label>
                    <label class="pe-file-drop pe-file-drop-compact" for="document-upload"><span class="pe-file-icon">＋</span><strong>Add PDF</strong><small>PDF files only · Multiple files supported</small></label>
                    <input class="pe-hidden-file" type="file" id="document-upload" accept="application/pdf,.pdf" multiple>
                  </div>
                  <div id="project-documents"></div>
                </div>
              </section>

              <section class="project-form-pane" data-pane="address">
                <div class="pe-pane-heading"><span class="pe-pane-number">07</span><div><p class="eyebrow">LOCATION & MAP</p><h3>The Address</h3></div></div>
                <p class="pe-section-intro">Enter the address visitors should see and paste the Google Maps embed or share link for this project.</p>
                <div class="field-grid">
                  ${input("locationHeading","Location Heading",c.locationDetails.heading,"text","","e.g. Jogeshwari West, Mumbai")}
                  ${textarea("locationDescription","Address Description",c.locationDetails.description,"pe-span-full","e.g. Behind Millat Hospital, SV Road, Jogeshwari West, Mumbai, Maharashtra – 400102")}
                  ${textarea("address","Full Property Address",c.address||c.locationDetails.address,"pe-span-full","Enter the full address with locality, city, state and PIN code.")}
                  ${input("mapsUrl","Google Maps Link",c.locationDetails.mapsUrl,"url","pe-span-full","Paste the Google Maps share or embed link")}
                </div>
                <div class="pe-map-note">Tip: In Google Maps, open the project location, choose <strong>Share</strong>, then copy the link. For an embedded map, use the link from <strong>Embed a map</strong>.</div>
              </section>

              <section class="project-form-pane" data-pane="connectivity">
                <div class="pe-pane-heading"><span class="pe-pane-number">08</span><div><p class="eyebrow">NEARBY PLACES & ROUTES</p><h3>Getting Around</h3></div></div>
                <p class="pe-section-intro">Add nearby roads, railway or metro stations and other useful destinations. Leave out travel times unless they are confirmed.</p>
                <div id="connectivity-list">${c.connectivity.map(dynamicConnectivity).join("")}</div>
                <button type="button" class="btn secondary pe-add-row" id="add-connectivity">+ Add Nearby Place</button>
              </section>

              <section class="project-form-pane" data-pane="atglance">
                <div class="pe-pane-heading"><span class="pe-pane-number">09</span><div><p class="eyebrow">PROJECT SUMMARY</p><h3>At a Glance</h3></div></div>
                <p class="pe-section-intro">These label-and-value rows appear in the Project Details grid at the bottom of the page. Add only the facts you want visitors to see.</p>
                <div id="details-list">${c.details.map(dynamicDetail).join("")}</div>
                <button type="button" class="btn secondary pe-add-row" id="add-detail">+ Add Project Detail</button>
              </section>
            </form>
          </section>

          <aside class="project-preview-panel pe-preview-panel" aria-label="Live website preview">
            <div class="preview-toolbar pe-preview-toolbar">
              <div><span class="pe-live-dot"></span><strong>Live Preview</strong></div>
              <div class="preview-controls">
                <button type="button" class="preview-device active" data-preview-device="desktop" aria-pressed="true">Desktop</button>
                <button type="button" class="preview-device" data-preview-device="mobile" aria-pressed="false">Mobile</button>
              </div>
            </div>
            <div class="pe-preview-caption">This preview updates while you edit the project details.</div>
            <div id="project-live-preview" class="project-live-preview"></div>
          </aside>
        </div>
      </div>`;
  }

  function sectionIndexDescription(section) {
    return ({
      details:"Name, developer & hero",
      project:"Overview & key facts",
      config:"Home sizes & prices",
      amenities:"Names, images & details",
      gallery:"Project photographs",
      plans:"Floor-plan images & PDFs",
      address:"Full address & Google Maps",
      connectivity:"Nearby places & routes",
      atglance:"Public project facts"
    })[section]||"";
  }
  function tab(name, label, active = false) { return `<button type="button" class="tab ${active?"active":""}" data-tab="${name}">${label}</button>`; }
  function dynamicRow(fields, removeLabel = "Remove") {
    return `<div class="dynamic-row">${fields}<button type="button" class="btn danger" data-remove-row>${removeLabel}</button></div>`;
  }
  function dynamicConfiguration(v={}) {
    return `<div class="dynamic-row configuration-row">
      <input name="configurationName" placeholder="Configuration name" value="${escapeHtml(v.name||"")}">
      <input name="configurationAreas" placeholder="Carpet area" value="${escapeHtml((v.areas||[]).map(a=>a.value).join(", "))}">
      <input name="configurationUnit" placeholder="Area unit" value="${escapeHtml(v.areaUnit||"sq ft")}">
      <input name="configurationPrice" placeholder="Price / starting price" value="${escapeHtml(v.priceLabel||(v.startingPrice?String(v.startingPrice):""))}">
      <input name="configurationMaxPrice" placeholder="Maximum price" value="${escapeHtml(v.maximumPrice||"")}">
      <input name="configurationBedrooms" placeholder="Bedrooms" value="${escapeHtml(v.bhk||v.bedrooms||"")}">
      <input name="configurationBathrooms" placeholder="Bathrooms" value="${escapeHtml(v.bathrooms||"")}">
      <input name="configurationDescription" placeholder="Additional details" value="${escapeHtml(v.description||"")}">
      <button type="button" class="btn danger" data-remove-row>Remove</button>
    </div>`;
  }
  function dynamicAmenity(v={}) { return dynamicRow([
    `<input name="amenityName" placeholder="Amenity name" value="${escapeHtml(v.name||"")}">`,
    `<input name="amenityImage" placeholder="Uploaded image path" value="${escapeHtml(v.image||"")}">`,
    `<input name="amenityDescription" placeholder="Description" value="${escapeHtml(v.description||"")}">`,
    `<input type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" data-amenity-image-upload>`
  ]); }
  function dynamicSpecification(v={}) { return dynamicRow([
    `<input name="specCategory" placeholder="Category" value="${escapeHtml(v.category||"")}">`,
    `<input name="specValue" placeholder="Value" value="${escapeHtml(v.value||"")}"><span></span>`
  ]); }
  function dynamicConnectivity(v={}) { return dynamicRow([
    `<input name="connectivityTitle" placeholder="Place" value="${escapeHtml(v.title||"")}">`,
    `<input name="connectivityDistance" placeholder="Distance" value="${escapeHtml(v.distance||"")}">`,
    `<input name="connectivityDescription" placeholder="Description" value="${escapeHtml(v.description||"")}">`
  ]); }
  function dynamicVideo(v={}) { return dynamicRow([
    `<input name="videoTitle" placeholder="Video title" value="${escapeHtml(v.title||"")}">`,
    `<input name="videoUrl" placeholder="YouTube or video URL" value="${escapeHtml(v.url||"")}">`,
    `<input name="videoDescription" placeholder="Description" value="${escapeHtml(v.description||"")}">`
  ]); }
  function dynamicHighlight(v={}) { return dynamicRow([
    `<input name="highlightTitle" placeholder="Highlight title" value="${escapeHtml(v.title||"")}">`,
    `<input name="highlightDescription" placeholder="Description" value="${escapeHtml(v.description||"")}">`,
    `<input name="highlightImage" placeholder="Image path" value="${escapeHtml(v.image||"")}">`
  ]); }
  function dynamicDetail(v={}) { return dynamicRow([
    `<input name="detailLabel" placeholder="Detail label" value="${escapeHtml(v.label||"")}">`,
    `<input name="detailValue" placeholder="Detail value" value="${escapeHtml(v.value||"")}"><span></span>`
  ]); }

  function renderProjectPlanLists() {
    const floorPlanGrid = $("#floorplan-image-grid");
    const documentsGrid = $("#project-documents");
    const floorPlans = currentProject?.content?.floorPlans || [];
    const documents = currentProject?.content?.documents || [];

    if (floorPlanGrid) {
      floorPlanGrid.innerHTML = floorPlans.length ? floorPlans.map((item) => `
        <article class="media-card">
          <img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.title || "Floor plan")}" onerror="this.style.display='none'">
          <div class="media-body">
            <strong>${escapeHtml(item.title || "Floor plan")}</strong><br>
            <a class="btn secondary" href="${escapeHtml(resolveImageUrl(item.image))}" target="_blank" rel="noopener">Open larger</a>
            ${item.mediaId ? `<button type="button" class="btn danger" data-remove-floorplan="${escapeHtml(item.mediaId)}">Remove from project</button>` : ""}
          </div>
        </article>`).join("") : `<div class="empty">No floor-plan images added yet.</div>`;
    }

    if (documentsGrid) {
      documentsGrid.innerHTML = documents.length ? documents.map((item) => `
        <article class="media-card pe-document-card">
          <div class="pe-document-file-icon">PDF</div>
          <div class="media-body">
            <strong>${escapeHtml(item.title || "Project document")}</strong>
            <span class="pe-document-category">${escapeHtml(item.category === "floorplan" ? "Floor Plan PDF" : item.category === "brochure" ? "Project Brochure" : "Project Document")}</span>
            ${item.mediaId ? `<button type="button" class="btn danger" data-remove-project-document="${escapeHtml(item.mediaId)}">Remove from project</button>` : ""}
          </div>
        </article>`).join("") : `<div class="empty">No PDFs uploaded for this project yet.</div>`;
    }
  }

  async function openEditor(slug) {
    showView("editor");
    currentProject = slug ? (await api("/api/admin/projects/" + slug)).project : null;
    const c = currentProject ? currentProject.content : { featured:false, category:"buy", locationDetails:{}, projectInfo:{}, seo:{}, contact:{}, enquiry:{} };
    currentCoverImage = c.hero && c.hero.image || "";
    $("#view-editor").innerHTML = editorHtml(c);
    bindEditor();
    const desktop=c.hero.desktopImage||c.hero.image||"";
    const mobile=c.hero.mobileImage||"";
    if(desktop&&$("#desktop-hero-preview")) $("#desktop-hero-preview").innerHTML=`<img src="${escapeHtml(resolveImageUrl(desktop))}" alt="Desktop hero"><span>Desktop hero</span>`;
    if(mobile&&$("#mobile-hero-preview")) $("#mobile-hero-preview").innerHTML=`<img src="${escapeHtml(resolveImageUrl(mobile))}" alt="Mobile hero"><span>Mobile hero</span>`;
    renderProjectPlanLists();
    if (slug) await loadEditorMedia(slug);
  }

  function bindEditor() {
    [["highlight","highlight-list",dynamicHighlight],["configuration","configuration-list",dynamicConfiguration],["amenity","amenity-list",dynamicAmenity],["specification","specification-list",dynamicSpecification],["connectivity","connectivity-list",dynamicConnectivity],["video","video-list",dynamicVideo],["detail","details-list",dynamicDetail]].forEach(([name,list,renderer]) => {
      $("#add-" + name)?.addEventListener("click", () => $("#" + list).insertAdjacentHTML("beforeend", renderer()));
    });
    $$(".setup-section").forEach((button)=>button.addEventListener("click",()=>{
      $$(".setup-section").forEach((item)=>item.classList.remove("active"));
      button.classList.add("active");
      $$(".project-form-pane").forEach((pane)=>pane.classList.toggle("active",pane.dataset.pane===button.dataset.editorSection));
    }));
    document.addEventListener("click", (event) => {
      const removeButton = event.target.closest("[data-remove-row]");
      const row = removeButton?.closest(".dynamic-row");
      if (row) row.remove();
    }, { once:false });
    $("#save-draft").addEventListener("click", (event) => { event.preventDefault(); saveProject("draft"); });
    $("#publish-project").addEventListener("click", (event) => { event.preventDefault(); saveProject("publish"); });
    $("#preview-project")?.addEventListener("click",()=>saveProjectAndPreview());
    $$(".preview-device").forEach((button)=>button.addEventListener("click",()=>{
      $$(".preview-device").forEach((item)=>item.classList.remove("active"));
      button.classList.add("active");
      $("#project-live-preview").classList.toggle("mobile-preview",button.dataset.previewDevice==="mobile");
      updateProjectLivePreview();
    }));
    $("#project-form").addEventListener("input",updateProjectLivePreview);
    $("#project-form").addEventListener("change",updateProjectLivePreview);
    let autosaveTimer=null;
    const scheduleAutosave=()=>{
      unsavedChanges=true;
      $("#save-status").textContent="Unsaved changes";
      clearTimeout(autosaveTimer);
      autosaveTimer=setTimeout(async()=>{
        $("#save-status").textContent="Saving...";
        const project=await saveWizardDraft(false);
        $("#save-status").textContent=project?"Saved":"Save failed";
        unsavedChanges=!project;
      },900);
    };
    $("#project-form").addEventListener("input",scheduleAutosave);
    $("#project-form").addEventListener("change",scheduleAutosave);
    $("#desktop-hero-upload")?.addEventListener("change",(event)=>uploadHeroImage(event.target,"desktop"));
    $("#mobile-hero-upload")?.addEventListener("change",(event)=>uploadHeroImage(event.target,"mobile"));
    $("#replace-desktop-hero")?.addEventListener("click",()=>$("#desktop-hero-upload")?.click());
    $("#replace-mobile-hero")?.addEventListener("click",()=>$("#mobile-hero-upload")?.click());
    $("#remove-desktop-hero")?.addEventListener("click",()=>{
      currentCoverImage="";
      if(currentProject) currentProject.content.hero.desktopImage="";
      if(currentProject) currentProject.content.hero.image="";
      const preview=$("#desktop-hero-preview");if(preview)preview.innerHTML="";
      updateProjectLivePreview();scheduleAutosave();
    });
    $("#remove-mobile-hero")?.addEventListener("click",()=>{
      if(currentProject) currentProject.content.hero.mobileImage="";
      const preview=$("#mobile-hero-preview");if(preview)preview.innerHTML="";
      updateProjectLivePreview();scheduleAutosave();
    });
    syncSlugFromName();
    syncHeroFieldsFromName();
    updateProjectLivePreview();
  }

  // Keeps "Hero Heading" / "Hero Subtitle" in step with "Project Name" / "Hero Tagline"
  // unless the editor has typed their own custom heading/subtitle.
  function syncHeroFieldsFromName() {
    const link=(sourceName,targetName)=>{
      const source=document.querySelector('[name="'+sourceName+'"]');
      const target=document.querySelector('[name="'+targetName+'"]');
      if(!source||!target) return;
      let previous=source.value;
      source.addEventListener("input",()=>{
        if(!target.value.trim()||target.value===previous) target.value=source.value;
        previous=source.value;
      });
    };
    link("name","heroHeading");
    link("tagline","heroSubtitle");
  }

  function slugifyClient(value) {
    return String(value||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
      .replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70);
  }
  function syncSlugFromName() {
    const name=document.querySelector('[name="name"]');
    const slug=document.querySelector('[name="slug"]');
    if(!name||!slug) return;
    let edited=Boolean(slug.value);
    slug.addEventListener("input",()=>{edited=true;});
    name.addEventListener("input",()=>{if(!edited||!slug.value) slug.value=slugifyClient(name.value);});
  }
  function syncWizardProgress() {
    $$(".wizard-step").forEach((step,index)=>{
      step.classList.toggle("active",index===currentWizardStep);
    });
    $$(".wizard-progress [data-wizard-step]").forEach((item)=>{
      const step=Number(item.dataset.wizardStep);
      item.classList.toggle("active",step===currentWizardStep);
      item.classList.toggle("completed",completedWizardSteps.has(step));
      item.dataset.stepState=completedWizardSteps.has(step)?"completed":step===currentWizardStep?"active":"upcoming";
      const circle=item.querySelector(".step-circle");
      if(circle) circle.textContent=completedWizardSteps.has(step)?"✓":String(step+1);
      const button=item.querySelector("button");
      if(button) button.disabled=step>currentWizardStep&&!completedWizardSteps.has(step);
    });
    $("#wizard-back").disabled=currentWizardStep===0;
    $("#wizard-next").textContent=currentWizardStep===5?"Finish":"Next";
  }
  async function moveWizardStep(target,validate=false) {
    if(target<0||target>5) return;
    if(validate&&target>currentWizardStep){
      if(currentWizardStep===0){
        const name=document.querySelector('[name="name"]')?.value.trim();
        if(!name){toast("Enter a project name before continuing.");document.querySelector('[name="name"]')?.focus();return;}
      }
      completedWizardSteps.add(currentWizardStep);
      await saveWizardDraft(false);
    }
    currentWizardStep=target;
    syncWizardProgress();
    updateProjectLivePreview();
  }
  async function saveWizardDraft(showNotice=true) {
    const data=collectEditor();
    data.hero.image=currentCoverImage||data.hero.image;
    try{
      let saved;
      if(currentProject) saved=await api("/api/admin/projects/"+currentProject.slug,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      else saved=await api("/api/admin/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      currentProject=saved.project;
      unsavedChanges=false;
      if(showNotice) toast("Draft saved");
      return saved.project;
    }catch(error){toast(error.message);return null;}
  }
  async function saveProjectAndPreview() {
    const project=await saveWizardDraft(true);
    if(project) window.open("/property.html?slug="+encodeURIComponent(project.slug)+"&preview=1","_blank","noopener");
  }

  function collectEditor() {
    const form = $("#project-form");
    const data = new FormData(form);
    const value = (name) => (data.get(name) || "").toString().trim();
    const stored = currentProject?.content || {};
    const storedProjectInfo = stored.projectInfo || {};
    const storedHero = stored.hero || {};
    const storedLocation = stored.locationDetails || {};
    const storedListing = stored.listing || {};
    const configurationRows = $$("#configuration-list .dynamic-row").map((row) => ({
      name:valueRow(row,"configurationName"),
      areas:(valueRow(row,"configurationAreas").split(",").map(v=>v.trim()).filter(Boolean).map(v=>({value:Number(v)||0,unit:valueRow(row,"configurationUnit")||"sq ft"}))),
      startingPrice:(()=>{
        const raw=valueRow(row,"configurationPrice").replace(/,/g,"");
        const match=raw.match(/[0-9]+(?:\.[0-9]+)?/);
        if(!match) return null;
        const amount=Number(match[0]);
        if(/\b(?:cr|crore)\b/i.test(raw)) return Math.round(amount*10000000);
        if(/\b(?:l|lakh|lac)\b/i.test(raw)) return Math.round(amount*100000);
        return Math.round(amount);
      })(),
      maximumPrice:/^\d+$/.test(valueRow(row,"configurationMaxPrice").replace(/[^0-9]/g,"")) ? Number(valueRow(row,"configurationMaxPrice").replace(/[^0-9]/g,"")) : null,
      bhk:valueRow(row,"configurationBedrooms"), bathrooms:valueRow(row,"configurationBathrooms"),
      areaUnit:valueRow(row,"configurationUnit")||"sq ft", priceLabel:valueRow(row,"configurationPrice"),
      description:valueRow(row,"configurationDescription"), enquiryLabel:""
    })).filter(v=>v.name);
    const mapRows = (selector, mapper) => $$(selector).map(mapper).filter(v=>Object.values(v).some(Boolean));
    const firstConfiguration = configurationRows[0] || {};
    const firstArea = firstConfiguration.areas?.[0]?.value;
    const projectCategory = value("category") || stored.category || "buy";
    const categoryMode = projectCategory === "rent" || projectCategory === "Rental" ? "rent" : (storedListing.mode || "sale");
    const derivedPriceValue = firstConfiguration.startingPrice ?? storedListing.priceValue ?? "";
    const derivedPriceLabel = firstConfiguration.priceLabel || storedListing.priceLabel || "";
    const derivedBeds = firstConfiguration.bhk || storedListing.beds || "";
    const derivedBaths = firstConfiguration.bathrooms || storedListing.baths || "";
    const derivedArea = firstArea ?? storedListing.area ?? "";
    return {
      name:value("name"), slug:value("slug"), developer:value("developer"), category:projectCategory,
      propertyType:value("propertyType"), projectStatus:stored.projectStatus || "",
      tagline:value("tagline"), listingStatus:stored.listingStatus || "Available",
      visibility:stored.visibility || "public", priority:stored.priority || 0, referenceId:stored.referenceId || "",
      listing:{
        ...storedListing,
        mode:categoryMode,
        priceValue:derivedPriceValue, priceLabel:derivedPriceLabel,
        beds:derivedBeds, baths:derivedBaths, area:derivedArea
      },
      featured:form.querySelector('[name="featured"]')?.checked ?? Boolean(stored.featured),
      shortDescription:stored.shortDescription || value("overviewText"), subtitle:stored.subtitle || "",
      reraNumber:stored.reraNumber || "",
      projectInfo:{
        ...storedProjectInfo,
        towers:value("towers"), landArea:value("landArea"),
        flatsPerFloor:value("flatsPerFloor"), elevators:value("elevators")
      },
      location:value("area") || stored.location || "", address:value("address"),
      locationDetails:{
        ...storedLocation,
        state:value("state"), city:value("city"), area:value("area"),
        locality:value("area"), pinCode:value("pinCode"),
        heading:value("locationHeading"), description:value("locationDescription"),
        mapsUrl:value("mapsUrl"), address:value("address")
      },
      overview:{...stored.overview,heading:value("overviewHeading"),text:value("overviewText"),facts:stored.overview?.facts||[]},
      hero:{
        ...storedHero,
        title:value("name"),
        subtitle:value("tagline"),
        address:value("address"),
        desktopImage:storedHero.desktopImage || storedHero.image || "",
        mobileImage:storedHero.mobileImage || "",
        image:currentCoverImage || storedHero.desktopImage || storedHero.image || "",
        buttons:storedHero.buttons || []
      },
      configurations:configurationRows,
      gallery:(()=>{
        const cards=$$("#project-media [data-gallery-image]");
        return cards.length
          ? cards.map((card)=>({image:card.dataset.galleryImage,caption:card.querySelector(".gallery-caption")?.value.trim()||""}))
          : (currentProject?.content.gallery||[]);
      })(),
      amenities:mapRows("#amenity-list .dynamic-row",row=>({name:valueRow(row,"amenityName"),image:valueRow(row,"amenityImage"),description:valueRow(row,"amenityDescription")})),
      highlights:$("#highlight-list")?mapRows("#highlight-list .dynamic-row",row=>({title:valueRow(row,"highlightTitle"),description:valueRow(row,"highlightDescription"),image:valueRow(row,"highlightImage")})):(stored.highlights||[]),
      specifications:$("#specification-list")?mapRows("#specification-list .dynamic-row",row=>({category:valueRow(row,"specCategory"),value:valueRow(row,"specValue")})):(stored.specifications||[]),
      connectivity:mapRows("#connectivity-list .dynamic-row",row=>({title:valueRow(row,"connectivityTitle"),distance:valueRow(row,"connectivityDistance"),description:valueRow(row,"connectivityDescription"),icon:""})),
      videos:$("#video-list")?mapRows("#video-list .dynamic-row",row=>({title:valueRow(row,"videoTitle"),url:valueRow(row,"videoUrl"),description:valueRow(row,"videoDescription")})):(stored.videos||[]),
      documents:(stored.documents||[]),
      floorPlans:(stored.floorPlans||[]),
      details:mapRows("#details-list .dynamic-row",row=>({label:valueRow(row,"detailLabel"),value:valueRow(row,"detailValue")})),
      seo:{...(stored.seo||{})},
      contact:{...(stored.contact||{})},
      enquiry:{...(stored.enquiry||{})}
    };
  }
  function valueRow(row,name){ const input=row.querySelector('[name="'+name+'"]'); return input ? input.value.trim() : ""; }

  function updateProjectLivePreview() {
    const preview=$("#project-live-preview");
    if(!preview||!$("#project-form")) return;
    const data=collectEditor();
    const name=data.name||"";
    const developer=data.developer;
    const location=[data.locationDetails.locality,data.locationDetails.city,data.locationDetails.state].filter(Boolean).join(", ");
    const address=data.address||location;
    const heroImage=(preview && $("#project-live-preview").classList.contains("mobile-preview")
      ? data.hero.mobileImage||data.hero.desktopImage
      : data.hero.desktopImage||data.hero.mobileImage)||data.hero.image||currentCoverImage||"";
    const heroStyle=heroImage?`style="background-image:url('${escapeHtml(resolveImageUrl(heroImage))}')"`:"";
    const configurations=data.configurations||[];
    const amenities=data.amenities||[];
    const gallery=(data.gallery&&data.gallery.length)?data.gallery:(currentProject?.content.gallery||[]);
    const connectivity=data.connectivity||[];
    const details=data.details||[];
    const highlights=data.highlights||[];
    const keyFacts=[
      data.projectInfo.towers?{title:data.projectInfo.towers,description:"Towers"}:null,
      data.projectInfo.landArea?{title:data.projectInfo.landArea,description:"Land area"}:null,
      data.projectInfo.flatsPerFloor?{title:data.projectInfo.flatsPerFloor,description:"Flats per floor"}:null,
      data.projectInfo.elevators?{title:data.projectInfo.elevators,description:"Elevators"}:null
    ].filter(Boolean);
    const projectDetails=(details.length?details:[]
      .concat(name?[{label:"Project",value:name}]:[])
      .concat(developer?[{label:"Developer",value:developer}]:[])
      .concat(location?[{label:"Location",value:location}]:[])
      .concat(address?[{label:"Address",value:address}]:[])
      .concat(data.propertyType?[{label:"Property Type",value:data.propertyType}]:[])
      .concat(configurations.length?[{label:"Configurations",value:configurations.map(item=>item.name).join(", ")}]:[])
      .concat(data.projectInfo.towers?[{label:"Towers",value:data.projectInfo.towers}]:[])
      .concat(data.projectInfo.landArea?[{label:"Land Area",value:data.projectInfo.landArea}]:[])
      .concat(data.projectInfo.flatsPerFloor?[{label:"Flats Per Floor",value:data.projectInfo.flatsPerFloor}]:[])
      .concat(data.projectInfo.elevators?[{label:"Elevators",value:data.projectInfo.elevators}]:[]));
    const planItems=(data.floorPlans||[]).concat(data.documents||[]);
    let plansPreview=previewSection("floorplans","Plans and documents","Project floor plans","",planItems.length
      ?`<div class="cms-preview-floorplan-gate">
          <div class="pearl-preview-gallery">${(data.floorPlans||[]).map(item=>`<img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.title||"Floor plan")}">`).join("")}</div>
          <div class="pearl-preview-card">
            <span class="pearl-preview-lock">⌑</span>
            <h3>Unlock Floor Plans</h3>
            <p>Submit your details to access the detailed floor plans and project documents.</p>
            <div class="pearl-preview-document-list">${(data.documents||[]).filter(item=>item.category==="floorplan"||item.category==="brochure").map(item=>`<div><span>${escapeHtml(item.title||"Project document")}</span><small>Locked</small></div>`).join("")}</div>
            <button type="button" class="btn btn-primary" data-cms-preview-lock>Unlock Documents</button>
          </div>
        </div>`
      :`<div class="pearl-preview-empty">Floor plans and documents will appear here</div>`);
    let videosPreview="";
    if((data.videos||[]).length){
      videosPreview=previewOptionalSection("videos","Project videos","Watch the project",
        `<div class="pearl-preview-grid">${data.videos.map(item=>`<article class="pearl-preview-card"><strong>${escapeHtml(item.title||"Video")}</strong><p>${escapeHtml(item.description||item.url||"")}</p></article>`).join("")}</div>`);
    }
    const categoryLabel = ({buy:"Buy",rent:"Rent",luxury:"Luxury",commercial:"Commercial"})[data.category] || "Property";
    preview.innerHTML=`<div class="pearl-preview-page">
      <header class="pearl-preview-site-header">
        <div class="pearl-preview-brand"><img src="/assets/logo/kanishq-mark.svg" alt=""><span><strong>KANISHQ</strong><small>REALTY</small></span></div>
        <nav><span>Home</span><span>Buy</span><span>Rent</span><span>Luxury</span><span>Commercial</span><span>About</span><span>Contact</span></nav>
        <span class="pearl-preview-enquire">Enquire</span>
      </header>
      <div class="pearl-preview-breadcrumb">Home&nbsp; / &nbsp;${escapeHtml(categoryLabel)}&nbsp; / &nbsp;${escapeHtml(name)}</div>
      <section class="pearl-preview-hero" ${heroStyle}>
        <div class="pearl-preview-hero-content">
          <p class="pearl-preview-eyebrow">${escapeHtml(developer)}${location?" · "+escapeHtml(location):""}</p>
          <h1>${escapeHtml(data.hero.title||name)}</h1>
          <p class="pearl-preview-subtitle">${escapeHtml(data.hero.subtitle||data.tagline||"")}</p>
          <p class="pearl-preview-address">${escapeHtml(address)}</p>
          <div class="pearl-preview-actions"><a class="primary" href="#residences">${escapeHtml(data.hero.ctaLabel||"Enquire Now")}</a><a class="glass" href="#floorplans">View floor plans</a></div>
        </div>
      </section>
      ${previewSection("overview","The project",data.overview.heading||"Project overview",data.overview.text||"Project information will appear here.",(highlights.length||keyFacts.length)?`<div class="pearl-preview-grid">${(highlights.length?highlights:keyFacts).map(item=>`<article class="pearl-preview-card"><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.description)}</p></article>`).join("")}</div>`:`<div class="pearl-preview-empty">Project highlights will appear here</div>`)}
      ${previewSection("residences","Configurations","Residences for different ways of living","",configurations.length?`<div class="pearl-preview-grid">${configurations.map(item=>`<article class="pearl-preview-card"><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml((item.areas||[]).map(area=>area.value+" sq ft").join(" · "))}</p><strong>${escapeHtml(item.priceLabel||"Enquire for price")}</strong></article>`).join("")}</div>`:`<div class="pearl-preview-empty">Configurations will appear here</div>`)}
      ${previewSection("amenities","Everyday amenities","Spaces to unwind, gather and recharge","",amenities.length?`<div class="pearl-preview-grid">${amenities.map(item=>`<article class="pearl-preview-card">${item.image?`<img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.name||"Amenity")}" style="width:100%;height:90px;object-fit:cover;border-radius:8px;margin-bottom:8px">`:""}<h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description||"")}</p></article>`).join("")}</div>`:`<div class="pearl-preview-empty">Amenities will appear here</div>`)}
      ${previewSection("gallery","Project gallery",name?name+" in view":"Project gallery","",gallery.length?`<div class="pearl-preview-gallery">${gallery.slice(0,9).map(item=>`<img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.caption||name)}" onerror="this.style.display='none'">`).join("")}</div>`:`<div class="pearl-preview-empty">Project gallery images will appear here</div>`)}
      ${plansPreview||previewSection("floorplans","Plans and documents","Project floor plans","",`<div class="pearl-preview-empty">Floor plans and documents will appear here</div>`)}
      ${previewSection("location","The address",location||name||"Project location",address||"Property address will appear here",`<div class="pearl-preview-location"><div class="pearl-preview-map">${data.locationDetails.mapsUrl?`<iframe src="${escapeHtml(data.locationDetails.mapsUrl)}" title="Map for ${escapeHtml(name||"project")}" style="width:100%;height:100%;min-height:180px;border:0" loading="lazy"></iframe>`:"Map preview"}</div><div class="pearl-preview-address-card"><h3>${escapeHtml(name||"Project")}</h3><p>${escapeHtml(address||"Address to be added")}</p></div></div>`)}
      ${previewSection("connectivity","Getting around","Connected to key routes","",connectivity.length?`<div class="pearl-preview-grid">${connectivity.map(item=>`<article class="pearl-preview-card"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml([item.distance,item.description].filter(Boolean).join(" · "))}</p></article>`).join("")}</div>`:`<div class="pearl-preview-empty">Connectivity information will appear here</div>`)}
      ${previewSection("details","At a glance","Project details","",projectDetails.length?`<div class="pearl-preview-grid">${projectDetails.map(item=>`<article class="pearl-preview-card"><strong>${escapeHtml(item.label)}</strong><p>${escapeHtml(item.value)}</p></article>`).join("")}</div>`:`<div class="pearl-preview-empty">Project details will appear here</div>`)}
    </div>`;
  }

  function previewSection(id,eyebrow,title,description,body){
    return `<section id="${id}" class="pearl-preview-section"><div class="pearl-preview-heading"><p class="eyebrow">${escapeHtml(eyebrow)}</p><h2>${escapeHtml(title)}</h2>${description?`<p>${escapeHtml(description)}</p>`:""}</div>${body||""}</section>`;
  }
  function previewOptionalSection(id,eyebrow,title,body){
    return body?previewSection(id,eyebrow,title,"",body):"";
  }

  async function saveProject(action) {
    const data = collectEditor();
    if(action==="publish" && (!data.name||!data.slug)){
      toast("Project name and URL slug are required before publishing.");
      return;
    }
    data.hero.image = currentCoverImage || data.hero.image;
    try {
      let saved;
      if (currentProject) {
        saved = await api("/api/admin/projects/" + currentProject.slug, { method:"PUT", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(data) });
      } else {
        saved = await api("/api/admin/projects", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(data) });
      }
      if (action === "publish") await api("/api/admin/projects/" + saved.project.slug + "/publish", { method:"POST" });
      currentProject = saved.project;
      unsavedChanges=false;
      toast(action === "publish" ? "Project published" : "Draft saved");
      await openEditor(saved.project.slug);
    } catch (error) { toast(error.message); }
  }

  async function loadExistingMediaIntoProject(data) {
    const media = await api("/api/admin/media");
    const images = media.media.filter(item=>item.projectSlug===currentProject.slug && item.kind==="image");
    const existing = currentProject.content.gallery || [];
    data.gallery = images.map((item) => {
      const imagePath = item.path || item.url.replace(/^\/+/, "");
      const match = existing.find((entry) => entry.image === imagePath);
      return { image:imagePath, caption:match ? match.caption || "" : "" };
    });
    if (images.length && !data.hero.image) data.hero.image = images[0].path || images[0].url.replace(/^\/+/, "");
  }

  async function loadEditorMedia(slug) {
    const data = await api("/api/admin/media");
    const uploaded = data.media.filter(item=>item.projectSlug===slug && item.kind==="image");
    const gallery=currentProject?.content.gallery||[];
    const images=[];
    gallery.forEach((entry)=>{
      const uploadedMatch=uploaded.find(item=>(item.path||item.url.replace(/^\/+/, ""))===entry.image);
      images.push(uploadedMatch?{...uploadedMatch,url:uploadedMatch.path||uploadedMatch.url.replace(/^\/+/, "")}:{id:"",url:entry.image,originalName:(entry.caption||entry.image.split("/").pop()),kind:"image"});
    });
    const floorPlanPaths = new Set((currentProject?.content.floorPlans || []).map((item) => item.image).filter(Boolean));
    uploaded.forEach((item)=>{
      const imagePath=item.path||item.url.replace(/^\/+/, "");
      if(!floorPlanPaths.has(imagePath) && !images.some(entry=>entry.url===imagePath)) images.push({...item,url:imagePath});
    });
    $("#project-media").innerHTML = images.length ? images.map((item,index)=>`
      <article class="media-card" data-gallery-image="${escapeHtml(item.url)}"><img src="${escapeHtml(resolveImageUrl(item.url))}" alt="" onerror="this.style.display='none'"><div class="media-body"><strong>${escapeHtml(item.originalName)}</strong>
      <input class="field gallery-caption" aria-label="Image caption" placeholder="Image caption" value="${escapeHtml((gallery.find(entry=>entry.image===item.url)||{}).caption||"")}">
      ${item.id?`<input type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" data-replace-image="${escapeHtml(item.url)}" aria-label="Replace image">`:""}
      <div class="actions" style="margin-top:8px"><button type="button" data-use-image="${escapeHtml(item.url)}">Use as cover</button><button type="button" data-gallery-up="${index}" ${index===0?"disabled":""}>Up</button><button type="button" data-gallery-down="${index}" ${index===images.length-1?"disabled":""}>Down</button><button type="button" data-remove-gallery="${escapeHtml(item.url)}">Remove</button>${item.id?`<button type="button" data-delete-media="${item.id}">Delete file</button>`:""}</div></div></article>`).join("") : `<div class="empty span-full">No images uploaded yet.</div>`;
  }

  async function loadMedia() {
    showView("media");
    const data = await api("/api/admin/media");
    $("#view-media").innerHTML = `<div class="panel"><div class="toolbar"><h2>Media library</h2><span>${data.media.length} files</span></div>
      <div class="toolbar"><input id="media-search" class="field" placeholder="Search media"><select id="media-filter" class="field"><option value="">All types</option><option value="image">Images</option><option value="document">Documents</option></select></div>
      <div class="media-grid">${data.media.map(item=>`
        <article class="media-card">${item.kind==="image"?`<img src="${escapeHtml(resolveImageUrl(item.url))}" alt="${escapeHtml(item.originalName)}" onerror="this.style.display='none'">`:"<div style='height:140px;display:grid;place-items:center'>PDF</div>"}
        <div class="media-body"><strong>${escapeHtml(item.originalName)}</strong><br><small>${(item.size/1048576).toFixed(2)} MB · ${escapeHtml(item.projectSlug)}</small>
        <div class="actions" style="margin-top:8px"><button data-delete-media="${item.id}">Delete</button></div></div></article>`).join("")}</div></div>`;
    const filterMedia=()=>{
      const query=$("#media-search")?.value.toLowerCase()||"";
      const kind=$("#media-filter")?.value||"";
      $$("#view-media .media-card").forEach((card)=>{
        const text=card.textContent.toLowerCase();
        const matchesQuery=!query||text.includes(query);
        const matchesKind=!kind||(kind==="image"?Boolean(card.querySelector("img")):!card.querySelector("img"));
        card.hidden=!matchesQuery||!matchesKind;
      });
    };
    $("#media-search")?.addEventListener("input",filterMedia);
    $("#media-filter")?.addEventListener("change",filterMedia);
  }

  function updateEnquiryBadge(count) {
    const navItem = $('.nav-item[data-view="enquiries"]');
    if (!navItem) return;
    let badge = navItem.querySelector(".enquiry-notification-badge");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "enquiry-notification-badge";
      badge.setAttribute("aria-label", "New enquiries");
      navItem.appendChild(badge);
    }
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.hidden = count < 1;
    navItem.classList.toggle("has-new-enquiries", count > 0);
  }

  function addEnquiryNotificationStyles() {
    if (document.getElementById("enquiry-notification-styles")) return;
    const style = document.createElement("style");
    style.id = "enquiry-notification-styles";
    style.textContent = `
      .nav-item[data-view="enquiries"] { position: relative; }
      .enquiry-notification-badge {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 21px; height: 21px; padding: 0 6px; margin-left: auto;
        border-radius: 999px; background: #dc2626; color: #fff;
        font-size: 0.8rem; font-weight: 800; line-height: 1;
        box-shadow: 0 0 0 2px #17334d;
      }
      .enquiry-notification-badge[hidden] { display: none; }
      .nav-item.has-new-enquiries { color: #fff; }
      #toast.enquiry-toast { background: #17334d; border-left: 4px solid #dc2626; }
    `;
    document.head.appendChild(style);
  }

  function saveReadEnquiryIds() {
    try {
      localStorage.setItem(ENQUIRY_READ_KEY, JSON.stringify(Array.from(readEnquiryIds)));
    } catch (_) {}
  }

  function markEnquiriesAsSeen(enquiries) {
    (Array.isArray(enquiries) ? enquiries : []).forEach(item => {
      const id = String(item.id);
      readEnquiryIds.add(id);
      unreadEnquiryIds.delete(id);
    });
    saveReadEnquiryIds();
    updateEnquiryBadge(unreadEnquiryIds.size);
  }

  async function checkForNewEnquiries() {
    if (enquiryPollBusy) return;
    enquiryPollBusy = true;
    try {
      const data = await api("/api/admin/enquiries");
      const enquiries = Array.isArray(data.enquiries) ? data.enquiries : [];
      const currentIds = new Set(enquiries.map(item => String(item.id)));

      // First check: existing enquiries are treated as already seen.
      if (knownEnquiryIds === null) {
        currentIds.forEach(id => readEnquiryIds.add(id));
        knownEnquiryIds = currentIds;
        saveReadEnquiryIds();
        updateEnquiryBadge(unreadEnquiryIds.size);
        return;
      }

      const incoming = enquiries.filter(item => !knownEnquiryIds.has(String(item.id)));
      if (incoming.length) {
        incoming.forEach(item => {
          const id = String(item.id);
          if (!readEnquiryIds.has(id)) unreadEnquiryIds.add(id);
        });
        updateEnquiryBadge(unreadEnquiryIds.size);
        const first = incoming[0];
        const person = first.full_name || "A customer";
        const message = incoming.length === 1
          ? `New enquiry received from ${person}`
          : `${incoming.length} new enquiries received`;
        const toastElement = $("#toast");
        if (toastElement) toastElement.classList.add("enquiry-toast");
        toast(message);
        playEnquirySound();
        if (!$("#view-enquiries")?.hidden) await loadEnquiries();
      }
      knownEnquiryIds = currentIds;
    } catch (error) {
      // A temporary background-check failure must not interrupt the CMS.
    } finally {
      enquiryPollBusy = false;
    }
  }

  function startEnquiryNotifications() {
    addEnquiryNotificationStyles();
    if (enquiryPollTimer) clearInterval(enquiryPollTimer);
    checkForNewEnquiries();
    enquiryPollTimer = setInterval(checkForNewEnquiries, 10000);
  }

  async function loadEnquiries() {
    showView("enquiries");
    const data = await api("/api/admin/enquiries");
    markEnquiriesAsSeen(data.enquiries);
    knownEnquiryIds = new Set((data.enquiries || []).map(item => String(item.id)));
    const enquiryTypeLabel=(item)=>item.enquiry_type==="general"?"General contact":item.enquiry_type==="floorplan"?"Floor-plan access":"Project enquiry";
    $("#view-enquiries").innerHTML = `<div class="toolbar"><div class="filters"><input id="enquiry-search" class="field" placeholder="Search name, contact, project or message"><select id="enquiry-status-filter" class="field"><option value="">All statuses</option><option value="new">New</option><option value="contacted">Contacted</option><option value="follow_up">Follow-up</option><option value="closed">Closed</option></select></div><button class="btn secondary" id="export-enquiries">Export CSV</button></div><div class="panel"><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Enquiry Type</th><th>Project</th><th>Phone</th><th>Message</th><th>Status</th><th>Date</th><th>Action</th></tr></thead><tbody>
      ${data.enquiries.map(item=>`<tr><td><strong>${escapeHtml(item.full_name)}</strong><br><small>${escapeHtml(item.email_address||"")}</small></td><td>${enquiryTypeLabel(item)}</td><td>${escapeHtml(item.project_name||"—")}</td>
      <td>${escapeHtml(item.mobile_number)}</td><td class="enquiry-message">${escapeHtml(item.message||"")}</td><td>${escapeHtml(item.status)}</td><td>${new Date(item.submitted_at).toLocaleDateString("en-IN")}</td>
      <td><select data-enquiry-status="${item.id}" data-enquiry-source="${item.source}"><option value="new" ${item.status==="new"?"selected":""}>New</option><option value="contacted" ${item.status==="contacted"?"selected":""}>Contacted</option><option value="interested" ${item.status==="interested"?"selected":""}>Interested</option><option value="follow_up">Follow-up</option><option value="closed" ${item.status==="closed"?"selected":""}>Closed</option></select> <button data-delete-enquiry="${item.id}" data-enquiry-source="${item.source}" class="btn danger">Delete</button></td></tr>`).join("")}</tbody></table></div></div>`;
    const filter=()=>{
      const query=$("#enquiry-search")?.value.toLowerCase()||"";
      const status=$("#enquiry-status-filter")?.value||"";
      $$("#view-enquiries tbody tr").forEach(row=>{
        const matchesText=!query||row.textContent.toLowerCase().includes(query);
        const matchesStatus=!status||row.querySelector("select")?.value===status;
        row.hidden=!matchesText||!matchesStatus;
      });
    };
    $("#enquiry-search")?.addEventListener("input",filter);
    $("#enquiry-status-filter")?.addEventListener("change",filter);
    $("#export-enquiries")?.addEventListener("click",()=>{
      const rows=[["Name","Phone","Email","Enquiry Type","Project","Message","Status","Date","Source"]];
      data.enquiries.forEach(item=>rows.push([item.full_name,item.mobile_number,item.email_address||"",enquiryTypeLabel(item),item.project_name||"",item.message||"",item.status,item.submitted_at,item.source]));
      const csv=rows.map(row=>row.map(value=>`"${String(value||"").replace(/"/g,'""')}"`).join(",")).join("\n");
      const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
      const link=document.createElement("a");link.href=url;link.download="kanishq-enquiries.csv";link.click();URL.revokeObjectURL(url);
    });
  }

  async function loadSettings(key = "website") {
    showView("settings");
    const data = await api("/api/admin/settings");
    const settings = data.settings || {};
    const website = settings.website || {};
    $("#view-settings").innerHTML = `<div class="panel"><h2>Website Settings</h2>
      <form id="settings-form" class="field-grid">
        ${input("websiteName","Website name",website.websiteName||"KanishQ Realty")}
        ${input("logo","Logo path",website.logo||"assets/logo/kanishq-mark.svg")}
        ${input("favicon","Favicon path",website.favicon||"assets/logo/kanishq-mark.svg")}
        ${input("phone","Primary phone",website.phone||"")}
        ${input("whatsapp","WhatsApp number",website.whatsapp||"")}
        ${input("email","Email",website.email||"")}
        ${textarea("address","Address",website.address||"")}
        ${textarea("seoDefaults","Default SEO description",website.seoDefaults||"")}
        <button type="submit" class="btn primary span-full">Save website settings</button>
      </form></div>`;
    $("#settings-form").addEventListener("submit", async (event)=>{
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const websiteSettings = Object.fromEntries(Array.from(form.entries()).map(([k,v])=>[k,String(v)]));
      try { await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({website:websiteSettings})}); toast("Website settings saved"); }
      catch(error){toast(error.message);}
    });
  }

  async function loadHomepage() {
    showView("homepage");
    const data = await api("/api/admin/settings");
    const homepage = (data.settings||{}).homepage || {};
    $("#view-homepage").innerHTML = `<div class="panel"><h2>Homepage Management</h2>
      <form id="homepage-form" class="field-grid">
        ${input("heading","Hero heading",homepage.heading||"")}
        ${textarea("subtitle","Hero subtitle",homepage.subtitle||"")}
        ${input("desktopImage","Desktop hero image",homepage.desktopImage||"")}
        ${input("mobileImage","Mobile hero image",homepage.mobileImage||"")}
        ${input("ctaLabel","Primary button",homepage.ctaLabel||"")}
        ${input("ctaHref","Button link",homepage.ctaHref||"")}
        ${textarea("about","About section",homepage.about||"")}
        <label class="check-label"><input name="featuredEnabled" type="checkbox" ${homepage.featuredEnabled!==false?"checked":""}> <span>Show featured projects</span></label>
        <button type="submit" class="btn primary span-full">Save homepage</button>
      </form></div>`;
    $("#homepage-form").addEventListener("submit", async(event)=>{
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const value = Object.fromEntries(Array.from(form.entries()).map(([k,v])=>[k,String(v)]));
      value.featuredEnabled = form.has("featuredEnabled");
      try { await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({homepage:value})}); toast("Homepage saved"); }
      catch(error){toast(error.message);}
    });
  }

  async function loadFooter() {
    showView("footer");
    const data = await api("/api/admin/settings");
    const footer = (data.settings||{}).footer || {};
    $("#view-footer").innerHTML = `<div class="panel"><h2>Footer Management</h2>
      <form id="footer-form" class="field-grid">
        ${textarea("description","Footer description",footer.description||"")}
        ${input("phone","Phone",footer.phone||"")}
        ${input("whatsapp","WhatsApp",footer.whatsapp||"")}
        ${input("email","Email",footer.email||"")}
        ${textarea("address","Address",footer.address||"")}
        ${input("instagram","Instagram URL",footer.instagram||"")}
        ${input("linkedin","LinkedIn URL",footer.linkedin||"")}
        ${input("youtube","YouTube URL",footer.youtube||"")}
        ${input("facebook","Facebook URL",footer.facebook||"")}
        ${textarea("copyright","Copyright text",footer.copyright||"")}
        ${textarea("disclaimer","Footer disclaimer",footer.disclaimer||"")}
        <button type="submit" class="btn primary span-full">Save footer</button>
      </form></div>`;
    $("#footer-form").addEventListener("submit", async(event)=>{
      event.preventDefault();
      const value = Object.fromEntries(Array.from(new FormData(event.currentTarget).entries()).map(([k,v])=>[k,String(v)]));
      try { await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({footer:value})}); toast("Footer saved"); }
      catch(error){toast(error.message);}
    });
  }

  async function loadNavigation() {
    showView("navigation");
    const data = await api("/api/admin/settings");
    const navigation = (data.settings||{}).navigation || {items:[
      {label:"Home",href:"index.html",enabled:true},{label:"Buy",href:"buy.html",enabled:true},
      {label:"Rent",href:"rent.html",enabled:true},{label:"Luxury",href:"luxury.html",enabled:true},
      {label:"Commercial",href:"commercial.html",enabled:true},{label:"About",href:"about.html",enabled:true},{label:"Contact",href:"contact.html",enabled:true}
    ]};
    $("#view-navigation").innerHTML = `<div class="panel"><h2>Website Navigation</h2>
      <div id="navigation-list">${(navigation.items||[]).map((item,index)=>`<div class="dynamic-row"><input name="navLabel" value="${escapeHtml(item.label||"")}"><input name="navHref" value="${escapeHtml(item.href||"")}"><label class="check-label"><input name="navEnabled" type="checkbox" ${item.enabled!==false?"checked":""}> Enabled</label><button type="button" class="btn danger" data-remove-row>Remove</button></div>`).join("")}</div>
      <div class="actions" style="margin-top:12px"><button class="btn secondary" id="add-navigation">+ Add link</button><button class="btn primary" id="save-navigation">Save navigation</button></div></div>`;
    $("#add-navigation").addEventListener("click",()=>$("#navigation-list").insertAdjacentHTML("beforeend",`<div class="dynamic-row"><input name="navLabel" placeholder="Label"><input name="navHref" placeholder="page.html"><label class="check-label"><input name="navEnabled" type="checkbox" checked> Enabled</label><button type="button" class="btn danger" data-remove-row>Remove</button></div>`));
    $("#save-navigation").addEventListener("click",async()=>{
      const items=$$("#navigation-list .dynamic-row").map(row=>({label:row.querySelector('[name="navLabel"]').value.trim(),href:row.querySelector('[name="navHref"]').value.trim(),enabled:row.querySelector('[name="navEnabled"]').checked})).filter(item=>item.label&&item.href);
      try { await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({navigation:{items}})}); toast("Navigation saved"); }
      catch(error){toast(error.message);}
    });
  }

  async function loadPages() {
    showView("pages");
    const data = await api("/api/admin/pages");
    $("#view-pages").innerHTML = `<div class="toolbar"><h2>Website Pages</h2><button class="btn primary" id="add-page">+ Add page</button></div>
      <div class="panel">${data.pages.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Page</th><th>Slug</th><th>Status</th><th>Actions</th></tr></thead><tbody>${data.pages.map(page=>`<tr><td>${escapeHtml(page.title)}</td><td>${escapeHtml(page.slug)}</td><td><span class="status ${page.status}">${page.status}</span></td><td><div class="actions"><button data-edit-page="${page.slug}">Edit</button><button data-delete-page="${page.slug}">Delete</button></div></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">No CMS-managed pages yet.</div>`}</div>
      <div id="page-editor" class="panel" hidden></div>`;
    $("#add-page").addEventListener("click",()=>openPageEditor());
  }
  function openPageEditor(page) {
    const editor=$("#page-editor");
    editor.hidden=false;
    const content=page?.content||{};
    editor.innerHTML=`<h2>${page?"Edit page":"Add page"}</h2><div class="field-grid">
      ${input("pageTitle","Page title",page?.title||"")}
      ${input("pageSlug","Page URL slug",page?.slug||"")}
      ${textarea("pageHeading","Page heading",content.heading||"")}
      ${textarea("pageBody","Page content",content.body||"")}
      ${textarea("pageSeoTitle","SEO title",content.seoTitle||"")}
      ${textarea("pageSeoDescription","Meta description",content.seoDescription||"")}
      <label>Publish status<select id="pageStatus" class="field"><option value="draft" ${page?.status!=="published"?"selected":""}>Draft</option><option value="published" ${page?.status==="published"?"selected":""}>Published</option></select></label>
      <button class="btn primary span-full" id="save-page">Save page</button></div>`;
    $("#save-page").addEventListener("click",async()=>{
      const body={title:$("#pageTitle")?$("#pageTitle").value:"",slug:$("#pageSlug")?$("#pageSlug").value:"",status:$("#pageStatus").value,content:{
        heading:editor.querySelector('[name="pageHeading"]').value,body:editor.querySelector('[name="pageBody"]').value,
        seoTitle:editor.querySelector('[name="pageSeoTitle"]').value,seoDescription:editor.querySelector('[name="pageSeoDescription"]').value
      }};
      body.title=editor.querySelector('[name="pageTitle"]').value;
      body.slug=editor.querySelector('[name="pageSlug"]').value;
      try {
        if(page) await api("/api/admin/pages/"+encodeURIComponent(page.slug),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
        else await api("/api/admin/pages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
        toast("Page saved");loadPages();
      } catch(error){toast(error.message);}
    });
  }

  async function loadListModule(name) {
    showView(name);
    const data = await api("/api/admin/projects?page=1&pageSize=100");
    const isFloorplan = name==="floorplans";
    const isDocument = name==="documents";
    let items=[];
    data.projects.forEach(project=>{
      (project.content.documents||[]).forEach(doc=>{
        if((isFloorplan&&doc.category==="floorplan")||(isDocument&&doc.category!=="floorplan")) items.push({project:project.content.name,doc});
      });
    });
    $("#view-"+name).innerHTML=`<div class="panel"><h2>${isFloorplan?"Floor Plans":"Documents & Brochures"}</h2>
      ${items.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Document</th><th>Project</th><th>Visibility</th></tr></thead><tbody>${items.map(item=>`<tr><td>${escapeHtml(item.doc.title)}</td><td>${escapeHtml(item.project)}</td><td>${item.doc.preview?"Preview": "Protected"}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Upload documents from a project editor.</div>`}</div>`;
  }

  async function loadAmenityConfigurationModule(name) {
    showView(name);
    const data=await api("/api/admin/projects?page=1&pageSize=100");
    const items=[];
    data.projects.forEach(project=>{
      const list=name==="amenities"?project.content.amenities:project.content.configurations;
      (list||[]).forEach(item=>items.push({project:project.content.name,name:item.name||item.category||"Item",detail:item.description||item.availability||""}));
    });
    $("#view-"+name).innerHTML=`<div class="panel"><h2>${name==="amenities"?"Amenities":"Property Configurations"}</h2>
      ${items.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Project</th><th>Details</th></tr></thead><tbody>${items.map(item=>`<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.project)}</td><td>${escapeHtml(item.detail)}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Add ${name==="amenities"?"amenities":"configurations"} in a project editor.</div>`}</div>`;
  }

  async function loadAccount() {
    showView("account");
    const session=await api("/api/admin/session");
    $("#view-account").innerHTML=`<div class="panel"><h2>Admin Account</h2><form id="username-form" class="field-grid">${input("username","Username",session.username)}<button type="submit" class="btn primary span-full">Change username</button></form></div>
    <div class="panel"><h2>Password</h2><form id="password-form" class="field-grid">
      ${input("currentPassword","Current password","","password")}
      ${input("newPassword","New password","","password")}
      ${input("confirmPassword","Confirm new password","","password")}
      <button type="submit" class="btn primary span-full">Change password</button></form></div>`;
    $("#username-form").addEventListener("submit",async(event)=>{
      event.preventDefault();
      const username=new FormData(event.currentTarget).get("username");
      try{await api("/api/admin/account/username",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({username})});toast("Username changed");$("#admin-user").textContent=username;}
      catch(error){toast(error.message);}
    });
    $("#password-form").addEventListener("submit",async(event)=>{
      event.preventDefault();const form=new FormData(event.currentTarget);
      if(form.get("newPassword")!==form.get("confirmPassword")){toast("Passwords do not match");return;}
      try{await api("/api/admin/account/password",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({currentPassword:form.get("currentPassword"),newPassword:form.get("newPassword")})});toast("Password changed");event.target.reset();}
      catch(error){toast(error.message);}
    });
  }

  async function loadBackup() {
    showView("backup");
    $("#view-backup").innerHTML=`<div class="panel"><h2>Backup / Data Export</h2><p>Download a JSON backup of project, settings, page and media metadata. Private document files are not included.</p><button class="btn primary" id="download-backup">Download backup</button></div>`;
    $("#download-backup").addEventListener("click",async()=>{
      try{
        const backup=await api("/api/admin/backup");
        const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));
        const link=document.createElement("a");link.href=url;link.download="kanishq-realty-backup-"+new Date().toISOString().slice(0,10)+".json";link.click();URL.revokeObjectURL(url);
      }catch(error){toast(error.message);}
    });
  }

  async function loadTrash() {
    showView("trash");
    const data=await api("/api/admin/trash");
    $("#view-trash").innerHTML=`<div class="panel"><h2>Trash</h2>${data.projects.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Property</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead><tbody>${data.projects.map(item=>`<tr><td>${escapeHtml(item.content.name||"Untitled")}</td><td>${escapeHtml(item.content.location||"")}</td><td>${escapeHtml(item.status)}</td><td><div class="actions"><button data-restore-project="${item.slug}">Restore</button><button class="btn danger" data-permanent-project="${item.slug}">Permanently delete</button></div></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty"><img src="/assets/dashboard-images/empty-states/empty-projects.png" alt=""><strong>Trash is empty</strong></div>`}</div>`;
  }

  async function loadFeaturedProjects() {
    showView("featured");
    const data=await api("/api/admin/projects?featured=yes&pageSize=100");
    $("#view-featured").innerHTML=`<div class="panel"><h2>Featured Projects</h2>${table(data.projects,true)}</div>`;
  }
  async function loadLocations() {
    showView("locations");
    const data=await api("/api/admin/projects?pageSize=100");
    const locations=[...new Set(data.projects.map(p=>{
      const c=p.content.locationDetails||{};
      return c.locality||c.city||p.content.location||"";
    }).filter(Boolean))].sort();
    $("#view-locations").innerHTML=`<div class="panel"><h2>Project Locations</h2>${locations.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Location</th><th>Projects</th></tr></thead><tbody>${locations.map(location=>`<tr><td>${escapeHtml(location)}</td><td>${data.projects.filter(p=>[p.content.location,p.content.locationDetails?.locality,p.content.locationDetails?.city].join(" ").includes(location)).length}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty"><img src="/assets/dashboard-images/empty-states/empty-locations.png" alt=""><strong>No locations yet</strong></div>`}</div>`;
  }
  async function loadSeoManagement() {
    showView("seo");
    const data=await api("/api/admin/settings");
    const seo=(data.settings||{}).seo||{};
    $("#view-seo").innerHTML=`<div class="panel"><h2>Website SEO</h2><form id="seo-settings-form" class="field-grid">
      ${input("websiteTitle","Website title",seo.websiteTitle||"KanishQ Realty")}
      ${textarea("websiteDescription","Website description",seo.websiteDescription||"")}
      ${input("defaultSeoTitle","Default SEO title",seo.defaultSeoTitle||"")}
      ${textarea("defaultSeoDescription","Default SEO description",seo.defaultSeoDescription||"")}
      ${input("homepageSeoTitle","Homepage SEO title",seo.homepageSeoTitle||"")}
      ${input("defaultOgImage","Default social image",seo.defaultOgImage||"")}
      <button type="submit" class="btn primary span-full">Save SEO settings</button>
    </form></div>`;
    $("#seo-settings-form").addEventListener("submit",async(event)=>{
      event.preventDefault();
      const seoValue=Object.fromEntries(Array.from(new FormData(event.currentTarget).entries()).map(([k,v])=>[k,String(v)]));
      try{await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({seo:seoValue})});toast("SEO settings saved");}catch(error){toast(error.message);}
    });
  }

  // Compress photos in the browser before upload: max 2400px on the long edge, WebP (or JPEG fallback).
  // Any failure, or a result that is not smaller, keeps the original file so uploads never break.
  async function optimizeImageForUpload(file) {
    try {
      if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;
      if (typeof createImageBitmap !== "function") return file;
      const MAX_EDGE = 2400;
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, width, height);
      if (bitmap.close) bitmap.close();
      const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
      let blob = await toBlob("image/webp", 0.82);
      let extension = ".webp";
      if (!blob || blob.type !== "image/webp") {
        if (/png/i.test(file.type)) return file; // keep transparency-safe original
        blob = await toBlob("image/jpeg", 0.85);
        extension = ".jpg";
      }
      if (!blob || !blob.size) return file;
      if (blob.size >= file.size && scale === 1) return file;
      const baseName = (file.name || "image").replace(/\.[^.]+$/, "");
      return new File([blob], baseName + extension, { type: blob.type, lastModified: Date.now() });
    } catch (error) {
      console.warn("Image optimisation skipped:", error);
      return file;
    }
  }

  async function uploadReplacementImage(input, oldUrl) {
    if (!input.files || !input.files.length) return;
    if (!currentProject) {
      const saved=await saveWizardDraft(false);
      if(!saved){input.value="";return;}
    }
    const file=input.files[0];
    const form=new FormData();
    form.append("projectSlug",currentProject.slug);
    form.append("kind","image");
    form.append("file",await optimizeImageForUpload(file));
    try{
      const uploaded=await api("/api/admin/media/upload",{method:"POST",body:form});
      const gallery=currentProject.content.gallery||[];
      currentProject.content.gallery=gallery.map((item)=>item.image===oldUrl?{image:uploaded.media.path,caption:item.caption||""}:item);
      $$("#project-media [data-gallery-image]").forEach((card)=>{
        if(card.dataset.galleryImage===oldUrl){
          card.dataset.galleryImage=uploaded.media.path;
          const img=card.querySelector("img");if(img)img.src=resolveImageUrl(uploaded.media.path);
        }
      });
      await saveWizardDraft(false);
      await loadEditorMedia(currentProject.slug);
      updateProjectLivePreview();
      const media=await api("/api/admin/media");
      const old=media.media.find((item)=>(item.path||item.url.replace(/^\/+/, ""))===oldUrl);
      if(old) {
        try{await api("/api/admin/media/"+old.id,{method:"DELETE"});}catch(error){}
      }
      toast("Gallery image replaced");
    }catch(error){toast(error.message);}
  }

  async function uploadAmenityImage(input, pathInput) {
    if (!input.files || !input.files.length) return;
    if (!currentProject) {
      const saved=await saveWizardDraft(false);
      if(!saved){input.value="";return;}
    }
    const file=input.files[0];
    const form=new FormData();
    form.append("projectSlug",currentProject.slug);
    form.append("kind","image");
    form.append("file",await optimizeImageForUpload(file));
    try{
      const uploaded=await api("/api/admin/media/upload",{method:"POST",body:form});
      if(pathInput) pathInput.value=uploaded.media.path;
      updateProjectLivePreview();
      toast("Amenity image uploaded");
    }catch(error){toast(error.message);}
  }

  async function uploadMedia(input, kind, documentCategory) {
    if (!currentProject) {
      const saved=await saveWizardDraft(false);
      if(!saved){ input.value=""; return; }
    }
    for (const file of input.files) {
      const form = new FormData();
      form.append("projectSlug", currentProject.slug);
      form.append("kind", kind);
      form.append("file", kind === "image" ? await optimizeImageForUpload(file) : file);
      try {
        const uploaded = await api("/api/admin/media/upload", { method:"POST", body:form });
        if (kind === "document" && uploaded.media) {
          const documents = currentProject.content.documents || [];
          if (!documents.some(document => document.mediaId === uploaded.media.id)) {
            documents.push({ mediaId:uploaded.media.id, title:file.name, description:"", preview:documentCategory === "floorplan", category:documentCategory||"brochure", visibility:"private" });
            currentProject.content.documents = documents;
            const saved = await saveWizardDraft(false);
            if (!saved) {
              throw new Error("The PDF uploaded, but it could not be linked to this project. Please save the project and check again.");
            }
            renderProjectPlanLists();
            updateProjectLivePreview();
          }
        }
        if (documentCategory === "floorplan" && kind === "image" && uploaded.media) {
          const floorPlans = currentProject.content.floorPlans || [];
          if (!floorPlans.some((item)=>item.mediaId===uploaded.media.id)) {
            floorPlans.push({ mediaId:uploaded.media.id, title:file.name, image:uploaded.media.path, configuration:"", area:"", description:"" });
            currentProject.content.floorPlans=floorPlans;
            const saved = await saveWizardDraft(false);
            if (!saved) {
              throw new Error("The image uploaded, but it could not be linked to this project. Please save the project and check again.");
            }
            renderProjectPlanLists();
            updateProjectLivePreview();
          }
        }
        toast("Upload complete");
      } catch (error) { toast(error.message); }
    }
    await loadEditorMedia(currentProject.slug);
  }

  async function uploadHeroImage(input, device) {
    if (!input.files || !input.files.length) return;
    if (!currentProject) {
      const saved=await saveWizardDraft(false);
      if(!saved){input.value="";return;}
    }
    const file=input.files[0];
    const form=new FormData();
    form.append("projectSlug",currentProject.slug);
    form.append("kind","image");
    form.append("file",await optimizeImageForUpload(file));
    try{
      const uploaded=await api("/api/admin/media/upload",{method:"POST",body:form});
      currentProject.content.hero=currentProject.content.hero||{};
      currentProject.content.hero.desktopImage=device==="desktop"?uploaded.media.path:currentProject.content.hero.desktopImage;
      currentProject.content.hero.mobileImage=device==="mobile"?uploaded.media.path:currentProject.content.hero.mobileImage;
      if(device==="desktop"){
        currentProject.content.hero.image=uploaded.media.path;
        currentCoverImage=uploaded.media.path;
      }
      const preview=document.getElementById(device+"-hero-preview");
      if(preview) preview.innerHTML=`<img src="${escapeHtml(resolveImageUrl(uploaded.media.path))}" alt="${escapeHtml(file.name)}"><span>${escapeHtml(file.name)}</span><small>Uploaded</small>`;
      await saveWizardDraft(false);
      updateProjectLivePreview();
      toast("Hero image uploaded");
    }catch(error){toast(error.message);}
  }

  document.addEventListener("click", async (event) => {
    const target = event.target;
    if (target.dataset.viewAction) {
      const name = target.dataset.viewAction;
      if (name === "editor") openEditor();
      if (name === "projects") loadProjects();
      if (name === "enquiries") loadEnquiries();
      if (name === "media") loadMedia();
    }
    if (target.dataset.view) showView(target.dataset.view);
    if (target.dataset.edit) openEditor(target.dataset.edit);
    if (target.dataset.preview) window.open(`/property.html?slug=${encodeURIComponent(target.dataset.preview)}&preview=1`, "_blank");
    if (target.dataset.publish) {
      try { await api("/api/admin/projects/" + target.dataset.publish + "/publish", { method:"POST" }); toast("Project published"); loadProjects(projectsPage); } catch(e){toast(e.message);}
    }
    if (target.dataset.unpublish) {
      try { await api("/api/admin/projects/" + target.dataset.unpublish + "/draft", { method:"POST" }); toast("Project moved to draft"); loadProjects(projectsPage); } catch(e){toast(e.message);}
    }
    if (target.dataset.duplicate) {
      try { await api("/api/admin/projects/" + target.dataset.duplicate + "/duplicate", { method:"POST" }); toast("Project duplicated"); loadProjects(projectsPage); } catch(e){toast(e.message);}
    }
    if (target.dataset.delete) {
      if (!confirm("Move this project to Trash? The project and uploaded files can be restored.")) return;
      try { await api("/api/admin/projects/" + target.dataset.delete, { method:"DELETE" }); toast("Project moved to Trash"); loadProjects(projectsPage); } catch(e){toast(e.message);}
    }
    if (target.dataset.restoreProject) {
      try { await api("/api/admin/projects/"+target.dataset.restoreProject+"/restore",{method:"POST"}); toast("Project restored"); loadTrash(); } catch(error){toast(error.message);}
    }
    if (target.dataset.permanentProject) {
      if(!confirm("Permanently delete this project? A recoverable backup must be created first.")) return;
      if(!confirm("Confirm permanent deletion. This cannot be undone through the CMS.")) return;
      try { await api("/api/admin/projects/"+target.dataset.permanentProject+"/permanent",{method:"POST"}); toast("Project permanently deleted; backup created"); loadTrash(); } catch(error){toast(error.message);}
    }
    if (target.dataset.removeProjectDocument) {
      if (!currentProject) return;
      if (!confirm("Remove this PDF from the project? The original file will remain in Media Library.")) return;
      currentProject.content.documents = (currentProject.content.documents || [])
        .filter((item) => item.mediaId !== target.dataset.removeProjectDocument);
      const saved = await saveWizardDraft(false);
      if (saved) {
        renderProjectPlanLists();
        updateProjectLivePreview();
        toast("PDF removed from project. You can now delete it from Media Library if it is not used elsewhere.");
      }
    }
    if (target.dataset.removeFloorplan) {
      if (!currentProject) return;
      if (!confirm("Remove this floor-plan image from the project? The original file will remain in Media Library.")) return;
      currentProject.content.floorPlans = (currentProject.content.floorPlans || [])
        .filter((item) => item.mediaId !== target.dataset.removeFloorplan);
      const saved = await saveWizardDraft(false);
      if (saved) {
        renderProjectPlanLists();
        updateProjectLivePreview();
        toast("Floor-plan image removed from project. You can now delete it from Media Library if it is not used elsewhere.");
      }
    }
    if (target.dataset.deleteMedia) {
      if (!confirm("Delete this media file?")) return;
      try { await api("/api/admin/media/" + target.dataset.deleteMedia, { method:"DELETE" }); toast("Media deleted"); if($("#view-editor").hidden) loadMedia(); else if(currentProject) loadEditorMedia(currentProject.slug); } catch(e){toast(e.message);}
    }
    if (target.dataset.editPage) {
      const row=await api("/api/admin/pages/"+encodeURIComponent(target.dataset.editPage));
      openPageEditor(row.page);
    }
    if (target.dataset.deletePage) {
      if (!confirm("Delete this website page?")) return;
      try { await api("/api/admin/pages/"+encodeURIComponent(target.dataset.deletePage),{method:"DELETE"}); toast("Page deleted"); loadPages(); } catch(error){toast(error.message);}
    }
    if (target.dataset.deleteEnquiry) {
      if (!confirm("Delete this enquiry?")) return;
      try {
        await api("/api/admin/enquiries/" + target.dataset.deleteEnquiry + "?source=" + encodeURIComponent(target.dataset.enquirySource), { method:"DELETE" });
        toast("Enquiry deleted");
        loadEnquiries();
      } catch(error){toast(error.message);}
    }
    if (target.dataset.useImage) {
      currentCoverImage = target.dataset.useImage;
      toast("Image selected as cover. Save the project to apply.");
    }
    if (target.dataset.removeGallery) {
      const url=target.dataset.removeGallery;
      if(currentProject){
        currentProject.content.gallery=(currentProject.content.gallery||[]).filter((item)=>item.image!==url);
      }
      const card=target.closest("[data-gallery-image]");
      card?.remove();
      updateProjectLivePreview();
      saveWizardDraft(false);
    }
    if (target.dataset.galleryUp || target.dataset.galleryDown) {
      const container=$("#project-media");
      const cards=$$("[data-gallery-image]",container);
      const index=Number(target.dataset.galleryUp!==undefined?target.dataset.galleryUp:target.dataset.galleryDown);
      const swap=index+(target.dataset.galleryUp!==undefined?-1:1);
      if(swap>=0&&swap<cards.length){
        const first=cards[index], second=cards[swap];
        if(target.dataset.galleryUp!==undefined) container.insertBefore(first,second);
        else container.insertBefore(second,first);
        updateProjectLivePreview();
      }
    }
  });

  document.addEventListener("change", (event) => {
    const el = event.target;
    if(el.matches("[data-amenity-image-upload]")){
      const row=el.closest(".dynamic-row");
      const pathInput=row?.querySelector('[name="amenityImage"]');
      uploadAmenityImage(el,pathInput);
    }
    if(el.matches("[data-replace-image]")) uploadReplacementImage(el,el.dataset.replaceImage);
    if (el.id === "project-search" || el.id === "project-status") loadProjects(1);
    if (el.id === "image-upload") uploadMedia(el,"image");
    if (el.id === "floorplan-image-upload") uploadMedia(el,"image","floorplan");
    if (el.id === "document-upload") uploadMedia(el,"document",$("#document-category")?.value||"brochure");
    if (el.dataset.enquiryStatus) {
      const note = prompt("Optional internal note:");
      api("/api/admin/enquiries/" + el.dataset.enquiryStatus, { method:"PATCH", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({status:el.value,source:el.dataset.enquirySource,note:note||""}) })
        .then(()=>toast("Enquiry updated")).catch(e=>toast(e.message));
    }
  });

  window.addEventListener("beforeunload",(event)=>{
    if(!unsavedChanges) return;
    event.preventDefault();
    event.returnValue="";
  });

  $("#login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await api("/api/admin/login", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({username:data.get("username"),password:data.get("password")}) });
      startApp();
    } catch (error) { $("#login-error").textContent = error.message; }
  });
  $("#toggle-password")?.addEventListener("click",()=>{
    const password=$("#login-password");
    const visible=password.type==="text";
    password.type=visible?"password":"text";
    $("#toggle-password").textContent=visible?"Show":"Hide";
    $("#toggle-password").setAttribute("aria-label",visible?"Show password":"Hide password");
  });
  $("#forgot-password")?.addEventListener("click",()=>{
    $("#login-error").textContent="Local password recovery: contact the server administrator or run npm run admin:create on this machine to create a new administrator account. No reset email or external service is used.";
  });
  $("#logout-button")?.addEventListener("click", async()=>{await api("/api/admin/logout",{method:"POST"});location.reload();});
  const SIDEBAR_KEY="kanishq-cms-sidebar-collapsed";
  const desktopQuery=window.matchMedia("(min-width: 901px)");
  function syncSidebarButtons() {
    const app=$("#cms-app");
    const open=desktopQuery.matches ? !app.classList.contains("sidebar-collapsed") : $(".sidebar").classList.contains("open");
    ["#menu-button","#sidebar-collapse"].forEach((selector)=>{
      const button=$(selector);
      if(!button) return;
      button.setAttribute("aria-expanded",String(open));
      button.setAttribute("aria-label",open?"Close sidebar":"Open sidebar");
      button.title=open?"Close sidebar":"Open sidebar";
    });
  }
  function toggleSidebar() {
    const app=$("#cms-app");
    if(desktopQuery.matches){
      const collapsed=app.classList.toggle("sidebar-collapsed");
      try{localStorage.setItem(SIDEBAR_KEY,collapsed?"1":"0");}catch(error){}
    } else {
      $(".sidebar").classList.toggle("open");
    }
    syncSidebarButtons();
  }
  try{ if(localStorage.getItem(SIDEBAR_KEY)==="1") $("#cms-app")?.classList.add("sidebar-collapsed"); }catch(error){}
  $("#menu-button")?.addEventListener("click",toggleSidebar);
  $("#sidebar-collapse")?.addEventListener("click",toggleSidebar);
  desktopQuery.addEventListener("change",syncSidebarButtons);
  syncSidebarButtons();

  async function startApp() {
    const session = await api("/api/admin/session");
    if (!session.authenticated) { $("#login-screen").hidden=false; $("#cms-app").hidden=true; return; }
    $("#login-screen").hidden=true; $("#cms-app").hidden=false;
    $("#admin-user").textContent = session.username;
    $$(".nav-item[data-view]").forEach((item) => item.addEventListener("click", ()=>{
      const name=item.dataset.view;
      if(name==="dashboard")loadDashboard();
      if(name==="projects")loadProjects();
      if(name==="editor")openEditor();
      if(name==="media")loadMedia();
      if(name==="enquiries")loadEnquiries();
      if(name==="settings")loadSettings();
      if(name==="homepage")loadHomepage();
      if(name==="footer")loadFooter();
      if(name==="navigation")loadNavigation();
      if(name==="pages")loadPages();
      if(name==="account")loadAccount();
      if(name==="backup")loadBackup();
      if(name==="floorplans")loadListModule("floorplans");
      if(name==="documents")loadListModule("documents");
      if(name==="amenities")loadAmenityConfigurationModule("amenities");
      if(name==="configurations")loadAmenityConfigurationModule("configurations");
      if(name==="featured")loadFeaturedProjects();
      if(name==="locations")loadLocations();
      if(name==="seo")loadSeoManagement();
      if(name==="admins")loadAccount();
      if(name==="trash")loadTrash();
    }));
    $("#add-project")?.addEventListener("click",()=>openEditor());
    await loadDashboard();
    startEnquiryNotifications();
  }

  api("/api/admin/session").then((session)=>{
    if(session.authenticated) startApp();
    else { $("#login-screen").hidden=false; $("#cms-app").hidden=true; }
  }).catch(()=>{
    $("#login-screen").hidden=false; $("#cms-app").hidden=true;
  });
})();
