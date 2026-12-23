function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  const keys = Object.keys(attrs);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = attrs[k];
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  for (let i = 0; i < children.length; i += 1) {
    const c = children[i];
    if (c !== null && c !== undefined) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
  }
  return node;
}

function isSafeHttpUrl(url) {
  if (typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

function formatUpdatedClock(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `更新于 ${hh}:${mm}`;
}

export function renderNewsView(container, ctx) {
  container.textContent = '';
  const {
    todayDateStr,
    news = { items: [] },
    sourceFilter = 'all',
    onSourceFilterChange,
    onRefreshNews
  } = ctx;

  const allItems = Array.isArray(news.items) ? news.items : [];
  const sourceOrder = ['量子位', 'IT之家', '少数派', 'HN'];
  const presentSources = sourceOrder.filter((src) => allItems.some((it) => it.source === src));
  allItems.forEach((it) => {
    if (it.source && !presentSources.includes(it.source)) {
      presentSources.push(it.source);
    }
  });

  const activeFilter = sourceFilter !== 'all' && !presentSources.includes(sourceFilter) ? 'all' : sourceFilter;
  const filteredItems = activeFilter === 'all'
    ? allItems
    : allItems.filter((it) => it.source === activeFilter);

  const root = h('div', { className: 'news-view' });

  // Editorial Newspaper Masthead with Issue Number (Day of Year)
  const [y, m, d] = String(todayDateStr || '').split('-').map(Number);
  const dateCaption = y && m && d ? `${y}年${m}月${d}日` : todayDateStr;
  let issueNo = '';
  if (y && m && d) {
    const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
    issueNo = `NO.${String(doy).padStart(3, '0')}`;
  }
  const updatedText = formatUpdatedClock(news.fetchedAtMs);
  const metaParts = [issueNo, dateCaption, `共 ${allItems.length} 条`].filter(Boolean);
  if (updatedText) metaParts.push(updatedText);
  if (news.stale) metaParts.push('缓存');

  const masthead = h('div', { className: 'news-masthead' }, [
    h('div', { className: 'news-masthead-left' }, [
      h('div', { className: 'news-masthead-title-row' }, [
        h('span', { className: 'news-badge-ai', textContent: 'AI 科技' }),
        h('span', { className: 'news-masthead-title', textContent: '每日简报' })
      ]),
      h('div', { className: 'news-masthead-meta tabular-nums', textContent: metaParts.join(' · ') })
    ]),
    h('button', {
      type: 'button',
      className: 'section-refresh-btn',
      textContent: '刷新简报',
      onClick: () => {
        if (typeof onRefreshNews === 'function') onRefreshNews();
      }
    })
  ]);
  root.appendChild(masthead);

  // Source filter bar (when live items exist)
  if (presentSources.length > 1) {
    const filterBar = h('div', { className: 'news-filter-bar' });
    const makeBtn = (key, label) => h('button', {
      type: 'button',
      className: `news-filter-btn${activeFilter === key ? ' active' : ''}`,
      textContent: label,
      onClick: () => {
        if (typeof onSourceFilterChange === 'function') onSourceFilterChange(key);
      }
    });
    filterBar.appendChild(makeBtn('all', `全部 (${allItems.length})`));
    presentSources.forEach((src) => {
      const cnt = allItems.filter((it) => it.source === src).length;
      filterBar.appendChild(makeBtn(src, `${src} ${cnt}`));
    });
    root.appendChild(filterBar);
  }

  // Scrollable Paper Edition Article List
  const scroll = h('div', { className: 'news-scroll' });

  if (filteredItems.length === 0) {
    scroll.appendChild(
      h('div', { className: 'news-empty-card' }, [
        h('div', { className: 'news-empty-title', textContent: '暂未获取到今日 AI 科技简报' }),
        h('div', {
          className: 'news-empty-desc',
          textContent: '联网打开预览服务或接通家庭局域网后端后，将自动聚合量子位、IT之家 AI、少数派与 Hacker News 精选头条；离线时保留最近一次缓存。'
        })
      ])
    );
  } else {
    const list = h('ol', { className: 'news-edition-list' });
    filteredItems.forEach((it, idx) => {
      const numStr = String(idx + 1).padStart(2, '0');
      const safeLink = isSafeHttpUrl(it.link) ? it.link.trim() : '';

      const titleNode = safeLink
        ? h('a', {
            className: 'news-article-title',
            href: safeLink,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: it.title
          })
        : h('div', { className: 'news-article-title', textContent: it.title });

      const metaRow = h('div', { className: 'news-article-meta' }, [
        h('span', { className: 'news-article-num tabular-nums', textContent: numStr }),
        h('span', { className: 'news-src-tag', textContent: it.source || 'AI' }),
        it.tag ? h('span', { className: 'news-topic-tag', textContent: it.tag }) : null,
        h('span', { className: 'news-article-spacer' }),
        it.timeLabel ? h('span', { className: 'news-time-label tabular-nums', textContent: it.timeLabel }) : null,
        safeLink
          ? h('a', {
              className: 'news-ext-link',
              href: safeLink,
              target: '_blank',
              rel: 'noopener noreferrer',
              textContent: '原文 ↗'
            })
          : null
      ]);

      const cardChildren = [metaRow, titleNode];
      if (it.summary && it.summary !== it.title) {
        cardChildren.push(h('p', { className: 'news-article-summary', textContent: it.summary }));
      }

      const cardClass = idx === 0 && activeFilter === 'all' ? 'news-article-card is-lead' : 'news-article-card';
      list.appendChild(h('li', { className: cardClass }, cardChildren));
    });
    scroll.appendChild(list);
  }

  root.appendChild(scroll);
  container.appendChild(root);
}
