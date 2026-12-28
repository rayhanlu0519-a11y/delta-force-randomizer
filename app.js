(function () {
  const DATA = window.DF_DATA;
  const STORAGE_KEY = "df_randomizer_state_v3";
  const LEGACY_KEYS = ["df_randomizer_state_v2", "df_randomizer_state_v1"];
  const MAX_CODES_PER_WEAPON = 6;
  const ASSET_VER = "20261228-4";
  const assetUrl = (p) => (p ? `${p}?v=${ASSET_VER}` : "");

  const defaultState = {
    settings: {
      noRepeat: true,
      sound: true,
      matchTier: false,
      autoResetMap: true,
      categories: { ar: true, smg: true, dmr: true, sr: true, lmg: true },
      tiers: { 3: true, 4: true },
      noRepeatScope: { weapon: true, helmet: true, armor: true, map: true }
    },
    used: { weapon: [], helmet: [], armor: [], map: [] },
    locks: { weapon: false, helmet: false, armor: false, map: false },
    current: { weapon: null, helmet: null, armor: null, map: null },
    buildCodes: [],
    history: []
  };

  let state = loadState();
  let isRolling = false;
  let toastTimer = null;
  let audioCtx = null;

  // Real-time Squad Sync instance
  const sync = new window.SquadSync();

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
      const fresh = structuredClone(defaultState);
      for (const key of LEGACY_KEYS) {
        const legacyRaw = localStorage.getItem(key);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw);
          if (Array.isArray(legacy.buildCodes) && legacy.buildCodes.length > 0) {
            fresh.buildCodes = legacy.buildCodes;
            break;
          }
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

  // Web Audio Mechanical Ticks
  function getAudioCtx() {
    if (!state.settings.sound) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playTick(pitch = 680) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.032);
    gain.gain.setValueAtTime(0.055, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.038);
  }

  function playLockChime(final = false) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const notes = final ? [587.33, 880, 1174.66] : [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const t = ctx.currentTime + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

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
    if (slot === "weapon") return DATA.weapons.filter((w) => state.settings.categories[w.cat]);
    if (slot === "helmet") return DATA.helmets.filter((h) => state.settings.tiers[h.tier]);
    if (slot === "armor") return DATA.armors.filter((a) => state.settings.tiers[a.tier]);
    return [];
  }

  function getAvailablePool(slot, tierConstraint = null) {
    let eligible = getEligibleList(slot);
    if (tierConstraint !== null) eligible = eligible.filter((item) => item.tier === tierConstraint);
    if (!state.settings.noRepeat || !state.settings.noRepeatScope[slot]) return eligible;
    const usedSet = new Set(state.used[slot]);
    return eligible.filter((item) => !usedSet.has(item.id));
  }

  function markUsed(slot, item) {
    if (!item) return;
    if (state.settings.noRepeat && state.settings.noRepeatScope[slot]) {
      if (!state.used[slot].includes(item.id)) state.used[slot].push(item.id);
    }
  }

  function resetPool(slot = "all", broadcast = true) {
    if (slot === "all") {
      state.used = { weapon: [], helmet: [], armor: [], map: [] };
      showToast(broadcast ? "已刷新重置所有去重池（已同步小队）" : "队友已刷新重置去重池");
    } else {
      state.used[slot] = [];
      const names = { weapon: "枪械", helmet: "头盔", armor: "护甲", map: "地图" };
      showToast(broadcast ? `已刷新重置${names[slot]}池` : `队友已重置${names[slot]}池`);
    }
    saveState();
    renderAll();
    if (broadcast) {
      sync.send({ type: "RESET_POOL", slot });
    }
  }

  // === EXTENDED TACTICAL ROULETTE ANIMATION ===
  function spinSlotRoulette(slot, winner, durationMs, isFinal) {
    return new Promise((resolve) => {
      const stage = $(`roulette-${slot}`);
      const track = $(`track-${slot}`);
      const card = document.querySelector(`.result-card[data-slot="${slot}"]`);
      const eligible = getEligibleList(slot);
      const fallbackPool = eligible.length > 0 ? eligible : slot === "map" ? DATA.maps : slot === "helmet" ? DATA.helmets : slot === "armor" ? DATA.armors : DATA.weapons;

      const tileWidth = slot === "weapon" ? 168 : 144;
      const totalTiles = slot === "weapon" ? 38 : 30;
      const winnerIndex = totalTiles - 5;

      const tiles = [];
      for (let i = 0; i < totalTiles; i++) {
        const item = i === winnerIndex ? winner : pickRandom(fallbackPool);
        const color =
          slot === "map"
            ? "var(--accent)"
            : item.tier === 3
            ? "var(--tier-3)"
            : item.tier === 4
            ? "var(--tier-4)"
            : "var(--accent)";
        tiles.push(`
          <div class="reel-tile ${slot === "map" ? "reel-map" : ""}" style="--tile-color:${color}">
            <img src="${assetUrl(item.img)}" alt="${escapeHtml(item.name)}" />
            <span class="reel-tile-name">${escapeHtml(item.name)}</span>
          </div>
        `);
      }

      track.style.transition = "none";
      track.style.transform = "translate3d(0px, 0, 0)";
      track.innerHTML = tiles.join("");
      stage.classList.remove("hidden");
      card.classList.add("is-spinning");

      if (slot === "map") $("resMapName").textContent = "转盘锁定中...";
      if (slot === "helmet") $("resHelmetName").textContent = "转盘锁定中...";
      if (slot === "armor") $("resArmorName").textContent = "转盘锁定中...";
      if (slot === "weapon") $("resWeaponName").textContent = "转盘锁定中...";

      // Measure actual rendered width after un-hiding stage (critical for mobile viewports!)
      void stage.offsetWidth;
      const stageWidth = stage.getBoundingClientRect().width || 300;
      const targetX = Math.max(0, winnerIndex * tileWidth + tileWidth / 2 - stageWidth / 2);

      track.style.transition = `transform ${durationMs}ms cubic-bezier(0.08, 0.88, 0.14, 1)`;
      track.style.transform = `translate3d(-${targetX}px, 0, 0)`;

      if (isFinal) {
        let elapsed = 0;
        let gap = 58;
        const scheduleTick = () => {
          if (elapsed >= durationMs - 140) return;
          playTick(620 + Math.random() * 140);
          elapsed += gap;
          gap = Math.min(270, gap * 1.075);
          setTimeout(scheduleTick, gap);
        };
        scheduleTick();
      }

      setTimeout(() => {
        playLockChime(isFinal);
        state.current[slot] = winner.id;
        markUsed(slot, winner);
        renderSingleResult(slot);
        card.classList.remove("is-spinning");
        card.classList.remove("pop");
        void card.offsetWidth;
        card.classList.add("pop");

        setTimeout(() => {
          stage.classList.add("hidden");
          resolve();
        }, 420);
      }, durationMs);
    });
  }

  async function executeRollAnimation(pickedBySlot, durationMap, fromRemote = false) {
    if (isRolling) return;
    isRolling = true;
    const rollBtn = $("rollAllBtn");
    const rollLabel = $("rollBtnLabel");
    rollBtn.disabled = true;
    rollBtn.classList.add("spinning");
    rollLabel.textContent = fromRemote ? "队友已启动转盘 · 实时同步中..." : "战术转盘高速转动中...";

    const activeSlots = Object.keys(pickedBySlot);
    const maxDuration = Math.max(...activeSlots.map((s) => durationMap[s]));
    const promises = activeSlots.map((slot) =>
      spinSlotRoulette(slot, pickedBySlot[slot], durationMap[slot], durationMap[slot] === maxDuration)
    );

    await Promise.all(promises);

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

    $("geminiQuote").textContent = `✦ ${pickRandom(DATA.geminiQuotes)}`;

    isRolling = false;
    rollBtn.disabled = false;
    rollBtn.classList.remove("spinning");
    rollLabel.textContent = "启动战术转盘 · 随机头甲枪 + 地图";
    saveState();
    renderAll();
  }

  async function rollSlots(slotsToRoll) {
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
      showToast("3 张普通地图已轮换完毕，已自动刷新地图池");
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
      if (pool.length === 0 && tierConstraint !== null) pool = getAvailablePool(slot, null);

      if (pool.length === 0) {
        exhausted.push(slot);
      } else {
        picked[slot] = pickRandom(pool);
      }
    }

    if (exhausted.length > 0 && Object.keys(picked).length === 0) {
      renderExhaustedBanner(exhausted);
      showToast("不重复池已抽空，请点击「重置池」");
      return;
    }

    const activeSlots = Object.keys(picked);
    const singleMode = activeSlots.length === 1;
    const durationMap = {
      map: singleMode ? 2600 : 2400,
      helmet: singleMode ? 2600 : 3050,
      armor: singleMode ? 2600 : 3700,
      weapon: singleMode ? 3000 : 4400
    };

    // Broadcast ROLL event immediately so all connected friends spin in sync!
    const pickedIds = {};
    activeSlots.forEach((s) => (pickedIds[s] = picked[s].id));
    sync.send({
      type: "ROLL",
      pickedIds,
      durationMap,
      settings: {
        categories: state.settings.categories,
        tiers: state.settings.tiers,
        noRepeat: state.settings.noRepeat,
        noRepeatScope: state.settings.noRepeatScope,
        matchTier: state.settings.matchTier
      }
    });

    await executeRollAnimation(picked, durationMap, false);
    if (exhausted.length > 0) renderExhaustedBanner(exhausted);
  }

  // Handle incoming real-time squad messages
  function setupSync() {
    sync.onStatusChange = ({ status, roomId, onlineCount }) => {
      const widget = $("syncWidget");
      const text = $("syncStatusText");
      widget.classList.toggle("is-online", status === "connected");
      if (status === "connected") {
        text.textContent = `房间 ${roomId} · ${onlineCount}人在线`;
      } else if (status === "reconnecting") {
        text.textContent = `房间 ${roomId} · 重连中...`;
      } else {
        text.textContent = `房间 ${roomId} · 连接中...`;
      }
    };

    sync.onMessage = async (msg) => {
      if (msg.type === "HELLO") {
        // Share current state with newly joined teammate
        sync.send({
          type: "STATE_SYNC",
          current: state.current,
          used: state.used,
          settings: {
            categories: state.settings.categories,
            tiers: state.settings.tiers,
            noRepeat: state.settings.noRepeat,
            noRepeatScope: state.settings.noRepeatScope
          }
        });
        return;
      }

      if (msg.type === "STATE_SYNC") {
        if (!isRolling && !state.current.weapon && msg.current?.weapon) {
          state.current = { ...state.current, ...msg.current };
          if (msg.used) state.used = { ...state.used, ...msg.used };
          saveState();
          renderAll();
        }
        return;
      }

      if (msg.type === "ROLL" && msg.pickedIds) {
        if (msg.settings) {
          state.settings.categories = { ...state.settings.categories, ...(msg.settings.categories || {}) };
          state.settings.tiers = { ...state.settings.tiers, ...(msg.settings.tiers || {}) };
          if (typeof msg.settings.noRepeat === "boolean") state.settings.noRepeat = msg.settings.noRepeat;
          renderFilters();
          renderWeaponCategoryBar();
        }
        // Switch user to draw tab if they want to see the live spin
        const pickedBySlot = {};
        if (msg.pickedIds.map) {
          const item = byId(DATA.maps, msg.pickedIds.map);
          if (item) pickedBySlot.map = item;
        }
        if (msg.pickedIds.helmet) {
          const item = byId(DATA.helmets, msg.pickedIds.helmet);
          if (item) pickedBySlot.helmet = item;
        }
        if (msg.pickedIds.armor) {
          const item = byId(DATA.armors, msg.pickedIds.armor);
          if (item) pickedBySlot.armor = item;
        }
        if (msg.pickedIds.weapon) {
          const item = byId(DATA.weapons, msg.pickedIds.weapon);
          if (item) pickedBySlot.weapon = item;
        }

        if (Object.keys(pickedBySlot).length > 0) {
          showToast("队友启动了战术转盘，正在同步动画！");
          await executeRollAnimation(pickedBySlot, msg.durationMap || { map: 2400, helmet: 3050, armor: 3700, weapon: 4400 }, true);
        }
        return;
      }

      if (msg.type === "RESET_POOL") {
        resetPool(msg.slot || "all", false);
        return;
      }

      if (msg.type === "SYNC_CODES" && Array.isArray(msg.buildCodes)) {
        let added = 0;
        const existingKeys = new Set(state.buildCodes.map((c) => `${c.weaponId}::${c.code}`));
        msg.buildCodes.forEach((item) => {
          const countForGun = state.buildCodes.filter((c) => c.weaponId === item.weaponId).length;
          if (item.weaponId && item.code && countForGun < MAX_CODES_PER_WEAPON && !existingKeys.has(`${item.weaponId}::${item.code}`)) {
            state.buildCodes.push({
              id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
              weaponId: item.weaponId,
              label: item.label || "队友分享",
              code: String(item.code).trim(),
              createdAt: item.createdAt || Date.now()
            });
            existingKeys.add(`${item.weaponId}::${item.code}`);
            added++;
          }
        });
        if (added > 0) {
          saveState();
          renderCodesLibrary();
          renderResults();
          showToast(`已收到队友同步的 ${added} 条改枪码！`);
        }
      }
    };

    sync.connect();
    window.addEventListener("beforeunload", () => sync.disconnect(true));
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
      <span>⚠️ <strong>${names}</strong>的不重复池已抽空，重置后可继续随机。</span>
      <button class="btn-cmd" id="bannerResetBtn">立即重置全部池子</button>
    `;
    banner.classList.remove("hidden");
    $("bannerResetBtn").addEventListener("click", () => resetPool("all", true));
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
          <span class="cat-check-box">${active ? "✓" : ""}</span>
          <span class="cat-toggle-name">${info.label}</span>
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
          showToast("至少需要保留 1 种武器类型");
          return;
        }
        state.settings.categories[cat] = !state.settings.categories[cat];
        saveState();
        renderWeaponCategoryBar();
        renderPoolStats();
      });
    });
  }

  function renderSingleResult(slot) {
    if (slot === "map") {
      const map = byId(DATA.maps, state.current.map);
      const mapCard = document.querySelector('.result-card[data-slot="map"]');
      const mapImg = $("resMapImg");
      if (map) {
        $("resMapName").textContent = map.name;
        $("resMapMeta").textContent = map.desc;
        $("resMapBadge").textContent = map.tag;
        mapImg.src = assetUrl(map.img);
        mapImg.classList.remove("is-placeholder");
        mapCard.style.setProperty("--card-accent", "var(--accent)");
      } else {
        $("resMapName").textContent = "待随机";
        $("resMapMeta").textContent = "零号大坝 / 长弓溪谷 / AZ3 核电站";
        $("resMapBadge").textContent = "大坝 / 长弓 / AZ3";
        mapImg.classList.add("is-placeholder");
      }
    }

    if (slot === "helmet") {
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
        helmetImg.src = assetUrl(helmet.img);
        helmetImg.classList.remove("is-placeholder");
        helmetTierEl.textContent = t.name;
        helmetTierEl.classList.add(t.colorClass);
        helmetCard.style.setProperty("--card-accent", `var(--tier-${helmet.tier})`);
        helmetCard.querySelector(".card-media").style.setProperty(
          "--stage-glow",
          helmet.tier === 3 ? "rgba(56, 189, 248, 0.16)" : "rgba(168, 85, 247, 0.18)"
        );
      } else {
        $("resHelmetName").textContent = "待随机";
        $("resHelmetMeta").textContent = "MC201 听力三头 + DICH / GT1 / MHS";
        $("resHelmetBadge").textContent = "无自闭头 · 无1/2级";
        helmetImg.classList.add("is-placeholder");
        helmetTierEl.textContent = "未抽取";
      }
    }

    if (slot === "armor") {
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
        armorImg.src = assetUrl(armor.img);
        armorImg.classList.remove("is-placeholder");
        armorTierEl.textContent = t.name;
        armorTierEl.classList.add(t.colorClass);
        armorCard.style.setProperty("--card-accent", `var(--tier-${armor.tier})`);
        armorCard.querySelector(".card-media").style.setProperty(
          "--stage-glow",
          armor.tier === 3 ? "rgba(56, 189, 248, 0.16)" : "rgba(168, 85, 247, 0.18)"
        );
      } else {
        $("resArmorName").textContent = "待随机";
        $("resArmorMeta").textContent = "射手战术背心 + 全五款四级甲";
        $("resArmorBadge").textContent = "无胸挂 · 无1/2级";
        armorImg.classList.add("is-placeholder");
        armorTierEl.textContent = "未抽取";
      }
    }

    if (slot === "weapon") {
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
        weaponImg.src = assetUrl(weapon.img);
        weaponImg.classList.remove("is-placeholder");
        weaponCard.style.setProperty("--card-accent", "var(--accent)");
        weaponCard.querySelector(".weapon-media").style.setProperty("--stage-glow", "rgba(15, 227, 140, 0.14)");
        quickBtn.classList.remove("hidden");
        renderInlineWeaponCodes(weapon.id);
      } else {
        $("resWeaponName").textContent = "待随机";
        $("resWeaponMeta").textContent = "小队成员打开同一房间链接后，点击上方按钮即可全员实时同步转盘";
        $("resWeaponBadge").textContent = "步枪 / 冲锋枪 / 连狙 / 栓狙 / 机枪";
        $("resWeaponCat").textContent = "未抽取";
        $("resWeaponCodeQuota").textContent = `0/${MAX_CODES_PER_WEAPON}`;
        $("resWeaponCodeQuota").classList.remove("is-full");
        weaponImg.classList.add("is-placeholder");
        quickBtn.classList.add("hidden");
        $("resWeaponCodesList").innerHTML = `<div class="empty-inline">抽到武器后，这里会展示全队保存的改枪码（每把枪最多 ${MAX_CODES_PER_WEAPON} 个），按备注区分、一键复制。</div>`;
      }
    }
  }

  function renderResults() {
    ["map", "helmet", "armor", "weapon"].forEach((slot) => {
      renderSingleResult(slot);
      const card = document.querySelector(`.result-card[data-slot="${slot}"]`);
      const btn = document.querySelector(`.lock-btn[data-lock="${slot}"]`);
      const locked = state.locks[slot];
      card.classList.toggle("locked", locked);
      btn.classList.toggle("is-locked", locked);
      btn.title = locked ? "已锁定（点击解锁）" : "点击锁定此项";
    });
    $("copyLoadoutBtn").disabled = !(state.current.map || state.current.helmet || state.current.armor || state.current.weapon);
  }

  function renderInlineWeaponCodes(weaponId) {
    const container = $("resWeaponCodesList");
    const quotaEl = $("resWeaponCodeQuota");
    const quickBtn = $("quickAddCodeBtn");
    const list = state.buildCodes.filter((c) => c.weaponId === weaponId);

    quotaEl.textContent = `${list.length}/${MAX_CODES_PER_WEAPON}`;
    quotaEl.classList.toggle("is-full", list.length >= MAX_CODES_PER_WEAPON);
    quickBtn.textContent = list.length >= MAX_CODES_PER_WEAPON ? "已满 6/6（去码库管理）" : `+ 新增一条（${list.length}/${MAX_CODES_PER_WEAPON}）`;

    if (list.length === 0) {
      container.innerHTML = `<div class="empty-inline">这把枪还没有存改枪码，点击右上角「+ 新增一条」可存最多 ${MAX_CODES_PER_WEAPON} 个不同备注的方案。</div>`;
      return;
    }
    container.innerHTML = list
      .map(
        (c, idx) => `
      <div class="inline-code-item">
        <div class="inline-code-meta">
          <span class="inline-code-label">
            <span class="inline-code-idx">#${idx + 1}</span>
            <span>${escapeHtml(c.label || "未填备注")}</span>
          </span>
          <span class="inline-code-str">${escapeHtml(c.code)}</span>
        </div>
        <button class="btn-cmd" data-copy-code="${c.id}">复制</button>
      </div>
    `
      )
      .join("");

    container.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.buildCodes.find((x) => x.id === btn.dataset.copyCode);
        if (found) copyText(found.code, `已复制「${found.label || "改枪码"}」！`);
      });
    });
  }

  function renderPoolStats() {
    const slots = [
      { key: "weapon", label: "枪", miniId: "poolWeaponMini" },
      { key: "helmet", label: "头", miniId: "poolHelmetMini" },
      { key: "armor", label: "甲", miniId: "poolArmorMini" },
      { key: "map", label: "图", miniId: "poolMapMini" }
    ];

    const pillsHtml = [];
    const exhausted = [];

    slots.forEach(({ key, label, miniId }) => {
      const total = getEligibleList(key).length;
      const avail = getAvailablePool(key).length;
      const isScoped = state.settings.noRepeat && state.settings.noRepeatScope[key];
      const isEmpty = isScoped && avail === 0 && total > 0;
      if (isEmpty && !(key === "map" && state.settings.autoResetMap)) exhausted.push(key);

      $(miniId).textContent = isScoped ? `剩余 ${avail}/${total}` : `池内 ${total}`;
      pillsHtml.push(`<span class="pool-pill ${isEmpty ? "empty" : ""}">${label} <strong>${avail}/${total}</strong></span>`);
    });

    $("poolStats").innerHTML = pillsHtml.join("");
    renderExhaustedBanner(exhausted);
  }

  function renderFilters() {
    $("noRepeatToggle").checked = state.settings.noRepeat;
    $("soundToggle").checked = state.settings.sound;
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
    const groups = { ar: [], smg: [], dmr: [], sr: [], lmg: [] };
    DATA.weapons.forEach((w) => {
      if (groups[w.cat]) groups[w.cat].push(w);
    });

    select.innerHTML = Object.entries(groups)
      .map(([cat, list]) => {
        const label = DATA.weaponCategories[cat].fullLabel;
        const opts = list.map((w) => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join("");
        return `<optgroup label="${label}">${opts}</optgroup>`;
      })
      .join("");
  }

  function updateSelectedWeaponQuota() {
    const select = $("codeWeaponSelect");
    const quotaEl = $("selectedWeaponQuota");
    const submitBtn = $("saveCodeSubmitBtn");
    if (!select || !quotaEl) return;
    const wid = select.value;
    const count = state.buildCodes.filter((c) => c.weaponId === wid).length;
    quotaEl.textContent = `（已存 ${count}/${MAX_CODES_PER_WEAPON}）`;
    quotaEl.classList.toggle("is-full", count >= MAX_CODES_PER_WEAPON);
    if (submitBtn) {
      submitBtn.disabled = count >= MAX_CODES_PER_WEAPON;
      submitBtn.textContent = count >= MAX_CODES_PER_WEAPON ? `该枪已存满 ${MAX_CODES_PER_WEAPON} 个` : `保存到该枪槽位 (${count}/${MAX_CODES_PER_WEAPON})`;
    }
  }

  function renderCodesLibrary() {
    $("codeCountBadge").textContent = state.buildCodes.length;
    updateSelectedWeaponQuota();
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
          ? `还没有保存过改枪码。每把枪最多可存 ${MAX_CODES_PER_WEAPON} 个不同备注的改枪码，和朋友共用互不覆盖。`
          : "没有找到匹配的改枪码。"
      }</div>`;
      return;
    }

    const grouped = new Map();
    filtered.forEach((item) => {
      if (!grouped.has(item.weaponId)) grouped.set(item.weaponId, []);
      grouped.get(item.weaponId).push(item);
    });

    container.innerHTML = Array.from(grouped.entries())
      .map(([weaponId, items]) => {
        const weapon = byId(DATA.weapons, weaponId);
        const catLabel = DATA.weaponCategories[weapon.cat].label;
        const totalForWeapon = state.buildCodes.filter((c) => c.weaponId === weaponId).length;
        const rowsHtml = items
          .map(
            (item, idx) => `
          <div class="slot-row">
            <div class="code-card-info">
              <div class="code-card-title">
                <span class="inline-code-idx">#${idx + 1}</span>
                <strong style="color:#fde047">${escapeHtml(item.label || "未填备注")}</strong>
              </div>
              <div class="code-string">${escapeHtml(item.code)}</div>
            </div>
            <div class="code-card-actions">
              <button class="btn-cmd" data-lib-copy="${item.id}">复制</button>
              <button class="btn-cmd" data-lib-edit="${item.id}">改备注</button>
              <button class="btn-cmd btn-danger" data-lib-del="${item.id}">删除</button>
            </div>
          </div>
        `
          )
          .join("");

        return `
        <div class="weapon-group-card">
          <div class="weapon-group-head">
            <div class="weapon-group-title">
              <img src="${assetUrl(weapon.img)}" alt="${escapeHtml(weapon.name)}" class="weapon-group-thumb" />
              <span class="code-tag">${catLabel}</span>
              <strong>${escapeHtml(weapon.name)}</strong>
            </div>
            <span class="quota-pill ${totalForWeapon >= MAX_CODES_PER_WEAPON ? "is-full" : ""}">
              槽位 ${totalForWeapon}/${MAX_CODES_PER_WEAPON}
            </span>
          </div>
          <div class="weapon-group-slots">${rowsHtml}</div>
        </div>
      `;
      })
      .join("");

    container.querySelectorAll("[data-lib-copy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.buildCodes.find((x) => x.id === btn.dataset.libCopy);
        if (found) copyText(found.code, `已复制「${found.label || "改枪码"}」！`);
      });
    });

    container.querySelectorAll("[data-lib-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = state.buildCodes.find((x) => x.id === btn.dataset.libEdit);
        if (!found) return;
        const nextLabel = window.prompt("修改备注（例如：阿明-满改 / 小王-四套半改）：", found.label || "");
        if (nextLabel === null) return;
        found.label = nextLabel.trim().slice(0, 32) || "未填备注";
        saveState();
        renderCodesLibrary();
        renderResults();
        showToast("备注已更新！");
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
      btn.addEventListener("click", () => resetPool(btn.dataset.resetSingle, true));
    });

    const histEl = $("historyList");
    if (state.history.length === 0) {
      histEl.innerHTML = `<div class="empty-state">还没有抽取记录，去「转盘」抽一局吧！</div>`;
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
    const cleanLabel = label.trim() || "默认方案";
    if (!weaponId || !trimmed) return false;

    const existingForWeapon = state.buildCodes.filter((c) => c.weaponId === weaponId);
    if (existingForWeapon.length >= MAX_CODES_PER_WEAPON) {
      showToast(`每把枪最多保存 ${MAX_CODES_PER_WEAPON} 个改枪码，请先删除旧方案`);
      return false;
    }
    if (existingForWeapon.some((c) => c.code === trimmed)) {
      showToast("这把枪已经保存过相同的改枪码啦");
      return false;
    }

    const entry = {
      id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      weaponId,
      label: cleanLabel,
      code: trimmed,
      createdAt: Date.now()
    };
    state.buildCodes.unshift(entry);
    saveState();
    renderCodesLibrary();
    renderResults();
    sync.send({ type: "SYNC_CODES", buildCodes: [entry] });
    showToast(`已保存「${cleanLabel}」(${existingForWeapon.length + 1}/${MAX_CODES_PER_WEAPON})`);
    return true;
  }

  function bindEvents() {
    $("hakimiBtn").addEventListener("click", () => {
      showToast(pickRandom(DATA.hakimiBlessings));
    });

    $("copyRoomLinkBtn").addEventListener("click", () => {
      copyText(sync.getShareUrl(), `已复制房间 ${sync.roomId} 邀请链接，发给队友即可实时同步！`);
    });

    $("switchRoomBtn").addEventListener("click", () => {
      const next = window.prompt("输入新房间号（英文/数字，例如 SQUAD-01 或 6666）：", sync.roomId);
      if (!next) return;
      if (sync.switchRoom(next)) {
        showToast(`已切换至房间 ${sync.roomId}`);
      }
    });

    $("syncCodesBtn").addEventListener("click", () => {
      if (state.buildCodes.length === 0) {
        showToast("当前改枪码库为空");
        return;
      }
      if (sync.send({ type: "SYNC_CODES", buildCodes: state.buildCodes })) {
        showToast(`已将 ${state.buildCodes.length} 条改枪码同步给房间 ${sync.roomId} 的队友！`);
      } else {
        showToast("尚未连接到小队房间，请稍后再试");
      }
    });

    $("selectAllCatsBtn").addEventListener("click", () => {
      state.settings.categories = { ar: true, smg: true, dmr: true, sr: true, lmg: true };
      saveState();
      renderWeaponCategoryBar();
      renderPoolStats();
      showToast("已全选 5 类武器");
    });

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

    $("rollAllBtn").addEventListener("click", () => {
      const slots = ["map", "helmet", "armor", "weapon"].filter((s) => !state.locks[s]);
      if (slots.length === 0) {
        showToast("所有项目都已锁定，请至少解锁一项");
        return;
      }
      rollSlots(slots);
    });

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
      showToast(e.target.checked ? "已开启不重复机制" : "已关闭不重复机制");
    });

    $("soundToggle").addEventListener("change", (e) => {
      state.settings.sound = e.target.checked;
      saveState();
      showToast(e.target.checked ? "已开启转盘机械音效" : "已静音转盘音效");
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

    $("resetAllPoolBtn").addEventListener("click", () => resetPool("all", true));
    $("resetPoolFromHistoryBtn").addEventListener("click", () => resetPool("all", true));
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
      if (codes.length > 0) lines.push(`改枪码(${codes[0].label})：${codes[0].code}`);
      copyText(lines.join("\n"), "本局出装已复制，可直接发给队友！");
    });

    $("codeWeaponSelect").addEventListener("change", updateSelectedWeaponQuota);

    $("addCodeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const ok = addBuildCode($("codeWeaponSelect").value, $("codeLabelInput").value, $("codeValueInput").value);
      if (ok) {
        $("codeLabelInput").value = "";
        $("codeValueInput").value = "";
      }
    });

    $("codesSearchInput").addEventListener("input", renderCodesLibrary);
    $("codesCatFilter").addEventListener("change", renderCodesLibrary);

    $("exportCodesBtn").addEventListener("click", () => {
      const payload = JSON.stringify({ version: 3, buildCodes: state.buildCodes }, null, 2);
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
            const countForGun = state.buildCodes.filter((c) => c.weaponId === item.weaponId).length;
            if (item.weaponId && item.code && countForGun < MAX_CODES_PER_WEAPON && !existingKeys.has(`${item.weaponId}::${item.code}`)) {
              state.buildCodes.push({
                id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
                weaponId: item.weaponId,
                label: item.label || "导入方案",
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
      const count = state.buildCodes.filter((c) => c.weaponId === weapon.id).length;
      if (count >= MAX_CODES_PER_WEAPON) {
        document.querySelector('.tab-btn[data-tab="codes"]').click();
        showToast(`该枪已满 ${MAX_CODES_PER_WEAPON} 个槽位，可在这里管理或删除旧方案`);
        return;
      }
      $("quickWeaponId").value = weapon.id;
      $("quickWeaponName").value = `${weapon.name}（当前 ${count}/${MAX_CODES_PER_WEAPON}）`;
      $("quickCodeLabel").value = "";
      $("quickCodeValue").value = "";
      $("quickModal").classList.remove("hidden");
      $("quickCodeLabel").focus();
    });

    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => $("quickModal").classList.add("hidden"));
    });

    $("quickModalForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const ok = addBuildCode($("quickWeaponId").value, $("quickCodeLabel").value, $("quickCodeValue").value);
      if (ok) $("quickModal").classList.add("hidden");
    });
  }

  renderWeaponSelect();
  renderFilters();
  bindEvents();
  renderAll();
  setupSync();
})();
