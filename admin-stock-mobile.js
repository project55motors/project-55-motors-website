/* Responsive presentation for the existing stock table and its original controls. */
(() => {
  "use strict";

  const list = document.getElementById("stockMobileList");
  if (!list || !table || !stockFilters) return;

  const search = document.getElementById("stockMobileSearch");
  const filter = document.getElementById("stockMobileFilter");
  const title = document.getElementById("stockMobileTitle");
  const badge = document.getElementById("stockMobileStatus");
  const layout = window.matchMedia("(max-width: 960px)");
  const tableHeadings = Array.from(table.closest("table").tHead.rows[0].cells);
  const sectionHeadings = new Map([
    ["col-make", "Vehicle identity"],
    ["col-price", "Pricing and specifications"],
    ["col-status", "Listing"],
  ]);
  const actionGroups = [
    ["Documents and checks", ["Accounts", "Scan document", "PDI"]],
    ["Advertising", ["AI"]],
    ["Availability", ["Mark sold", "Inactive", "Revert"]],
  ];
  const actionLabels = new Map([
    ["PDI", "PDI checklist"],
    ["AI", "Generate AI advert copy"],
    ["Inactive", "Mark inactive"],
    ["Revert", "Mark available"],
  ]);
  let selectedId = null;
  let listScroll = 0;

  const filterButtons = Array.from(stockFilters.querySelectorAll("button[data-filter]"));
  for (const button of filterButtons) {
    const label = button.dataset.filter === "All" ? "All statuses" : button.textContent.trim();
    filter.add(new Option(label, button.dataset.filter));
  }
  filter.addEventListener("change", () => {
    filterButtons.find(button => button.dataset.filter === filter.value)?.click();
  });

  function statusLabel(status) {
    if (status === "In_prep") return "In Prep";
    if (status === "Arriving_soon") return "Arriving Soon";
    return status;
  }

  function stockRow(id) {
    return Array.from(table.rows).find(row => row.dataset.id === id);
  }

  function renderList() {
    const query = search.value.trim().toLowerCase().replace(/\s+/g, "");
    const renderedIds = new Set(Array.from(table.rows, row => row.dataset.id));
    const cars = filteredCars().filter(car => renderedIds.has(car.id) &&
      [car.Make_Model, car.Registration, car.VIN ?? car.VIN_number ?? car["VIN number"] ?? car["VIN Number"]]
        .some(value => String(value ?? "").toLowerCase().replace(/\s+/g, "").includes(query)));

    document.getElementById("stockMobileCount").textContent = `${cars.length} ${cars.length === 1 ? "vehicle" : "vehicles"}`;
    list.innerHTML = cars.map(car => {
      const status = normaliseStatus(car.Status);
      const photo = car.Photos?.[0]?.url;
      const price = car.Price == null || car.Price === "" ? "" : `£${fmt.format(car.Price)}`;
      const meta = [car.Registration, price].filter(Boolean).join(" · ");
      return `<button type="button" class="stock-mobile-card" data-id="${escapeHtml(car.id)}">
        <span class="stock-mobile-card-photo" aria-hidden="true">${photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy">` : ""}</span>
        <span class="stock-mobile-card-body">
          <span class="stock-mobile-card-name">${escapeHtml(car.Make_Model || "Vehicle")}</span>
          ${meta ? `<span class="stock-mobile-card-meta">${escapeHtml(meta)}</span>` : ""}
          <span class="stock-mobile-status" data-status="${escapeHtml(status)}">${escapeHtml(statusLabel(status))}</span>
        </span>
        <span class="stock-mobile-card-chevron" aria-hidden="true">›</span>
      </button>`;
    }).join("") || '<p class="stock-mobile-empty">No vehicles match your search and status filter.</p>';
  }

  function installActions(row) {
    const cell = row.querySelector(".col-actions");
    const buttonRow = cell.firstElementChild;
    const [primary, ...buttons] = Array.from(buttonRow.querySelectorAll("button"));
    primary.classList.add("stock-row-primary");

    const trigger = document.createElement("button");
    trigger.className = "admin-btn ghost stock-mobile-actions";
    trigger.type = "button";
    trigger.textContent = "Actions";
    trigger.setAttribute("aria-haspopup", "dialog");

    const secondary = document.createElement("div");
    secondary.className = "stock-row-secondary";
    secondary.append(...buttons);
    buttonRow.append(trigger, secondary);

    const dialog = document.createElement("dialog");
    dialog.className = "stock-action-dialog";
    dialog.setAttribute("aria-label", "Vehicle actions");
    dialog.innerHTML = `<header class="stock-action-dialog-head">
      <h2>Vehicle actions</h2>
      <form method="dialog"><button class="admin-btn ghost" type="submit" aria-label="Close vehicle actions">Close</button></form>
    </header>`;
    cell.append(dialog);

    const alternateLabels = buttons.flatMap(button => {
      const name = button.textContent.trim();
      return actionLabels.has(name) ? [{ button, name, alternate: actionLabels.get(name) }] : [];
    });
    trigger.addEventListener("click", () => {
      const grouped = new Set();
      for (const [heading, names] of actionGroups) {
        const group = names.map(name => buttons.find(button => button.textContent.trim() === name)).filter(Boolean);
        if (!group.length) continue;
        const label = document.createElement("p");
        label.className = "stock-action-group-label";
        label.textContent = heading;
        secondary.append(label, ...group);
        for (const button of group) grouped.add(button);
      }
      for (const button of buttons) {
        if (!grouped.has(button)) secondary.append(button);
      }
      dialog.append(secondary);
      for (const { button, alternate } of alternateLabels) button.textContent = alternate;
      dialog.showModal();
      dialog.querySelector("form button").focus();
    });

    // Close the sheet before the original button opens a prompt, popup or another dialog.
    secondary.addEventListener("click", event => {
      if (dialog.open && event.target.closest("button")) dialog.close();
    }, { capture: true });

    dialog.addEventListener("close", () => {
      secondary.replaceChildren(...buttons);
      trigger.after(secondary);
      for (const { button, name } of alternateLabels) {
        if (button.dataset.prevText) button.dataset.prevText = name;
        else button.textContent = name;
      }
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
  }

  function showRow(row) {
    const car = lastCars.find(record => record.id === row.dataset.id);
    const status = normaliseStatus(car.Status);
    row.classList.add("stock-mobile-selected");
    stockView.classList.add("stock-mobile-editing");
    title.textContent = car.Make_Model || "Vehicle";
    document.getElementById("stockMobileMeta").textContent = car.Registration || "";
    badge.dataset.status = status;
    badge.textContent = statusLabel(status);

    if (row.querySelector(".stock-mobile-field-label")) return;
    for (const cell of row.cells) {
      const control = cell.querySelector("input, textarea, select");
      if (!control) continue;
      const column = cell.classList[0];
      const label = document.createElement("label");
      const heading = tableHeadings.find(element => element.classList.contains(column));
      label.className = "stock-mobile-field-label";
      label.textContent = heading.textContent.trim();
      control.id = `stock-${car.id}-${column}`;
      label.htmlFor = control.id;
      cell.prepend(label);
      const section = sectionHeadings.get(column);
      if (section) {
        const heading = document.createElement("h3");
        heading.className = "stock-mobile-section-label";
        heading.textContent = section;
        cell.prepend(heading);
      }
      if (["col-registration", "col-vin"].includes(column)) {
        control.autocapitalize = "characters";
        control.autocomplete = "off";
        control.spellcheck = false;
      }
      if (["col-price", "col-engine", "col-mileage"].includes(column)) {
        control.inputMode = column === "col-mileage" ? "numeric" : "decimal";
      }
    }
    installActions(row);
  }

  function resetSelection() {
    stockRow(selectedId)?.classList.remove("stock-mobile-selected");
    stockView.classList.remove("stock-mobile-editing");
    selectedId = null;
  }

  search.addEventListener("input", renderList);
  list.addEventListener("click", event => {
    const card = event.target.closest("button[data-id]");
    const row = card && stockRow(card.dataset.id);
    if (!row) return;
    selectedId = card.dataset.id;
    listScroll = window.scrollY;
    showRow(row);
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  });
  document.getElementById("stockMobileBack").addEventListener("click", () => {
    const id = selectedId;
    resetSelection();
    const card = Array.from(list.querySelectorAll("button[data-id]")).find(button => button.dataset.id === id);
    (card || search).focus({ preventScroll: true });
    window.scrollTo(0, listScroll);
  });

  function syncStock() {
    filter.value = stockFilter;
    renderList();
    if (!selectedId) return;
    const row = stockRow(selectedId);
    if (row) showRow(row);
    else if (table.rows.length || !filteredCars().some(car => car.id === selectedId)) resetSelection();
  }

  // Core rendering continues to own the actual rows, including replacement after Save.
  new MutationObserver(syncStock).observe(table, { childList: true });
  syncStock();

  layout.addEventListener("change", event => {
    if (!event.matches) table.querySelector(".stock-action-dialog[open]")?.close();
  });
  if (window.visualViewport) {
    const updateKeyboard = () => {
      const editing = document.activeElement?.matches(".stock-mobile-selected input, .stock-mobile-selected textarea");
      stockView.classList.toggle("stock-mobile-keyboard", editing && window.innerHeight - window.visualViewport.height > 120);
    };
    window.visualViewport.addEventListener("resize", updateKeyboard);
    table.addEventListener("focusout", () => requestAnimationFrame(updateKeyboard));
  }
  stockView.classList.add("stock-mobile-ready");
})();
