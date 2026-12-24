// 《三角洲行动》烽火地带数据配置（普通模式 · 最高四套 · 排除霰弹枪与手枪）
window.DF_DATA = {
  maps: [
    {
      id: "dam",
      name: "零号大坝",
      mode: "普通",
      tag: "快节奏 · 行政楼/水泥厂",
      desc: "紧凑型经典地图，行政楼与变电站高强度遭遇战"
    },
    {
      id: "longbow",
      name: "长弓溪谷",
      mode: "普通",
      tag: "大地图 · 酒店/雷达站",
      desc: "开阔山地与河谷地形，适合中远距离架枪与迂回"
    },
    {
      id: "az3",
      name: "AZ3 核电站",
      mode: "普通",
      tag: "立体辐射 · 反应堆/科学院",
      desc: "哈夫克秘密能源基地，地上地下多层结构与辐射区"
    }
  ],

  tierLabels: {
    1: { name: "1级 · 白装", short: "1级头/甲", colorClass: "tier-1" },
    2: { name: "2级 · 绿装", short: "2级头/甲", colorClass: "tier-2" },
    3: { name: "3级 · 蓝装", short: "3级头/甲", colorClass: "tier-3" },
    4: { name: "4级 · 紫装", short: "4级头/甲", colorClass: "tier-4" }
  },

  helmets: [
    // 1级（白）
    { id: "h_baseball", name: "户外棒球帽", tier: 1, note: "轻便无遮挡 · 基础过渡" },
    { id: "h_steel", name: "老式钢盔", tier: 1, note: "基础防弹 · 低成本跑图" },
    { id: "h_safety", name: "安全头盔", tier: 1, note: "基础防护 · 极低战备" },
    { id: "h_security", name: "安保头盔", tier: 1, note: "轻量化 1 级头盔" },

    // 2级（绿）
    { id: "h_h01", name: "H01 战术头盔", tier: 2, note: "基础战术壳 · 轻度防护" },
    { id: "h_moto", name: "复古摩托头盔", tier: 2, note: "全包裹基础防护" },
    { id: "h_riot", name: "防暴头盔", tier: 2, note: "带面罩 · 略减听觉" },
    { id: "h_mc", name: "MC 防弹头盔", tier: 2, note: "均衡 2 级过渡头" },

    // 3级（蓝）
    { id: "h_mc201", name: "MC201 防弹头盔", tier: 3, note: "高性价比 · 带耳机拾音" },
    { id: "h_h07", name: "H07 战术头盔", tier: 3, note: "常规 3 级蓝头" },
    { id: "h_das", name: "DAS 防弹头盔", tier: 3, note: "扎实耐修 · 蓝装主力" },
    { id: "h_riot3", name: "防暴防弹头盔", tier: 3, note: "防护面积大 · 偏重" },

    // 4级（紫）
    { id: "h_dich_train", name: "DICH 训练头盔", tier: 4, note: "顶级听力加成 · 四套首选" },
    { id: "h_gt1", name: "GT1 战术头盔", tier: 4, note: "高耐久耐修 · 均衡拾音" },
    { id: "h_d6", name: "D6 战术头盔", tier: 4, note: "标准 4 级战术头" },
    { id: "h_mhs", name: "MHS 战术头盔", tier: 4, note: "轻量化高机动四级头" },
    { id: "h_mask1", name: "MASK-1 铁壁头盔", tier: 4, note: "重型面罩 · 强正面防护" }
  ],

  armors: [
    // 1级（白）
    { id: "a_moto", name: "摩托马甲", tier: 1, note: "仅护胸 · 零负重" },
    { id: "a_security", name: "安保防弹衣", tier: 1, note: "基础 1 级胸甲" },
    { id: "a_nylon", name: "尼龙防弹衣", tier: 1, note: "轻型过渡白甲" },
    { id: "a_light1", name: "轻型防弹衣", tier: 1, note: "低成本凑战备" },

    // 2级（绿）
    { id: "a_simple2", name: "简易防弹衣", tier: 2, note: "基础 2 级胸甲" },
    { id: "a_ht", name: "HT 战术背心", tier: 2, note: "轻量化绿色背心" },
    { id: "a_universal", name: "通用战术背心", tier: 2, note: "常规 2 级过渡" },
    { id: "a_std2", name: "轻型制式防弹衣", tier: 2, note: "低移速惩罚" },

    // 3级（蓝）
    { id: "a_tgh", name: "TG-H 防弹衣", tier: 3, note: "护胸+护腹 · 3级性价比之王" },
    { id: "a_marksman", name: "射手战术背心", tier: 3, note: "护胸+护腹 · 耐修蓝甲" },
    { id: "a_hvk", name: "Hvk 快拆防弹衣", tier: 3, note: "高机动 · 仅护胸" },
    { id: "a_std3", name: "制式防弹背心", tier: 3, note: "标准 3 级防弹背心" },

    // 4级（紫）
    { id: "a_mk2", name: "MK-2 战术背心", tier: 4, note: "护胸+护腹 · 110高耐久耐修王" },
    { id: "a_dtavs", name: "DT-AVS 防弹衣", tier: 4, note: "护胸+护腹 · 机动均衡" },
    { id: "a_hmp", name: "HMP 特勤防弹衣", tier: 4, note: "零减速轻甲 · 灵活拉枪" },
    { id: "a_assault", name: "突击手防弹背心", tier: 4, note: "常规 4 级正面防弹衣" },
    { id: "a_samurai", name: "武士防弹背心", tier: 4, note: "高防护面积 · 四套重甲" }
  ],

  weaponCategories: {
    ar: { label: "步枪", fullLabel: "突击 / 战斗步枪" },
    dmr: { label: "连发狙", fullLabel: "精确射手步枪" },
    sr: { label: "单发狙", fullLabel: "栓动狙击步枪" },
    lmg: { label: "机枪", fullLabel: "轻机枪 / 通用机枪" }
  },

  // 严格仅包含：步枪、连发狙、单发狙、机枪（不含霰弹枪与手枪）
  weapons: [
    // 步枪（突击步枪 & 战斗步枪）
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

    // 连发狙（精确射手步枪）
    { id: "w_sr25", name: "SR-25 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_m14", name: "M14 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_svd", name: "SVD 狙击步枪", cat: "dmr", caliber: "7.62×54mmR" },
    { id: "w_svch", name: "SVCH 射手步枪", cat: "dmr", caliber: "7.62×54mmR" },
    { id: "w_vss", name: "VSS 射手步枪", cat: "dmr", caliber: "9×39mm" },
    { id: "w_mini14", name: "Mini-14 射手步枪", cat: "dmr", caliber: "5.56×45mm" },
    { id: "w_sks", name: "SKS 射手步枪", cat: "dmr", caliber: "7.62×39mm" },
    { id: "w_psg1", name: "PSG-1 射手步枪", cat: "dmr", caliber: "7.62×51mm" },
    { id: "w_marlin", name: "Marlin 杠杆步枪", cat: "dmr", caliber: ".45-70" },

    // 单发狙（栓动狙击步枪）
    { id: "w_m700", name: "M700 狙击步枪", cat: "sr", caliber: "7.62×51mm" },
    { id: "w_r93", name: "R93 狙击步枪", cat: "sr", caliber: "7.62×51mm" },
    { id: "w_sv98", name: "SV-98 狙击步枪", cat: "sr", caliber: "7.62×54mmR" },
    { id: "w_awm", name: "AWM 狙击步枪", cat: "sr", caliber: ".338 Lapua" },

    // 机枪（轻机枪 / 通用机枪）
    { id: "w_pkm", name: "PKM 通用机枪", cat: "lmg", caliber: "7.62×54mmR" },
    { id: "w_m249", name: "M249 轻机枪", cat: "lmg", caliber: "5.56×45mm" },
    { id: "w_m250", name: "M250 通用机枪", cat: "lmg", caliber: "6.8×51mm" },
    { id: "w_qjb201", name: "QJB201 轻机枪", cat: "lmg", caliber: "5.8×42mm" }
  ]
};
