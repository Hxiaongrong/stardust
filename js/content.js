/**
 * 《星尘逃亡 · 打字追迹》
 * 世界观、角色、载具与英文文章库。
 * 无 DOM 依赖，可被浏览器与 Node 直接导入。
 */

export const ROLES = {
    chaser: {
        id: 'chaser',
        side: 'YOU',
        name: '追迹者',
        code: 'TRACER',
        faction: '都市防卫局 · 环城特勤',
        color: '#65f7ff',
        accent: '#2f9dff',
        claim: '在星尘离线之前，把光带回中央塔。',
        mission: '在全文同步完成前追上「流光」。',
        win: '追迹成功',
        lose: '目标脱逃',
        rivalName: '流光',
        rivalId: 'LIUGUANG',
        rivalRole: 'runner',
        brief: '你是防卫局最年轻的环城追迹者。中央塔失去星尘核心，整座新伊甸正在断电。沿高架环线追上携带核心的黑客「流光」，在文字链路走完之前完成接舷回收。',
        tips: [
            '保持连续输入，速度越高载具档位越高。',
            '错误会立刻打断同步并将你降回步行。',
            '追近至 5 米以内即完成接舷。'
        ]
    },
    runner: {
        id: 'runner',
        side: 'YOU',
        name: '流光',
        code: 'LIUGUANG',
        faction: '无籍黑客 · 星尘携带者',
        color: '#ff5ad9',
        accent: '#a56bff',
        claim: '把被删掉的记忆，送出这座城。',
        mission: '完整输入全文，并摆脱追迹者。',
        win: '核心送达',
        lose: '环城截获',
        rivalName: '追迹者',
        rivalId: 'TRACER',
        rivalRole: 'chaser',
        brief: '你从中央塔带走了星尘核心，也带走了这座城最后一未经删改的记忆。追迹者已锁定你的尾流。沿环城高架冲向地下传输点，只要同步完成，真相就会穿过整座城市。',
        tips: [
            '任何一次停顿都会让追迹者缩短间距。',
            '错误锁死时必须按退格清除，才能重新加速。',
            '完成全文即抵达地下传输点。'
        ]
    }
};

/** 四档自动加速状态。不同身份使用不同命名，速度倍率完全一致。 */
export const GEARS = {
    chaser: [
        {label: '徒步追迹', code: 'TRACE', multiplier: 1.00},
        {label: '光影滑板', code: 'GLIDE', multiplier: 1.55},
        {label: '磁浮摩托', code: 'MOTO', multiplier: 2.15},
        {label: '天穹拦截车', code: 'INTERCEPTOR', multiplier: 2.85}
    ],
    runner: [
        {label: '疾行', code: 'RUN', multiplier: 1.00},
        {label: '矢量滑板', code: 'GLIDE', multiplier: 1.55},
        {label: '幻影机车', code: 'PHANTOM', multiplier: 2.15},
        {label: '流光飞梭', code: 'WARP', multiplier: 2.85}
    ]
};

/**
 * 载具等级同时是难度旋钮：
 * - 玩家等级越高，每字符推进距离越长；
 * - AI 等级越高，巡航速度越快，初始间距也略大。
 */
export const VEHICLE_TIERS = [
    {
        level: 1,
        name: '标准级',
        code: 'STANDARD',
        step: 0.92,
        aiSpeed: 4.8,
        startGap: 160,
        note: '稳定 · 容错高',
        detail: '民用调校，推进温和，适合熟悉节奏。'
    },
    {
        level: 2,
        name: '竞速级',
        code: 'RACER',
        step: 1.00,
        aiSpeed: 6.8,
        startGap: 190,
        note: '均衡 · 标准追迹',
        detail: '环城制式调校，速度与容错均衡。'
    },
    {
        level: 3,
        name: '原型级',
        code: 'PROTOTYPE',
        step: 1.12,
        aiSpeed: 8.8,
        startGap: 220,
        note: '极限 · 高速博弈',
        detail: '未备案原型机，推进强劲，但对手同样危险。'
    }
];

/**
 * 文章全部为 ASCII 英文，避免输入法/全角标点干扰判定。
 * 长度跨度覆盖短局追截与长局逃亡。
 */
export const ARTICLES = [
    {
        id: 'ghost-signal',
        index: '01',
        title: '幽灵信号',
        en: 'GHOST SIGNAL',
        tag: '短篇 · 追截窗口',
        tone: 'cyan',
        blurb: '环城高架第一次失去心跳的那一夜。',
        text: 'The city never sleeps, but tonight its heartbeat is missing. At 23:47 the Star Core vanished from Central Tower, and every billboard in New Eden flickered at once. A ghost signal is moving along the elevated ring road, carrying enough light to wake a dead district. Follow the trail. Keep your sync steady. The core burns brighter with every second, and somewhere ahead a receiver is already listening.'
    },
    {
        id: 'blackout-ledger',
        index: '02',
        title: '停电账簿',
        en: 'THE BLACKOUT LEDGER',
        tag: '中篇 · 节奏考验',
        tone: 'violet',
        blurb: '九区失去电力，十二区失去记忆。',
        text: 'Blackout ledger: Sector Nine lost power for eleven minutes. Sector Twelve lost its memory for eleven years. The thief called Liuguang slipped through both, leaving a ribbon of blue static on the ring road. Traffic drones turned in circles. The defense grid saw nothing but rain. Somewhere under the city, a receiver is already counting down to the uplink. If the core reaches it, the truth about New Eden will be free, and the city will never be the same again.'
    },
    {
        id: 'containment',
        index: '03',
        title: '收容失效报告',
        en: 'CONTAINMENT REPORT',
        tag: '中长篇 · 持续高速',
        tone: 'amber',
        blurb: '不要直视那束光，也不要重复你听见的词。',
        text: 'Incident report: containment seal failed at 23:41. Stardust Core exposure is rising. Do not look directly at the light. Do not repeat the words you hear inside it. The core is not a battery; it is a memory engine, and it has been dreaming of the city since the first tower was raised. The thief is carrying more than stolen power. Every kilometer widens the fracture. Recover the core before the ring becomes a closed circuit with no way home.'
    },
    {
        id: 'last-message',
        index: '04',
        title: '流光最后的留言',
        en: 'LAST MESSAGE FROM LIUGUANG',
        tag: '长篇 · 亡命全程',
        tone: 'magenta',
        blurb: '“如果你们追上来，请先问一句：是谁下的命令？”',
        text: 'Liuguang final transmission: I stole the core because the tower was using it to erase us. Every night it deleted one memory from every citizen, and every morning we called the silence progress. Look at the ring road. Look at the lights. They remember what we forgot. I am heading for the underground uplink with the last unedited copy of this city. If you are chasing me, ask yourself who gave the order. If you catch me, hold on to the core and do not let go. The truth is heavier than it looks, but it travels faster than fear.'
    }
];

// 运行时补全长度，菜单与 HUD 共用。
ARTICLES.forEach(function (article) {
    article.length = article.text.length;
    article.minutes = Math.max(1, Math.round(article.length / 280));
});
