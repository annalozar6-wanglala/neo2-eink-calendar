/**
 * Curated offline quotes for Gallery & optional compact ticker.
 * Tone: Modern East-Asian Editorial × Swiss Design restraint.
 */
export const OFFLINE_QUOTES = [
  { text: '人间有味是清欢。', author: '苏轼', source: '浣溪沙' },
  { text: '少即是多，但要更好。', author: 'Dieter Rams', source: '好设计的十项原则' },
  { text: '凡事不以物喜，不以己悲，静水流深。', author: '范仲淹', source: '岳阳楼记化用' },
  { text: '把今天这一页过好，明日自会展开。', author: '丰子恺', source: '缘缘堂随笔' },
  { text: '设计不是装饰，而是让秩序自然浮现。', author: '原研哉', source: '设计中的设计' },
  { text: '慢一点，灵魂才能跟上脚步。', author: '木心', source: '云雀叫了一整天' },
  { text: '一箪食，一瓢饮，在陋巷，不改其乐。', author: '论语', source: '雍也' },
  { text: '日常之中，藏着最恒久的风景。', author: '汪曾祺', source: '人间草木' },
  { text: '留白不是空无，而是让视线得以呼吸。', author: '田中一光', source: '设计的觉醒' },
  { text: '行到水穷处，坐看云起时。', author: '王维', source: '终南别业' },
  { text: '一日清闲一日仙。', author: '陈继儒', source: '小窗幽记' },
  { text: '真正重要的事，往往不需要大声提醒。', author: '深泽直人', source: '无意识设计' },
  { text: '读书不觉已春深，一寸光阴一寸金。', author: '王贞白', source: '白鹿洞二首' },
  { text: '保持好奇，保持克制，保持手艺人的耐心。', author: '工作室手记', source: '桌面札记' },
  { text: '山川异域，风月同天；一室静坐，万物自明。', author: '古诗选', source: '岁时记' },
  { text: '纸面无光，心境自明。', author: '墨水屏札记', source: '案头铭' },
  { text: '知止而后有定，定而后能静。', author: '礼记', source: '大学' },
  { text: '与其追逐十件事，不如沉心完成眼前一件。', author: '专注笔记', source: '番茄法则' },
  { text: '江城五月落梅花，清风徐来水波不兴。', author: '李白 / 苏轼', source: '汉上闲吟' },
  { text: '好的器物，用久了会成为房间里的呼吸。', author: '柳宗悦', source: '工艺之道' },
  { text: '松风煮茗，竹雨谈诗。', author: '陈眉公', source: '岩栖幽事' },
  { text: '时间不是被消费的，而是被安放的。', author: '岁时札记', source: '日历序' },
  { text: '简单是最终的复杂。', author: 'Leonardo da Vinci', source: '笔记' },
  { text: '且将新火试新茶，诗酒趁年华。', author: '苏轼', source: '望江南' }
];

function hashDateStr(dateStr) {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i += 1) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDailyQuote(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    return OFFLINE_QUOTES[0];
  }
  const idx = hashDateStr(dateStr) % OFFLINE_QUOTES.length;
  return OFFLINE_QUOTES[idx];
}
