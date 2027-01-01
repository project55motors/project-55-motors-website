/* Responsive presentation for the existing stock table and its original controls. */
(() => {
  "use strict";

  const list = document.getElementById("stockMobileList");
  if (!list || !table || !stockFilters) return;

  const search = document.getElementById("stockMobileSearch");
  const filter = document.getElementById("stockMobileFilter");
  const title = document.getElementById("stockMobileTitle");
  const badge = document.getElementById("stockMobileStatus");
  const phoneStyles = document.getElementById("stockPhoneStyles");
  // Narrow iPad and desktop windows still use the table.
  const phone = Boolean(phoneStyles) && (/\b(?:iPhone|iPod)\b|\bAndroid\b.*\bMobile\b/i.test(navigator.userAgent) ||
    ["iPhone", "iPod"].includes(navigator.platform));
  if (phone) phoneStyles.media = "all";
  const tableHeadings = Array.from(table.closest("table").tHead.rows[0].cells);
  const sectionHeadings = new Map([
    ["col-make", "Vehicle identity"],
    ["col-price", "Pricing and specifications"],
    ["col-status", "Listing"],
  ]);
  const statusShortcuts = new Set(["Inactive", "Revert"]);
  const actionLabels = new Map([
    ["PDI", "PDI checklist"],
    ["AI", "Generate AI advert copy"],
    ["Inactive", "Mark inactive"],
    ["Revert", "Mark available"],
  ]);
  let selectedId = null;
  let listScroll = 0;
  let tableMenu;
  let tableMenuTrigger;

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

  function positionTableMenu() {
    if (!tableMenuTrigger) return;
    if (!tableMenuTrigger.isConnected) {
      closeTableMenu();
      return;
    }
    const edge = 12;
    const gap = 8;
    const anchor = tableMenuTrigger.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const topEdge = viewport?.offsetTop ?? 0;
    const rightEdge = left + (viewport?.width ?? clientWidth);
    const bottomEdge = topEdge + (viewport?.height ?? clientHeight);
    if (anchor.bottom <= topEdge || anchor.top >= bottomEdge || anchor.right <= left || anchor.left >= rightEdge) {
      closeTableMenu();
      return;
    }
    tableMenu.style.setProperty("--stock-menu-max-height", `${Math.max(44, Math.min(440, bottomEdge - topEdge - edge * 2))}px`);
    tableMenu.style.setProperty("--stock-menu-max-width", `${Math.max(0, rightEdge - left - edge * 2)}px`);
    const menu = tableMenu.getBoundingClientRect();
    const below = anchor.bottom + gap;
    const top = below + menu.height <= bottomEdge - edge ? below : anchor.top - menu.height - gap;
    const right = Math.max(clientWidth - rightEdge + edge, Math.min(clientWidth - anchor.right, clientWidth - left - menu.width - edge));
    tableMenu.style.setProperty("--stock-menu-top", `${Math.max(topEdge + edge, top)}px`);
    tableMenu.style.setProperty("--stock-menu-right", `${right}px`);
  }

  function closeTableMenu(restoreFocus = false) {
    if (!tableMenuTrigger) return;
    const trigger = tableMenuTrigger;
    tableMenuTrigger = null;
    tableMenu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
  }

  function openTableMenu(trigger, actions) {
    const wasOpen = tableMenuTrigger === trigger;
    closeTableMenu();
    if (wasOpen) return;

    if (!tableMenu) {
      tableMenu = document.createElement("div");
      tableMenu.id = "stockTableActionsMenu";
      tableMenu.setAttribute("role", "dialog");
      tableMenu.setAttribute("aria-label", "Vehicle actions");
      tableMenu.innerHTML = `<header class="stock-action-dialog-head">
        <h2>Vehicle actions</h2>
        <button class="admin-btn ghost" type="button" aria-label="Close vehicle actions">Close</button>
      </header><div class="stock-action-list"></div>`;
      tableMenu.querySelector("header button").addEventListener("click", () => closeTableMenu(true));
      document.body.append(tableMenu);
    }

    const actionList = tableMenu.querySelector(".stock-action-list");
    const buttons = actions.map(action => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "admin-btn ghost";
      if (action.name === "Inactive") button.classList.add("stock-menu-status-start");
      button.textContent = action.label;
      button.disabled = action.button.disabled;
      button.addEventListener("click", () => {
        closeTableMenu(true);
        // Keep row-aware handlers and native popup activation on the original command.
        action.button.click();
      });
      return button;
    });
    actionList.replaceChildren(...buttons);
    tableMenuTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    tableMenu.hidden = false;
    positionTableMenu();
    tableMenu.querySelector("header button").focus({ preventScroll: true });
  }

  function installActions(row) {
    if (row.classList.contains("stock-table-actions-ready")) return;
    const cell = row.querySelector(".col-actions");
    const buttonRow = cell.firstElementChild;
    const [primary, ...buttons] = Array.from(buttonRow.querySelectorAll("button"));
    primary.classList.add("stock-row-primary");

    const trigger = document.createElement("button");
    trigger.className = "admin-btn ghost stock-mobile-actions";
    trigger.type = "button";
    trigger.textContent = "Actions";
    trigger.setAttribute("aria-haspopup", "dialog");

    buttonRow.append(trigger);

    const actions = buttons.map(button => {
      const name = button.textContent.trim();
      return { button, name, label: actionLabels.get(name) ?? name };
    }).filter(action => action.name !== "Mark sold");
    const aiIndex = actions.findIndex(action => action.name === "AI");
    if (aiIndex !== -1 && actions.some(action => action.name === "PDI")) {
      const [ai] = actions.splice(aiIndex, 1);
      actions.splice(actions.findIndex(action => action.name === "PDI") + 1, 0, ai);
    }
    row.classList.add("stock-table-actions-ready");

    if (!phone) {
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-controls", "stockTableActionsMenu");
      trigger.addEventListener("click", () => openTableMenu(trigger, actions));
      return;
    }

    const dialog = document.createElement("dialog");
    dialog.className = "stock-action-dialog";
    dialog.setAttribute("aria-label", "Vehicle actions");
    dialog.innerHTML = `<header class="stock-action-dialog-head">
      <h2>Vehicle actions</h2>
      <form method="dialog"><button class="admin-btn ghost" type="submit" aria-label="Close vehicle actions">Close</button></form>
    </header><div class="stock-action-list"></div>`;
    cell.append(dialog);

    const actionList = dialog.querySelector(".stock-action-list");
    const phoneActions = actions.filter(action => !statusShortcuts.has(action.name));
    trigger.addEventListener("click", () => {
      for (const { button, name, label } of phoneActions) {
        if (name !== label) button.textContent = label;
        actionList.append(button);
      }
      dialog.showModal();
      dialog.querySelector("form button").focus();
    });

    // Close the sheet before the original button opens a prompt, popup or another dialog.
    actionList.addEventListener("click", event => {
      if (dialog.open && event.target.closest("button")) dialog.close();
    }, { capture: true });

    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      trigger.before(...buttons);
      for (const { button, name, label } of actions) {
        if (name === label) continue;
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

  function displayStatusOptions(row) {
    for (const option of row.querySelectorAll("td.col-status select option[value]")) {
      const label = statusLabel(option.value);
      if (label !== option.value) option.textContent = label;
    }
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
    displayStatusOptions(row);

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
    if (!phone) {
      if (tableMenuTrigger && !tableMenuTrigger.isConnected) closeTableMenu();
      for (const row of table.querySelectorAll("tr[data-id]")) installActions(row);
      return;
    }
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

  if (!phone) {
    function dismissOutside(event) {
      if (tableMenuTrigger && !tableMenu.contains(event.target) && !tableMenuTrigger.contains(event.target)) closeTableMenu();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", event => {
      if (!tableMenuTrigger || event.key !== "Escape") return;
      event.preventDefault();
      closeTableMenu(true);
    });
    document.addEventListener("scroll", event => {
      if (tableMenuTrigger && !tableMenu.contains(event.target)) positionTableMenu();
    }, true);
    window.addEventListener("resize", positionTableMenu);
    window.visualViewport?.addEventListener("resize", positionTableMenu);
  }
  if (phone && window.visualViewport) {
    const updateKeyboard = () => {
      const editing = document.activeElement?.matches(".stock-mobile-selected input, .stock-mobile-selected textarea");
      stockView.classList.toggle("stock-mobile-keyboard", editing && window.innerHeight - window.visualViewport.height > 120);
    };
    window.visualViewport.addEventListener("resize", updateKeyboard);
    table.addEventListener("focusout", () => requestAnimationFrame(updateKeyboard));
  }
  stockView.classList.add(phone ? "stock-mobile-ready" : "stock-table-ready");
})();
