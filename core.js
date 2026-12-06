/* Messenger DOM adapter. No network, page scripts, cookies, or private APIs. */
(function (root) {
  "use strict";

  const MESSAGE_ATTRS = ["data-message-id", "data-mid", "data-messageid"];
  const ROW_SELECTOR = '[role="row"], [data-message-id], [data-mid], [data-messageid]';
  const COMPOSER_SELECTOR = '[contenteditable="true"][role="textbox"], [contenteditable="true"][data-lexical-editor="true"]';
  const MESSAGE_LABEL = /(?:messages?|message list|tin nhắn|danh sách tin nhắn)/iu;
  const paneIds = new WeakMap();
  const pageSession = typeof crypto === "object" && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  let paneSequence = 0;
  const EXACT_RECALL = [
    /^(?:you|.+?) (?:unsent|removed|deleted) (?:a|this) message[.!]?$/iu,
    /^(?:this message was (?:unsent|removed|deleted)|message (?:unsent|removed|deleted))[.!]?$/iu,
    /^(?:bạn|.+?) đã (?:thu hồi|gỡ|xóa) (?:một )?tin nhắn(?: này)?[.!]?$/iu,
    /^tin nhắn(?: này)? đã (?:được thu hồi|bị (?:gỡ|xóa|thu hồi))[.!]?$/iu
  ];

  function normalizeText(value) {
    return String(value || "").replace(/\r\n?/g, "\n").replace(/[\u200b\u200e\u200f\ufeff]/g, "")
      .split("\n").map((line) => line.replace(/[\t \u00a0]+/g, " ").trim())
      .join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function isRecallText(value) {
    const text = normalizeText(value).replace(/\s+/g, " ");
    return text.length < 300 && EXACT_RECALL.some((pattern) => pattern.test(text));
  }

  function parseRoute(value) {
    let url;
    try { url = new URL(value); } catch (_) { return null; }
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    const facebook = /^(?:www\.|web\.|m\.)?facebook\.com$/.test(host);
    const messenger = /^(?:www\.)?messenger\.com$/.test(host);
    if (!facebook && !messenger) return null;
    const match = url.pathname.match(facebook ? /^\/messages\/(e2ee\/)?t\/([^/]+)\/?$/ : /^\/(e2ee\/)?t\/([^/]+)\/?$/);
    if (!match) return null;
    let thread;
    try { thread = decodeURIComponent(match[2]); } catch (_) { return null; }
    if (!/^[\p{L}\p{N}._:$-]{1,250}$/u.test(thread)) return null;
    const site = facebook ? "facebook.com" : "messenger.com";
    const kind = match[1] ? "e2ee" : "standard";
    const path = (facebook ? "/messages/" : "/") + (match[1] || "") + "t/" + encodeURIComponent(thread);
    return { key: site + ":" + kind + ":" + thread, title: "", url: "https://www." + site + path, thread, kind };
  }

  function excluded(element, boundary) {
    if (!element || element.nodeType !== 1) return true;
    const blocked = element.closest('[hidden], [aria-hidden="true"], [contenteditable="true"], button, [role="button"], [role="menu"], [role="menuitem"], script, style, textarea, input');
    return !!blocked && (blocked === boundary || boundary.contains(blocked) || blocked.contains(boundary));
  }

  function readable(element) {
    if (!element) return "";
    return normalizeText(typeof element.innerText === "string" ? element.innerText : element.textContent);
  }

  function stableMessageId(row) {
    for (const attr of MESSAGE_ATTRS) {
      const direct = row.getAttribute(attr);
      if (direct && direct.length <= 400) return attr + ":" + direct;
      const values = Array.from(row.querySelectorAll("[" + attr + "]")).map((el) => el.getAttribute(attr)).filter(Boolean);
      if (values.length && new Set(values).size === 1 && values[0].length <= 400) return attr + ":" + values[0];
    }
    return null;
  }

  function isTimeLabel(value) {
    const text = normalizeText(value);
    return /^(?:\d{1,2}:\d{2}(?:\s?[AP]M)?|(?:[AP]M)\s?\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:sent|seen|delivered|đã gửi|đã xem|đã nhận)(?:\s+.*)?)$/iu.test(text);
  }

  function extractRow(row, context = {}) {
    if (excluded(row, row)) return null;
    // Inbox/navigation rows can look like message rows. Never archive them.
    if (Array.from(row.querySelectorAll('a[href]')).some((link) => {
      try { return !!parseRoute(new URL(link.getAttribute("href"), "https://www.facebook.com").href); } catch (_) { return false; }
    })) return null;
    const stableId = stableMessageId(row);
    const markerSelector = '[data-message-type="unsent"], [data-message-type="recalled"], [data-testid="unsent_message"], [data-testid="message_unsent"]';
    const marker = row.matches(markerSelector) ? row : row.querySelector(markerSelector);
    const rowText = readable(row);
    // A typed marker AND a stable ID are required for a recall badge. Literal
    // message text can equal the UI placeholder and must not prove a recall.
    // Removal of a node is never evidence either.
    if (stableId && marker) {
      return { id: "msg:" + stableId, idKind: "message", status: "recalled", text: marker ? readable(marker) || rowText : rowText, sender: "", timeLabel: "" };
    }
    if (isRecallText(rowText)) return null;
    if (row.matches('[data-message-type="system"]')) return null;
    const explicit = Array.from(row.querySelectorAll('[data-message-text], [data-testid="message-text"]'));
    if (row.matches('[data-message-text], [data-testid="message-text"]')) explicit.unshift(row);
    const generic = Array.from(row.querySelectorAll('[dir="auto"]'));
    if (row.matches('[dir="auto"]')) generic.unshift(row);
    const candidates = explicit.length ? explicit : generic.filter((element) => {
      const ancestor = element.parentElement && element.parentElement.closest('[dir="auto"]');
      return !ancestor || ancestor === row || !row.contains(ancestor);
    });
    const chunks = [];
    for (const element of candidates) {
      if (excluded(element, row) || element.closest('h1,h2,h3,h4,h5,h6,[role="heading"],time,abbr')) continue;
      const senderLabel=element.closest('[data-sender-name],[data-testid="message_sender"]');
      if(senderLabel && senderLabel!==row && row.contains(senderLabel))continue;
      if (element.closest('a[href], [data-testid="attachment"], [data-message-type="attachment"]')) continue;
      const value = root.MessengerLocalEmoji ? normalizeText(root.MessengerLocalEmoji.read(element)) : readable(element);
      if (!value || isTimeLabel(value) || isRecallText(value)) continue;
      // Drop attachment-only captions and standalone UI labels.
      if (/^(?:photo|video|audio|sticker|gif|ảnh|hình ảnh|nhãn dán|tệp đính kèm|forwarded|đã chuyển tiếp)$/iu.test(value)) continue;
      chunks.push(value);
    }
    if(root.MessengerLocalEmoji) {
      const standalone=normalizeText(root.MessengerLocalEmoji.standalone(row,candidates));
      if(standalone)chunks.push(standalone);
    }
    const text = chunks.join("\n").slice(0, 20000);
    const images = extractImages(row);
    if (!text && !images.length) return null;
    const senderElement = row.querySelector('[data-sender-name], [data-testid="message_sender"], h5, h4, [role="heading"]');
    const fallbackSender = senderElement ? normalizeText(senderElement.getAttribute("data-sender-name") || readable(senderElement)).slice(0, 200) : "";
    const senderInfo=root.MessengerLocalSender ? root.MessengerLocalSender.detect(row,context) : {sender:fallbackSender,direction:'unknown',senderConfidence:fallbackSender?'explicit':'unknown',senderSource:fallbackSender?'name':'unknown'};
    const imageEmojiCount=root.MessengerLocalEmoji ? root.MessengerLocalEmoji.extract(row).length : 0;
    let emojiCount=imageEmojiCount;
    if(root.MessengerLocalEmoji && typeof Intl.Segmenter==='function')emojiCount=Math.max(imageEmojiCount,Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)).filter(part=>root.MessengerLocalEmoji.isEmojiText(part.segment)).length);
    const timeElement = row.querySelector('time, abbr[title], [data-timestamp]');
    const timeLabel = timeElement ? normalizeText(timeElement.getAttribute("datetime") || timeElement.getAttribute("title") || readable(timeElement)).slice(0, 200) : "";
    return { id: stableId ? "msg:" + stableId : null, idKind: stableId ? "message" : "session", status: "observed", text, ...senderInfo, emojiCount, imageEmojiCount, timeLabel, images, source: "dom" };
  }

  function collectRows(scope) {
    const nodes = Array.from(scope.querySelectorAll(ROW_SELECTOR));
    return nodes.filter((row) => {
      if (row.matches('[role="row"]')) return !row.querySelector('[role="row"]');
      return !row.closest('[role="row"]') && !MESSAGE_ATTRS.some((attr) => row.parentElement && row.parentElement.closest("[" + attr + "]") && scope.contains(row.parentElement.closest("[" + attr + "]")));
    });
  }

  function conversationTitle(container, document) {
    const headings = Array.from(container.querySelectorAll('h1,h2,[role="heading"]')).filter((element) => !element.closest('[role="row"]'));
    for (const heading of headings) {
      const text = readable(heading);
      if (text && text.length < 200 && !/^(?:chats|messages|messenger|đoạn chat|tin nhắn)$/iu.test(text)) return text;
    }
    const title = normalizeText(document.title).replace(/^\(\d+\)\s*/, "").replace(/\s*[|–—-]\s*(?:Messenger|Facebook)\s*$/iu, "");
    return title && !/^(?:Messenger|Facebook)$/iu.test(title) ? title.slice(0, 200) : "Cuộc trò chuyện";
  }

  function messageRoots(container) {
    const grids = Array.from(container.querySelectorAll('[role="grid"], [role="log"]'));
    const named = grids.filter((grid) => grid.getAttribute("role") === "log" || MESSAGE_LABEL.test(grid.getAttribute("aria-label") || ""));
    if (named.length) return named.filter((grid) => !named.some((other) => other !== grid && other.contains(grid)));
    // A conversation pane has a composer, unlike the inbox list.
    if (!container.querySelector(COMPOSER_SELECTOR)) return [];
    return grids.filter((grid) => {
      const label = grid.getAttribute("aria-label") || "";
      if (label && !MESSAGE_LABEL.test(label)) return false;
      if (!grid.querySelector(ROW_SELECTOR)) return false;
      if (Array.from(grid.querySelectorAll('a[href]')).some((a) => {
        try { return !!parseRoute(new URL(a.getAttribute("href"), "https://www.facebook.com").href); } catch (_) { return false; }
      })) return false;
      return true;
    }).filter((grid, index, all) => !all.some((other) => other !== grid && other.contains(grid)));
  }

  function imageUrl(value) {
    try { const url = new URL(value); return url.protocol === "https:" && /(?:^|\.)(?:fbcdn\.net|fbsbx\.com)$/i.test(url.hostname) && url.href.length < 6000 ? url.href : ""; }
    catch (_) { return ""; }
  }

  function domImageSource(value, origin) {
    const cdn=imageUrl(value);if(cdn)return cdn;
    if(typeof value!=='string')return '';
    if(value.length<=8*1024*1024 && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value))return value;
    try {
      const url=new URL(value);
      const pageOrigin=origin || (typeof location==='object' ? location.origin : '');
      return url.protocol==='blob:' && url.origin===pageOrigin && /^https:\/\/(?:www\.|web\.)?(?:facebook|messenger)\.com$/.test(pageOrigin) ? url.href : '';
    }catch(_){return '';}
  }

  function imageElements(row) {
    const images = [];
    for (const img of row.querySelectorAll("img")) {
      if(root.MessengerLocalEmoji?.emojiText(img))continue;
      if (img.closest('[hidden], [contenteditable="true"], [role="menu"], [role="menuitem"]')) continue;
      const alt = normalizeText(img.alt || "");
      if (/avatar|profile|ảnh đại diện|sticker|nhãn dán|emoji|biểu tượng/iu.test(alt)) continue;
      if (img.closest('[data-testid="link_preview"], [data-link-preview], [data-message-type="sticker"], [data-testid="sticker"], [data-sender-name], h1,h2,h3,h4,h5,[role="heading"]')) continue;
      const explicit = !!img.closest('[data-message-type="image"], [data-testid="message_image"], [data-chat-image]');
      const bounds = img.getBoundingClientRect();
      const width = bounds.width || img.width || Number(img.getAttribute("width")) || img.naturalWidth;
      const height = bounds.height || img.height || Number(img.getAttribute("height")) || img.naturalHeight;
      if (!explicit && (width < 90 || height < 60)) continue;
      const link = img.closest('a[href]');
      if (link && !/facebook\.com\/(?:photo|messages)|messenger\.com|fbcdn\.net|fbsbx\.com/i.test(link.href)) continue;
      images.push(img);
      if (images.length === 4) break;
    }
    return images;
  }

  function extractImages(row) {
    const images=[];
    for(const img of imageElements(row)) {
      const url=domImageSource(img.currentSrc || img.src,row.ownerDocument.defaultView.location.origin);
      if(url && !images.some(image=>image.url===url))images.push({url,alt:normalizeText(img.alt||'').slice(0,200)});
    }
    return images;
  }

  function scopeTitle(container, document, roots) {
    const outside = element => !roots.some(root => root.contains(element)) && !element.closest('[contenteditable="true"]');
    for (const heading of container.querySelectorAll('h1,h2,h3,[role="heading"],[data-chat-title]')) {
      const text = readable(heading);
      if (outside(heading) && text && text.length < 200 && !/^(?:chats|messenger|facebook|tin nhắn|soạn|compose|soạn tin nhắn)$/iu.test(text)) return text;
    }
    const label = normalizeText(container.getAttribute("aria-label") || "");
    if (label && label.length < 200 && !/^(?:dialog|chat|cuộc trò chuyện|soạn|compose|soạn tin nhắn|tin nhắn)$/iu.test(label)) return label.replace(/^(?:chat with|chat với|cuộc trò chuyện với)\s*/iu, "");
    for (const element of container.querySelectorAll('[role="button"] [dir="auto"], header [dir="auto"]')) {
      const text = readable(element);
      if (outside(element) && text && text.length < 120 && !/^(?:đóng|thu nhỏ|close|minimize|soạn|compose|soạn tin nhắn)$/iu.test(text)) return text;
    }
    return "Cửa sổ chat";
  }

  function paneRoots(container, allowLoose) {
    const roots = messageRoots(container);
    if (roots.length) return roots;
    if (allowLoose && container.querySelector(COMPOSER_SELECTOR) && container.querySelector(ROW_SELECTOR)) return [container];
    return [];
  }

  function paneConversation(container, roots, document, location, route) {
    const links = Array.from(container.querySelectorAll('a[href]')).filter(a => !a.closest(ROW_SELECTOR + ',[contenteditable="true"]'));
    const routes = links.map(a => { try { return parseRoute(new URL(a.getAttribute("href"), location).href); } catch (_) { return null; } }).filter(Boolean);
    const unique = new Map(routes.map(value => [value.key, value]));
    const title = scopeTitle(container, document, roots);
    if (unique.size === 1) return {...unique.values().next().value, title, identity: "thread"};
    const attrId = container.getAttribute('data-thread-id') || container.getAttribute('data-chat-thread-id');
    if (attrId && /^[\p{L}\p{N}._:$-]{1,250}$/u.test(attrId)) {
      const site = new URL(location).hostname.includes('messenger.com') ? 'messenger.com' : 'facebook.com';
      return {key: site + ':popup:' + attrId, title, url: '', identity: 'thread'};
    }
    if (route) return {...route, title: title === 'Cửa sổ chat' ? conversationTitle(container, document) : title, identity:'thread'};
    // A name is display data, never a conversation identifier.
    const oldPane = paneIds.get(container);
    if (!oldPane || oldPane.title !== title) paneIds.set(container, {key:"pane:" + pageSession + ":" + (++paneSequence),title});
    return {key: paneIds.get(container).key, title: title + ' · phiên cửa sổ', url:'', identity:'session'};
  }

  function findConversationScopes(document, location) {
    const scopes = [], panes = [];
    let route = parseRoute(location);
    const explicitSelector = '[role="dialog"], [data-pagelet^="ChatTab"], [data-chat-window]';
    // Find the smallest pane around each chat composer. This also supports
    // Facebook's floating chat variants that do not expose a thread link.
    const composers = Array.from(document.querySelectorAll(COMPOSER_SELECTOR)).filter(composer => {
      const label = composer.getAttribute('aria-label') || '';
      return !/(?:create (?:a )?post|write (?:a )?comment|what.s on your mind|tạo bài viết|viết bình luận|bạn đang nghĩ gì|tìm kiếm|search)/iu.test(label);
    });
    for (const composer of composers) {
      if (composer.closest('[hidden], [aria-hidden="true"], [role="menu"]')) continue;
      let fallback = null;
      for (let ancestor = composer.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        if (ancestor.querySelectorAll(COMPOSER_SELECTOR).length !== 1) break;
        const explicit = ancestor.matches(explicitSelector);
        const roots = paneRoots(ancestor, explicit);
        if (!roots.length) continue;
        if (!fallback) fallback = {container: ancestor, roots, explicit:false};
        const title = scopeTitle(ancestor, document, roots);
        if (explicit || title !== 'Cửa sổ chat') { fallback = {container:ancestor,roots,explicit}; break; }
      }
      if (fallback && !panes.some(p => p.container === fallback.container)) panes.push(fallback);
    }
    for (const pane of panes) {
      // A URL identifies one full-page conversation. When several composers
      // are mounted, do not attach the route to an arbitrary generic popup.
      const ownRoute = route && !pane.explicit && composers.length === 1 ? route : null;
      const conversation = paneConversation(pane.container, pane.roots, document, location, ownRoute);
      for (const element of pane.roots) scopes.push({element, container:pane.container, mode:ownRoute?'messenger':'popup', conversation});
    }
    if (route && !scopes.some(s => s.mode === 'messenger')) {
      const mains = Array.from(document.querySelectorAll('[role="main"], main'));
      for (const container of mains.length ? mains : [document.body]) {
        if (!container) continue;
        for (const element of messageRoots(container)) {
          if (panes.some(p => p.container.contains(element)) || element.closest(explicitSelector)) continue;
          scopes.push({element,container,mode:'messenger',conversation:{...route,title:conversationTitle(container,document),identity:'thread'}});
        }
      }
    }
    return scopes.filter((scope,index,all) => !all.some((other,n) => n < index && other.element === scope.element));
  }

  const api = Object.freeze({ normalizeText, isRecallText, parseRoute, stableMessageId, extractRow, collectRows, findConversationScopes, conversationTitle, extractImages, imageElements, imageUrl, domImageSource });
  root.MessengerLocalCore = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis === "object" ? globalThis : this);
