/**
 * JacyWang 极客风个人主页交互脚本
 * 包含：交互式极客终端、全服排行榜与访客留言流（界面不暴露底层数据库实现与后台运营数据）
 */

(function () {
  const $ = id => document.getElementById(id);
  const LIKED_KEY = 'jacy_guestbook_liked_v1';
  const GAME_URL = 'https://jacywang1128.github.io/CoinCombat/';

  const CHAR_MAP = {
    mikan: '小橘 · Mikan',
    lilu: '莉露 · Lilu',
    sota: '苍太 · Sota',
    luna: '露娜 · Luna'
  };

  const TAG_MAP = {
    greeting: 'GREETING',
    game: 'COINCOMBAT',
    collab: 'COLLAB',
    idea: 'IDEA'
  };

  let currentCategory = 'overall';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (_) {
      return '';
    }
  }

  function getLikedSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(LIKED_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveLikedSet(set) {
    try {
      localStorage.setItem(LIKED_KEY, JSON.stringify(Array.from(set)));
    } catch (_) {}
  }

  // ================= 交互式极客终端 =================
  function appendTerm(text, cls = '') {
    const out = $('termOutput');
    if (!out) return;
    const div = document.createElement('div');
    div.className = 'term-line' + (cls ? ` ${cls}` : '');
    div.textContent = text;
    out.appendChild(div);
    out.scrollTop = out.scrollHeight;
  }

  async function runTerminalCommand(rawInput) {
    const input = (rawInput || '').trim();
    if (!input) return;
    appendTerm(input, 'cmd');

    const [cmd, ...args] = input.split(/\s+/);
    const lower = cmd.toLowerCase();

    if (lower === 'clear') {
      $('termOutput').innerHTML = '';
      appendTerm('terminal cleared. type `help` to list commands.', 'dim');
      return;
    }

    if (lower === 'help') {
      appendTerm('Available commands:', 'cyan');
      appendTerm('  about        — 展示作者简介与当前方向');
      appendTerm('  play         — 启动《零用钱大作战》');
      appendTerm('  rank         — 查看全服实时 Top 5 排行榜');
      appendTerm('  guestbook    — 跳转到访客留言与合作通道');
      appendTerm('  clear        — 清空终端输出');
      return;
    }

    if (lower === 'about') {
      appendTerm('user     : JacyWang1128', 'ok');
      appendTerm('focus    : Web Games / Lightweight Tools / Systems Engineering');
      appendTerm('flagship : CoinCombat (Zero-dependency Canvas + WebAudio)');
      appendTerm('github   : https://github.com/JacyWang1128', 'dim');
      return;
    }

    if (lower === 'play') {
      appendTerm('launching CoinCombat -> ' + GAME_URL, 'ok');
      JacySite.Api.trackEvent('cta_click', 'play_coincombat_terminal', true);
      window.open(GAME_URL, '_blank', 'noopener');
      return;
    }

    if (lower === 'guestbook' || lower === 'msg') {
      appendTerm('scrolling to #guestbook ...', 'cyan');
      const target = document.getElementById('guestbook');
      if (target) target.scrollIntoView({ behavior: 'smooth' });
      if (args.length > 0 && $('gbMessage')) {
        $('gbMessage').value = args.join(' ');
        $('gbMessage').focus();
      }
      return;
    }

    if (lower === 'rank') {
      appendTerm('loading top 5 leaderboard...', 'dim');
      try {
        const rows = await JacySite.Api.getLeaderboard('overall', 5);
        if (!rows.length) {
          appendTerm('榜单暂时虚位以待，输入 `play` 抢占 #01！', 'warn');
          return;
        }
        rows.forEach(r => {
          const rankStr = String(r.rank).padStart(2, '0');
          const scoreStr = Number(r.score || 0).toLocaleString().padStart(9, ' ');
          appendTerm(`  #${rankStr}  ${scoreStr} pts  |  ${r.max_combo}x combo  |  ${r.nickname}`, r.rank === 1 ? 'warn' : '');
        });
      } catch (_) {
        appendTerm('榜单服务暂时不可用，请稍后重试。', 'err');
      }
      return;
    }

    appendTerm(`zsh: command not found: ${cmd}. type \`help\` for available commands.`, 'err');
  }

  function bootTerminalLog(topRows) {
    $('termOutput').innerHTML = '';
    appendTerm('whoami', 'cmd');
    appendTerm('JacyWang — indie builder & systems geek', 'ok');
    appendTerm('projects --featured', 'cmd');
    appendTerm('  [LIVE] CoinCombat · 零用钱大作战 (HTML5 Canvas / Web Audio)', 'cyan');
    if (topRows && topRows.length) {
      appendTerm('rank --top 3', 'cmd');
      topRows.slice(0, 3).forEach(r => {
        appendTerm(`  #0${r.rank}  ${Number(r.score || 0).toLocaleString()} pts  (${r.max_combo}x)  ${r.nickname}`, r.rank === 1 ? 'warn' : '');
      });
    }
    appendTerm('type `help` or click a quick_run command below.', 'dim');
  }

  // ================= 云端排行榜与留言流 =================
  async function loadLeaderboard(category = 'overall') {
    currentCategory = category;
    document.querySelectorAll('#homeLbTabs .seg-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.cat === category);
    });

    const cols = {
      overall: ['SCORE', 'MAX_COMBO'],
      endless: ['ENDLESS_SCORE', 'MAX_COMBO'],
      combo: ['MAX_COMBO', 'BEST_SCORE'],
      arcade: ['ARCADE_CLEARS', 'BEST_SCORE'],
      wins: ['TOTAL_WINS', 'BEST_SCORE']
    };
    const [c1, c2] = cols[category] || cols.overall;
    $('homeLbCol1').textContent = c1;
    $('homeLbCol2').textContent = c2;

    const status = $('homeLbStatus');
    const tbody = $('homeLbBody');
    const dot = $('liveDot');
    const banner = $('liveBannerText');
    status.parentElement.classList.remove('error');
    status.textContent = '正在同步全服排行...';
    tbody.innerHTML = '';

    try {
      const rows = await JacySite.Api.getLeaderboard(category, 10);
      dot.className = 'status-dot online';
      banner.textContent = 'ONLINE · 独立开发与互动实验';

      if (!rows.length) {
        status.textContent = '暂无上榜记录 — 启动一局《零用钱大作战》即可抢占 #01';
        tbody.innerHTML = '<tr><td colspan="5" class="mono" style="text-align:center;color:#64748b;padding:28px;">暂无上榜记录</td></tr>';
        return rows;
      }

      status.textContent = `实时排行 · Top ${rows.length}`;
      tbody.innerHTML = rows
        .map(row => {
          const rank = Number(row.rank) || 0;
          const rankCls = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : '';
          const rankLabel = String(rank).padStart(2, '0');

          let v1 = Number(row.score || 0).toLocaleString();
          let v2 = `${Number(row.max_combo || 0)}x`;
          if (category === 'combo') {
            v1 = `${Number(row.max_combo || 0)}x`;
            v2 = Number(row.score || 0).toLocaleString();
          } else if (category === 'arcade') {
            v1 = `${Number(row.arcade_clears || 0)} clears`;
            v2 = Number(row.score || 0).toLocaleString();
          } else if (category === 'wins') {
            v1 = `${Number(row.wins || 0)} wins`;
            v2 = Number(row.score || 0).toLocaleString();
          }

          return `
            <tr>
              <td><span class="rank-num ${rankCls}">#${rankLabel}</span></td>
              <td><strong>${escapeHtml(row.nickname)}</strong></td>
              <td><span class="char-tag">${CHAR_MAP[row.character_id] || '小橘 · Mikan'}</span></td>
              <td class="mono"><strong>${v1}</strong></td>
              <td class="mono" style="color:#94a3b8;">${v2}</td>
            </tr>
          `;
        })
        .join('');
      return rows;
    } catch (_) {
      dot.className = 'status-dot error';
      banner.textContent = 'OFFLINE · 云端榜单暂不可用';
      status.parentElement.classList.add('error');
      status.textContent = '排行榜加载失败，请稍后点击刷新重试';
      return [];
    }
  }

  async function loadGuestbook() {
    const status = $('gbWallStatus');
    const list = $('gbWallList');
    status.parentElement.classList.remove('error');
    status.textContent = '正在读取公开留言...';

    try {
      const rows = await JacySite.Api.getGuestbook(20);
      if ($('statMessageCount')) {
        $('statMessageCount').textContent = rows.length;
      }

      if (!rows.length) {
        status.textContent = '暂无公开留言 — 欢迎写下第一条足迹';
        list.innerHTML = '<div class="mono" style="color:#64748b;font-size:12.5px;padding:12px 0;">暂无公开留言</div>';
        return;
      }

      const likedSet = getLikedSet();
      status.textContent = `最新公开留言 · ${rows.length} 条`;
      list.innerHTML = rows
        .map(item => {
          const liked = likedSet.has(item.id);
          return `
            <article class="log-item">
              <div class="log-meta">
                <div>
                  <span class="log-author">${escapeHtml(item.author_name)}</span>
                  <span class="log-tag">${TAG_MAP[item.tag] || 'LOG'}</span>
                </div>
                <span class="log-time">${formatDateTime(item.created_at)}</span>
              </div>
              <div class="log-body">${escapeHtml(item.message)}</div>
              <div class="log-foot">
                <button type="button" class="upvote-btn ${liked ? 'liked' : ''}" data-like-id="${item.id}">
                  <span>${liked ? '▲' : '△'}</span>
                  <span class="like-count">${Number(item.likes || 0)}</span>
                </button>
              </div>
            </article>
          `;
        })
        .join('');

      list.querySelectorAll('.upvote-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = Number(btn.dataset.likeId);
          const set = getLikedSet();
          if (set.has(id)) return;
          btn.disabled = true;
          try {
            const res = await JacySite.Api.likeGuestbook(id);
            set.add(id);
            saveLikedSet(set);
            btn.classList.add('liked');
            btn.querySelector('span:first-child').textContent = '▲';
            btn.querySelector('.like-count').textContent = Number(res.likes || 0);
          } catch (_) {
            status.parentElement.classList.add('error');
            status.textContent = '点赞失败，请稍后重试';
          } finally {
            btn.disabled = false;
          }
        });
      });
    } catch (_) {
      status.parentElement.classList.add('error');
      status.textContent = '留言墙加载失败，请稍后刷新重试';
    }
  }

  function showFormNotice(text, type = '') {
    const el = $('gbNotice');
    el.textContent = text;
    el.className = 'status-box mono' + (type ? ` ${type}` : '');
  }

  function bindEvents() {
    $('termForm').addEventListener('submit', e => {
      e.preventDefault();
      const val = $('termInput').value;
      $('termInput').value = '';
      runTerminalCommand(val);
    });

    document.querySelectorAll('.cmd-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        runTerminalCommand(btn.dataset.cmd);
      });
    });

    document.querySelectorAll('#homeLbTabs .seg-tab').forEach(btn => {
      btn.addEventListener('click', () => loadLeaderboard(btn.dataset.cat));
    });
    $('btnRefreshHomeLb').addEventListener('click', () => loadLeaderboard(currentCategory));
    $('btnRefreshGb').addEventListener('click', loadGuestbook);

    $('gbIsPublic').addEventListener('change', e => {
      $('btnSubmitGb').textContent = e.target.checked
        ? '发送公开留言 →'
        : '发送私密合作联系 →';
    });

    $('guestbookForm').addEventListener('submit', async e => {
      e.preventDefault();
      const authorName = ($('gbAuthor').value || '').trim();
      const message = ($('gbMessage').value || '').trim();
      const contact = ($('gbContact').value || '').trim();
      const isPublic = $('gbIsPublic').checked;
      const tag = $('gbTag').value;

      if (authorName.length < 1 || message.length < 2) {
        showFormNotice('请填写称呼及至少 2 字内容', 'error');
        return;
      }

      const btn = $('btnSubmitGb');
      btn.disabled = true;
      showFormNotice('正在发送...', '');

      try {
        await JacySite.Api.postGuestbook({ authorName, message, contact, isPublic, tag });
        $('gbMessage').value = '';
        $('gbContact').value = '';
        if (isPublic) {
          showFormNotice('公开留言已发布上墙', 'ok');
          await loadGuestbook();
        } else {
          showFormNotice('私密消息已发送，仅作者可见', 'ok');
        }
      } catch (_) {
        showFormNotice('发送失败，请检查网络后重试', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    // 静默记录页面引流点击，不在前台暴露运营数据
    document.querySelectorAll('[data-track-type]').forEach(el => {
      el.addEventListener('click', () => {
        JacySite.Api.trackEvent(el.dataset.trackType, el.dataset.trackTarget || 'unknown', true);
      });
    });
  }

  async function init() {
    bindEvents();
    JacySite.Api.trackEvent('page_view', 'home_index', false);
    const [topRows] = await Promise.all([
      loadLeaderboard('overall'),
      loadGuestbook()
    ]);
    bootTerminalLog(topRows);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
