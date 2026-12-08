(function () {
  const TRACK_META = {
    "Individual Contributor (IC)": {
      levels: "L3 – L5",
      summary: "Hands-on software, data, infrastructure, security, and product design execution."
    },
    "Staff / Principal IC": {
      levels: "L6 – L8+",
      summary: "Multi-team and org-wide technical strategy, system architecture, and RFC leadership."
    },
    "People & Org Leadership": {
      levels: "M1 – D1+",
      summary: "Engineering management, hiring, talent growth, org design, and delivery execution."
    },
    "Customer & Field Engineering": {
      levels: "L4 – L6+",
      summary: "Enterprise cloud/AI solutions architecture, forward-deployed engineering, and DevRel."
    },
    "Product & Program Leadership": {
      levels: "L5 – L6",
      summary: "Product vision, roadmapping, and multi-quarter cross-functional program orchestration."
    },
    "Research & Applied Science": {
      levels: "L5 – L7+",
      summary: "Frontier AI/deep learning research, model scaling, and research-to-production transfer."
    }
  };

  const searchInput = document.getElementById("search-input");
  const trackFilter = document.getElementById("track-filter");
  const categoryFilter = document.getElementById("category-filter");
  const sortSelect = document.getElementById("sort-select");
  const tracksGrid = document.getElementById("tracks-grid");
  const viewCardsContainer = document.getElementById("view-cards-container");
  const viewTableContainer = document.getElementById("view-table-container");
  const jobsGrid = document.getElementById("jobs-grid");
  const jobsTableBody = document.getElementById("jobs-table-body");
  const resultsCount = document.getElementById("results-count");
  const resetBtn = document.getElementById("reset-btn");
  const exportFilteredBtn = document.getElementById("export-filtered-btn");
  const copyJsonBtn = document.getElementById("copy-json-btn");
  const viewCardsBtn = document.getElementById("view-cards-btn");
  const viewTableBtn = document.getElementById("view-table-btn");
  const modal = document.getElementById("role-modal");
  const modalClose = document.getElementById("modal-close");
  const modalCopyLink = document.getElementById("modal-copy-link");
  const toastEl = document.getElementById("toast");

  let allJobs = [];
  let currentFiltered = [];
  let activeRoleId = null;
  let viewMode = "cards";
  let toastTimer = null;

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  function formatCurrency(num) {
    return "$" + Number(num).toLocaleString("en-US");
  }

  function populateSelect(selectEl, values) {
    values.forEach((val) => {
      const option = document.createElement("option");
      option.value = val;
      option.textContent = val;
      selectEl.appendChild(option);
    });
  }

  function computeHeroMetrics(jobs) {
    if (!jobs.length) return;
    const minBase = Math.min(...jobs.map((j) => j.salary_usd.min));
    const maxBase = Math.max(...jobs.map((j) => j.salary_usd.max));
    const sortedMax = [...jobs.map((j) => j.salary_usd.max)].sort((a, b) => a - b);
    const mid = Math.floor(sortedMax.length / 2);
    const medianMax = sortedMax.length % 2 === 0
      ? Math.round((sortedMax[mid - 1] + sortedMax[mid]) / 2)
      : sortedMax[mid];

    document.getElementById("stat-total-roles").textContent = String(jobs.length);
    document.getElementById("stat-base-range").textContent =
      `$${Math.round(minBase / 1000)}k–$${Math.round(maxBase / 1000)}k`;
    document.getElementById("stat-median-base").textContent = formatCurrency(medianMax);
  }

  function renderTracksMatrix(jobs) {
    const counts = {};
    jobs.forEach((j) => {
      counts[j.track] = (counts[j.track] || 0) + 1;
    });

    tracksGrid.innerHTML = "";
    Object.keys(counts).forEach((trackName) => {
      const meta = TRACK_META[trackName] || { levels: "L4+", summary: "" };
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "track-tile" + (trackFilter.value === trackName ? " active" : "");
      tile.setAttribute("aria-pressed", trackFilter.value === trackName ? "true" : "false");
      tile.innerHTML = `
        <div>
          <div class="track-tile-top">
            <span class="track-levels">${meta.levels}</span>
            <span class="track-count">${counts[trackName]} ${counts[trackName] === 1 ? "role" : "roles"}</span>
          </div>
          <h3 style="margin-top: 0.6rem;">${trackName}</h3>
        </div>
        <p>${meta.summary}</p>
      `;

      tile.addEventListener("click", () => {
        trackFilter.value = trackFilter.value === trackName ? "all" : trackName;
        renderAll();
      });

      tracksGrid.appendChild(tile);
    });
  }

  function syncUrlState() {
    const params = new URLSearchParams();
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
    if (trackFilter.value !== "all") params.set("track", trackFilter.value);
    if (categoryFilter.value !== "all") params.set("category", categoryFilter.value);
    if (sortSelect.value !== "default") params.set("sort", sortSelect.value);
    if (viewMode !== "cards") params.set("view", viewMode);
    if (activeRoleId) params.set("role", activeRoleId);

    const query = params.toString();
    const newUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    window.history.replaceState(null, "", newUrl);
  }

  function restoreUrlState() {
    const params = new URLSearchParams(window.location.search);
    if (params.has("q")) searchInput.value = params.get("q");
    if (params.has("track")) trackFilter.value = params.get("track");
    if (params.has("category")) categoryFilter.value = params.get("category");
    if (params.has("sort")) sortSelect.value = params.get("sort");
    if (params.get("view") === "table") {
      setViewMode("table", false);
    }
    if (params.has("role")) {
      const target = allJobs.find((j) => j.id === params.get("role"));
      if (target) openRoleModal(target);
    }
  }

  function setViewMode(mode, shouldSync = true) {
    viewMode = mode;
    const isCards = mode === "cards";

    viewCardsBtn.classList.toggle("active", isCards);
    viewCardsBtn.setAttribute("aria-pressed", String(isCards));
    viewTableBtn.classList.toggle("active", !isCards);
    viewTableBtn.setAttribute("aria-pressed", String(!isCards));

    viewCardsContainer.hidden = !isCards;
    viewTableContainer.hidden = isCards;

    if (shouldSync) syncUrlState();
  }

  function openRoleModal(job) {
    activeRoleId = job.id;
    document.getElementById("modal-title").textContent = job.title;

    document.getElementById("modal-badges").innerHTML = `
      <span class="badge badge-track">${job.track}</span>
      <span class="badge">${job.category}</span>
      <span class="badge">${job.level}</span>
    `;

    document.getElementById("modal-comp-grid").innerHTML = `
      <div class="modal-stat">
        <span class="comp-label">Base Salary (USD)</span>
        <span class="comp-value">${formatCurrency(job.salary_usd.min)} – ${formatCurrency(job.salary_usd.max)}</span>
      </div>
      <div class="modal-stat">
        <span class="comp-label">Est. Total Comp (USD)</span>
        <span class="comp-value comp-value-tc">$${job.salary_usd.total_comp_estimate}</span>
      </div>
      <div class="modal-stat">
        <span class="comp-label">Typical Experience</span>
        <span class="comp-value">${job.experience_years}</span>
      </div>
    `;

    document.getElementById("modal-description").textContent = job.description;
    document.getElementById("modal-responsibilities").innerHTML =
      job.responsibilities.map((item) => `<li>${item}</li>`).join("");
    document.getElementById("modal-skills").innerHTML =
      job.skills.map((skill) => `<span class="skill-tag">${skill}</span>`).join("");
    document.getElementById("modal-interview").innerHTML =
      job.interview_focus.map((item) => `<li>${item}</li>`).join("");

    document.getElementById("modal-education").textContent = job.education;
    document.getElementById("modal-experience").textContent = job.experience_years;
    document.getElementById("modal-id").textContent = job.id;

    syncUrlState();

    if (typeof modal.showModal === "function") {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute("open", "");
    }
  }

  function closeRoleModal() {
    activeRoleId = null;
    if (typeof modal.close === "function" && modal.open) {
      modal.close();
    } else {
      modal.removeAttribute("open");
    }
    syncUrlState();
  }

  function renderCards(list) {
    if (list.length === 0) {
      jobsGrid.innerHTML = `<div class="empty-state">No roles match the current filters. Try clearing your search or selecting another career track.</div>`;
      return;
    }

    jobsGrid.innerHTML = "";
    list.forEach((job) => {
      const card = document.createElement("article");
      card.className = "job-card";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `Inspect ${job.title}`);

      const visibleSkills = job.skills.slice(0, 4);
      const extraCount = job.skills.length - visibleSkills.length;

      card.innerHTML = `
        <div>
          <div class="card-badges">
            <span class="badge badge-track">${job.track}</span>
            <span class="badge">${job.level}</span>
          </div>
          <h3>${job.title}</h3>
          <p class="job-desc">${job.description}</p>
        </div>

        <div>
          <div class="comp-box">
            <div>
              <span class="comp-label">Base Salary (USD)</span>
              <span class="comp-value">${formatCurrency(job.salary_usd.min)} – ${formatCurrency(job.salary_usd.max)}</span>
            </div>
            <div>
              <span class="comp-label">Est. Total Comp</span>
              <span class="comp-value comp-value-tc">$${job.salary_usd.total_comp_estimate}</span>
            </div>
          </div>

          <div class="tag-list" style="margin-top: 0.8rem;">
            ${visibleSkills.map((s) => `<span class="skill-tag">${s}</span>`).join("")}
            ${extraCount > 0 ? `<span class="skill-tag">+${extraCount}</span>` : ""}
          </div>

          <div class="card-footer" style="margin-top: 0.9rem;">
            <span>${job.category}</span>
            <span class="view-details">Details &rarr;</span>
          </div>
        </div>
      `;

      card.addEventListener("click", () => openRoleModal(job));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openRoleModal(job);
        }
      });

      jobsGrid.appendChild(card);
    });
  }

  function renderTable(list) {
    if (list.length === 0) {
      jobsTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 2.25rem; color: var(--ink-muted);">No roles match the current filters.</td></tr>`;
      return;
    }

    jobsTableBody.innerHTML = "";
    list.forEach((job) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${job.title}</strong><br><span style="font-size:0.78rem; color:var(--ink-muted);">${job.category}</span></td>
        <td><span class="badge badge-track">${job.track}</span></td>
        <td class="mono" style="font-size:0.8rem;">${job.level}</td>
        <td class="mono" style="font-size:0.82rem;"><strong>${formatCurrency(job.salary_usd.min)} – ${formatCurrency(job.salary_usd.max)}</strong></td>
        <td class="mono comp-value-tc" style="font-size:0.82rem; font-weight:600;">$${job.salary_usd.total_comp_estimate}</td>
        <td style="font-size:0.82rem; color:var(--ink-secondary);">${job.skills.slice(0, 3).join(", ")}</td>
        <td><span class="view-details">Inspect &rarr;</span></td>
      `;
      tr.addEventListener("click", () => openRoleModal(job));
      jobsTableBody.appendChild(tr);
    });
  }

  function renderAll() {
    const q = searchInput.value.trim().toLowerCase();
    const selectedTrack = trackFilter.value;
    const selectedCategory = categoryFilter.value;
    const sortMode = sortSelect.value;

    let filtered = allJobs.filter((job) => {
      const matchesTrack = selectedTrack === "all" || job.track === selectedTrack;
      const matchesCategory = selectedCategory === "all" || job.category === selectedCategory;
      if (!matchesTrack || !matchesCategory) return false;

      if (!q) return true;
      const haystack = [
        job.id,
        job.title,
        job.category,
        job.track,
        job.level,
        job.description,
        job.education,
        ...job.skills,
        ...job.responsibilities,
        ...job.interview_focus
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    if (sortMode === "base-desc") {
      filtered = [...filtered].sort((a, b) => b.salary_usd.max - a.salary_usd.max);
    } else if (sortMode === "base-asc") {
      filtered = [...filtered].sort((a, b) => a.salary_usd.min - b.salary_usd.min);
    } else if (sortMode === "title-asc") {
      filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    }

    currentFiltered = filtered;

    const hasFilters =
      q !== "" || selectedTrack !== "all" || selectedCategory !== "all" || sortMode !== "default";
    resetBtn.hidden = !hasFilters;
    resultsCount.textContent = `Showing ${filtered.length} of ${allJobs.length} roles`;

    renderTracksMatrix(allJobs);
    renderCards(filtered);
    renderTable(filtered);
    syncUrlState();
  }

  function resetFilters() {
    searchInput.value = "";
    trackFilter.value = "all";
    categoryFilter.value = "all";
    sortSelect.value = "default";
    renderAll();
  }

  modalClose.addEventListener("click", closeRoleModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeRoleModal();
  });
  modal.addEventListener("close", () => {
    activeRoleId = null;
    syncUrlState();
  });

  modalCopyLink.addEventListener("click", () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      showToast("Direct role link copied to clipboard");
    });
  });

  copyJsonBtn.addEventListener("click", () => {
    navigator.clipboard.writeText(JSON.stringify(allJobs, null, 2)).then(() => {
      showToast("Full JSON dataset copied to clipboard");
    });
  });

  exportFilteredBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(currentFiltered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tech-jobs-filtered.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  viewCardsBtn.addEventListener("click", () => setViewMode("cards"));
  viewTableBtn.addEventListener("click", () => setViewMode("table"));

  searchInput.addEventListener("input", renderAll);
  trackFilter.addEventListener("change", renderAll);
  categoryFilter.addEventListener("change", renderAll);
  sortSelect.addEventListener("change", renderAll);
  resetBtn.addEventListener("click", resetFilters);

  fetch("data/jobs.json")
    .then((res) => {
      if (!res.ok) throw new Error("Failed to load data/jobs.json");
      return res.json();
    })
    .then((data) => {
      allJobs = data;
      computeHeroMetrics(allJobs);
      const tracks = [...new Set(data.map((j) => j.track))];
      const categories = [...new Set(data.map((j) => j.category))];
      populateSelect(trackFilter, tracks);
      populateSelect(categoryFilter, categories);
      restoreUrlState();
      renderAll();
    })
    .catch((err) => {
      resultsCount.textContent = "Dataset load error";
      jobsGrid.innerHTML = `<div class="empty-state">Unable to fetch <code>data/jobs.json</code>. If previewing locally via <code>file://</code>, serve <code>docs/</code> over HTTP (e.g., <code>python3 -m http.server</code>).</div>`;
      console.error(err);
    });
})();
