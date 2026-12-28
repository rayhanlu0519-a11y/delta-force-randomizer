// 《三角洲行动》烽火地带数据配置
// 规则：普通模式（大坝/长弓/AZ3）· 仅唯一三套（MC201听力三头 + 射手战术背心）+ 除自闭头(D6)外的全部四套 · 无1/2级 · 无胸挂 · 4类枪械自由组合
window.DF_DATA = {
  maps: [
    {
      id: "dam",
      name: "零号大坝",
      mode: "普通",
      tag: "快节奏 · 行政楼 / 水泥厂",
      desc: "紧凑型经典地图，行政楼与变电站高强度遭遇战",
      img: "assets/map-dam.jpg"
    },
    {
      id: "longbow",
      name: "长弓溪谷",
      mode: "普通",
      tag: "大地图 · 酒店 / 雷达站",
      desc: "开阔山地与河谷地形，适合中远距离架枪与迂回",
      img: "assets/map-longbow.jpg"
    },
    {
      id: "az3",
      name: "AZ3 核电站",
      mode: "普通",
      tag: "立体辐射 · 反应堆 / 科学院",
      desc: "哈夫克秘密能源基地，地上地下多层结构与辐射区",
      img: "assets/map-az3.jpg"
    }
  ],

  tierLabels: {
    3: { name: "3级 · 唯一三套", short: "3级蓝装", colorClass: "tier-3" },
    4: { name: "4级 · 紫装四套", short: "4级紫装", colorClass: "tier-4" }
  },

  // 仅保留：唯一听力三头 (MC201) + 除自闭头(D6)外的全部四级头
  helmets: [
    {
      id: "h_mc201",
      name: "MC201 防弹头盔",
      tier: 3,
      badge: "听力三头 · +20%拾音",
      note: "唯一入选三级头 · 自带优秀拾音与降噪",
      img: "assets/helmet-t3.jpg"
    },
    {
      id: "h_dich_train",
      name: "DICH 训练头盔",
      tier: 4,
      badge: "四级听力王 · +50%拾音",
      note: "顶级耳机信息获取 · 四套信息战首选",
      img: "assets/helmet-t4.jpg"
    },
    {
      id: "h_gt1",
      name: "GT1 战术头盔",
      tier: 4,
      badge: "四级耐久头 · 高耐修",
      note: "均衡抗揍 · 耳机拾音良好且耐修",
      img: "assets/helmet-t4.jpg"
    },
    {
      id: "h_mhs",
      name: "MHS 战术头盔",
      tier: 4,
      badge: "四级轻量头 · 高机动",
      note: "轻量化四级头 · 兼顾听力与灵活度",
      img: "assets/helmet-t4.jpg"
    }
  ],

  // 仅保留：最贵三级甲 (射手战术背心) + 全部四级甲
  armors: [
    {
      id: "a_marksman",
      name: "射手战术背心",
      tier: 3,
      badge: "最贵三级甲 · 85耐久",
      note: "唯一入选三级甲 · 护胸+护腹全覆盖",
      img: "assets/armor-t3.jpg"
    },
    {
      id: "a_mk2",
      name: "MK-2 战术背心",
      tier: 4,
      badge: "四级抗伤王 · 110耐久",
      note: "护胸+护腹全防护 · 极度耐修",
      img: "assets/armor-t4.jpg"
    },
    {
      id: "a_dtavs",
      name: "DT-AVS 防弹衣",
      tier: 4,
      badge: "四级均衡甲 · 100耐久",
      note: "护胸+护腹 · 机动与防护兼顾",
      img: "assets/armor-t4.jpg"
    },
    {
      id: "a_hmp",
      name: "HMP 特勤防弹衣",
      tier: 4,
      badge: "四级特勤甲 · 轻量化",
      note: "低移速惩罚 · 适合拉枪游走",
      img: "assets/armor-t4.jpg"
    },
    {
      id: "a_samurai",
      name: "武士防弹背心",
      tier: 4,
      badge: "四级机动甲 · 高移速",
      note: "轻装上阵 · 高机动灵活拉扯",
      img: "assets/armor-t4.jpg"
    }
  ],

  weaponCategories: {
    ar: { label: "步枪", fullLabel: "突击 / 战斗步枪", img: "assets/weapon-ar.jpg" },
    dmr: { label: "连发狙", fullLabel: "精确射手步枪", img: "assets/weapon-dmr.jpg" },
    sr: { label: "单发狙", fullLabel: "栓动狙击步枪", img: "assets/weapon-sr.jpg" },
    lmg: { label: "机枪", fullLabel: "轻机枪 / 通用机枪", img: "assets/weapon-lmg.jpg" }
  },

  // 严格仅包含：步枪、连发狙、单发狙、机枪（不含霰弹枪与手枪）
  weapons: [
    // 步枪
    { id: "w_m4a1", name: "M4A1 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_k416", name: "K416 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_m7", name: "M7 战斗步枪", cat: "ar", caliber: "6.8×51mm" },
    { id: "w_akm", name: "AKM 突击步枪", cat: "ar", caliber: "7.62×39mm" },
    { id: "w_ak12", name: "AK-12 突击步枪", cat: "ar", caliber: "5.45×39mm" },
    { id: "w_asval", name: "AS Val 突击步枪（巨浪）", cat: "ar", caliber: "9×39mm" },
    { id: "w_scarh", name: "SCAR-H 战斗步枪", cat: "ar", caliber: "7.62×51mm" },
    { id: "w_g3", name: "G3 战斗步枪", cat: "ar", caliber: "7.62×51mm" },
    { id: "w_qbz95", name: "QBZ95-1 突击步枪", cat: "ar", caliber: "5.8×42mm" },
    { id: "w_ci19", name: "CI-19 突击步枪（腾龙）", cat: "ar", caliber: "5.8×42mm" },
    { id: "w_an94", name: "AN-94 突击步枪", cat: "ar", caliber: "5.45×39mm" },
    { id: "w_mk47", name: "MK47 突击步枪", cat: "ar", caliber: "7.62×39mm" },
    { id: "w_mdr", name: "MDR 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_mcxlt", name: "MCX LT 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_sg552", name: "SG552 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_m16a4", name: "M16A4 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_car15", name: "CAR-15 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_aug", name: "AUG 突击步枪", cat: "ar", caliber: "5.56×45mm" },
    { id: "w_ptr32", name: "PTR-32 突击步枪", cat: "ar", caliber: "7.62×39mm" },
    { id: "w_kc17", name: "KC17 突击步枪", cat: "ar", caliber: "5.45×39mm" },
    { id: "w_k437", name: "K437 突击步枪", cat: "ar", caliber: ".300 BLK" },
    { id: "w_ash12", name: "ASh-12 战斗步枪", cat: "ar", caliber: "12.7×55mm" },

    // 连发狙
    { id: "w_sr25", name: "SR-25 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_m14", name: "M14 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_svd", name: "SVD 狙击步枪", cat: "dmr", caliber: "7.62×54mmR" },
    { id: "w_svch", name: "SVCH 射手步枪", cat: "dmr", caliber: "7.62×54mmR" },
    { id: "w_vss", name: "VSS 射手步枪", cat: "dmr", caliber: "9×39mm" },
    { id: "w_mini14", name: "Mini-14 射手步枪", cat: "dmr", caliber: "5.56×45mm" },
    { id: "w_sks", name: "SKS 射手步枪", cat: "dmr", caliber: "7.62×39mm" },
    { id: "w_psg1", name: "PSG-1 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_marlin", name: "Marlin 杠杆步枪", cat: "dmr", caliber: ".45-70" },

    // 单发狙
    { id: "w_m700", name: "M700 狙击步枪", cat: "sr", caliber: "7.62×51mm" },
    { id: "w_r93", name: "R93 狙击步枪", cat: "sr", caliber: "7.62×51mm" },
    { id: "w_sv98", name: "SV-98 狙击步枪", cat: "sr", caliber: "7.62×54mmR" },
    { id: "w_awm", name: "AWM 狙击步枪", cat: "sr", caliber: ".338 Lapua" },

    // 机枪
    { id: "w_pkm", name: "PKM 通用机枪", cat: "lmg", caliber: "7.62×54mmR" },
    { id: "w_m249", name: "M249 轻机枪", cat: "lmg", caliber: "5.56×45mm" },
    { id: "w_m250", name: "M250 通用机枪", cat: "lmg", caliber: "6.8×51mm" },
    { id: "w_qjb201", name: "QJB201 轻机枪", cat: "lmg", caliber: "5.8×42mm" }
  ],

  geminiQuotes: [
    "普通局稳健撤离，大红直接装进保险箱！",
    "已剔除自闭头和一二级甲，放心起装！",
    "哈基米护体，这把大坝行政楼必出大金！",
    "别忘了把你的满改代码存进改枪码库哦~"
  ],

  hakimiBlessings: [
    "哈基米保佑：本局大红+1，顺利丢包撤离！",
    "哈基米提醒：听力头戴好，小心行政楼老六！",
    "哈基米发功：曼德尔砖已锁定，枪枪爆头！",
    "哈基米加持：这把绝对不白给，满载而归！"
  ]
};
