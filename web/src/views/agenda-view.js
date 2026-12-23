import { formatDateStr, getDayLunarInfo } from '../core/lunar.js';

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

function addDaysDateStr(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

const QUICK_TODO_PRESETS = ['喝水休息', '阅读 30 分钟', '整理桌面', '站立拉伸'];

export function renderAgendaView(container, ctx) {
  container.textContent = '';
  const {
    todayDateStr,
    events = [],
    news = { items: [] },
    todoStore,
    holidayEngine,
    filterMode = 'all',
    onFilterChange,
    onRefreshNews,
    onMutate
  } = ctx;

  const scroll = h('div', { className: 'view-scroll' });

  // 0. Daily AI & Tech News Section
  scroll.appendChild(
    h('div', { className: 'section-heading' }, [
      h('span', { className: 'section-heading-title', textContent: '每日 AI · 科技头条' }),
      h('button', {
        type: 'button',
        className: 'section-refresh-btn',
        textContent: '刷新资讯',
        onClick: () => {
          if (typeof onRefreshNews === 'function') onRefreshNews();
        }
      })
    ])
  );

  const newsItems = Array.isArray(news.items) ? news.items.slice(0, 8) : [];
  if (newsItems.length === 0) {
    scroll.appendChild(
      h('div', {
        className: 'agenda-day-card',
        textContent: '暂未拉取到在线 AI 科技资讯（联网或通过 preview:lan / 后端服务即可自动更新）'
      })
    );
  } else {
    const newsList = h('ul', { className: 'news-full-list' });
    newsItems.forEach((it) => {
      const titleNode = it.link
        ? h('a', {
            className: 'news-full-title',
            href: it.link,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: it.title
          })
        : h('span', { className: 'news-full-title', textContent: it.title });

      newsList.appendChild(
        h('li', { className: 'news-full-row' }, [
          h('span', { className: 'news-src-tag', textContent: it.source || 'AI' }),
          titleNode,
          h('span', { className: 'news-time-label tabular-nums', textContent: it.timeLabel || '' })
        ])
      );
    });
    scroll.appendChild(newsList);
  }

  // 1. 3-day horizon [today, today + 3d) per Spec 5.3
  scroll.appendChild(
    h('div', { className: 'section-heading' }, [
      h('span', { className: 'section-heading-title', textContent: '近三日日程' }),
      h('span', { className: 'section-heading-meta', textContent: '含今日共 3 天' })
    ])
  );

  const dayLabels = ['今天', '明天', '后天'];
  for (let offset = 0; offset < 3; offset += 1) {
    const dStr = addDaysDateStr(todayDateStr, offset);
    const [y, m, d] = dStr.split('-').map(Number);
    const lunar = getDayLunarInfo(y, m, d);
    const hol = holidayEngine.getDateInfo(dStr);

    const dayEvents = events.filter((ev) => {
      const startDate = String(ev.start || '').slice(0, 10);
      const endDate = String(ev.end || '').slice(0, 10);
      if (ev.allDay) {
        return dStr >= startDate && dStr < endDate;
      }
      return dStr >= startDate && dStr <= endDate;
    });

    const restTag = hol.isStatutoryRest
      ? ` [休·${hol.name}]`
      : (hol.isMakeupWorkday ? ' [班·调休]' : (hol.isRestDay ? ' [周末休]' : ''));

    const card = h('div', { className: `agenda-day-card${hol.isRestDay ? ' is-rest-day' : ''}` }, [
      h('div', { className: 'agenda-day-header' }, [
        h('span', { textContent: `${dayLabels[offset]} · ${m}月${d}日 ${lunar.weekdayCn}` }),
        h('span', {
          textContent: `${lunar.lunarFullCn}${restTag}`
        })
      ])
    ]);

    if (dayEvents.length === 0) {
      card.appendChild(
        h('div', {
          className: 'agenda-empty-hint',
          textContent: offset === 0 ? '暂无日历日程（Phase 3 接通后端可同步 Apple / Google / 飞书 ICS）' : '无日程安排'
        })
      );
    } else {
      dayEvents.forEach((ev) => {
        const timePrefix = ev.allDay ? '全天' : String(ev.start || '').slice(11, 16);
        card.appendChild(
          h('div', {
            className: 'agenda-event-item',
            textContent: `${timePrefix}  ${ev.title}${ev.location ? ` · ${ev.location}` : ''}`
          })
        );
      });
    }
    scroll.appendChild(card);
  }

  // 2. Persisted Sync Conflicts (if any)
  const conflicts = todoStore.getConflicts();
  conflicts.forEach((c) => {
    const box = h('div', { className: 'conflict-box' }, [
      h('div', { className: 'conflict-title', textContent: '待办同步冲突（已保留本机修改）' }),
      h('div', {
        className: 'conflict-detail',
        textContent: `本机：「${c.localCandidate?.title || ''}」 vs 云端：「${c.serverSnapshot?.deleted ? '已删除' : (c.serverSnapshot?.title || '')}」`
      }),
      h('div', { className: 'conflict-actions' }, [
        h('button', {
          type: 'button',
          textContent: '保留本机',
          onClick: () => {
            todoStore.resolveConflict(c.todoId, 'keep_local');
            onMutate();
          }
        }),
        h('button', {
          type: 'button',
          textContent: '采用云端',
          onClick: () => {
            todoStore.resolveConflict(c.todoId, 'use_server');
            onMutate();
          }
        })
      ])
    ]);
    scroll.appendChild(box);
  });

  // 3. Touch-Friendly Todo List (>= 52px row height)
  const allTodos = todoStore.getVisibleTodos();
  const pendingCount = allTodos.filter((t) => !t.done).length;

  scroll.appendChild(
    h('div', { className: 'section-heading' }, [
      h('span', { className: 'section-heading-title', textContent: '桌面待办' }),
      h('span', { className: 'section-heading-meta', textContent: `未完成 ${pendingCount} / 共 ${allTodos.length}` })
    ])
  );

  const input = h('input', {
    className: 'todo-input',
    type: 'text',
    placeholder: '新增一条待办…',
    maxlength: 80
  });

  const submitTodo = () => {
    const val = input.value.trim();
    if (!val) return;
    todoStore.createTodo({ title: val, priority: 1 });
    input.value = '';
    onMutate();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitTodo();
    }
  });

  scroll.appendChild(
    h('div', { className: 'todo-add-bar' }, [
      input,
      h('button', { type: 'button', className: 'todo-add-btn', textContent: '添加', onClick: submitTodo })
    ])
  );

  const chips = h('div', { className: 'quick-chips' });
  QUICK_TODO_PRESETS.forEach((label) => {
    chips.appendChild(
      h('button', {
        type: 'button',
        className: 'quick-chip',
        textContent: `+ ${label}`,
        onClick: () => {
          todoStore.createTodo({ title: label, priority: 1 });
          onMutate();
        }
      })
    );
  });
  scroll.appendChild(chips);

  const filterBar = h('div', { className: 'todo-filter-bar' }, [
    h('button', {
      type: 'button',
      className: `filter-btn${filterMode === 'all' ? ' active' : ''}`,
      textContent: '全部',
      onClick: () => onFilterChange('all')
    }),
    h('button', {
      type: 'button',
      className: `filter-btn${filterMode === 'active' ? ' active' : ''}`,
      textContent: '仅未完成',
      onClick: () => onFilterChange('active')
    })
  ]);
  scroll.appendChild(filterBar);

  const visibleList = filterMode === 'active' ? allTodos.filter((t) => !t.done) : allTodos;
  const ul = h('ul', { className: 'todo-list' });

  if (visibleList.length === 0) {
    ul.appendChild(h('li', { className: 'agenda-empty-hint', textContent: '暂无待办事项' }));
  } else {
    visibleList.forEach((todo) => {
      const tagLabel = todo.syncStatus === 'conflict'
        ? '冲突'
        : (todo.syncStatus === 'pending' ? '本地' : '已同步');

      const row = h('li', { className: `todo-row${todo.done ? ' done' : ''}` }, [
        h('button', {
          type: 'button',
          className: 'todo-check-btn',
          'aria-label': todo.done ? '标记未完成' : '标记已完成',
          onClick: () => {
            todoStore.patchTodo(todo.id, { done: !todo.done });
            onMutate();
          }
        }, [
          h('span', {
            className: `todo-checkbox-box${todo.done ? ' checked' : ''}`,
            textContent: todo.done ? '✓' : ''
          })
        ]),
        h('span', { className: 'todo-row-title', textContent: todo.title }),
        h('span', { className: 'todo-sync-tag', textContent: tagLabel }),
        h('button', {
          type: 'button',
          className: 'todo-del-btn',
          textContent: '删除',
          onClick: () => {
            todoStore.deleteTodo(todo.id);
            onMutate();
          }
        })
      ]);
      ul.appendChild(row);
    });
  }

  scroll.appendChild(ul);
  container.appendChild(scroll);
}
