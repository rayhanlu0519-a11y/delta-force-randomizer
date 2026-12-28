(function () {
  const DATA = window.DF_DATA;
  const STORAGE_KEY = "df_randomizer_state_v4";
  const LEGACY_KEYS = ["df_randomizer_state_v3", "df_randomizer_state_v2", "df_randomizer_state_v1"];
  const MAX_CODES_PER_WEAPON = 6;
  const MAX_PLAYERS = 3;
  const ASSET_VER = "20261228-5";
  const assetUrl = (p) => (p ? `${p}?v=${ASSET_VER}` : "");

  function makePlayer(idx) {
    return {
      name: `${idx + 1}号干员`,
      current: { helmet: null, armor: null, weapon: null },
      locks: { helmet: false, armor: false, weapon: false },
      used: { helmet: [], armor: [], weapon: [] }
    };
  }

  const defaultState = {
    settings: {
      squadMode: "auto", // "auto" | "1" | "2" | "3"
      noRepeat: true,
      sound: true,
      matchTier: false,
      autoResetMap: true,
      categories: { ar: true, smg: true, dmr: true, sr: true, lmg: true },
      tiers: { 3: true, 4: true },
      noRepeatScope: { weapon: true, helmet: true, armor: true, map: true }
    },
    map: {
      current: null,
      locked: false,
      used: []
    },
    players: [makePlayer(0), makePlayer(1), makePlayer(2)],
    buildCodes: [],
    history: []
  };

  let state = loadState();
  let isRolling = false;
  let toastTimer = null;
  let audioCtx = null;
  let liveOnlineCount = 1;

  const sync = new window.SquadSync();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const players = [0, 1, 2].map((i) => {
          const src = parsed.players?.[i] || {};
          return {
            name: src.name || `${i + 1}号干员`,
            current: { helmet: null, armor: null, weapon: null, ...(src.current || {}) },
            locks: { helmet: false, armor: false, weapon: false, ...(src.locks || {}) },
            used: {
              helmet: Array.isArray(src.used?.helmet) ? src.used.helmet : [],
              armor: Array.isArray(src.used?.armor) ? src.used.armor : [],
              weapon: Array.isArray(src.used?.weapon) ? src.used.weapon : []
            }
          };
        });
        return {
          settings: {
            ...defaultState.settings,
            ...(parsed.settings || {}),
            categories: { ...defaultState.settings.categories, ...(parsed.settings?.categories || {}) },
            tiers: { 3: parsed.settings?.tiers?.[3] ?? true, 4: parsed.settings?.tiers?.[4] ?? true },
            noRepeatScope: { ...defaultState.settings.noRepeatScope, ...(parsed.settings?.noRepeatScope || {}) }
          },
          map: {
            current: parsed.map?.current || null,
            locked: !!parsed.map?.locked,
            used: Array.isArray(parsed.map?.used) ? parsed.map.used : []
          },
          players,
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

  function getActiveSquadCount() {
    if (state.settings.squadMode === "auto") {
      return Math.max(1, Math.min(MAX_PLAYERS, liveOnlineCount || 1));
    }
    return Math.max(1, Math.min(MAX_PLAYERS, Number(state.settings.squadMode) || 1));
  }

  // Web Audio Synthesizer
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
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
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

  function getAvailableMapPool() {
    const eligible = DATA.maps;
    if (!state.settings.noRepeat || !state.settings.noRepeatScope.map) return eligible;
    const usedSet = new Set(state.map.used);
    return eligible.filter((m) => !usedSet.has(m.id));
  }

  function getAvailablePlayerPool(playerIdx, slot, tierConstraint = null) {
    let eligible = getEligibleList(slot);
    if (tierConstraint !== null) eligible = eligible.filter((item) => item.tier === tierConstraint);
    if (!state.settings.noRepeat || !state.settings.noRepeatScope[slot]) return eligible;
    const usedSet = new Set(state.players[playerIdx].used[slot]);
    return eligible.filter((item) => !usedSet.has(item.id));
  }

  function markMapUsed(item) {
    if (!item) return;
    if (state.settings.noRepeat && state.settings.noRepeatScope.map) {
      if (!state.map.used.includes(item.id)) state.map.used.push(item.id);
    }
  }

  function markPlayerUsed(playerIdx, slot, item) {
    if (!item) return;
    if (state.settings.noRepeat && state.settings.noRepeatScope[slot]) {
      const list = state.players[playerIdx].used[slot];
      if (!list.includes(item.id)) list.push(item.id);
    }
  }

  function resetAllPools(broadcast = true) {
    state.map.used = [];
    state.players.forEach((p) => {
      p.used = { helmet: [], armor: [], weapon: [] };
    });
    saveState();
    renderAll();
    showToast(broadcast ? "已重置全队所有人的去重池与地图池（已同步）" : "队友已重置全队去重池");
    if (broadcast) sync.send({ type: "RESET_POOL", target: "all" });
  }

  function resetPlayerPool(playerIdx, slot = "all", broadcast = true) {
    const p = state.players[playerIdx];
    if (!p) return;
    if (slot === "all") {
      p.used = { helmet: [], armor: [], weapon: [] };
      showToast(broadcast ? `已重置 ${p.name} 的独立去重池` : `队友已重置 ${p.name} 的去重池`);
    } else {
      p.used[slot] = [];
      const names = { helmet: "头盔", armor: "护甲", weapon: "枪械" };
      showToast(`已重置 ${p.name} 的${names[slot]}池`);
    }
    saveState();
    renderAll();
    if (broadcast) sync.send({ type: "RESET_POOL", target: "player", playerIdx, slot });
  }

  function resetMapPool(broadcast = true) {
    state.map.used = [];
    saveState();
    renderAll();
    showToast("已刷新重置地图池");
    if (broadcast) sync.send({ type: "RESET_POOL", target: "map" });
  }

  // === ROULETTE ANIMATION ENGINE ===
  function spinElementRoulette(stageId, trackId, cardEl, nameEl, slot, winner, durationMs, playTicks, onLand) {
    return new Promise((resolve) => {
      const stage = $(stageId);
      const track = $(trackId);
      if (!stage || !track) {
        onLand();
        resolve();
        return;
      }

      const eligible = getEligibleList(slot);
      const fallbackPool = eligible.length > 0 ? eligible : slot === "map" ? DATA.maps : slot === "helmet" ? DATA.helmets : slot === "armor" ? DATA.armors : DATA.weapons;

      const tileWidth = slot === "weapon" || slot === "map" ? 168 : 144;
      const totalTiles = slot === "weapon" ? 36 : 28;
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
      if (cardEl) cardEl.classList.add("is-spinning");
      if (nameEl) nameEl.textContent = "转盘锁定中...";

      void stage.offsetWidth;
      const stageWidth = stage.getBoundingClientRect().width || 240;
      const targetX = Math.max(0, winnerIndex * tileWidth + tileWidth / 2 - stageWidth / 2);

      track.style.transition = `transform ${durationMs}ms cubic-bezier(0.08, 0.88, 0.14, 1)`;
      track.style.transform = `translate3d(-${targetX}px, 0, 0)`;

      if (playTicks) {
        let elapsed = 0;
        let gap = 58;
        const scheduleTick = () => {
          if (elapsed >= durationMs - 140) return;
          playTick(620 + Math.random() * 140);
          elapsed += gap;
          gap = Math.min(265, gap * 1.075);
          setTimeout(scheduleTick, gap);
        };
        scheduleTick();
      }

      setTimeout(() => {
        onLand();
        if (cardEl) {
          cardEl.classList.remove("is-spinning");
          cardEl.classList.remove("pop");
          void cardEl.offsetWidth;
          cardEl.classList.add("pop");
        }
        setTimeout(() => {
          stage.classList.add("hidden");
          resolve();
        }, 380);
      }, durationMs);
    });
  }

  async function executeSquadRoll(plan, fromRemote = false) {
    if (isRolling) return;
    isRolling = true;
    const rollBtn = $("rollAllBtn");
    const rollLabel = $("rollBtnLabel");
    rollBtn.disabled = true;
    rollBtn.classList.add("spinning");
    rollLabel.textContent = fromRemote ? "队友已启动小队转盘 · 实时同步中..." : "小队战术转盘高速转动中...";

    // Ensure squad DOM matches target count before spinning
    renderSquadGrid();

    const tasks = [];
    let maxDur = 0;
    const allSpinList = [];

    if (plan.mapId) {
      const mapObj = byId(DATA.maps, plan.mapId);
      if (mapObj) {
        const dur = plan.durations?.map || 2400;
        maxDur = Math.max(maxDur, dur);
        allSpinList.push({ type: "map", item: mapObj, dur });
      }
    }

    if (plan.players) {
      Object.entries(plan.players).forEach(([pIdxStr, slotsObj]) => {
        const pIdx = Number(pIdxStr);
        ["helmet", "armor", "weapon"].forEach((slot) => {
          const itemId = slotsObj[slot];
          if (!itemId) return;
          const list = slot === "helmet" ? DATA.helmets : slot === "armor" ? DATA.armors : DATA.weapons;
          const item = byId(list, itemId);
          if (!item) return;
          const dur = plan.durations?.[slot] || (slot === "helmet" ? 3050 : slot === "armor" ? 3700 : 4400);
          maxDur = Math.max(maxDur, dur);
          allSpinList.push({ type: "player", pIdx, slot, item, dur });
        });
      });
    }

    let tickedAssigned = false;
    allSpinList.forEach((entry) => {
      const isFinalTick = !tickedAssigned && entry.dur === maxDur;
      if (isFinalTick) tickedAssigned = true;

      if (entry.type === "map") {
        tasks.push(
          spinElementRoulette(
            "roulette-map",
            "track-map",
            document.querySelector(".shared-map-card"),
            $("resMapName"),
            "map",
            entry.item,
            entry.dur,
            isFinalTick,
            () => {
              playLockChime(isFinalTick);
              state.map.current = entry.item.id;
              markMapUsed(entry.item);
              renderSharedMap();
            }
          )
        );
      } else {
        const { pIdx, slot, item, dur } = entry;
        tasks.push(
          spinElementRoulette(
            `roulette-p${pIdx}-${slot}`,
            `track-p${pIdx}-${slot}`,
            document.querySelector(`.result-card[data-p="${pIdx}"][data-slot="${slot}"]`),
            $(`res-p${pIdx}-${slot}-name`),
            slot,
            item,
            dur,
            isFinalTick,
            () => {
              if (pIdx === 0 || isFinalTick) playLockChime(isFinalTick);
              state.players[pIdx].current[slot] = item.id;
              markPlayerUsed(pIdx, slot, item);
              renderPlayerSlot(pIdx, slot);
            }
          )
        );
      }
    });

    await Promise.all(tasks);

    // Record squad history
    const activeCount = getActiveSquadCount();
    const snapPlayers = [];
    for (let i = 0; i < activeCount; i++) {
      const p = state.players[i];
      snapPlayers.push({
        name: p.name,
        helmet: p.current.helmet,
        armor: p.current.armor,
        weapon: p.current.weapon
      });
    }
    state.history.unshift({
      time: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      map: state.map.current,
      players: snapPlayers
    });
    if (state.history.length > 35) state.history.pop();

    $("geminiQuote").textContent = `✦ ${pickRandom(DATA.geminiQuotes)}`;

    isRolling = false;
    rollBtn.disabled = false;
    rollBtn.classList.remove("spinning");
    updateRollButtonText();
    saveState();
    renderAll();
  }

  async function rollSquad(options = {}) {
    if (isRolling) return;
    const activeCount = getActiveSquadCount();
    const { onlyMap = false, onlyPlayer = null, onlySlot = null } = options;

    // Validate filters
    if (!onlyMap) {
      const slotsToCheck = onlySlot ? [onlySlot] : ["helmet", "armor", "weapon"];
      for (const s of slotsToCheck) {
        if (getEligibleList(s).length === 0) {
          showToast("当前筛选条件没有可用项目，请至少勾选一种类型");
          return;
        }
      }
    }

    const plan = {
      squadCount: activeCount,
      mapId: null,
      players: {},
      durations: {}
    };
    const exhaustedMsgs = [];

    // 1. Shared Map
    const shouldRollMap = onlyMap || (onlyPlayer === null && !state.map.locked);
    if (shouldRollMap) {
      if (state.settings.noRepeat && state.settings.noRepeatScope.map && getAvailableMapPool().length === 0 && state.settings.autoResetMap) {
        state.map.used = [];
        showToast("3 张普通地图已轮换完毕，已自动刷新地图池");
      }
      const mPool = getAvailableMapPool();
      if (mPool.length === 0) {
        exhaustedMsgs.push("地图");
      } else {
        plan.mapId = pickRandom(mPool).id;
      }
    }

    // 2. Per-player independent picks from each player's own dedup pool
    if (!onlyMap) {
      const targetPlayers = onlyPlayer !== null ? [onlyPlayer] : Array.from({ length: activeCount }, (_, i) => i);
      const targetSlots = onlySlot ? [onlySlot] : ["helmet", "armor", "weapon"];

      for (const pIdx of targetPlayers) {
        const p = state.players[pIdx];
        const pickedForP = {};

        for (const slot of targetSlots) {
          if (onlySlot === null && p.locks[slot]) continue;

          let tierConstraint = null;
          if (slot === "armor" && state.settings.matchTier) {
            const refHelmetId = pickedForP.helmet || p.current.helmet;
            const refHelmet = refHelmetId ? byId(DATA.helmets, refHelmetId) : null;
            if (refHelmet) tierConstraint = refHelmet.tier;
          }

          let pool = getAvailablePlayerPool(pIdx, slot, tierConstraint);
          if (pool.length === 0 && tierConstraint !== null) pool = getAvailablePlayerPool(pIdx, slot, null);

          if (pool.length === 0) {
            const slotLabel = slot === "helmet" ? "头盔" : slot === "armor" ? "护甲" : "枪械";
            exhaustedMsgs.push(`${p.name}的${slotLabel}`);
          } else {
            pickedForP[slot] = pickRandom(pool).id;
          }
        }

        if (Object.keys(pickedForP).length > 0) {
          plan.players[pIdx] = pickedForP;
        }
      }
    }

    const hasAnything = !!plan.mapId || Object.keys(plan.players).length > 0;
    if (!hasAnything) {
      if (exhaustedMsgs.length > 0) {
        renderExhaustedBanner(exhaustedMsgs);
        showToast("独立去重池已抽空，请先重置对应池子");
      } else {
        showToast("所有项目都已锁定，请至少解锁一项");
      }
      return;
    }

    const isSingleAction = onlyMap || onlySlot !== null;
    plan.durations = {
      map: isSingleAction ? 2500 : 2400,
      helmet: isSingleAction ? 2600 : 3050,
      armor: isSingleAction ? 2600 : 3700,
      weapon: isSingleAction ? 2900 : 4400
    };

    // Broadcast to whole squad room!
    sync.send({
      type: "SQUAD_ROLL",
      plan,
      squadMode: state.settings.squadMode,
      playerNames: state.players.map((p) => p.name),
      settings: {
        categories: state.settings.categories,
        tiers: state.settings.tiers,
        noRepeat: state.settings.noRepeat,
        noRepeatScope: state.settings.noRepeatScope,
        matchTier: state.settings.matchTier
      }
    });

    await executeSquadRoll(plan, false);
    if (exhaustedMsgs.length > 0) renderExhaustedBanner(exhaustedMsgs);
  }

  // === REAL-TIME SQUAD SYNC ===
  function setupSync() {
    sync.onStatusChange = ({ status, roomId, onlineCount }) => {
      const prevActive = getActiveSquadCount();
      liveOnlineCount = Math.max(1, onlineCount || 1);
      const widget = $("syncWidget");
      const text = $("syncStatusText");
      widget.classList.toggle("is-online", status === "connected");
      if (status === "connected") {
        text.textContent = `房间 ${roomId} · ${liveOnlineCount}人在线`;
      } else if (status === "reconnecting") {
        text.textContent = `房间 ${roomId} · 重连中...`;
      } else {
        text.textContent = `房间 ${roomId} · 连接中...`;
      }

      if (!isRolling && getActiveSquadCount() !== prevActive) {
        renderSquadModeBar();
        renderSquadGrid();
        renderSharedMap();
        renderPoolStats();
      } else {
        renderSquadModeBar();
        updateRollButtonText();
      }
    };

    sync.onMessage = async (msg) => {
      if (msg.type === "HELLO") {
        sync.send({
          type: "SQUAD_STATE_SYNC",
          squadMode: state.settings.squadMode,
          map: state.map,
          players: state.players,
          settings: {
            categories: state.settings.categories,
            tiers: state.settings.tiers,
            noRepeat: state.settings.noRepeat,
            noRepeatScope: state.settings.noRepeatScope
          }
        });
        return;
      }

      if (msg.type === "SQUAD_STATE_SYNC") {
        if (!isRolling && !state.map.current && msg.map?.current) {
          state.map = { ...state.map, ...msg.map };
          if (Array.isArray(msg.players) && msg.players.length === MAX_PLAYERS) {
            state.players = msg.players;
          }
          if (msg.squadMode) state.settings.squadMode = msg.squadMode;
          saveState();
          renderAll();
        }
        return;
      }

      if (msg.type === "SQUAD_ROLL" && msg.plan) {
        if (msg.squadMode) state.settings.squadMode = msg.squadMode;
        if (Array.isArray(msg.playerNames)) {
          msg.playerNames.forEach((n, i) => {
            if (state.players[i] && n) state.players[i].name = n;
          });
        }
        if (msg.settings) {
          state.settings.categories = { ...state.settings.categories, ...(msg.settings.categories || {}) };
          state.settings.tiers = { ...state.settings.tiers, ...(msg.settings.tiers || {}) };
          if (typeof msg.settings.noRepeat === "boolean") state.settings.noRepeat = msg.settings.noRepeat;
          renderFilters();
          renderWeaponCategoryBar();
        }
        renderSquadModeBar();
        showToast("队友启动了小队转盘，全员实时同步中！");
        await executeSquadRoll(msg.plan, true);
        return;
      }

      if (msg.type === "RESET_POOL") {
        if (msg.target === "all") resetAllPools(false);
        else if (msg.target === "map") resetMapPool(false);
        else if (msg.target === "player") resetPlayerPool(msg.playerIdx, msg.slot || "all", false);
        return;
      }

      if (msg.type === "RENAME_PLAYER" && state.players[msg.playerIdx]) {
        state.players[msg.playerIdx].name = msg.name;
        saveState();
        renderAll();
        return;
      }

      if (msg.type === "SQUAD_MODE" && msg.squadMode) {
        state.settings.squadMode = msg.squadMode;
        saveState();
        renderAll();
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
          renderSquadGrid();
          showToast(`已收到队友同步的 ${added} 条改枪码！`);
        }
      }
    };

    sync.connect();
    window.addEventListener("beforeunload", () => sync.disconnect(true));
  }

  // === RENDERING ===
  function updateRollButtonText() {
    const count = getActiveSquadCount();
    const label = $("rollBtnLabel");
    if (!label || isRolling) return;
    if (count === 1) {
      label.textContent = "启动战术转盘 · 随机头甲枪 + 地图";
    } else {
      label.textContent = `一键 ${count} 人同时随机 · 统一地图 + 各自头甲枪`;
    }
  }

  function renderSquadModeBar() {
    const count = getActiveSquadCount();
    document.querySelectorAll("[data-squad-mode]").forEach((btn) => {
      const mode = btn.dataset.squadMode;
      btn.classList.toggle("active", state.settings.squadMode === mode);
      if (mode === "auto") {
        btn.textContent = `按房间(${Math.min(MAX_PLAYERS, liveOnlineCount)}人)`;
      }
    });
    const badge = $("squadActiveBadge");
    if (badge) badge.textContent = `当前 ${count} 人小队`;
    updateRollButtonText();
  }

  function renderSharedMap() {
    const map = byId(DATA.maps, state.map.current);
    const card = document.querySelector(".shared-map-card");
    const img = $("resMapImg");
    const lockBtn = document.querySelector("[data-lock-map]");

    if (map) {
      $("resMapName").textContent = map.name;
      $("resMapMeta").textContent = map.desc;
      $("resMapBadge").textContent = map.tag;
      img.src = assetUrl(map.img);
      img.classList.remove("is-placeholder");
      card.style.setProperty("--card-accent", "var(--accent)");
    } else {
      $("resMapName").textContent = "待随机";
      $("resMapMeta").textContent = "全队共享同一张普通地图 · 零号大坝 / 长弓溪谷 / AZ3 核电站";
      $("resMapBadge").textContent = "大坝 / 长弓 / AZ3";
      img.classList.add("is-placeholder");
    }

    card.classList.toggle("locked", state.map.locked);
    if (lockBtn) {
      lockBtn.classList.toggle("is-locked", state.map.locked);
      lockBtn.title = state.map.locked ? "地图已锁定（点击解锁）" : "点击锁定地图";
    }
  }

  function renderSquadGrid() {
    const count = getActiveSquadCount();
    const grid = $("squadGrid");
    grid.className = `squad-grid cols-${count}`;

    const html = [];
    for (let i = 0; i < count; i++) {
      const p = state.players[i];
      const wAvail = getAvailablePlayerPool(i, "weapon").length;
      const wTotal = getEligibleList("weapon").length;
      const hAvail = getAvailablePlayerPool(i, "helmet").length;
      const hTotal = getEligibleList("helmet").length;
      const aAvail = getAvailablePlayerPool(i, "armor").length;
      const aTotal = getEligibleList("armor").length;

      html.push(`
        <section class="player-panel" data-player-panel="${i}">
          <div class="player-panel-head">
            <div class="player-id-wrap">
              <span class="player-num">P${i + 1}</span>
              <button type="button" class="player-name-btn" data-rename-player="${i}" title="点击修改干员昵称">
                <span>${escapeHtml(p.name)}</span>
                <small>✎</small>
              </button>
            </div>
            <div class="player-head-actions">
              <button type="button" class="btn-cmd" data-roll-player="${i}" title="单独重随该干员的头甲枪">单人重随</button>
              <button type="button" class="btn-cmd" data-reset-player="${i}" title="刷新该干员的独立去重池">重置池</button>
            </div>
          </div>

          <div class="player-pool-bar">
            <span class="pool-pill ${wAvail === 0 && wTotal > 0 ? "empty" : ""}">枪 <strong>${wAvail}/${wTotal}</strong></span>
            <span class="pool-pill ${hAvail === 0 && hTotal > 0 ? "empty" : ""}">头 <strong>${hAvail}/${hTotal}</strong></span>
            <span class="pool-pill ${aAvail === 0 && aTotal > 0 ? "empty" : ""}">甲 <strong>${aAvail}/${aTotal}</strong></span>
          </div>

          <div class="player-gear-stack">
            <!-- Helmet & Armor Pair -->
            <div class="player-armor-row">
              <!-- Helmet -->
              <article class="result-card" data-p="${i}" data-slot="helmet">
                <div class="mini-card-media media-item">
                  <img id="res-p${i}-helmet-img" src="${assetUrl("assets/official/h_dich_train.png")}" alt="头盔" class="card-img img-contain is-placeholder" />
                  <div class="roulette-stage hidden" id="roulette-p${i}-helmet">
                    <div class="roulette-pointer"></div>
                    <div class="roulette-track" id="track-p${i}-helmet"></div>
                  </div>
                  <div class="card-media-overlay"></div>
                  <div class="card-head-overlay">
                    <span class="slot-tag">头盔</span>
                    <div class="card-tools">
                      <button class="icon-btn lock-btn" data-p-lock="${i}:helmet" title="锁定/解锁头盔">
                        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                        </svg>
                      </button>
                      <button class="icon-btn reroll-btn" data-p-reroll="${i}:helmet" title="单独重随头盔">
                        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                          <path d="M3 3v5h5" />
                          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                          <path d="M16 16h5v5" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                <div class="mini-card-content">
                  <div class="result-main" id="res-p${i}-helmet-name">待随机</div>
                  <div class="result-sub" id="res-p${i}-helmet-meta">MC201 / DICH / GT1 / MHS</div>
                  <div class="card-foot">
                    <span class="tier-pill" id="res-p${i}-helmet-tier">未抽取</span>
                  </div>
                </div>
              </article>

              <!-- Armor -->
              <article class="result-card" data-p="${i}" data-slot="armor">
                <div class="mini-card-media media-item">
                  <img id="res-p${i}-armor-img" src="${assetUrl("assets/official/a_mk2.png")}" alt="护甲" class="card-img img-contain is-placeholder" />
                  <div class="roulette-stage hidden" id="roulette-p${i}-armor">
                    <div class="roulette-pointer"></div>
                    <div class="roulette-track" id="track-p${i}-armor"></div>
                  </div>
                  <div class="card-media-overlay"></div>
                  <div class="card-head-overlay">
                    <span class="slot-tag">护甲</span>
                    <div class="card-tools">
                      <button class="icon-btn lock-btn" data-p-lock="${i}:armor" title="锁定/解锁护甲">
                        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                        </svg>
                      </button>
                      <button class="icon-btn reroll-btn" data-p-reroll="${i}:armor" title="单独重随护甲">
                        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                          <path d="M3 3v5h5" />
                          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                          <path d="M16 16h5v5" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                <div class="mini-card-content">
                  <div class="result-main" id="res-p${i}-armor-name">待随机</div>
                  <div class="result-sub" id="res-p${i}-armor-meta">射手甲 + 全五款四级甲</div>
                  <div class="card-foot">
                    <span class="tier-pill" id="res-p${i}-armor-tier">未抽取</span>
                  </div>
                </div>
              </article>
            </div>

            <!-- Weapon Card with 6-slot Build Codes -->
            <article class="result-card" data-p="${i}" data-slot="weapon">
              <div class="weapon-card-media media-item">
                <img id="res-p${i}-weapon-img" src="${assetUrl("assets/official/w_m4a1.png")}" alt="主武器" class="card-img img-contain img-weapon is-placeholder" />
                <div class="roulette-stage roulette-wide hidden" id="roulette-p${i}-weapon">
                  <div class="roulette-pointer"></div>
                  <div class="roulette-track" id="track-p${i}-weapon"></div>
                </div>
                <div class="card-media-overlay"></div>
                <div class="card-head-overlay">
                  <span class="slot-tag">主武器</span>
                  <div class="card-tools">
                    <button class="icon-btn lock-btn" data-p-lock="${i}:weapon" title="锁定/解锁武器">
                      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                      </svg>
                    </button>
                    <button class="icon-btn reroll-btn" data-p-reroll="${i}:weapon" title="单独重随武器">
                      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                        <path d="M3 3v5h5" />
                        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                        <path d="M16 16h5v5" />
                      </svg>
                    </button>
                  </div>
                </div>
                <span class="media-badge" id="res-p${i}-weapon-badge">5类武器自由组合</span>
              </div>
              <div class="mini-card-content">
                <div class="weapon-title-row">
                  <div>
                    <div class="result-main weapon-name" id="res-p${i}-weapon-name">待随机</div>
                    <div class="result-sub" id="res-p${i}-weapon-meta">点击上方「一键同时随机」生成</div>
                  </div>
                  <span class="tier-pill weapon-cat-pill" id="res-p${i}-weapon-cat">未抽取</span>
                </div>

                <div class="weapon-codes-box">
                  <div class="weapon-codes-header">
                    <span>该枪改枪码 <strong id="res-p${i}-code-quota" class="quota-pill">0/6</strong></span>
                    <button class="btn-link hidden" id="quick-add-p${i}" data-quick-add-p="${i}">+ 新增</button>
                  </div>
                  <div id="res-p${i}-codes-list" class="weapon-codes-list">
                    <div class="empty-inline">抽到武器后自动展示已存改枪码。</div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>
      `);
    }

    grid.innerHTML = html.join("");

    // Bind dynamic player controls
    grid.querySelectorAll("[data-rename-player]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.renamePlayer);
        const next = window.prompt("修改干员昵称（实时同步全房间）：", state.players[idx].name);
        if (!next || !next.trim()) return;
        state.players[idx].name = next.trim().slice(0, 12);
        saveState();
        sync.send({ type: "RENAME_PLAYER", playerIdx: idx, name: state.players[idx].name });
        renderAll();
      });
    });

    grid.querySelectorAll("[data-roll-player]").forEach((btn) => {
      btn.addEventListener("click", () => rollSquad({ onlyPlayer: Number(btn.dataset.rollPlayer) }));
    });

    grid.querySelectorAll("[data-reset-player]").forEach((btn) => {
      btn.addEventListener("click", () => resetPlayerPool(Number(btn.dataset.resetPlayer), "all", true));
    });

    grid.querySelectorAll("[data-p-lock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [pStr, slot] = btn.dataset.pLock.split(":");
        const pIdx = Number(pStr);
        state.players[pIdx].locks[slot] = !state.players[pIdx].locks[slot];
        saveState();
        renderPlayerSlot(pIdx, slot);
      });
    });

    grid.querySelectorAll("[data-p-reroll]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [pStr, slot] = btn.dataset.pReroll.split(":");
        const pIdx = Number(pStr);
        if (state.players[pIdx].locks[slot]) {
          showToast("该项已锁定，请先解锁再单独重随");
          return;
        }
        rollSquad({ onlyPlayer: pIdx, onlySlot: slot });
      });
    });

    grid.querySelectorAll("[data-quick-add-p]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pIdx = Number(btn.dataset.quickAddP);
        const wId = state.players[pIdx].current.weapon;
        const weapon = byId(DATA.weapons, wId);
        if (!weapon) return;
        openQuickAddModal(weapon);
      });
    });

    // Populate current values for each player
    for (let i = 0; i < count; i++) {
      renderPlayerSlot(i, "helmet");
      renderPlayerSlot(i, "armor");
      renderPlayerSlot(i, "weapon");
    }

    const hasAnyResult = !!state.map.current || state.players.some((p) => p.current.weapon || p.current.helmet);
    $("copyLoadoutBtn").disabled = !hasAnyResult;
  }

  function renderPlayerSlot(pIdx, slot) {
    const p = state.players[pIdx];
    const card = document.querySelector(`.result-card[data-p="${pIdx}"][data-slot="${slot}"]`);
    if (!card || !p) return;

    const locked = !!p.locks[slot];
    card.classList.toggle("locked", locked);
    const lockBtn = card.querySelector(".lock-btn");
    if (lockBtn) lockBtn.classList.toggle("is-locked", locked);

    if (slot === "helmet") {
      const helmet = byId(DATA.helmets, p.current.helmet);
      const img = $(`res-p${pIdx}-helmet-img`);
      const tierEl = $(`res-p${pIdx}-helmet-tier`);
      tierEl.className = "tier-pill";
      if (helmet) {
        const t = DATA.tierLabels[helmet.tier];
        $(`res-p${pIdx}-helmet-name`).textContent = helmet.name;
        $(`res-p${pIdx}-helmet-meta`).textContent = helmet.badge;
        img.src = assetUrl(helmet.img);
        img.classList.remove("is-placeholder");
        tierEl.textContent = t.short;
        tierEl.classList.add(t.colorClass);
        card.style.setProperty("--card-accent", `var(--tier-${helmet.tier})`);
        card.querySelector(".mini-card-media").style.setProperty(
          "--stage-glow",
          helmet.tier === 3 ? "rgba(56, 189, 248, 0.16)" : "rgba(168, 85, 247, 0.18)"
        );
      } else {
        $(`res-p${pIdx}-helmet-name`).textContent = "待随机";
        $(`res-p${pIdx}-helmet-meta`).textContent = "MC201 / DICH / GT1 / MHS";
        img.classList.add("is-placeholder");
        tierEl.textContent = "未抽取";
      }
    }

    if (slot === "armor") {
      const armor = byId(DATA.armors, p.current.armor);
      const img = $(`res-p${pIdx}-armor-img`);
      const tierEl = $(`res-p${pIdx}-armor-tier`);
      tierEl.className = "tier-pill";
      if (armor) {
        const t = DATA.tierLabels[armor.tier];
        $(`res-p${pIdx}-armor-name`).textContent = armor.name;
        $(`res-p${pIdx}-armor-meta`).textContent = armor.badge;
        img.src = assetUrl(armor.img);
        img.classList.remove("is-placeholder");
        tierEl.textContent = t.short;
        tierEl.classList.add(t.colorClass);
        card.style.setProperty("--card-accent", `var(--tier-${armor.tier})`);
        card.querySelector(".mini-card-media").style.setProperty(
          "--stage-glow",
          armor.tier === 3 ? "rgba(56, 189, 248, 0.16)" : "rgba(168, 85, 247, 0.18)"
        );
      } else {
        $(`res-p${pIdx}-armor-name`).textContent = "待随机";
        $(`res-p${pIdx}-armor-meta`).textContent = "射手甲 + 全五款四级甲";
        img.classList.add("is-placeholder");
        tierEl.textContent = "未抽取";
      }
    }

    if (slot === "weapon") {
      const weapon = byId(DATA.weapons, p.current.weapon);
      const img = $(`res-p${pIdx}-weapon-img`);
      const quickBtn = $(`quick-add-p${pIdx}`);
      const quotaEl = $(`res-p${pIdx}-code-quota`);
      const codesListEl = $(`res-p${pIdx}-codes-list`);
      if (weapon) {
        const catInfo = DATA.weaponCategories[weapon.cat];
        $(`res-p${pIdx}-weapon-name`).textContent = weapon.name;
        $(`res-p${pIdx}-weapon-meta`).textContent = `${catInfo.fullLabel} · ${weapon.caliber}`;
        $(`res-p${pIdx}-weapon-badge`).textContent = `${catInfo.label} · ${weapon.caliber}`;
        $(`res-p${pIdx}-weapon-cat`).textContent = catInfo.label;
        img.src = assetUrl(weapon.img);
        img.classList.remove("is-placeholder");
        card.style.setProperty("--card-accent", "var(--accent)");
        card.querySelector(".weapon-card-media").style.setProperty("--stage-glow", "rgba(15, 227, 140, 0.14)");
        quickBtn.classList.remove("hidden");

        const list = state.buildCodes.filter((c) => c.weaponId === weapon.id);
        quotaEl.textContent = `${list.length}/${MAX_CODES_PER_WEAPON}`;
        quotaEl.classList.toggle("is-full", list.length >= MAX_CODES_PER_WEAPON);
        quickBtn.textContent = list.length >= MAX_CODES_PER_WEAPON ? "已满6/6" : `+ 新增(${list.length}/6)`;

        if (list.length === 0) {
          codesListEl.innerHTML = `<div class="empty-inline">暂无改枪码，点右上角「+ 新增」可存最多 6 个。</div>`;
        } else {
          codesListEl.innerHTML = list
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
          codesListEl.querySelectorAll("[data-copy-code]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const found = state.buildCodes.find((x) => x.id === btn.dataset.copyCode);
              if (found) copyText(found.code, `已复制「${found.label || "改枪码"}」！`);
            });
          });
        }
      } else {
        $(`res-p${pIdx}-weapon-name`).textContent = "待随机";
        $(`res-p${pIdx}-weapon-meta`).textContent = "点击上方「一键同时随机」生成";
        $(`res-p${pIdx}-weapon-badge`).textContent = "5类武器自由组合";
        $(`res-p${pIdx}-weapon-cat`).textContent = "未抽取";
        img.classList.add("is-placeholder");
        quickBtn.classList.add("hidden");
        quotaEl.textContent = `0/${MAX_CODES_PER_WEAPON}`;
        codesListEl.innerHTML = `<div class="empty-inline">抽到武器后自动展示已存改枪码。</div>`;
      }
    }
  }

  function renderPoolStats() {
    const mAvail = getAvailableMapPool().length;
    const mTotal = DATA.maps.length;
    $("poolMapMini").textContent = state.settings.noRepeat && state.settings.noRepeatScope.map ? `地图池 ${mAvail}/${mTotal}` : `地图池 ${mTotal}`;

    const count = getActiveSquadCount();
    const pills = [`<span class="pool-pill ${mAvail === 0 && !state.settings.autoResetMap ? "empty" : ""}">地图 <strong>${mAvail}/${mTotal}</strong></span>`];
    for (let i = 0; i < count; i++) {
      const wAvail = getAvailablePlayerPool(i, "weapon").length;
      const wTotal = getEligibleList("weapon").length;
      pills.push(`<span class="pool-pill ${wAvail === 0 && wTotal > 0 ? "empty" : ""}">P${i + 1}枪 <strong>${wAvail}/${wTotal}</strong></span>`);
    }
    $("poolStats").innerHTML = pills.join("");
  }

  function renderExhaustedBanner(msgs) {
    const banner = $("exhaustedBanner");
    if (!msgs || msgs.length === 0) {
      banner.classList.add("hidden");
      return;
    }
    banner.innerHTML = `
      <span>⚠️ <strong>${escapeHtml(msgs.join("、"))}</strong> 的独立去重池已抽空，重置后可继续随机。</span>
      <button class="btn-cmd" id="bannerResetBtn">立即重置全队去重池</button>
    `;
    banner.classList.remove("hidden");
    $("bannerResetBtn").addEventListener("click", () => resetAllPools(true));
  }

  function renderWeaponCategoryBar() {
    const bar = $("weaponCategoryBar");
    bar.innerHTML = Object.entries(DATA.weaponCategories)
      .map(([key, info]) => {
        const active = !!state.settings.categories[key];
        const totalInCat = DATA.weapons.filter((w) => w.cat === key).length;
        return `
        <button type="button" class="cat-toggle-btn ${active ? "active" : ""}" data-cat-btn="${key}">
          <span class="cat-check-box">${active ? "✓" : ""}</span>
          <span class="cat-toggle-name">${info.label}</span>
          <span class="cat-toggle-count">${totalInCat}</span>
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
        renderSquadGrid();
        renderPoolStats();
      });
    });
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
        renderSquadGrid();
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
        renderSquadGrid();
        showToast("备注已更新！");
      });
    });

    container.querySelectorAll("[data-lib-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.buildCodes = state.buildCodes.filter((x) => x.id !== btn.dataset.libDel);
        saveState();
        renderCodesLibrary();
        renderSquadGrid();
        showToast("已删除改枪码");
      });
    });
  }

  function renderHistoryAndPools() {
    $("historyCountBadge").textContent = state.history.length;

    const poolsContainer = $("usedPoolsGrid");
    const mapTags =
      state.map.used.length === 0
        ? `<span class="empty-inline">暂无已随到地图</span>`
        : state.map.used
            .map((id) => {
              const m = byId(DATA.maps, id);
              return m ? `<span class="used-tag">${escapeHtml(m.name)}<button data-restore-map="${id}" title="放回地图池">✕</button></span>` : "";
            })
            .join("");

    const blocks = [
      `
      <div class="used-player-block">
        <div class="used-player-header">
          <strong>全队统一地图去重池 (${state.map.used.length}/${DATA.maps.length})</strong>
          <button class="btn-link" id="resetMapPoolBtn">刷新地图池</button>
        </div>
        <div class="used-tags">${mapTags}</div>
      </div>
      `
    ];

    state.players.forEach((p, idx) => {
      const subCards = [
        { key: "weapon", label: "枪械", list: DATA.weapons },
        { key: "helmet", label: "头盔", list: DATA.helmets },
        { key: "armor", label: "护甲", list: DATA.armors }
      ]
        .map(({ key, label, list }) => {
          const usedIds = p.used[key];
          const tags =
            usedIds.length === 0
              ? `<span class="empty-inline">暂无</span>`
              : usedIds
                  .map((id) => {
                    const obj = byId(list, id);
                    return obj ? `<span class="used-tag">${escapeHtml(obj.name)}<button data-restore-p="${idx}:${key}:${id}" title="放回此人随机池">✕</button></span>` : "";
                  })
                  .join("");
          return `
            <div class="used-pool-card">
              <div class="used-pool-head">
                <span>${label} (${usedIds.length})</span>
                <button class="btn-link" data-reset-pslot="${idx}:${key}">刷新</button>
              </div>
              <div class="used-tags">${tags}</div>
            </div>
          `;
        })
        .join("");

      blocks.push(`
        <div class="used-player-block">
          <div class="used-player-header">
            <strong>P${idx + 1} · ${escapeHtml(p.name)}（独立去重池）</strong>
            <button class="btn-link" data-reset-pall="${idx}">重置此人全部池</button>
          </div>
          <div class="used-player-grid">${subCards}</div>
        </div>
      `);
    });

    poolsContainer.innerHTML = blocks.join("");

    $("resetMapPoolBtn")?.addEventListener("click", () => resetMapPool(true));

    poolsContainer.querySelectorAll("[data-restore-map]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.map.used = state.map.used.filter((x) => x !== btn.dataset.restoreMap);
        saveState();
        renderAll();
        showToast("已放回地图池");
      });
    });

    poolsContainer.querySelectorAll("[data-restore-p]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [pStr, slot, id] = btn.dataset.restoreP.split(":");
        const pIdx = Number(pStr);
        state.players[pIdx].used[slot] = state.players[pIdx].used[slot].filter((x) => x !== id);
        saveState();
        renderAll();
        showToast(`已放回 ${state.players[pIdx].name} 的随机池`);
      });
    });

    poolsContainer.querySelectorAll("[data-reset-pslot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [pStr, slot] = btn.dataset.resetPslot.split(":");
        resetPlayerPool(Number(pStr), slot, true);
      });
    });

    poolsContainer.querySelectorAll("[data-reset-pall]").forEach((btn) => {
      btn.addEventListener("click", () => resetPlayerPool(Number(btn.dataset.resetPall), "all", true));
    });

    const histEl = $("historyList");
    if (state.history.length === 0) {
      histEl.innerHTML = `<div class="empty-state">还没有抽取记录，去「转盘」一键随机吧！</div>`;
      return;
    }

    histEl.innerHTML = state.history
      .map((h) => {
        const map = byId(DATA.maps, h.map);
        const pLines = (h.players || [])
          .map((p) => {
            const hl = byId(DATA.helmets, p.helmet);
            const ar = byId(DATA.armors, p.armor);
            const wp = byId(DATA.weapons, p.weapon);
            return `<span>[${escapeHtml(p.name)}] ${hl ? hl.name : "-"} / ${ar ? ar.name : "-"} / <strong style="color:var(--accent)">${wp ? wp.name : "-"}</strong></span>`;
          })
          .join(" · ");
        return `
        <div class="history-item">
          <div class="history-main">
            <strong>${map ? escapeHtml(map.name) : "-"}</strong>
            <span>|</span>
            ${pLines}
          </div>
          <span class="history-time">${escapeHtml(h.time)}</span>
        </div>
      `;
      })
      .join("");
  }

  function renderAll() {
    renderSquadModeBar();
    renderWeaponCategoryBar();
    renderSharedMap();
    renderSquadGrid();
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

  function openQuickAddModal(weapon) {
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
    renderSquadGrid();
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
      if (sync.switchRoom(next)) showToast(`已切换至房间 ${sync.roomId}`);
    });

    // Squad Mode selector (Auto / 1 / 2 / 3)
    document.querySelectorAll("[data-squad-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.settings.squadMode = btn.dataset.squadMode;
        saveState();
        sync.send({ type: "SQUAD_MODE", squadMode: state.settings.squadMode });
        renderAll();
      });
    });

    // Map Lock & Reroll
    document.querySelector("[data-lock-map]").addEventListener("click", () => {
      state.map.locked = !state.map.locked;
      saveState();
      renderSharedMap();
    });

    $("rerollMapBtn").addEventListener("click", () => {
      if (state.map.locked) {
        showToast("地图已锁定，请先解锁再重随");
        return;
      }
      rollSquad({ onlyMap: true });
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
      renderSquadGrid();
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

    $("rollAllBtn").addEventListener("click", () => rollSquad());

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

    $("noRepeatToggle").addEventListener("change", (e) => {
      state.settings.noRepeat = e.target.checked;
      saveState();
      renderSquadGrid();
      renderPoolStats();
      showToast(e.target.checked ? "已开启每人独立去重机制" : "已关闭去重机制");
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
        renderSquadGrid();
        renderPoolStats();
      });
    });

    $("toggleFilterBtn").addEventListener("click", () => {
      const drawer = $("filterDrawer");
      const hidden = drawer.classList.toggle("hidden");
      $("toggleFilterBtn").setAttribute("aria-expanded", String(!hidden));
    });

    $("resetAllPoolBtn").addEventListener("click", () => resetAllPools(true));
    $("resetPoolFromHistoryBtn").addEventListener("click", () => resetAllPools(true));
    $("clearHistoryBtn").addEventListener("click", () => {
      state.history = [];
      saveState();
      renderHistoryAndPools();
      showToast("已清空历史记录");
    });

    $("copyLoadoutBtn").addEventListener("click", () => {
      const map = byId(DATA.maps, state.map.current);
      const count = getActiveSquadCount();
      const lines = [
        `【三角洲行动 · ${count}人小队出装】`,
        `统一地图：${map ? `${map.name}（普通）` : "-"}`
      ];
      for (let i = 0; i < count; i++) {
        const p = state.players[i];
        const hl = byId(DATA.helmets, p.current.helmet);
        const ar = byId(DATA.armors, p.current.armor);
        const wp = byId(DATA.weapons, p.current.weapon);
        const codes = wp ? state.buildCodes.filter((c) => c.weaponId === wp.id) : [];
        lines.push(`— ${p.name}：${hl ? `[${hl.tier}头]${hl.name}` : "-"} + ${ar ? `[${ar.tier}甲]${ar.name}` : "-"} + ${wp ? wp.name : "-"}`);
        if (codes.length > 0) lines.push(`   改枪码(${codes[0].label})：${codes[0].code}`);
      }
      copyText(lines.join("\n"), "全队出装文本已复制，可直接发群里！");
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
      const payload = JSON.stringify({ version: 4, buildCodes: state.buildCodes }, null, 2);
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
          renderSquadGrid();
          showToast(`成功导入 ${added} 条新改枪码`);
        } catch {
          showToast("备份文件格式不正确");
        }
        e.target.value = "";
      };
      reader.readAsText(file);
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
