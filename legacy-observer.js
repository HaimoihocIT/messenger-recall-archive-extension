/* Optional MAIN-world adapter for legacy Messenger events.
 * Clean implementation: observes existing modules; does not alter rendering,
 * request tokens, fetch resources, read the archive, or load missing modules.
 * Current Messenger may not expose these modules. DOM capture is independent.
 */
(() => {
  'use strict';
  const CHANNEL = 'MESSENGER_LOCAL_V2';
  const allowed = /^(?:www\.|web\.)?(?:facebook|messenger)\.com$/;
  if (location.protocol !== 'https:' || !allowed.test(location.hostname)) return;
  if (window.__messengerLocalLegacyV2) return;
  window.__messengerLocalLegacyV2 = true;

  const site = location.hostname.endsWith('facebook.com') ? 'facebook.com' : 'messenger.com';
  let config = {enabled: false, epoch: null};
  let modules = null;
  let tries = 0;
  let timer = null;
  let status = '';
  let installed = false;
  const wrappers = new WeakSet();
  const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
  const id = value => (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) ? String(value).slice(0, 300) : '';

  function post(value) {
    try { window.postMessage({channel: CHANNEL, ...value}, location.origin); }
    catch (_) { /* Observing must never change Messenger's behavior. */ }
  }
  function setStatus(next, detail) {
    if (next === status) return;
    status = next;
    post({direction: 'status', legacyStatus: next, epoch: config.epoch, detail});
  }
  function imageUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (!/(?:^|\.)(?:fbcdn\.net|fbsbx\.com)$/.test(url.hostname)) return '';
      return url.href.length <= 4000 ? url.href : '';
    } catch (_) { return ''; }
  }
  function imagesOf(message) {
    if (!Array.isArray(message.attachments)) return [];
    const results = [];
    for (const attachment of message.attachments.slice(0, 8)) {
      if (!attachment || typeof attachment !== 'object') continue;
      const type = String(attachment.type || attachment.__typename || '');
      if (/sticker|video|audio|file|share/i.test(type)) continue;
      const image = attachment.image_data;
      const candidates = [attachment.large_preview_url, attachment.preview_url, attachment.thumbnail_url,
        image?.preview?.url, image?.url];
      // Generic `url` can point to any attachment. Use it only for photo types.
      if (/photo|image/i.test(type)) candidates.push(attachment.url);
      const url = candidates.map(imageUrl).find(Boolean);
      if (url && !results.some(item => item.url === url)) results.push({url, alt: 'Ảnh từ sự kiện Messenger'});
      if (results.length === 4) break;
    }
    return results;
  }
  function viewerId() {
    return modules?.user && typeof modules.user.getID === 'function' ? id(modules.user.getID()) : '';
  }
  function conversation(thread, viewer) {
    return {key: 'event:' + site + ':' + viewer + ':' + thread,
      title: 'Luồng tin • ' + thread, identity: 'legacy', url: ''};
  }
  function observeMessage(threadArgument, message) {
    if (!config.enabled || !config.epoch || !message || typeof message !== 'object') return;
    const epoch = config.epoch;
    const viewer = viewerId();
    const thread = id(message.thread_id) || id(threadArgument);
    const messageId = id(message.message_id);
    if (!viewer || !thread || !messageId) return;
    const body = text(message.body, 20000);
    const images = imagesOf(message);
    if (!body.trim() && !images.length) return;
    const timestamp = Number(message.timestamp);
    const timeLabel = Number.isFinite(timestamp) && timestamp > 0 && timestamp < 8640000000000000 ? new Date(timestamp).toISOString() : '';
    const author = id(message.author);
    const self=!!author && author.split(':').pop()===viewer.split(':').pop();
    post({direction: 'event', epoch, conversation: conversation(thread, viewer), messages: [{
      id: 'legacy:' + messageId, idKind: 'message', status: 'observed', text: body,
      sender: self?'Bạn':author ? 'Người gửi • ' + author : '',
      direction:author?(self?'outgoing':'incoming'):'unknown',senderConfidence:author?'explicit':'unknown',senderSource:'event',
      timeLabel, images, source: 'legacy'
    }]});
  }
  function observeUpdate(threadArgument, messageArgument) {
    if (!config.enabled || !config.epoch || !modules?.state || typeof modules.state.getMessagesFromIDs !== 'function') return;
    const epoch = config.epoch;
    const viewer = viewerId();
    const messageId = id(messageArgument);
    if (!viewer || !messageId) return;
    const list = modules.state.getMessagesFromIDs(viewer, [messageId]);
    const message = Array.isArray(list) ? list[0] : null;
    if (!message || message.message_unsendability_status !== 'deny_tombstone_message') return;
    const thread = id(message.thread_id) || id(threadArgument);
    if (!thread) return;
    post({direction: 'event', epoch, conversation: conversation(thread, viewer), messages: [{
      id: 'legacy:' + messageId, idKind: 'message', status: 'recalled', text: '', images: [], source: 'legacy'
    }]});
  }
  function wrap(target, name, observe, before) {
    const original = target?.[name];
    if (typeof original !== 'function') return false;
    if (wrappers.has(original)) return true;
    const descriptor = Object.getOwnPropertyDescriptor(target, name);
    if (descriptor && (!('value' in descriptor) || (!descriptor.writable && !descriptor.configurable))) return false;
    function observed(...args) {
      if (before) { try { observe(...args); } catch (_) {} }
      // Keep this, arguments, return value (including Promise identity) and
      // thrown exceptions of the original function untouched.
      const result = Reflect.apply(original, this, args);
      if (!before) { try { observe(...args); } catch (_) {} }
      return result;
    }
    wrappers.add(observed);
    Object.defineProperty(target, name, descriptor ? {...descriptor, value: observed} : {value: observed, writable: true, configurable: true});
    return true;
  }
  function existing(name) {
    // Synchronous require only: never use requireLazy to request absent code.
    try { return typeof window.require === 'function' ? window.require(name) : null; }
    catch (_) { return null; }
  }
  function attempt() {
    timer = null;
    if (!config.enabled || !config.epoch || installed) return;
    tries++;
    try {
      const informer = existing('MercuryThreadInformer');
      const user = existing('CurrentUser');
      const state = existing('MessengerState.bs') || existing('MessengerState');
      if (informer?.prototype && typeof user?.getID === 'function') {
        modules = {user, state};
        if (wrap(informer.prototype, 'informNewMessage', observeMessage, true)) {
          // Removal detection is optional. A missing method never blocks text.
          try { wrap(informer.prototype, 'updatedMessage', observeUpdate, false); } catch (_) {}
          installed = true;
          setStatus('active', 'Đã gắn bộ quan sát sự kiện cũ; chỉ lưu khi thực sự nhận được sự kiện.');
          return;
        }
      }
    } catch (_) {}
    if (tries >= 10) setStatus('unavailable', 'Trang không cung cấp module Messenger cũ tương thích; dùng bộ đọc giao diện.');
    else {
      setStatus('waiting', 'Đang kiểm tra module sự kiện cũ.');
      timer = setTimeout(attempt, 5000);
    }
  }
  window.addEventListener('message', event => {
    const value = event.data;
    if (event.source !== window || event.origin !== location.origin || !value || value.channel !== CHANNEL || value.direction !== 'control') return;
    if (typeof value.enabled !== 'boolean' || typeof value.epoch !== 'string' || !value.epoch || value.epoch.length > 200) return;
    const wasEnabled = config.enabled;
    const sameEpoch = config.epoch === value.epoch;
    config = {enabled: value.enabled, epoch: value.epoch};
    if (!config.enabled) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      setStatus('waiting', 'Đã tạm dừng quan sát sự kiện.');
      return;
    }
    if (installed) { setStatus('active', 'Bộ quan sát sự kiện cũ đã sẵn sàng.'); return; }
    if (wasEnabled && sameEpoch) return;
    if (timer !== null) clearTimeout(timer);
    tries = 0;
    attempt();
  });
  setStatus('waiting', 'Chờ trạng thái từ tiện ích.');
})();
