/* Sender evidence for a single rendered message. No account/token reads.
 * Names and directions are separate: a chat title alone never proves authorship.
 */
(function(root){
  'use strict';
  const ROW='[role="row"],[data-message-id],[data-mid],[data-messageid]';
  const NAME='[data-sender-name],[data-testid="message_sender"],[data-testid="message-sender"],h4,h5,[role="heading"]';
  const BLOCK='[hidden],[aria-hidden="true"],[contenteditable="true"],[role="menu"],[role="menuitem"],blockquote,[data-reply],[data-message-type="reply"],[data-testid*="reply"],[data-testid*="quoted"],[data-testid*="read_receipt"],[data-testid*="read-receipt"],[data-testid*="seen_by"],[data-read-receipt]';
  const ATTACHMENT='[data-testid="attachment"],[data-message-type="attachment"],[data-testid="link_preview"],[data-link-preview]';
  const unknown=()=>({sender:'',direction:'unknown',senderConfidence:'unknown',senderSource:'unknown'});
  const text=value=>String(value||'').replace(/[\u200b\u200e\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim();
  function name(value){
    const result=text(value);
    if(!result || result.length>120 || /[<>\r\n]/.test(result) || /^(?:messenger|facebook|messages?|tin nhắn|cuộc trò chuyện|cửa sổ chat|nhóm chat|đã xem|seen|delivered|đã gửi|soạn|compose|you sent|bạn đã gửi)$/iu.test(result))return '';
    return result;
  }
  function readable(node){return text(node?.getAttribute('data-sender-name') || node?.innerText || node?.textContent);}
  function own(row,node){
    if(!node || node.nodeType!==1 || (node!==row && !row.contains(node)))return false;
    const blocked=node.closest(BLOCK);
    if(blocked && (row===blocked || row.contains(blocked)))return false;
    for(let parent=node;parent && (parent===row||row.contains(parent));parent=parent.parentElement){
      const label=text(parent.getAttribute('aria-label'));
      if(/^(?:seen(?: by)?|read by|đã xem(?: bởi)?|đã đọc(?: bởi)?|reply to|replied to|trả lời (?:tin nhắn )?(?:của|cho)|tin nhắn được trích dẫn)(?:\s|:|$)/iu.test(label))return false;
      if(parent===row)break;
    }
    const message=node.closest('[role="row"]');
    return !message || message===row || !row.contains(message);
  }
  function nodes(row,selector){return [row,...row.querySelectorAll(selector)].filter(node=>node.matches(selector) && own(row,node));}
  function directionValue(node){
    const direction=node.getAttribute('data-message-direction') || node.getAttribute('data-direction');
    if(/^(?:outgoing|outbound|sent|self)$/i.test(direction||''))return 'outgoing';
    if(/^(?:incoming|inbound|received|other)$/i.test(direction||''))return 'incoming';
    const outgoing=node.getAttribute('data-is-outgoing');
    if(outgoing==='true'||outgoing==='1')return 'outgoing';
    if(outgoing==='false'||outgoing==='0')return 'incoming';
    return 'unknown';
  }
  function explicitDirection(row){
    const values=nodes(row,'[data-message-direction],[data-direction],[data-is-outgoing]').map(directionValue).filter(value=>value!=='unknown');
    return new Set(values).size===1 ? values[0] : 'unknown';
  }
  function evidence(row){
    // The message's own sender header has precedence over accessible summaries.
    for(const node of nodes(row,NAME)){
      if(node.closest(ATTACHMENT))continue;
      const sender=name(readable(node));
      if(sender)return {sender,source:'name'};
    }
    const summaries=nodes(row,'[aria-label]').filter(node=>node===row || node.matches('[role="gridcell"],[data-message-label]'));
    for(const node of summaries){
      const label=text(node.getAttribute('aria-label'));
      if(/^(?:you(?: have|'ve)? sent|bạn(?: đã)? gửi)(?:[\s:,.]|$)/iu.test(label))return {sender:'Bạn',direction:'outgoing',source:'aria'};
      let match=label.match(/^(?:message from|tin nhắn (?:của|từ)|sent by|gửi bởi)\s+([^:\n]{1,120})(?::|$)/iu);
      if(!match)match=label.match(/^(.{1,120}?)\s+(?:sent you|đã gửi cho bạn|gửi cho bạn)(?:\s+(?:a message|tin nhắn))?(?::|[,.]|$)/iu);
      if(match){
        const sender=name(match[1]);
        if(sender){
          const self=/^(?:you|bạn|me|tôi)$/iu.test(sender);
          return {sender:self?'Bạn':sender,direction:self?'outgoing':'incoming',source:'aria'};
        }
      }
    }
    for(const image of nodes(row,'img[alt],[role="img"][aria-label]')){
      if(image.closest(ATTACHMENT))continue;
      const label=text(image.getAttribute('alt')||image.getAttribute('aria-label'));
      if(/(?:seen by|đã xem|read by|đã đọc|delivered|đã nhận)/iu.test(label))continue;
      let match=label.match(/^(?:ảnh đại diện của|hình đại diện của|profile picture of|profile photo of)\s+(.+)$/iu);
      if(!match)match=label.match(/^(.+?)(?:['’]s)?\s+(?:profile picture|profile photo)$/iu);
      const sender=match && name(match[1]);
      if(sender)return {sender,source:'avatar'};
    }
    return null;
  }
  function groupEvidence(row,container){
    const group=row.parentElement?.closest('[data-message-group],[data-testid="message_group"],[data-testid="message-group"]');
    if(!group || group===row || (container && !container.contains(group)))return null;
    const direct=name(group.getAttribute('data-sender-name'));
    if(direct)return {sender:direct,source:'group',direction:directionValue(group)};
    for(const header of group.querySelectorAll(NAME)){
      if(header.closest(ROW) || header.closest(BLOCK) || header.closest(ATTACHMENT))continue;
      const sender=name(readable(header));
      if(sender)return {sender,source:'group',direction:directionValue(group)};
    }
    return null;
  }
  function conversationFacts(context,row){
    const conversation=context?.conversation||{},container=context?.container;
    const type=String(conversation.type||conversation.threadType||container?.getAttribute('data-thread-type')||'').toLowerCase();
    const group=conversation.isGroup===true || type==='group' || container?.getAttribute('data-group-chat')==='true';
    const direct=!group && (conversation.isGroup===false || /^(?:direct|one-to-one|one_to_one|user|individual)$/i.test(type));
    let participant=name(conversation.participantName || conversation.otherParticipantName);
    if(direct && !participant)participant=name(conversation.title?.replace(/\s*·\s*phiên cửa sổ$/iu,''));
    return {group,direct,participant};
  }
  function inferred(direction,source,context,row){
    const facts=conversationFacts(context,row);
    if(direction==='outgoing')return {sender:'Bạn',direction,senderConfidence:source==='direction-attribute'?'explicit':'inferred',senderSource:source};
    if(direction==='incoming')return {sender:facts.direct&&facts.participant?facts.participant:facts.group?'Người gửi trong nhóm':'Người bên kia',direction,senderConfidence:'inferred',senderSource:source};
    return unknown();
  }
  function geometryDirection(row,context){
    if(!context.container || !context.container.contains(row))return 'unknown';
    const grid=row.closest('[role="grid"],[role="log"]');
    if(!grid || (context.container && !context.container.contains(grid)))return 'unknown';
    const area=grid.getBoundingClientRect(), rowBox=row.getBoundingClientRect();
    if(area.width<180 || rowBox.width<area.width*.65 || !area.height || !rowBox.height)return 'unknown';
    const candidates=nodes(row,'[data-message-text],[data-testid="message-text"],[data-chat-bubble],[dir="auto"],img[data-chat-image]')
      .filter(node=>!node.closest(NAME+','+ATTACHMENT) && !node.closest('[role="button"],button,[role="toolbar"]'))
      .map(node=>({node,box:node.getBoundingClientRect()})).filter(item=>item.box.width>=12 && item.box.height>=8 && item.box.width<=area.width*.75 && item.box.left>=area.left-3 && item.box.right<=area.right+3);
    if(!candidates.length)return 'unknown';
    // Use one outer/widest message body, never an avatar or read-receipt icon.
    candidates.sort((a,b)=>b.box.width-a.box.width);
    const box=candidates[0].box,left=box.left-area.left,right=area.right-box.right;
    const edge=Math.max(20,area.width*.15),difference=Math.max(48,area.width*.22);
    if(right<=edge && left-right>=difference && left>=area.width*.2)return 'outgoing';
    if(left<=edge && right-left>=difference && right>=area.width*.2)return 'incoming';
    return 'unknown';
  }
  function detect(row,context={}){
    if(!row || row.nodeType!==1 || row.closest('[contenteditable="true"],[role="menu"],[role="menuitem"]'))return unknown();
    const direction=explicitDirection(row);
    const found=evidence(row) || groupEvidence(row,context.container);
    if(found){
      const self=/^(?:you|bạn|me|tôi)$/iu.test(found.sender);
      return {sender:self?'Bạn':found.sender,direction:direction!=='unknown'?direction:found.direction|| (self?'outgoing':'unknown'),senderConfidence:'explicit',senderSource:found.source};
    }
    if(direction!=='unknown')return inferred(direction,'direction-attribute',context,row);
    const group=row.parentElement?.closest('[data-message-group],[data-testid="message_group"],[data-testid="message-group"]');
    if(group && (!context.container || context.container.contains(group))){
      const groupedDirection=directionValue(group);
      if(groupedDirection!=='unknown')return inferred(groupedDirection,'group',context,row);
    }
    return inferred(geometryDirection(row,context),'geometry',context,row);
  }
  root.MessengerLocalSender=Object.freeze({detect});
  if(typeof module==='object'&&module.exports)module.exports=root.MessengerLocalSender;
})(globalThis);
