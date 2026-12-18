(function () {
  const CU = globalThis.CU;

  function hasClass(el, name) {
    return CU.className(el).split(/\s+/).includes(name);
  }

function pagerKind(el) {
  const text = CU.controlText(el);
  if (!text || text.length > 16) return "";
  if (/^(上一页|上页)$/.test(text) || /^(prev|previous)$/i.test(text)) return "prev";
  if (/^(下一页|下页)$/.test(text) || /^next$/i.test(text)) return "next";
  if (/^共\s*\d+\s*页$/.test(text)) return "total";
  if (/^\d{1,4}$/.test(text)) return "num";
  return "";
}

function containsDeep(ancestor, node) {
  let current = node;
  while (current) {
    if (current === ancestor) return true;
    if (current.parentElement) {
      current = current.parentElement;
      continue;
    }
    const root = current.getRootNode?.();
    current = root instanceof ShadowRoot ? root.host : null;
  }
  return false;
}

function pagerParts(scope) {
  const nodes = CU.deepQueryAll(scope, "button, a, [role='button'], bili-text-button, span, div, li, p");
  const tagged = [];
  for (const el of nodes) {
    if (el.closest?.("#cu-host")) continue;
    const kind = pagerKind(el);
    if (!kind) continue;
    tagged.push({ el, kind, text: CU.controlText(el) });
  }
  return tagged.filter((item) => !tagged.some((other) => other !== item && containsDeep(item.el, other.el)));
}

function isCurrentPage(el) {
  if (el.getAttribute?.("aria-current") === "page" || el.getAttribute?.("aria-selected") === "true") return true;
  return /(^|[\s_-])(active|current|selected)([\s_-]|$)/i.test(CU.className(el));
}

function parentNodeOf(node) {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode?.();
  return root instanceof ShadowRoot ? root.host : null;
}

function pagerBar(el) {
  let node = el;
  let bar = el;
  for (let depth = 0; depth < 8 && node; depth += 1) {
    const parent = parentNodeOf(node);
    if (!parent || parent === node) break;
    const compact = (parent.innerText || "").replace(/\s+/g, "");
    const structural = parent.id === "pagination-body" || /pagination|paging|bottom-page/.test(CU.className(parent));
    const looksLikeBar = compact.length > 0 && compact.length <= 48 && /共\d+页/.test(compact) && /下一页|上一页|\d/.test(compact);
    const passthrough = parent.tagName === "BILI-TEXT-BUTTON" || parent.tagName === "BUTTON";
    if (!structural && !looksLikeBar && !passthrough) break;
    if (structural || looksLikeBar) bar = parent;
    node = parent;
  }
  return bar;
}

function clickPart(part) {
  if (!part || CU.disabled(part.el)) return;
  if (/(^|[\s_-])disabled([\s_-]|$)/i.test(CU.className(part.el))) return;
  CU.clickControl(part.el);
}

function makePager(hoverRoot, bar) {
  if (!hoverRoot || !bar) return null;
  const parts = pagerParts(bar);
  const hasStep = parts.some((part) => part.kind === "prev" || part.kind === "next");
  const numbers = parts.filter((part) => part.kind === "num");
  if (!hasStep && numbers.length < 2) return null;
  const go = (dir) => {
    const live = pagerParts(bar.isConnected ? bar : hoverRoot);
    const step = live.find((part) => part.kind === dir);
    if (step) {
      clickPart(step);
      return;
    }
    const nums = live
      .filter((part) => part.kind === "num")
      .sort((a, b) => a.el.getBoundingClientRect().left - b.el.getBoundingClientRect().left);
    const current = nums.find((part) => isCurrentPage(part.el));
    if (!current) return;
    const target = Number(current.text) + (dir === "next" ? 1 : -1);
    clickPart(nums.find((part) => Number(part.text) === target));
  };
  return {
    root: hoverRoot,
    prev() {
      go("prev");
    },
    next() {
      go("next");
    },
  };
}

function pagersIn(region) {
  if (!region) return [];
  const parts = pagerParts(region);
  const anchors = parts.filter((part) => part.kind === "next" || part.kind === "prev" || part.kind === "total");
  const bars = [];
  for (const anchor of anchors) {
    const bar = pagerBar(anchor.el);
    if (!bars.includes(bar)) bars.push(bar);
  }
  const pagers = [];
  for (const bar of bars) {
    const thread = CU.closestHost(bar, "bili-comment-thread-renderer, .reply-item");
    const hover = thread && containsDeep(region, thread) ? thread : region;
    const pager = makePager(hover, bar);
    if (pager && !pagers.some((item) => item.root === pager.root)) pagers.push(pager);
  }
  return pagers;
}

  const youtube = {
    id: "youtube",
    label: "YouTube",
    matches(href) {
      try {
        const url = new URL(href);
        if (!/(^|\.)youtube\.com$/.test(url.hostname)) return false;
        return url.pathname === "/watch" || url.pathname.startsWith("/live/");
      } catch {
        return false;
      }
    },
    getRegion() {
      const named = document.querySelector("ytd-comments#comments");
      if (named) return named;
      return document.querySelector("ytd-comments");
    },
    bodyNodes(region) {
      return CU.deepQueryAll(region, "#content-text").filter(
        (el) => !el.closest("#author-text, #published-time-text, ytd-comment-engagement-bar, #toolbar")
      );
    },
    count(region) {
      return (
        region.querySelectorAll("ytd-comment-thread-renderer").length * 1000 +
        region.querySelectorAll("ytd-comment-view-model, ytd-comment-renderer").length
      );
    },
    expandables(region) {
      const found = [];
      // Reply toggles can live directly under a thread. Their accessible
      // name may differ from the visible count, even on the same button.
      CU.deepQueryAll(region, "button, [role='button'], #more-replies, yt-button-shape").forEach((btn) => {
        if (!btn.matches("button, [role='button']") && btn.querySelector("button, [role='button']")) return;
        if (CU.disabled(btn) || CU.layoutHidden(btn) || !btn.getClientRects().length) return;
        if (CU.closestHost(btn, "#content-text, #less-replies, [aria-expanded='true']:is(button,[role=button],yt-button-shape)")) return;
        const replies = CU.closestHost(btn, "ytd-comment-replies-renderer, #more-replies, #replies");
        if (!replies && !CU.closestHost(btn, "ytd-comment-thread-renderer, ytd-comment-view-model")) return;
        const labels = [btn.innerText, btn.getAttribute("aria-label"), btn.title]
          .filter(Boolean).map(t => t.replace(/[\u200b-\u200f\ufeff]/g, "").replace(/\s+/g, " ").trim());
        if (labels.some(t => /收起|隐藏|隱藏|折叠|摺疊|取消|\b(hide|collapse|show less)\b/i.test(t))) return;
        const count = labels.some(t => /^(?:查看|展开|显示|查看全部|顯示|展開)?\s*[\d,.]+\s*(?:条|條|則|个|個)?\s*(?:回复|回覆|則回應|repl(?:y|ies))$/i.test(t));
        const more = replies && labels.some(t => CU.looksLikeExpand(t) || /^(?:查看更多|加载更多|更多|顯示更多)\s*(?:[\d,.]+\s*[条條則]?)?\s*(?:回复|回覆)$/.test(t));
        if (count || more) found.push(btn);
      });

      region.querySelectorAll("ytd-comment-view-model ytd-expander #more, ytd-comment-renderer ytd-expander #more").forEach((more) => {
        if (CU.disabled(more) || CU.layoutHidden(more)) return;
        const expander = more.closest("ytd-expander");
        if (expander?.hasAttribute("expanded") && !expander.hasAttribute("collapsed")) return;
        const text = CU.controlText(more);
        if (CU.isReject(text)) return;
        if (text && !CU.looksLikeExpand(text) && text !== "了解详情" && text !== "更多") return;
        found.push(more);
      });

      return CU.dedupeInnermost(found);
    },
    async pump(region) {
      const main = [...region.querySelectorAll("ytd-continuation-item-renderer")].filter(
        (el) => !el.closest("ytd-comment-replies-renderer")
      );
      const target = main[main.length - 1];
      if (!target) return false;
      target.scrollIntoView({ block: "end", inline: "nearest" });
      window.scrollBy(0, 120);
      return true;
    },
    pagers() {
      return [];
    },
  };

  function findBiliHost(deep) {
    const direct = document.querySelector("bili-comments");
    if (direct) return direct;
    const holders = document.querySelectorAll("#commentapp, #comment, .comment");
    for (const holder of holders) {
      const inner = holder.shadowRoot?.querySelector("bili-comments");
      if (inner) return inner;
    }
    if (deep) {
      const stack = [document];
      const seen = new Set();
      let walked = 0;
      while (stack.length) {
        const node = stack.pop();
        if (!node?.querySelector || seen.has(node)) continue;
        seen.add(node);
        const hit = node.querySelector("bili-comments");
        if (hit) return hit;
        const all = node.querySelectorAll("*");
        for (const el of all) {
          walked += 1;
          if (walked > 6000) return null;
          if (el.shadowRoot) stack.push(el.shadowRoot);
        }
      }
    }
    return document.querySelector("#comment .reply-list, #comment .comment-list, #comment, .comment-container");
  }

  const bilibili = {
    id: "bilibili",
    label: "哔哩哔哩",
    matches(href) {
      try {
        const url = new URL(href);
        if (!/(^|\.)bilibili\.com$/.test(url.hostname)) return false;
        if (url.hostname.startsWith("m.")) return false;
        return url.pathname.startsWith("/video/");
      } catch {
        return false;
      }
    },
    getRegion(options) {
      return findBiliHost(!!options?.deep);
    },
    bodyNodes(region) {
      const rich = CU.deepQueryAll(region, "bili-rich-text");
      const found = [];
      for (const host of rich) {
        const inner = host.shadowRoot?.querySelector(".reply-content, #content, .content, p");
        const box = inner && inner.getBoundingClientRect().height > 1 ? inner : host;
        if (box.closest?.(".bottom, .bottom-bar, bili-comment-action-buttons")) continue;
        found.push(box);
      }
      if (found.length) return found;
      return CU.deepQueryAll(region, ".reply-content").filter(
        (el) => !el.closest(".user-name, .user-info, .reply-info, .info, .like, .reply-btn")
      );
    },
    count(region) {
      const threads = CU.deepQueryAll(region, "bili-comment-thread-renderer, .reply-item").length;
      const replies = CU.deepQueryAll(region, "bili-comment-reply-renderer, .sub-reply-item").length;
      return threads * 1000 + replies;
    },
    expandables(region) {
      const found = [];
      const buttons = CU.deepQueryAll(
        region,
        "button, a, [role='button'], .view-more, .view-more-btn, #view-more, bili-text-button"
      );
      for (const el of buttons) {
        if (hasClass(el, "pagination-btn") || hasClass(el, "next") || hasClass(el, "prev")) continue;
        const text = CU.controlText(el);
        if (!CU.looksLikeExpand(text) || CU.disabled(el)) continue;
        found.push(el);
      }
      return CU.dedupeInnermost(found);
    },
    async pump() {
      return false;
    },
    pagers(region) {
      return pagersIn(region);
    },
  };

  function xhsDetail(href) {
    try {
      const url = new URL(href);
      return /\/explore\/[^/]+/.test(url.pathname) || /\/discovery\/item\//.test(url.pathname) || /\/search_result\//.test(url.pathname);
    } catch {
      return false;
    }
  }

  function containsNoteMedia(el) {
    return !!el.querySelector(".media-container, .note-content, .slider-container, .swiper-container");
  }

  function xhsRegion() {
    const selectors = [
      ".comments-container",
      ".comments-el",
      ".comment-list",
      ".interaction-container .comment",
    ];
    const found = [];
    for (const selector of selectors) {
      document.querySelectorAll(selector).forEach((el) => {
        if (!containsNoteMedia(el)) found.push(el);
      });
    }
    if (!found.length) return null;
    found.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height);
    return found[0];
  }

  function xhsIsMeta(el) {
    return !!el.closest(".author, .author-wrapper, .name, .date, .labels, .like-wrapper, .interactions");
  }

  const xiaohongshu = {
    id: "xiaohongshu",
    label: "小红书",
    matches(href) {
      try {
        const host = new URL(href).hostname;
        return /(^|\.)xiaohongshu\.com$/.test(host) || /(^|\.)rednote\.com$/.test(host);
      } catch {
        return false;
      }
    },
    isDetail: xhsDetail,
    getRegion() {
      return xhsRegion();
    },
    bodyNodes(region) {
      const texts = CU.deepQueryAll(region, ".note-text, .comment-content");
      const contents = CU.deepQueryAll(
        region,
        ".comment-item .content, .comment-item-sub .content, .parent-comment .content"
      );
      const picked = [];
      const covered = new Set();
      for (const el of texts) {
        if (xhsIsMeta(el)) continue;
        picked.push(el);
        const box = el.closest(".content");
        if (box) covered.add(box);
      }
      for (const el of contents) {
        if (covered.has(el) || xhsIsMeta(el)) continue;
        if (el.querySelector(".note-text, .comment-content, .author, .avatar, .name, .date")) continue;
        picked.push(el);
      }
      return picked;
    },
    count(region) {
      const parents = region.querySelectorAll(".parent-comment").length;
      const items = region.querySelectorAll(".comment-item, .comment-item-sub").length;
      return (parents || items) * 1000 + items;
    },
    expandables(region) {
      const found = [];
      const nodes = CU.deepQueryAll(region, "button, a, [role='button'], .show-more, .view-more, span, div");
      for (const el of nodes) {
        if (el.closest?.("#cu-host")) continue;
        const text = CU.controlText(el);
        if (!CU.looksLikeExpand(text) || CU.disabled(el) || CU.layoutHidden(el)) continue;
        if (el.children?.length > 4 && !el.matches("button, a, [role='button'], .show-more")) continue;
        found.push(el);
      }
      return CU.dedupeInnermost(found);
    },
    async pump(region) {
      const scroller = CU.scrollableParent(region);
      const before = scroller.scrollTop;
      const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
      if (room < 24 && scroller === document.scrollingElement) return false;
      scroller.scrollTop = Math.min(scroller.scrollHeight, scroller.scrollTop + Math.max(scroller.clientHeight * 0.85, 240));
      if (scroller !== document.scrollingElement) {
        region.scrollIntoView({ block: "nearest" });
      }
      return scroller.scrollTop !== before || room >= 24;
    },
    pagers(region) {
      return pagersIn(region);
    },
  };

  CU.adapters = [youtube, bilibili, xiaohongshu];

  CU.currentAdapter = function currentAdapter() {
    const forced = document.documentElement.dataset.cuAdapter;
    if (forced) return CU.adapters.find((adapter) => adapter.id === forced) || null;
    return CU.adapters.find((adapter) => adapter.matches(location.href)) || null;
  };

  CU.shouldShowButton = function shouldShowButton(adapter) {
    if (!adapter) return false;
    if (adapter.id === "xiaohongshu") return adapter.isDetail(location.href) || !!adapter.getRegion();
    return adapter.matches(location.href) || document.documentElement.dataset.cuAdapter === adapter.id;
  };
})();
