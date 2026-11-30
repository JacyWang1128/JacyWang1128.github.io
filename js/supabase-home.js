/**
 * JacyWang 个人主页 · Supabase 数据交互客户端
 * 零外部依赖，通过原生 fetch 调用受控 PostgREST RPC，并记录真实请求延迟
 */

window.JacySite = window.JacySite || {};

(function () {
  const SUPABASE_URL = 'https://yxcmrdtjbdmjuymsbizx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_crutyRq5dkyk9tTsomJcQA_JFlY8OZF';
  const REQUEST_TIMEOUT_MS = 10000;

  let lastLatencyMs = null;

  // 获取或生成匿名访客 ID（仅用于基础埋点统计）
  function getVisitorId() {
    const key = 'jacy_visitor_id_v1';
    try {
      let vid = localStorage.getItem(key);
      if (!vid) {
        vid = 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(key, vid);
      }
      return vid;
    } catch (_) {
      return 'v_ephemeral';
    }
  }

  // 统一调用 Supabase RPC，测量真实延迟并显性抛出错误
  async function callRpc(fnName, params = {}, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const t0 = performance.now();

    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify(params),
        keepalive: Boolean(options.keepalive),
        signal: controller.signal
      });

      lastLatencyMs = Math.round(performance.now() - t0);

      const text = await resp.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (_) {
          data = text;
        }
      }

      if (!resp.ok) {
        const msg = (data && (data.message || data.hint || data.details)) || `HTTP ${resp.status}`;
        throw new Error(msg);
      }

      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('请求超时 (>10s)');
      }
      throw new Error((err && err.message) || '网络连接异常');
    } finally {
      clearTimeout(timer);
    }
  }

  async function getOverview() {
    return callRpc('get_site_overview');
  }

  async function getLeaderboard(category = 'overall', limit = 10) {
    const rows = await callRpc('get_leaderboard', {
      p_category: category,
      p_limit: limit
    });
    return Array.isArray(rows) ? rows : [];
  }

  async function getGuestbook(limit = 20) {
    const rows = await callRpc('get_public_guestbook', {
      p_limit: limit
    });
    return Array.isArray(rows) ? rows : [];
  }

  async function postGuestbook(payload) {
    return callRpc('post_guestbook_message', {
      p_author_name: payload.authorName,
      p_message: payload.message,
      p_contact: payload.contact || null,
      p_is_public: Boolean(payload.isPublic),
      p_tag: payload.tag || 'greeting'
    });
  }

  async function likeGuestbook(id) {
    return callRpc('like_guestbook_message', {
      p_id: Number(id)
    });
  }

  async function trackEvent(eventType, target, keepalive = false) {
    try {
      await callRpc(
        'track_site_event',
        {
          p_site: 'home',
          p_event_type: eventType,
          p_target: target,
          p_referrer: document.referrer ? document.referrer.slice(0, 200) : null,
          p_visitor_id: getVisitorId()
        },
        { keepalive }
      );
    } catch (_) {
      // 埋点异常不阻塞正常页面体验
    }
  }

  function getLastLatencyMs() {
    return lastLatencyMs;
  }

  JacySite.Api = {
    getOverview,
    getLeaderboard,
    getGuestbook,
    postGuestbook,
    likeGuestbook,
    trackEvent,
    getLastLatencyMs
  };
})();
