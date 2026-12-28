(function () {
  const DATA = window.DF_DATA;
  const STORAGE_KEY = "df_randomizer_state_v2";
  const LEGACY_KEY = "df_randomizer_state_v1";

  const defaultState = {
    settings: {
      noRepeat: true,
      matchTier: false,
      autoResetMap: true,
      categories: { ar: true, dmr: true, sr: true, lmg: true },
      tiers: { 3: true, 4: true },
      noRepeatScope: { weapon: true, helmet: true, armor: true, map: true }
    },
    used: {
      weapon: [],
      helmet: [],
      armor: [],
      map: []
    },
    locks: {
      weapon: false,
      helmet: false,
      armor: false,
      map: false
    },
    current: {
      weapon: null,
      helmet: null,
      armor: null,
      map: null
    },
    buildCodes: [],
    history: []
  };

  let state = loadState();
  let isRolling = false;
  let toastTimer = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          settings: {
            ...defaultState.settings,
            ...(parsed.settings || {}),
            categories: { ...defaultState.settings.categories, ...(parsed.settings?.categories || {}) },
            tiers: { 3: parsed.settings?.tiers?.[3] ?? true, 4: parsed.settings?.tiers?.[4] ?? true },
            noRepeatScope: { ...defaultState.settings.noRepeatScope, ...(parsed.settings?.noRepeatScope || {}) }
          },
          used: { ...defaultState.used, ...(parsed.used || {}) },
          locks: { ...defaultState.locks, ...(parsed.locks || {}) },
          current: { ...defaultState.current, ...(parsed.current || {}) },
          buildCodes: Array.isArray(parsed.buildCodes) ? parsed.buildCodes : [],
          history: Array.isArray(parsed.history) ? parsed.history : []
        };
      }
      // Migrate buildCodes from v1 if present
      const legacyRaw = localStorage.getItem(LEGACY_KEY);
      const fresh = structuredClone(defaultState);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (Array.isArray(legacy.buildCodes)) {
          fresh.buildCodes = legacy.buildCodes;
        }
      }
      return fresh;
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error("Failed to save state:", e);
    }
  }

  const $ = (id) => document.getElementById(id);
  const byId = (arr, id) => arr.find((item) => item.id === id) || null;
  const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  async function copyText(text, successMsg = "已复制到剪贴板") {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showToast(successMsg);
    } catch {
      showToast("复制失败，请手动长按复制");
    }
  }

  function getEligibleList(slot) {
    if (slot === "map") return DATA.maps;
    if (slot === "weapon") {
      return DATA.weapons.filter((w) => state.settings.categories[w.cat]);
    }
    if (slot === "helmet") {
      return DATA.helmets.filter((h) => state.settings.tiers[h.tier]);
    }
    if (slot === "armor") {
      return DATA.armors.filter((a) => state.settings.tiers[a.tier]);
    }
    return [];
  }

  function getAvailablePool(slot, tierConstraint = null) {
    let eligible = getEligibleList(slot);
    if (tierConstraint !== null) {
      eligible = eligible.filter((item) => item.tier === tierConstraint);
    }
    if (!state.settings.noRepeat || !state.settings.noRepeatScope[slot]) {
      return eligible;
    }
    const usedSet = new Set(state.used[slot]);
    return eligible.filter((item) => !usedSet.has(item.id));
  }

  function markUsed(slot, item) {
    if (!item) return;
    if (state.settings.noRepeat && state.settings.noRepeatScope[slot]) {
      if (!state.used[slot].includes(item.id)) {
        state.used[slot].push(item.id);
      }
    }
  }

  function resetPool(slot = "all") {
    if (slot === "all") {
      state.used = { weapon: [], helmet: [], armor: [], map: [] };
      showToast("已刷新重置所有去重池！");
    } else {
      state.used[slot] = [];
      const names = { weapon: "枪械", helmet: "头盔", armor: "护甲", map: "地图" };
      showToast(`已刷新重置${names[slot]}池！`);
    }
    saveState();
    renderAll();
  }

  function rollSlots(slotsToRoll) {
    if (isRolling) return;

    for (const slot of slotsToRoll) {
      if (getEligibleList(slot).length === 0) {
        showToast("当前筛选条件没有可用项目，请至少勾选一种类型");
        return;
      }
    }

    if (
      slotsToRoll.includes("map") &&
      state.settings.noRepeat &&
      state.settings.noRepeatScope.map &&
      getAvailablePool("map").length === 0 &&
      state.settings.autoResetMap
    ) {
      state.used.map = [];
      showToast("3 张普通地图已全部轮换完毕，已自动刷新地图池");
    }

    const picked = {};
    const exhausted = [];
    const ordered = ["map", "helmet", "armor", "weapon"].filter((s) => slotsToRoll.includes(s));

    for (const slot of ordered) {
      let tierConstraint = null;
      if (slot === "armor" && state.settings.matchTier) {
        const refHelmet = picked.helmet || (state.current.helmet ? byId(DATA.helmets, state.current.helmet) : null);
        if (refHelmet) tierConstraint = refHelmet.tier;
      }

      let pool = getAvailablePool(slot, tierConstraint);
      if (pool.length === 0 && tierConstraint !== null) {
        pool = getAvailablePool(slot, null);
      }

      if (pool.length === 0) {
        exhausted.push(slot);
      } else {
        picked[slot] = pickRandom(pool);
      }
    }

    if (exhausted.length > 0 && Object.keys(picked).length === 0) {
      renderExhaustedBanner(exhausted);
      showToast("不重复池已抽空，请点击「刷新重置池子」");
      return;
    }

    isRolling = true;
    const rollBtn = $("rollAllBtn");
    rollBtn.disabled = true;

    const animatingSlots = Object.keys(picked);
    animatingSlots.forEach((slot) => {
      const card = document.querySelector(`.result-card[data-slot="${slot}"]`);
      if (card) card.classList.add("rolling");
    });

    let ticks = 0;
    const maxTicks = 7;
    const interval = setInterval(() => {
      ticks++;
      animatingSlots.forEach((slot) => {
        const eligible = getEligibleList(slot);
        if (eligible.length > 0) {
          renderSlotPreview(slot, pickRandom(eligible));
        }
      });

      if (ticks >= maxTicks) {
        clearInterval(interval);
        animatingSlots.forEach((slot) => {
          const item = picked[slot];
          state.current[slot] = item.id;
          markUsed(slot, item);
          const card = document.querySelector(`.result-card[data-slot="${slot}"]`);
          if (card) {
            card.classList.remove("rolling");
            card.classList.remove("pop");
            void card.offsetWidth;
            card.classList.add("pop");
          }
        });

        if (state.current.weapon || state.current.map) {
          state.history.unshift({
            time: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            map: state.current.map,
            helmet: state.current.helmet,
            armor: state.current.armor,
            weapon: state.current.weapon
          });
          if (state.history.length > 40) state.history.pop();
        }

        // Rotate Gemini quote
        $("geminiQuote").textContent = `「${pickRandom(DATA.geminiQuotes)}」`;

        isRolling = false;
        rollBtn.disabled = false;
        saveState();
        renderAll();
        if (exhausted.length > 0) {
          renderExhaustedBanner(exhausted);
        }
      }
    }, 45);
  }

  function renderSlotPreview(slot, item) {
    if (slot === "map") {
      $("resMapName").textContent = item.name;
      $("resMapImg").src = item.img;
    } else if (slot === "helmet") {
      $("resHelmetName").textContent = item.name;
      $("resHelmetImg").src = item.img;
    } else if (slot === "armor") {
      $("resArmorName").textContent = item.name;
      $("resArmorImg").src = item.img;
    } else if (slot === "weapon") {
      $("resWeaponName").textContent = item.name;
      $("resWeaponImg").src = DATA.weaponCategories[item.cat].img;
    }
  }

  function renderExhaustedBanner(exhaustedSlots) {
    const banner = $("exhaustedBanner");
    if (!exhaustedSlots || exhaustedSlots.length === 0) {
      banner.classList.add("hidden");
      return;
    }
    const labels = { weapon: "枪械", helmet: "头盔", armor: "护甲", map: "地图" };
    const names = exhaustedSlots.map((s) => labels[s]).join("、");
    banner.innerHTML = `
      <span>⚠️ <strong>${names}</strong>的不重复池已全部抽完，刷新重置后可继续随机。</span>
      <button class="btn btn-outline btn-sm" id="bannerResetBtn">立即重置全部池子</button>
    `;
    banner.classList.remove("hidden");
    $("bannerResetBtn").addEventListener("click", () => resetPool("all"));
  }

  function renderWeaponCategoryBar() {
    const bar = $("weaponCategoryBar");
    bar.innerHTML = Object.entries(DATA.weaponCategories)
      .map(([key, info]) => {
        const active = !!state.settings.categories[key];
        const totalInCat = DATA.weapons.filter((w) => w.cat === key).length;
        const usedSet = new Set(state.used.weapon);
        const availInCat =
          state.settings.noRepeat && state.settings.noRepeatScope.weapon
            ? DATA.weapons.filter((w) => w.cat === key && !usedSet.has(w.id)).length
            : totalInCat;
        return `
        <button type="button" class="cat-toggle-btn ${active ? "active" : ""}" data-cat-btn="${key}">
          <span class="cat-toggle-left">
            <span class="cat-check-box">${active ? "✓" : ""}</span>
            <span class="cat-toggle-name">${info.label}</span>
          </span>
          <span class="cat-toggle-count">${availInCat}/${totalInCat}</span>
        </button>
      `;
      })
      .join("");

    bar.querySelectorAll("[data-cat-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = btn.dataset.catBtn;
        const currentActiveCount = Object.values(state.settings.categories).filter(Boolean).length;
        if (state.settings.categories[cat] && currentActiveCount <= 1) {
          showToast("至少需要保留 1 种武器类型哦！");
          return;
        }
        state.settings.categories[cat] = !state.settings.categories[cat];
        saveState();
        renderWeaponCategoryBar();
        renderPoolStats();
      });
    });
  }

  function renderResults() {
    // Map
    const map = byId(DATA.maps, state.current.map);
    const mapCard = document.querySelector('.result-card[data-slot="map"]');
    const mapImg = $("resMapImg");
    if (map) {
      $("resMapName").textContent = map.name;
      $("resMapMeta").textContent = map.desc;
      $("resMapBadge").textContent = map.tag;
      mapImg.src = map.img;
      mapImg.classList.remove("is-placeholder");
      mapCard.style.setProperty("--card-accent", "var(--accent)");
    } else {
      $("resMapName").textContent = "待随机";
      $("resMapMeta").textContent = "零号大坝 / 长弓溪谷 / AZ3 核电站";
      $("resMapBadge").textContent = "大坝 / 长弓 / AZ3";
      mapImg.classList.add("is-placeholder");
    }

    // Helmet
    const helmet = byId(DATA.helmets, state.current.helmet);
    const helmetCard = document.querySelector('.result-card[data-slot="helmet"]');
    const helmetTierEl = $("resHelmetTier");
    const helmetImg = $("resHelmetImg");
    helmetTierEl.className = "tier-pill";
    if (helmet) {
      const t = DATA.tierLabels[helmet.tier];
      $("resHelmetName").textContent = helmet.name;
      $("resHelmetMeta").textContent = helmet.note;
      $("resHelmetBadge").textContent = helmet.badge;
      helmetImg.src = helmet.img;
      helmetImg.classList.remove("is-placeholder");
      helmetTierEl.textContent = t.name;
      helmetTierEl.classList.add(t.colorClass);
      helmetCard.style.setProperty("--card-accent", `var(--tier-${helmet.tier})`);
    } else {
      $("resHelmetName").textContent = "待随机";
      $("resHelmetMeta").textContent = "MC201 听力三头 + DICH / GT1 / MHS";
      $("resHelmetBadge").textContent = "无自闭头 · 无1/2级";
      helmetImg.classList.add("is-placeholder");
      helmetTierEl.textContent = "未抽取";
    }

    // Armor
    const armor = byId(DATA.armors, state.current.armor);
    const armorCard = document.querySelector('.result-card[data-slot="armor"]');
    const armorTierEl = $("resArmorTier");
    const armorImg = $("resArmorImg");
    armorTierEl.className = "tier-pill";
    if (armor) {
      const t = DATA.tierLabels[armor.tier];
      $("resArmorName").textContent = armor.name;
      $("resArmorMeta").textContent = armor.note;
      $("resArmorBadge").textContent = armor.badge;
      armorImg.src = armor.img;
      armorImg.classList.remove("is-placeholder");
      armorTierEl.textContent = t.name;
      armorTierEl.classList.add(t.colorClass);
      armorCard.style.setProperty("--card-accent", `var(--tier-${armor.tier})`);
    } else {
      $("resArmorName").textContent = "待随机";
      $("resArmorMeta").textContent = "射手战术背心 + 全四级甲";
      $("resArmorBadge").textContent = "无胸挂 · 无1/2级";
      armorImg.classList.add("is-placeholder");
      armorTierEl.textContent = "未抽取";
    }

    // Weapon
    const weapon = byId(DATA.weapons, state.current.weapon);
    const weaponCard = document.querySelector('.result-card[data-slot="weapon"]');
    const weaponImg = $("resWeaponImg");
    const quickBtn = $("quickAddCodeBtn");
    if (weapon) {
      const catInfo = DATA.weaponCategories[weapon.cat];
      $("resWeaponName").textContent = weapon.name;
      $("resWeaponMeta").textContent = `${catInfo.fullLabel} · 口径 ${weapon.caliber}`;
      $("resWeaponBadge").textContent = `${catInfo.label} · ${weapon.caliber}`;
      $("resWeaponCat").textContent = catInfo.label;
      weaponImg.src = catInfo.img;
      weaponImg.classList.remove("is-placeholder");
      weaponCard.style.setProperty("--card-accent", "var(--accent)");
      quickBtn.classList.remove("hidden");
      renderInlineWeaponCodes(weapon.id);
    } else {
      $("resWeaponName").textContent = "待随机";
      $("resWeaponMeta").textContent = "上方可自由勾选步枪 / 连发狙 / 单发狙 / 机枪的任意组合";
      $("resWeaponBadge").textContent = "步枪 / 连狙 / 栓狙 / 机枪";
      $("resWeaponCat").textContent = "未抽取";
      weaponImg.classList.add("is-placeholder");
      quickBtn.classList.add("hidden");
      $("resWeaponCodesList").innerHTML = `<div class="empty-inline">抽到武器后，这里会自动展示你保存的改枪码，支持一键复制。</div>`;
    }

    // Lock states
    ["map", "helmet", "armor", "weapon"].forEach((slot) => {
      const card = document.querySelector(`.result-card[data-slot="${slot}"]`);
      const btn = document.querySelector(`.lock-btn[data-lock="${slot}"]`);
      const locked = state.locks[slot];
      card.classList.toggle("locked", locked);
      btn.classList.toggle("is-locked", locked);
      btn.title = locked ? "已锁定（点击解锁）" : "点击锁定此项";
    });

    $("copyLoadoutBtn").disabled = !(map || helmet || armor || weapon);
  }

  function renderInlineWeaponCodes(weaponId) {
    const container = $("resWeaponCodesList");
    const list = state.buildCodes.filter((c) => c.weaponId === weaponId);
    if (list.length === 0) {
      container.innerHTML = `<div class="empty-inline">这把枪还没有存改枪码，点击右上角「+ 为此枪添加改枪码」即可保存。</div>`;
      return;
    }
    container.innerHTML = list
      .map(
        (c) => `
      <div class="inline-code-item">
        <div class="inline-code-meta">
          <span class="inline-code-label">${escapeHtml(c.label || "默认改枪方案")}</span>
          <span class="inline-code-str">${escapeHtml(c.code)}</span>
        </div>
        <button class="btn btn-outline btn-sm" data-copy-code="${c.id}">复制改枪码</button>
      </div>
    `
      )
      .join("");

    container.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.buildCodes.find((x) => x.id === btn.dataset.copyCode);
        if (found) copyText(found.code, "改枪码已复制！");
      });
    });
  }

  function renderPoolStats() {
    const slots = [
      { key: "weapon", label: "枪械", miniId: "poolWeaponMini" },
      { key: "helmet", label: "头盔", miniId: "poolHelmetMini" },
      { key: "armor", label: "护甲", miniId: "poolArmorMini" },
      { key: "map", label: "地图", miniId: "poolMapMini" }
    ];

    const pillsHtml = [];
    const exhausted = [];

    slots.forEach(({ key, label, miniId }) => {
      const total = getEligibleList(key).length;
      const avail = getAvailablePool(key).length;
      const isScoped = state.settings.noRepeat && state.settings.noRepeatScope[key];
      const isEmpty = isScoped && avail === 0 && total > 0;
      if (isEmpty && !(key === "map" && state.settings.autoResetMap)) {
        exhausted.push(key);
      }

      $(miniId).textContent = isScoped ? `剩余 ${avail}/${total}` : `池内 ${total}`;
      pillsHtml.push(
        `<span class="pool-pill ${isEmpty ? "empty" : ""}">${label} <strong>${avail}/${total}</strong></span>`
      );
    });

    $("poolStats").innerHTML = pillsHtml.join("");
    renderExhaustedBanner(exhausted);
  }

  function renderFilters() {
    $("noRepeatToggle").checked = state.settings.noRepeat;
    $("matchTierToggle").checked = state.settings.matchTier;
    $("autoResetMapToggle").checked = state.settings.autoResetMap;

    const tierContainer = $("tierFilters");
    tierContainer.innerHTML = [3, 4]
      .map(
        (t) => `
      <label class="chip-check">
        <input type="checkbox" data-tier="${t}" ${state.settings.tiers[t] ? "checked" : ""} />
        <span>${DATA.tierLabels[t].name}</span>
      </label>
    `
      )
      .join("");

    tierContainer.querySelectorAll("input").forEach((input) => {
      input.addEventListener("change", () => {
        const tier = Number(input.dataset.tier);
        const other = tier === 3 ? 4 : 3;
        if (!input.checked && !state.settings.tiers[other]) {
          input.checked = true;
          showToast("至少保留 3 级或 4 级其中一套");
          return;
        }
        state.settings.tiers[tier] = input.checked;
        saveState();
        renderPoolStats();
      });
    });

    document.querySelectorAll("#noRepeatScopeFilters input").forEach((input) => {
      input.checked = !!state.settings.noRepeatScope[input.dataset.scope];
    });
  }

  function renderWeaponSelect() {
    const select = $("codeWeaponSelect");
    const groups = { ar: [], dmr: [], sr: [], lmg: [] };
    DATA.weapons.forEach((w) => groups[w.cat].push(w));

    select.innerHTML = Object.entries(groups)
      .map(([cat, list]) => {
        const label = DATA.weaponCategories[cat].fullLabel;
        const opts = list.map((w) => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join("");
        return `<optgroup label="${label}">${opts}</optgroup>`;
      })
      .join("");
  }

  function renderCodesLibrary() {
    $("codeCountBadge").textContent = state.buildCodes.length;
    const container = $("codesListContainer");
    const query = ($("codesSearchInput").value || "").trim().toLowerCase();
    const catFilter = $("codesCatFilter").value;

    const filtered = state.buildCodes.filter((item) => {
      const weapon = byId(DATA.weapons, item.weaponId);
      if (!weapon) return false;
      if (catFilter !== "all" && weapon.cat !== catFilter) return false;
      if (!query) return true;
      return (
        weapon.name.toLowerCase().includes(query) ||
        (item.label || "").toLowerCase().includes(query) ||
        item.code.toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state">${
        state.buildCodes.length === 0
          ? "还没有保存过改枪码，在上方选择枪械并粘贴改枪码即可保存。"
          : "没有找到匹配的改枪码。"
      }</div>`;
      return;
    }

    container.innerHTML = filtered
      .map((item) => {
        const weapon = byId(DATA.weapons, item.weaponId);
        const catLabel = DATA.weaponCategories[weapon.cat].label;
        return `
        <div class="code-card">
          <div class="code-card-info">
            <div class="code-card-title">
              <span class="code-tag">${catLabel}</span>
              <strong>${escapeHtml(weapon.name)}</strong>
              ${item.label ? `<span class="code-label-tag">${escapeHtml(item.label)}</span>` : ""}
            </div>
            <div class="code-string">${escapeHtml(item.code)}</div>
          </div>
          <div class="code-card-actions">
            <button class="btn btn-outline btn-sm" data-lib-copy="${item.id}">复制</button>
            <button class="btn btn-danger-outline btn-sm" data-lib-del="${item.id}">删除</button>
          </div>
        </div>
      `;
      })
      .join("");

    container.querySelectorAll("[data-lib-copy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.buildCodes.find((x) => x.id === btn.dataset.libCopy);
        if (found) copyText(found.code, "改枪码已复制！");
      });
    });

    container.querySelectorAll("[data-lib-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.buildCodes = state.buildCodes.filter((x) => x.id !== btn.dataset.libDel);
        saveState();
        renderCodesLibrary();
        renderResults();
        showToast("已删除改枪码");
      });
    });
  }

  function renderHistoryAndPools() {
    $("historyCountBadge").textContent = state.history.length;

    const poolDefs = [
      { key: "weapon", title: "已随到枪械", list: DATA.weapons },
      { key: "helmet", title: "已随到头盔", list: DATA.helmets },
      { key: "armor", title: "已随到护甲", list: DATA.armors },
      { key: "map", title: "已随到地图", list: DATA.maps }
    ];

    const poolsGrid = $("usedPoolsGrid");
    poolsGrid.innerHTML = poolDefs
      .map(({ key, title, list }) => {
        const usedIds = state.used[key];
        const tags =
          usedIds.length === 0
            ? `<span class="empty-inline">暂无已排除项</span>`
            : usedIds
                .map((id) => {
                  const obj = byId(list, id);
                  if (!obj) return "";
                  return `<span class="used-tag">${escapeHtml(obj.name)}<button data-restore-slot="${key}" data-restore-id="${id}" title="放回随机池">✕</button></span>`;
                })
                .join("");

        return `
        <div class="used-pool-card">
          <div class="used-pool-head">
            <span>${title} (${usedIds.length})</span>
            <button class="btn-link" data-reset-single="${key}">刷新此池</button>
          </div>
          <div class="used-tags">${tags}</div>
        </div>
      `;
      })
      .join("");

    poolsGrid.querySelectorAll("[data-restore-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = btn.dataset.restoreSlot;
        const id = btn.dataset.restoreId;
        state.used[slot] = state.used[slot].filter((x) => x !== id);
        saveState();
        renderAll();
        showToast("已放回随机池");
      });
    });

    poolsGrid.querySelectorAll("[data-reset-single]").forEach((btn) => {
      btn.addEventListener("click", () => resetPool(btn.dataset.resetSingle));
    });

    const histEl = $("historyList");
    if (state.history.length === 0) {
      histEl.innerHTML = `<div class="empty-state">还没有抽取记录，去「随机出装」抽一局吧！</div>`;
      return;
    }

    histEl.innerHTML = state.history
      .map((h) => {
        const map = byId(DATA.maps, h.map);
        const helmet = byId(DATA.helmets, h.helmet);
        const armor = byId(DATA.armors, h.armor);
        const weapon = byId(DATA.weapons, h.weapon);
        return `
        <div class="history-item">
          <div class="history-main">
            <strong>${map ? escapeHtml(map.name) : "-"}</strong>
            <span>·</span>
            <span>${helmet ? `[${helmet.tier}头] ${escapeHtml(helmet.name)}` : "-"}</span>
            <span>·</span>
            <span>${armor ? `[${armor.tier}甲] ${escapeHtml(armor.name)}` : "-"}</span>
            <span>·</span>
            <strong style="color:var(--accent)">${weapon ? escapeHtml(weapon.name) : "-"}</strong>
          </div>
          <span class="history-time">${escapeHtml(h.time)}</span>
        </div>
      `;
      })
      .join("");
  }

  function renderAll() {
    renderWeaponCategoryBar();
    renderResults();
    renderPoolStats();
    renderCodesLibrary();
    renderHistoryAndPools();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function addBuildCode(weaponId, label, code) {
    const trimmed = code.trim();
    if (!weaponId || !trimmed) return;
    state.buildCodes.unshift({
      id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      weaponId,
      label: label.trim(),
      code: trimmed,
      createdAt: Date.now()
    });
    saveState();
    renderCodesLibrary();
    renderResults();
    showToast("改枪码已保存！");
  }

  function bindEvents() {
    // Hakimi Blessing Easter Egg
    $("hakimiBtn").addEventListener("click", () => {
      showToast(pickRandom(DATA.hakimiBlessings));
    });

    // Select all weapon categories
    $("selectAllCatsBtn").addEventListener("click", () => {
      state.settings.categories = { ar: true, dmr: true, sr: true, lmg: true };
      saveState();
      renderWeaponCategoryBar();
      renderPoolStats();
      showToast("已全选 4 类武器");
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        document.querySelectorAll(".tab-panel").forEach((p) => {
          p.classList.toggle("active", p.id === `tab-${tab}`);
        });
      });
    });

    // Main Roll Button
    $("rollAllBtn").addEventListener("click", () => {
      const slots = ["map", "helmet", "armor", "weapon"].filter((s) => !state.locks[s]);
      if (slots.length === 0) {
        showToast("所有项目都已锁定，请至少解锁一项");
        return;
      }
      rollSlots(slots);
    });

    // Spacebar shortcut
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      if (e.code === "Space" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        const drawActive = $("tab-draw").classList.contains("active");
        const modalOpen = !$("quickModal").classList.contains("hidden");
        if (drawActive && !modalOpen) {
          e.preventDefault();
          $("rollAllBtn").click();
        }
      }
    });

    document.querySelectorAll(".reroll-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = btn.dataset.reroll;
        if (state.locks[slot]) {
          showToast("该项已锁定，请先解锁再单独重随");
          return;
        }
        rollSlots([slot]);
      });
    });

    document.querySelectorAll(".lock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = btn.dataset.lock;
        state.locks[slot] = !state.locks[slot];
        saveState();
        renderResults();
      });
    });

    $("noRepeatToggle").addEventListener("change", (e) => {
      state.settings.noRepeat = e.target.checked;
      saveState();
      renderWeaponCategoryBar();
      renderPoolStats();
      showToast(e.target.checked ? "已开启不重复机制" : "已关闭不重复机制（可重复随到）");
    });

    $("matchTierToggle").addEventListener("change", (e) => {
      state.settings.matchTier = e.target.checked;
      saveState();
    });

    $("autoResetMapToggle").addEventListener("change", (e) => {
      state.settings.autoResetMap = e.target.checked;
      saveState();
      renderPoolStats();
    });

    document.querySelectorAll("#noRepeatScopeFilters input").forEach((input) => {
      input.addEventListener("change", () => {
        state.settings.noRepeatScope[input.dataset.scope] = input.checked;
        saveState();
        renderWeaponCategoryBar();
        renderPoolStats();
      });
    });

    $("toggleFilterBtn").addEventListener("click", () => {
      const drawer = $("filterDrawer");
      const hidden = drawer.classList.toggle("hidden");
      $("toggleFilterBtn").setAttribute("aria-expanded", String(!hidden));
    });

    $("resetAllPoolBtn").addEventListener("click", () => resetPool("all"));
    $("resetPoolFromHistoryBtn").addEventListener("click", () => resetPool("all"));
    $("clearHistoryBtn").addEventListener("click", () => {
      state.history = [];
      saveState();
      renderHistoryAndPools();
      showToast("已清空历史记录");
    });

    $("copyLoadoutBtn").addEventListener("click", () => {
      const map = byId(DATA.maps, state.current.map);
      const helmet = byId(DATA.helmets, state.current.helmet);
      const armor = byId(DATA.armors, state.current.armor);
      const weapon = byId(DATA.weapons, state.current.weapon);
      const codes = weapon ? state.buildCodes.filter((c) => c.weaponId === weapon.id) : [];

      const lines = [
        "【三角洲行动 · 随机三四套出装】",
        `地图：${map ? `${map.name}（普通）` : "-"}`,
        `头盔：${helmet ? `[${helmet.tier}级] ${helmet.name}` : "-"}`,
        `护甲：${armor ? `[${armor.tier}级] ${armor.name}` : "-"}`,
        `武器：${weapon ? weapon.name : "-"}`
      ];
      if (codes.length > 0) {
        lines.push(`改枪码：${codes[0].code}`);
      }
      copyText(lines.join("\n"), "本局出装已复制，可直接发给队友！");
    });

    $("addCodeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      addBuildCode($("codeWeaponSelect").value, $("codeLabelInput").value, $("codeValueInput").value);
      $("codeLabelInput").value = "";
      $("codeValueInput").value = "";
    });

    $("codesSearchInput").addEventListener("input", renderCodesLibrary);
    $("codesCatFilter").addEventListener("change", renderCodesLibrary);

    $("exportCodesBtn").addEventListener("click", () => {
      const payload = JSON.stringify({ version: 2, buildCodes: state.buildCodes }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `delta-force-build-codes-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("改枪码备份已导出");
    });

    $("importCodesInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result));
          const list = Array.isArray(data.buildCodes) ? data.buildCodes : Array.isArray(data) ? data : null;
          if (!list) throw new Error("invalid");
          const existingKeys = new Set(state.buildCodes.map((c) => `${c.weaponId}::${c.code}`));
          let added = 0;
          list.forEach((item) => {
            if (item.weaponId && item.code && !existingKeys.has(`${item.weaponId}::${item.code}`)) {
              state.buildCodes.push({
                id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
                weaponId: item.weaponId,
                label: item.label || "",
                code: String(item.code).trim(),
                createdAt: item.createdAt || Date.now()
              });
              added++;
            }
          });
          saveState();
          renderCodesLibrary();
          renderResults();
          showToast(`成功导入 ${added} 条新改枪码`);
        } catch {
          showToast("备份文件格式不正确");
        }
        e.target.value = "";
      };
      reader.readAsText(file);
    });

    $("quickAddCodeBtn").addEventListener("click", () => {
      const weapon = byId(DATA.weapons, state.current.weapon);
      if (!weapon) return;
      $("quickWeaponId").value = weapon.id;
      $("quickWeaponName").value = weapon.name;
      $("quickCodeLabel").value = "";
      $("quickCodeValue").value = "";
      $("quickModal").classList.remove("hidden");
      $("quickCodeValue").focus();
    });

    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => $("quickModal").classList.add("hidden"));
    });

    $("quickModalForm").addEventListener("submit", (e) => {
      e.preventDefault();
      addBuildCode($("quickWeaponId").value, $("quickCodeLabel").value, $("quickCodeValue").value);
      $("quickModal").classList.add("hidden");
    });
  }

  renderWeaponSelect();
  renderFilters();
  bindEvents();
  renderAll();
})();
